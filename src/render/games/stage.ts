import * as THREE from 'three';
import type { Sparks, View } from '../../games/kit';
import type { Style } from '../models/materials';
import { createDeepSky } from '../deepSky';
import { seededRandom } from '../noise';
import { createNebulaCloudTexture } from '../proceduralTextures3D';
import { createStrikeEffect, type StrikeEffect } from '../strikes';
import type { Studio } from '../studio';
import { createRock, getRockMaterial } from '../vesselMeshBuilder3D';

/*
 * The set where the minigames are played. The rules speak in units of half a screen, with y downwards;
 * here they become places in front of a real camera, so what is under the pointer is always what the
 * rules think it is.
 */

export interface Look {
  /** The light of the person, whoever is in trouble and what is coming. */
  color: string;
  other: string;
  danger: string;
  style: Style;
  reduceMotion: boolean;
}

export interface GameView {
  update(dt: number): void;
  dispose?(): void;
}

const EYE = 30;
const FOV = 34;
const GLOWS = 700;
const SPARKS = 1500;

let gas: THREE.DataTexture | null = null;

export class Stage {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** World size of one unit of the rules, on the plane where they are played. */
  unit = 1;
  time = 0;
  shake = 0;
  /** Views that move the camera on their own say so. */
  free = false;
  /** What does not move. It was made for the window of the beginning and grows or shrinks with it. */
  readonly fixed = new THREE.Group();
  /** The sky: stars and gas. */
  readonly far = new THREE.Group();
  private firstUnit = 0;
  private glows: THREE.InstancedMesh;
  private glowCount = 0;
  private sparkData: Float32Array;
  private sparkPos: Float32Array;
  private sparkTint: Float32Array;
  private sparkPoints: THREE.Points;
  private sparkNext = 0;
  private booms: Array<{ effect: StrikeEffect; age: number; pace: number }> = [];
  private clean: Array<() => void> = [];
  private m = new THREE.Matrix4();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private colors = new Map<string, THREE.Color>();

  constructor(readonly studio: Studio, readonly view: () => View, readonly look: Look) {
    this.scene = studio.scene;
    this.camera = studio.camera;
    this.camera.fov = FOV;
    this.camera.near = 0.1;
    this.camera.updateProjectionMatrix();
    this.scene.add(this.fixed);
    this.scene.background = new THREE.Color(0x010207);
    this.far.add(createDeepSky(studio.renderer.getPixelRatio(), false));
    this.scene.add(this.far);

    this.glows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: `
          varying vec2 vAt; varying vec3 vTint;
          void main() {
            vAt = position.xy;
            vTint = vec3(1.0);
            #ifdef USE_INSTANCING_COLOR
              vTint = instanceColor;
            #endif
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          varying vec2 vAt; varying vec3 vTint;
          void main() {
            float d = length(vAt);
            float soft = pow(max(0.0, 1.0 - d), 2.6);
            float heart = pow(max(0.0, 1.0 - d * 2.6), 1.6);
            float peak = max(vTint.r, max(vTint.g, vTint.b));
            gl_FragColor = vec4(vTint * soft * 0.9 + mix(vTint, vec3(peak), 0.45) * heart * 1.5, 1.0);
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      GLOWS
    );
    this.glows.setColorAt(0, new THREE.Color(1, 1, 1));
    this.glows.frustumCulled = false;
    this.glows.renderOrder = 4;
    this.scene.add(this.glows);

    // position and speed (6), life left and whole (2), size (1)
    this.sparkData = new Float32Array(SPARKS * 9);
    this.sparkPos = new Float32Array(SPARKS * 3);
    this.sparkTint = new Float32Array(SPARKS * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tint', new THREE.BufferAttribute(this.sparkTint, 4).setUsage(THREE.DynamicDrawUsage));
    this.sparkPoints = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { px: { value: 900 } },
        vertexShader: `
          attribute vec4 tint; uniform float px; varying vec3 vTint;
          void main() {
            vTint = tint.rgb;
            vec4 eye = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * eye;
            gl_PointSize = tint.a * px / max(0.1, -eye.z);
          }`,
        fragmentShader: `
          varying vec3 vTint;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float a = pow(max(0.0, 1.0 - d), 1.7);
            gl_FragColor = vec4(vTint * a * 1.9, 1.0);
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.sparkPoints.frustumCulled = false;
    this.sparkPoints.renderOrder = 5;
    this.scene.add(this.sparkPoints);
    // Kept hidden from the beginning, so the first explosion does not stop the game to be prepared
    const spare = createStrikeEffect('impacto', 0xffffff, new THREE.Vector3(0, 0, 1), 7, 0.85);
    spare.group.visible = false;
    this.scene.add(spare.group);
    this.clean.push(() => spare.dispose());
    this.fit();
  }

