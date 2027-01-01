import * as THREE from 'three';
import { seededRandom } from './noise';
import type { Studio } from './studio';

const HUES = [0xaac4ff, 0xffffff, 0xfff0dc, 0xffd2a1, 0xffb98a, 0xcfdcff].map((h) => new THREE.Color(h));

/**
 * Stars as sharp as the screen allows, most of them faint and denser along a band. `around` covers
 * the whole sky; otherwise they are only in front, for cameras that do not turn.
 */
export function createDeepSky(pixelRatio: number, around: boolean): THREE.Points {
  const rng = seededRandom(1234);
  const n = around ? 15000 : 5200;
  const at = new Float32Array(n * 3);
  const tint = new Float32Array(n * 4);
  const dir = new THREE.Vector3();
  const tilt = new THREE.Euler(0.5, 0, 0.35);
  for (let i = 0; i < n; i++) {
    const band = rng() < 0.45;
    if (around) {
      const up = band ? (rng() + rng() + rng() - 1.5) * 0.36 : rng() * 2 - 1;
      const a = rng() * Math.PI * 2;
      const flat = Math.sqrt(Math.max(0, 1 - up * up));
      dir.set(Math.cos(a) * flat, up, Math.sin(a) * flat).applyEuler(tilt).multiplyScalar(690);
    } else {
      const x = (rng() - 0.5) * 1500;
      dir.set(x, band ? x * 0.32 + (rng() + rng() + rng() - 1.5) * 190 : (rng() - 0.5) * 900, -690);
    }
    dir.toArray(at, i * 3);
    const c = HUES[Math.floor(rng() * HUES.length)];
    const force = 0.16 + rng() ** 7 * 2.6;
    tint.set([c.r * force, c.g * force, c.b * force, 1.25 + rng() ** 9 * 1.9], i * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 4));
  const points = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms: { dpr: { value: pixelRatio } },
      vertexShader: `attribute vec4 tint; uniform float dpr; varying vec3 vTint;
        void main() { vTint = tint.rgb; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = tint.a * dpr + 0.6; }`,
      fragmentShader: `varying vec3 vTint;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vTint * (1.0 - smoothstep(0.35, 1.0, d)), 1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  points.frustumCulled = false;
  points.renderOrder = -3;
  return points;
}

/** For the scenes in open space: the painted sky stays as distant gas and the stars go on top, sharp. */
export function sharpenSky(studio: Studio): void {
  if (!(studio.scene.background instanceof THREE.Texture)) return;
  studio.scene.backgroundBlurriness = 0.07;
  studio.scene.backgroundIntensity = 0.75;
  studio.scene.add(createDeepSky(studio.renderer.getPixelRatio(), true));
}
