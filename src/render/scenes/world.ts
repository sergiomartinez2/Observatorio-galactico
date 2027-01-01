import * as THREE from 'three';
import type { Planet } from '../../types/simulation';
import type { Style } from '../models/materials';
import { createAtmosphere, createPlanetSkin, paintAhead } from '../planets/planetSkin';

const WORLD: Planet = {
  id: 'escena',
  name: '',
  orbitRadius: 1,
  orbitSpeed: 0,
  angle: 0,
  radius: 1,
  kind: 'rocoso',
  habitable: true,
  homeworld: true,
  moons: [],
  cfcLevel: 0,
  populationB: 1,
  color: '#ffffff',
};

/** Every scene shows the same home for the same civilization, so it is painted only once. */
export const HOME = { seed: 77, size: 1536 };

export const homeOwner = (style: Style, accent: number) => ({ doctrine: style, colorHex: accent, politicalState: 'Unificados' as const });

/** Gets the home of a civilization ready for when a scene needs it. */
export const prepareHome = (style: Style, accent: number): Promise<unknown> => paintAhead(WORLD, homeOwner(style, accent), HOME.seed, HOME.size);

export interface World {
  group: THREE.Group;
  clouds: THREE.Mesh | null;
  dispose(): void;
}

/** A planet with its ground, its clouds and its air, lit from where the sun is. */
export function createWorld(
  scene: THREE.Object3D,
  sun: THREE.Vector3,
  radius: number,
  style: Style,
  accent: number,
  options: { seed?: number; size?: number; kind?: Planet['kind']; home?: boolean } = {}
): World {
  const { seed = HOME.seed, size = HOME.size, kind = 'rocoso', home = true } = options;
  const skin = createPlanetSkin(
    { ...WORLD, radius, kind, homeworld: home, habitable: home },
    home ? homeOwner(style, accent) : null,
    seed,
    size
  );
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 64), skin.surface));
  let clouds: THREE.Mesh | null = null;
  if (skin.clouds) {
    clouds = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.012, 80, 56), skin.clouds);
    group.add(clouds);
  }
  group.add(createAtmosphere(radius, new THREE.Color(accent).lerp(new THREE.Color(0x7cc4ff), 0.5), sun.clone().multiplyScalar(50)));
  group.userData.ready = skin.ready;
  scene.add(group);
  return { group, clouds, dispose: () => skin.dispose() };
}
