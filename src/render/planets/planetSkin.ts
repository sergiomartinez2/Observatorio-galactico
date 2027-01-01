import * as THREE from 'three';
import type { Civilization, Planet } from '../../types/simulation';
import { isUnited } from '../../sim/history';
import { paintPlanet, type PlanetMaps, type PlanetSpec } from './paintPlanet';

/** Skins already painted, so coming back to a system does not paint it again. */
const painted = new Map<string, Promise<PlanetMaps>>();
const MAX_PAINTED = 32;

let worker: Worker | null = null;
let workerBroken = false;
let nextId = 0;
const waiting = new Map<number, { spec: PlanetSpec; done: (maps: PlanetMaps) => void }>();

function getWorker(): Worker | null {
  if (worker || workerBroken) return worker;
  try {
    worker = new Worker(new URL('./planetWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; maps: PlanetMaps }>) => {
      waiting.get(e.data.id)?.done(e.data.maps);
      waiting.delete(e.data.id);
    };
    worker.onerror = () => {
      // Without background help the page paints them itself: slower, but nothing is missing
      workerBroken = true;
      worker = null;
      for (const { spec, done } of waiting.values()) done(paintPlanet(spec));
      waiting.clear();
    };
  } catch {
    workerBroken = true;
  }
  return worker;
}

function requestMaps(spec: PlanetSpec): Promise<PlanetMaps> {
  const key = JSON.stringify(spec);
  let job = painted.get(key);
  if (!job) {
    job = new Promise((done) => {
      const w = getWorker();
      if (!w) {
        done(paintPlanet(spec));
        return;
      }
      const id = nextId++;
      waiting.set(id, { spec, done });
      w.postMessage({ id, spec });
    });
    painted.set(key, job);
    if (painted.size > MAX_PAINTED) painted.delete(painted.keys().next().value!);
  } else {
    // The ones in use are the last to be forgotten
    painted.delete(key);
    painted.set(key, job);
  }
  return job;
}

function toTexture(data: Uint8Array, maps: PlanetMaps, color: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, maps.width, maps.height, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Colour shown for the instant before the skin is ready. */
const PLAIN: Record<Planet['kind'], number> = {
  rocoso: 0x77736e,
  oceánico: 0x1d5f74,
  desértico: 0xa9764a,
  gigante_gaseoso: 0xc4a47c,
  helado: 0xb2cbdb,
};

export interface PlanetSkin {
  surface: THREE.MeshStandardMaterial;
  clouds: THREE.MeshStandardMaterial | null;
  /** Resolves when the painted skin is on. */
  ready: Promise<void>;
  dispose(): void;
}

/** A crater glows for this long. */
const SCAR_GLOW_YEARS = 150;

/** Craters of a planet as they look in the given year. */
function scarsAt(planet: Planet, year: number) {
  return (planet.scars ?? []).map((s) => ({ seed: s.seed, size: s.size, fresh: year - s.year < SCAR_GLOW_YEARS }));
}

/** Changes whenever the craters of a system need painting again. */
export function scarsKey(planets: Planet[], year: number): string {
  return planets.map((p) => scarsAt(p, year).map((s) => `${s.seed}${s.fresh ? '!' : ''}`).join(',')).join('|');
}

type Owner = Pick<Civilization, 'doctrine' | 'colorHex' | 'politicalState'> | null;

function specOf(planet: Planet, owner: Owner, seed: number, width: number, year: number): PlanetSpec {
  return {
    kind: planet.kind,
    home: planet.homeworld,
    habitable: planet.habitable,
    doctrine: planet.homeworld ? owner?.doctrine ?? null : null,
    unified: planet.homeworld && owner ? isUnited(owner.politicalState) : false,
    accent: planet.homeworld ? owner?.colorHex ?? 0x00e5ff : 0,
    seed,
    scars: scarsAt(planet, year),
    width,
  };
}

/** Paints a planet ahead of time, in the background, so it is there when it has to be seen. */
export function paintAhead(planet: Planet, owner: Owner, seed: number, width: number): Promise<unknown> {
  return requestMaps(specOf(planet, owner, seed, width, 0));
}

export function createPlanetSkin(planet: Planet, owner: Owner, seed: number, width: number, year = 0): PlanetSkin {
  const spec = specOf(planet, owner, seed, width, year);
  const { scars = [] } = spec;
  const living = planet.homeworld || planet.habitable || planet.kind === 'oceánico';
  const surface = new THREE.MeshStandardMaterial({
    color: PLAIN[planet.kind],
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.16,
  });
  const clouds = living
    ? new THREE.MeshStandardMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        roughness: 1,
        envMapIntensity: 0.16,
      })
    : null;
  const textures: THREE.Texture[] = [];
  let disposed = false;

  const ready = requestMaps(spec).then((maps) => {
    if (disposed) return;
    const add = (data: Uint8Array, color: boolean) => {
      const t = toTexture(data, maps, color);
      textures.push(t);
      return t;
    };
    surface.color.set(0xffffff);
    surface.map = add(maps.color, true);
    surface.normalMap = add(maps.normal, false);
    surface.roughnessMap = add(maps.rough, false);
    if (maps.lights) {
      surface.emissive.set(0xffffff);
      surface.emissiveMap = add(maps.lights, true);
      surface.emissiveIntensity = planet.homeworld || scars.length > 0 ? 1.7 : 0.7;
    }
    surface.needsUpdate = true;
    if (clouds && maps.clouds) {
      clouds.map = add(maps.clouds, true);
      clouds.opacity = 1;
      clouds.needsUpdate = true;
    }
  });

  return {
    surface,
    clouds,
    ready,
    dispose() {
      disposed = true;
      for (const t of textures) t.dispose();
      surface.dispose();
      clouds?.dispose();
    },
  };
}

