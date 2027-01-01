import * as THREE from 'three';
import type { RenderPipeline, WebGPURenderer } from 'three/webgpu';
import type { WebGPUPathTracer } from 'three-gpu-pathtracer/webgpu';

/*
 * Real ray tracing for the close-up views. Tracing every pixel takes seconds, so it only works on a
 * still picture: when nobody touches the view, the scene is frozen and refined on top of the normal
 * drawing, and the first movement brings the normal drawing back.
 *
 * The library is loaded the first time it is needed and requires a browser with WebGPU.
 */

export type TracePhase = 'off' | 'waiting' | 'preparing' | 'tracing' | 'done' | 'unavailable';

export interface TraceStatus {
  phase: TracePhase;
  /** 0..1 while tracing. */
  progress: number;
}

const STILL_MS = 1800;
const SAMPLES = 300;
/** Before this share of the work the picture has grain, so the normal drawing stays on screen. */
const SHOW_AT = 0.07;

export function isRayTracingSupported(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

/** The tracer only knows physical materials, so glowing ones become lights and pure effects are left out. */
function traceableMaterial(m: THREE.Material): THREE.Material | null {
  if (m.userData.traceAs) return m.userData.traceAs as THREE.Material;
  if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;
  if ((m as THREE.MeshBasicMaterial).isMeshBasicMaterial) {
    const basic = m as THREE.MeshBasicMaterial;
    return new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: basic.color,
      emissiveMap: basic.map,
      opacity: basic.opacity,
      transparent: basic.transparent,
      side: basic.side,
    });
  }
  return null;
}

function buildTraceScene(source: THREE.Scene): { scene: THREE.Scene; owned: THREE.Material[] } {
  const scene = new THREE.Scene();
  scene.environment = source.environment;
  scene.environmentIntensity = source.environmentIntensity;
  scene.background = source.background;
  scene.backgroundIntensity = source.backgroundIntensity;
  const materials = new Map<THREE.Material, THREE.Material | null>();
  const owned: THREE.Material[] = [];
  source.updateMatrixWorld(true);

  source.traverseVisible((obj) => {
    let copy: THREE.Object3D | null = null;
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const original = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!materials.has(original)) {
        const converted = traceableMaterial(original);
        if (converted && converted !== original) owned.push(converted);
        materials.set(original, converted);
      }
      const material = materials.get(original);
      if (!material) return;
      if ((obj as THREE.InstancedMesh).isInstancedMesh) {
        copy = (obj as THREE.InstancedMesh).clone(false);
        (copy as THREE.InstancedMesh).material = material;
      } else {
        copy = new THREE.Mesh(mesh.geometry, material);
      }
    } else if ((obj as THREE.DirectionalLight).isDirectionalLight) {
      const light = obj as THREE.DirectionalLight;
      const sun = new THREE.DirectionalLight(light.color, light.intensity);
      sun.position.setFromMatrixPosition(light.matrixWorld);
      sun.target.position.setFromMatrixPosition(light.target.matrixWorld);
      scene.add(sun, sun.target);
      return;
    } else if ((obj as THREE.PointLight).isPointLight || (obj as THREE.SpotLight).isSpotLight) {
      copy = obj.clone(false);
    }
    if (!copy) return;
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(obj.matrixWorld);
    scene.add(copy);
  });
  scene.updateMatrixWorld(true);
  return { scene, owned };
}

export class RayTracer {
  private renderer: WebGPURenderer | null = null;
  private tracer: WebGPUPathTracer | null = null;
  /** Traced light before it is turned into a picture, with values far above white. */
  private light: THREE.RenderTarget | null = null;
  private finish: RenderPipeline | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private owned: THREE.Material[] = [];
  private status: TraceStatus = { phase: 'off', progress: 0 };
  private lastMove = performance.now();
  private lastFrame = 0;
  private enabled = false;
  private disposed = false;
  /** Grows with every interruption, so a slow start that is no longer wanted gives up. */
  private attempt = 0;
  private setup: Promise<void> | null = null;

  constructor(
    private host: HTMLElement,
    private source: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private exposure: () => number,
    private glow: number,
    private onStatus: (s: TraceStatus) => void
  ) {
    if (!isRayTracingSupported()) this.setStatus('unavailable');
  }

  /** While true the scene must not move: it is being refined. */
  get holding(): boolean {
    return this.status.phase === 'preparing' || this.status.phase === 'tracing' || this.status.phase === 'done';
  }

  /** While true the traced picture is on screen and the normal drawing can rest. */
  get covering(): boolean {
    return this.status.phase === 'done' || (this.status.phase === 'tracing' && this.status.progress >= SHOW_AT);
  }

  setEnabled(on: boolean): void {
    if (this.status.phase === 'unavailable' || on === this.enabled) return;
    this.enabled = on;
    this.interrupt();
  }

