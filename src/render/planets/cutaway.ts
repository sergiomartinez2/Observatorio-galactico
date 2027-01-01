import * as THREE from 'three';
import { getRockTextures } from '../models/materials';
import type { PlanetSkin } from './planetSkin';

/** Planet with a quarter taken out, so its layers can be seen. */

export interface CutawayLayer {
  color: string;
  radius: number;
  /** How much it glows on its own, 0 for cold rock. */
  heat: number;
}

export interface Cutaway {
  group: THREE.Group;
  /** Pulls the layers apart, from 0 to 1. */
  explode(amount: number): void;
  update(time: number): void;
}

/** The rock picture is dark, so its glow has to be raised to look molten. */
const GLOW = 4;

/** Half disc between two radii, standing on the XY plane, with the picture laid flat on it. */
function sliceFace(inner: number, outer: number): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(Math.max(0.001, inner), outer, 72, 10, -Math.PI / 2, Math.PI);
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.55, p.getY(i) * 0.55);
  return g;
}

export function createCutaway(layers: CutawayLayer[], skin: PlanetSkin): Cutaway {
  const group = new THREE.Group();
  const rock = getRockTextures();
  const shells: THREE.Group[] = [];
  const hot: Array<{ material: THREE.MeshStandardMaterial; power: number }> = [];
  // The quarter that looks at the viewer is the one missing
  const start = Math.PI * 0.5;
  const sweep = Math.PI * 1.5;
  let clouds: THREE.Mesh | null = null;

  layers.forEach((layer, i) => {
    const shell = new THREE.Group();
    const color = new THREE.Color(layer.color);
    const material = new THREE.MeshStandardMaterial({
      color: color.clone().lerp(new THREE.Color(0x000000), layer.heat > 0 ? 0.55 : 0.05),
      map: rock.map,
      normalMap: rock.normalMap,
      roughnessMap: rock.roughnessMap,
      roughness: 0.9,
      emissive: layer.heat > 0 ? color : 0x000000,
      emissiveMap: layer.heat > 0 ? rock.map : null,
      emissiveIntensity: layer.heat * GLOW,
      side: THREE.DoubleSide,
    });
    if (layer.heat > 0) hot.push({ material, power: layer.heat });

    if (i === 0) {
      shell.add(new THREE.Mesh(new THREE.SphereGeometry(layer.radius, 64, 48), material));
    } else {
      const crust = i === layers.length - 1;
      const outside = new THREE.SphereGeometry(layer.radius, 120, 80, start, sweep);
      shell.add(new THREE.Mesh(outside, crust ? skin.surface : material));
      const inner = layers[i - 1].radius;
      // Inside of the shell, seen when the layers are pulled apart
      shell.add(new THREE.Mesh(new THREE.SphereGeometry(inner * 1.004, 72, 48, start, sweep), material));
      // Two faces close the shell at both sides of the gap
      const faceA = new THREE.Mesh(sliceFace(inner, layer.radius), material);
      faceA.rotation.y = -Math.PI / 2;
      const faceB = new THREE.Mesh(sliceFace(inner, layer.radius), material);
      faceB.rotation.y = Math.PI;
      shell.add(faceA, faceB);
      if (crust && skin.clouds) {
        clouds = new THREE.Mesh(new THREE.SphereGeometry(layer.radius * 1.02, 96, 64, start, sweep), skin.clouds);
        shell.add(clouds);
      }
    }
    group.add(shell);
    shells.push(shell);
  });

  return {
    group,
    explode(amount) {
      shells.forEach((shell, i) => {
        const offset = i * amount * 0.42;
        shell.position.set(offset * 0.52, offset * 0.2, -offset * 0.52);
      });
    },
    update(time) {
      for (const { material, power } of hot) material.emissiveIntensity = power * GLOW * (0.92 + Math.sin(time * 1.6 + power) * 0.1);
    },
  };
}