  fit(): void {
    const v = this.view();
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * EYE;
    this.unit = (2 * half * v.s) / v.h;
    this.firstUnit ||= this.unit;
    this.fixed.scale.setScalar(this.grown);
  }

  /** How much the window has changed since the set was made. */
  get grown(): number {
    return this.unit / this.firstUnit;
  }

  color(hex: string): THREE.Color {
    let c = this.colors.get(hex);
    if (!c) this.colors.set(hex, (c = new THREE.Color(hex)));
    return c;
  }

  hex(text: string): number {
    return this.color(text).getHex();
  }

  /** From the rules to the world. */
  at(x: number, y: number, z = 0, into = new THREE.Vector3()): THREE.Vector3 {
    return into.set(x * this.unit, -y * this.unit, z * this.unit);
  }

  onDispose(fn: () => void): void {
    this.clean.push(fn);
  }

  /** A light in the air, for this frame only. Sizes in units. */
  glow(x: number, y: number, r: number, color: string, alpha = 1, z = 0): void {
    this.glowAt(this.at(x, y, z, this.p), r * this.unit, this.color(color), alpha);
  }

  glowAt(place: THREE.Vector3, r: number, color: THREE.Color, alpha = 1): void {
    if (this.glowCount >= GLOWS || alpha <= 0.004) return;
    this.m.compose(place, this.camera.quaternion, this.s.setScalar(r));
    this.glows.setMatrixAt(this.glowCount, this.m);
    this.glows.setColorAt(this.glowCount++, this.c.copy(color).multiplyScalar(alpha));
  }

  /** One speck that flies on its own, in world units. */
  speck(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: THREE.Color, power = 1): void {
    const i = this.sparkNext;
    this.sparkNext = (i + 1) % SPARKS;
    this.sparkData.set([x, y, z, vx, vy, vz, life, life, size], i * 9);
    this.sparkTint.set([color.r * power, color.g * power, color.b * power, size], i * 4);
  }

  /** What the rules have asked to burst. */
  take(sparks: Sparks, z = 0): void {
    for (const b of sparks.queue) this.burst(this.at(b.x, b.y, z), b.color, b.count, b.force);
    sparks.queue.length = 0;
  }

  burst(place: THREE.Vector3, color: string, count: number, force: number): void {
    const c = this.color(color);
    const u = this.unit;
    const hot = this.color('#FFF1D6');
    for (let i = 0; i < count * 2; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 2 - 1;
      const flat = Math.sqrt(1 - up * up);
      const v = force * u * (0.12 + Math.random() ** 2 * 1.1);
      this.speck(place.x, place.y, place.z, Math.cos(a) * flat * v, Math.sin(a) * flat * v, up * v * 0.7, 0.35 + Math.random() * 0.8, u * (0.008 + Math.random() ** 3 * 0.03), i % 4 === 0 ? hot : c, 0.6 + Math.random());
    }
  }

  /** A ball of fire. `size` in units. */
  boom(place: THREE.Vector3, size: number, kind: 'impacto' | 'milagro' | 'amenaza' | 'asteroide' = 'impacto', pace = 2.1): void {
    if (this.booms.length > 14) return;
    const effect = createStrikeEffect(kind, 0xffffff, new THREE.Vector3(0, 0.2, 1), 7 * THREE.MathUtils.clamp(this.view().h / 620, 0.3, 1), 0.85);
    effect.group.position.copy(place);
    effect.group.scale.setScalar(size * this.unit);
    for (const extra of effect.group.children.slice(1)) extra.visible = false;
    this.scene.add(effect.group);
    this.booms.push({ effect, age: 0, pace });
  }