  /** Anything that changes the picture brings the normal drawing back. */
  interrupt(): void {
    if (this.status.phase === 'unavailable') return;
    this.lastMove = performance.now();
    this.attempt++;
    if (this.canvas) this.canvas.style.opacity = '0';
    this.setStatus(this.enabled ? 'waiting' : 'off');
  }

  frame(now: number): void {
    if (this.disposed) return;
    if (this.status.phase === 'waiting' && now - this.lastMove > STILL_MS) void this.start();
    if (this.status.phase !== 'tracing') return;
    // As much work as fits while the page still answers at once
    const spent = now - this.lastFrame;
    this.lastFrame = now;
    if (this.tracer && spent < 1000) {
      const budget = this.tracer.frameBudget * (spent > 60 ? 0.85 : spent < 34 ? 1.08 : 1);
      this.tracer.frameBudget = Math.round(THREE.MathUtils.clamp(budget, 250_000, 4_000_000));
    }
    this.tracer?.renderSample();
    if (this.covering) this.present();
  }

  private present(): void {
    if (!this.tracer || !this.light) return;
    this.tracer.renderTo(this.light, { output: 'beauty' });
    this.finish?.render();
    this.canvas!.style.opacity = '1';
  }

  /** Copy of the traced picture. */
  capture(): HTMLCanvasElement {
    // The picture of a WebGPU canvas only lasts until the end of the task that drew it
    this.present();
    const photo = document.createElement('canvas');
    photo.width = this.canvas!.width;
    photo.height = this.canvas!.height;
    photo.getContext('2d')!.drawImage(this.canvas!, 0, 0);
    return photo;
  }

  private async start(): Promise<void> {
    const attempt = ++this.attempt;
    const stale = () => this.disposed || attempt !== this.attempt;
    this.setStatus('preparing');
    try {
      await (this.setup ??= this.load());
      if (stale()) return;

      const { renderer, tracer } = this;
      renderer!.toneMappingExposure = this.exposure();
      renderer!.setSize(this.host.clientWidth, this.host.clientHeight, false);
      for (const m of this.owned) m.dispose();
      const { scene, owned } = buildTraceScene(this.source);
      this.owned = owned;
      this.camera.updateMatrixWorld();
      await tracer!.setScene(scene, this.camera);
      if (stale()) return;
      tracer!.reset();
      this.setStatus('tracing', 0);
    } catch (error) {
      if (stale()) return;
      console.warn('Trazado de rayos no disponible:', error);
      if (this.canvas) this.canvas.style.opacity = '0';
      this.setStatus('unavailable');
    }
  }

  private async load(): Promise<void> {
    const [three, lib, tsl, { bloom }] = await Promise.all([
      import('three/webgpu'),
      import('three-gpu-pathtracer/webgpu'),
      import('three/tsl'),
      import('three/addons/tsl/display/BloomNode.js'),
    ]);
    if (this.disposed) return;
    const canvas = document.createElement('canvas');
    canvas.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;opacity:0;pointer-events:none;transition:opacity 0.7s';
    this.host.appendChild(canvas);
    const renderer = new three.WebGPURenderer({ canvas, alpha: false, antialias: false, trackTimestamp: true });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    await renderer.init();
    if (this.disposed) {
      renderer.dispose();
      canvas.remove();
      return;
    }
    this.canvas = canvas;
    this.renderer = renderer;
    this.tracer = new lib.WebGPUPathTracer(renderer);
    this.tracer.maxBounces = 5;
    this.tracer.maxTransparentBounces = 6;
    this.tracer.maxSamples = SAMPLES;
    this.tracer.dynamicLowRes = false;
    this.tracer.adaptiveFrameBudget = false;
    this.tracer.frameBudget = 500000;
    this.tracer.renderToCanvas = false;
    this.light = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    const traced = tsl.texture(this.light.texture);
    this.finish = new three.RenderPipeline(renderer, traced.add(bloom(traced, this.glow, 0.45, 1.5)));
    this.tracer.addEventListener('progress', (e) => {
      if (e.stage === 'rendering' && this.status.phase === 'tracing' && e.progress !== null) {
        this.setStatus('tracing', e.progress);
      }
    });
    this.tracer.addEventListener('complete', () => {
      if (this.status.phase !== 'tracing') return;
      this.present();
      this.setStatus('done', 1);
    });
  }

  private setStatus(phase: TracePhase, progress = 0): void {
    if (this.status.phase === phase && Math.abs(this.status.progress - progress) < 0.01) return;
    this.status = { phase, progress };
    this.onStatus(this.status);
  }

  dispose(): void {
    this.disposed = true;
    this.tracer?.dispose();
    this.finish?.dispose();
    this.light?.dispose();
    this.renderer?.dispose();
    for (const m of this.owned) m.dispose();
    this.canvas?.remove();
  }
}