// ---------------------------------------------------------------- Atmosphere and rings

const passWorld = `
  varying vec3 vWorld;
  varying vec3 vCentre;
  varying float vScale;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vCentre = modelMatrix[3].xyz;
    vScale = length(modelMatrix[0].xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/**
 * Air around a planet. For every line of sight it works out how much air it crosses, and it is only
 * lit on the side that faces the star. `starPosition` is shared and in world coordinates.
 */
export function createAtmosphere(radius: number, color: THREE.ColorRepresentation, starPosition: THREE.Vector3): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.16, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: { glow: { value: new THREE.Color(color) }, star: { value: starPosition }, ground: { value: radius } },
      vertexShader: passWorld,
      fragmentShader: `
        uniform vec3 glow;
        uniform vec3 star;
        uniform float ground;
        varying vec3 vWorld;
        varying vec3 vCentre;
        varying float vScale;
        void main() {
          float R = ground * vScale;
          vec3 ray = normalize(vWorld - cameraPosition);
          vec3 toCentre = vCentre - cameraPosition;
          float along = dot(toCentre, ray);
          vec3 closest = cameraPosition + ray * along - vCentre;
          float miss = length(closest);
          float air;
          vec3 where;
          if (miss > R) {
            float height = (miss - R) / (R * 0.16);
            air = exp(-height * 4.2) * (1.0 - smoothstep(0.7, 1.0, height));
            where = closest / max(miss, 0.0001);
          } else {
            float depth = sqrt(max(0.0, R * R - miss * miss));
            where = normalize(closest - ray * depth);
            air = pow(clamp(1.0 - depth / R, 0.0, 1.0), 2.4) * 0.95;
          }
          vec3 toStar = normalize(star - vCentre);
          float day = dot(where, toStar);
          float lit = smoothstep(-0.28, 0.45, day);
          // The air turns warm where the sun is setting
          vec3 dusk = mix(vec3(1.0, 0.46, 0.2), glow, smoothstep(-0.12, 0.34, day));
          gl_FragColor = vec4(dusk * air * lit * 1.5, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    })
  );
}

/** Ice and dust rings, with the shadow the planet throws on them. */
export function createPlanetRings(radius: number, seed: number, starPosition: THREE.Vector3): THREE.Mesh {
  const inner = radius * 1.36;
  const outer = radius * 2.35;
  return new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 128, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: {
        star: { value: starPosition },
        ground: { value: radius },
        span: { value: new THREE.Vector2(inner, outer) },
        seed: { value: (seed % 997) * 0.13 },
      },
      vertexShader: passWorld,
      fragmentShader: `
        uniform vec3 star;
        uniform float ground;
        uniform vec2 span;
        uniform float seed;
        varying vec3 vWorld;
        varying vec3 vCentre;
        varying float vScale;
        float hash(float n) { return fract(sin(n * 91.345 + seed) * 47453.5453); }
        float line(float x) { float i = floor(x); float f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
        void main() {
          vec3 p = (vWorld - vCentre) / vScale;
          float r = (length(p) - span.x) / (span.y - span.x);
          float bands = line(r * 9.0) * 0.5 + line(r * 34.0) * 0.32 + line(r * 130.0) * 0.18;
          float gap = smoothstep(0.012, 0.03, abs(r - 0.62)) * smoothstep(0.004, 0.012, abs(r - 0.84));
          float edge = smoothstep(0.0, 0.06, r) * (1.0 - smoothstep(0.93, 1.0, r));
          float density = edge * gap * (0.22 + bands * 0.85);
          vec3 toStar = normalize(star - vCentre);
          float along = dot(p, toStar);
          float away = length(p - toStar * along);
          float shadow = along < 0.0 ? smoothstep(ground * 0.94, ground * 1.05, away) : 1.0;
          vec3 tint = mix(vec3(0.62, 0.5, 0.38), vec3(0.96, 0.9, 0.8), bands);
          gl_FragColor = vec4(tint * (0.03 + 0.97 * shadow), clamp(density, 0.0, 0.92));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
}