  /** Clouds of gas far behind, in the colours of the story. */
  nebula(strength = 1): void {
    gas ??= createNebulaCloudTexture();
    const rng = seededRandom(this.look.other.length * 31 + this.look.danger.charCodeAt(1));
    const tints = [this.look.other, this.look.danger, '#3D5BFF', '#7A3DFF', this.look.other, '#1F8FFF'];
    tints.forEach((tint, i) => {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          map: gas,
          color: this.color(tint).clone().multiplyScalar(0.055 * strength),
          fog: false,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      const side = i % 2 ? 1 : -1;
      mesh.position.set(side * (70 + rng() * 190), (rng() - 0.5) * 230, -560 - rng() * 100);
      mesh.scale.setScalar(380 + rng() * 330);
      mesh.rotation.z = rng() * 6;
      mesh.renderOrder = -2;
      this.far.add(mesh);
    });
  }

  /** Real rocks, as many as needed and all different. Sizes are their radius in the world. */
  rocks(count: number, detail = 6, parent: THREE.Object3D = this.scene): { set(i: number, place: THREE.Vector3, radius: number, seed: number, turn: number): void; hide(i: number): void; done(): void } {
    const kinds = 4;
    const meshes = Array.from({ length: kinds }, (_, k) => {
      const mesh = new THREE.InstancedMesh(createRock(`juego-${k}`, 1, detail), getRockMaterial(), count);
      mesh.frustumCulled = false;
      parent.add(mesh);
      return mesh;
    });
    const nowhere = new THREE.Matrix4().makeScale(0, 0, 0);
    const turnTo = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const size = new THREE.Vector3();
    const m = new THREE.Matrix4();
    for (const mesh of meshes) for (let i = 0; i < count; i++) mesh.setMatrixAt(i, nowhere);
    return {
      set(i, place, radius, seed, turn) {
        const kind = Math.floor(seed * 7) % kinds;
        euler.set(seed * 3 + turn, seed * 5 + turn * 0.7, seed);
        m.compose(place, turnTo.setFromEuler(euler), size.setScalar(radius));
        meshes.forEach((mesh, k) => mesh.setMatrixAt(i, k === kind ? m : nowhere));
      },
      hide(i) {
        for (const mesh of meshes) mesh.setMatrixAt(i, nowhere);
      },
      done() {
        for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
      },
    };
  }

  begin(dt: number): void {
    this.time += dt;
    this.fit();
    this.shake = Math.max(0, this.shake - dt * 1.9);
    this.glowCount = 0;
    if (!this.free) {
      const j = this.look.reduceMotion ? 0 : this.shake * this.shake * 0.35;
      this.camera.position.set(Math.sin(this.time * 61) * j, Math.sin(this.time * 73) * j, EYE);
      this.camera.rotation.set(0, 0, 0);
    }
  }

  end(dt: number): void {
    this.glows.count = this.glowCount;
    this.glows.instanceMatrix.needsUpdate = true;
    if (this.glows.instanceColor) this.glows.instanceColor.needsUpdate = true;

    const d = this.sparkData;
    const drag = Math.max(0, 1 - dt * 1.7);
    for (let i = 0; i < SPARKS; i++) {
      const o = i * 9;
      if (d[o + 6] <= 0) {
        if (this.sparkTint[i * 4 + 3] !== 0) this.sparkTint[i * 4 + 3] = 0;
        continue;
      }
      d[o + 6] -= dt;
      for (let k = 0; k < 3; k++) {
        d[o + k] += d[o + 3 + k] * dt;
        d[o + 3 + k] *= drag;
        this.sparkPos[i * 3 + k] = d[o + k];
      }
      const k = Math.max(0, d[o + 6] / d[o + 7]);
      this.sparkTint[i * 4 + 3] = d[o + 8] * Math.sqrt(k);
    }
    const g = this.sparkPoints.geometry;
    g.getAttribute('position').needsUpdate = true;
    g.getAttribute('tint').needsUpdate = true;
    const size = this.studio.renderer.getDrawingBufferSize(new THREE.Vector2());
    (this.sparkPoints.material as THREE.ShaderMaterial).uniforms.px.value = size.y / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));

    for (let i = this.booms.length - 1; i >= 0; i--) {
      const b = this.booms[i];
      b.age += dt * b.pace;
      if (b.effect.update(b.age)) continue;
      b.effect.dispose();
      this.booms.splice(i, 1);
    }
  }

  dispose(): void {
    for (const b of this.booms) b.effect.dispose();
    for (const fn of this.clean) fn();
  }
}
