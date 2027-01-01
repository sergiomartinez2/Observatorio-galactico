import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { getStarfield, getStudioEnvironment } from './spaceEnvironment';
import { RayTracer, type TraceStatus } from './rayTracing';

/*
 * Shared set for every close-up: high dynamic range light, soft shadows, glow on what is really
 * bright and, where the view is a still life, ray tracing.
 */

export interface StudioOptions {
  accent: number;
  fov?: number;
  exposure?: number;
  background?: 'stars' | THREE.Color;
  bloom?: number;
  /** Half size of the area that casts shadows, in scene units. */
  shadowArea?: number;
  /** Lets people turn the model around. */
  orbit?: { min: number; max: number; autoRotate?: number; target?: THREE.Vector3 };
  /** For computers without a graphics card: no shadows, glow or fine edges. */
  simple?: boolean;
  /** Enables ray tracing and reports what it is doing. */
  onTrace?: (status: TraceStatus) => void;
}

export interface Studio {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  sun: THREE.DirectionalLight;
  controls: OrbitControls | null;
  tracer: RayTracer | null;
  /** Called before every drawing with the seconds since the last one and since the start. */
  onFrame: (dt: number, elapsed: number) => void;
  render(): void;
  /** What is on screen right now, as a picture. */
  capture(): HTMLCanvasElement;
  start(): void;
  /**
   * Gets everything ready out of sight and only then starts, so nothing is seen half made. `first`
   * places things as they will be at the beginning. Calls `onReady` when it begins to be seen.
   */
  startWhenReady(first: () => void, onReady?: () => void): void;
  dispose(): void;
}

/** Every solid part throws and receives shadows; glows and glass do not. */
export function enableShadows(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshPhysicalMaterial;
    const solid = m.isMeshStandardMaterial && !m.transparent && !(m.transmission > 0);
    mesh.castShadow = solid;
    mesh.receiveShadow = solid;
  });
}

export function createStudio(host: HTMLElement, options: StudioOptions): Studio {
  const size = () => ({ w: Math.max(120, host.clientWidth), h: Math.max(60, host.clientHeight) });
  let { w, h } = size();

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = options.exposure ?? 1;
  renderer.shadowMap.enabled = !options.simple;
  const pixelRatio = options.simple ? 1 : Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h);
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.environment = getStudioEnvironment(options.accent);
  scene.background = options.background instanceof THREE.Color ? options.background : getStarfield();

  const camera = new THREE.PerspectiveCamera(options.fov ?? 38, w / h, 0.05, 1200);

  const area = options.shadowArea ?? 24;
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.5);
  sun.position.set(0.65, 0.6, 0.5).normalize().multiplyScalar(area * 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -area;
  sun.shadow.camera.right = sun.shadow.camera.top = area;
  sun.shadow.camera.near = area * 0.5;
  sun.shadow.camera.far = area * 6;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = area * 0.0012;
  scene.add(sun, sun.target);

  // Half float keeps values above white, so the glow comes only from what is truly bright
  const target = new THREE.WebGLRenderTarget(w * pixelRatio, h * pixelRatio, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), options.bloom ?? 0.3, 0.45, 1.5);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let controls: OrbitControls | null = null;
  if (options.orbit) {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = options.orbit.min;
    controls.maxDistance = options.orbit.max;
    controls.zoomSpeed = 1.4;
    if (options.orbit.target) controls.target.copy(options.orbit.target);
    if (options.orbit.autoRotate) {
      controls.autoRotate = true;
      controls.autoRotateSpeed = options.orbit.autoRotate;
    }
  }

  const tracer = options.onTrace
    ? new RayTracer(host, scene, camera, () => renderer.toneMappingExposure, options.bloom ?? 0.3, options.onTrace)
    : null;
  let touching = false;
  controls?.addEventListener('start', () => {
    touching = true;
    tracer?.interrupt();
  });
  controls?.addEventListener('end', () => {
    touching = false;
    tracer?.interrupt();
  });

  const observer = new ResizeObserver(() => {
    ({ w, h } = size());
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    tracer?.interrupt();
  });
  observer.observe(host);

  let raf = 0;
  let last = performance.now();
  let elapsed = 0;
  let gone = false;

  /** Everything the graphics card needs, including what is still hidden and will come later. */
  const warmUp = async (first: () => void) => {
    const jobs: Array<Promise<unknown>> = [];
    scene.traverse((o) => o.userData.ready && jobs.push(o.userData.ready as Promise<unknown>));
    const atMost = (ms: number) => new Promise((done) => setTimeout(done, ms));
    await Promise.race([Promise.allSettled(jobs), atMost(8000)]);
    if (gone) return;
    first();
    // The effects are made for where they are going to be drawn, which is not the window itself
    if (!options.simple) renderer.setRenderTarget(composer.readBuffer);
    const compiled = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await Promise.race([compiled.catch(() => undefined), atMost(5000)]);
    if (gone) return;
    const hidden: THREE.Object3D[] = [];
    const culled: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (!o.visible) hidden.push(o);
      if (o.frustumCulled) culled.push(o);
      o.visible = true;
      o.frustumCulled = false;
    });
    studio.render();
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
  };

  const studio: Studio = {
    scene,
    camera,
    renderer,
    sun,
    controls,
    tracer,
    onFrame: () => {},
    render() {
      if (options.simple) renderer.render(scene, camera);
      else composer.render();
    },
    capture() {
      if (tracer?.covering) return tracer.capture();
      studio.render();
      const photo = document.createElement('canvas');
      photo.width = renderer.domElement.width;
      photo.height = renderer.domElement.height;
      photo.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
      return photo;
    },
    start() {
      last = performance.now();
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
        last = now;
        if (touching) tracer?.interrupt();
        if (!tracer?.holding) {
          elapsed += dt;
          studio.onFrame(dt, elapsed);
          controls?.update();
        }
        if (!tracer?.covering) studio.render();
        tracer?.frame(now);
      };
      raf = requestAnimationFrame(loop);
    },
    startWhenReady(first, onReady) {
      const canvas = renderer.domElement;
      canvas.style.opacity = '0';
      void warmUp(first).then(() => {
        if (gone) return;
        canvas.style.transition = 'opacity 350ms ease-out';
        canvas.style.opacity = '1';
        studio.start();
        onReady?.();
      });
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      controls?.dispose();
      tracer?.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose?.();
        const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
        for (const m of mats) m.dispose();
      });
      sun.shadow.map?.dispose();
      bloom.dispose();
      composer.dispose();
      target.dispose();
      renderer.dispose();
      // Browsers allow few 3D views at once; without this the closed ones would still count
      renderer.getContext().getExtension('WEBGL_lose_context')?.loseContext();
      renderer.domElement.remove();
    },
  };
  return studio;
}
