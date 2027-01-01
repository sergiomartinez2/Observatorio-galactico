import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createInstanceBatch, createVertexBatch, withInstanceAlpha, type InstanceBatch } from './batches';
import {
  BACKGROUND_STAR_COUNT,
  GALAXIES,
  HARVESTER_NAMES,
  LY_PER_UNIT,
  SPECTRAL_TABLE,
  STATION_NAMES,
  TELESCOPE_NAMES,
} from '../sim/constants';
import { localize } from '../sim/identity';
import { computeAngularSpeed, createRng } from '../sim/galaxyGenerator';
import { isUnited } from '../sim/history';
import {
  createAccretionDiskTexture,
  createNebulaCloudTexture,
  createSpiralDustTexture,
  createStarDiffractionTexture,
  createStarGlowTexture,
} from './proceduralTextures3D';
import {
  buildDetailedVesselRig,
  type DetailedVesselRig,
  flameClock,
} from './vesselMeshBuilder3D';
import { getStudioEnvironment } from './spaceEnvironment';
import {
  cosmicClock,
  createBeam,
  createBlackHole,
  createMagneticField,
  createStarSurface,
} from './cosmicModels';
import { createAtmosphere, createPlanetRings, createPlanetSkin, scarsKey, type PlanetSkin } from './planets/planetSkin';
import { createStrikeEffect, type StrikeEffect } from './strikes';
import { createThreatBody, threatPosition, type ThreatBody } from './threat';
import { THREATS } from '../sim/guardianCards';
import { buildOrbitalAsset, createDysonGeometry } from './models/orbital';
import { getSolarCells } from './models/materials';
import type {
  CivId,
  Civilization,
  ObserverTool,
  Planet,
  SelectedObject,
  SimulationSnapshot,
  StarSystem,
  Vec2,
  Vessel,
} from '../types/simulation';

export type TrackedCameraTarget =
  | { kind: 'planet'; systemId: string; planetId: string }
  | { kind: 'vessel'; vesselId: string };

export interface RendererCallbacks {
  onSelect?: (obj: SelectedObject | null) => void;
  onToolClick?: (tool: ObserverTool, star: StarSystem | null, worldPos: Vec2) => void;
  onCursorMove?: (worldPos: Vec2, zoom: number, hoveredStar: StarSystem | null) => void;
  onTrackingChange?: (target: TrackedCameraTarget | null) => void;
  onFpsUpdate?: (fps: number) => void;
}

export type CameraPreset3D = 'top' | 'iso' | 'edge';

/** What the map remembers of each star; its shapes live in the shared batches. */
interface StarNode3D {
  position: THREE.Vector3;
  yHeight: number;
  color: THREE.Color;
  baseRadius: number;
  spikes: boolean;
  haloScale: number;
  dysonTurn: THREE.Euler;
  relicTurn: THREE.Euler;
}

interface PulsarNode3D {
  group: THREE.Group;
  beamGroup: THREE.Group;
  field: THREE.Object3D;
  maskSphere: THREE.Mesh;
  maskRing: THREE.LineLoop;
  yHeight: number;
}

interface BlackHoleNode3D {
  group: THREE.Group;
  disk: THREE.Mesh;
  yHeight: number;
}

interface NebulaNode3D {
  group: THREE.Group;
  yHeight: number;
}

interface VesselNode3D {
  worldPos: THREE.Vector3;
  /** Full 3D model, only while the ship is close enough to be seen in detail. */
  rig: DetailedVesselRig | null;
}

/** Beyond this distance a ship is under ~10 px long, so a dot looks the same. */
const VESSEL_DETAIL_DIST = 3200;
const MAX_DETAILED_VESSELS = 30;
/** Models built per frame, so zooming into a crowd does not cause a hitch. */
const MAX_RIGS_PER_FRAME = 4;

interface SignalNode3D {
  group: THREE.Group;
  sphere?: THREE.Mesh;
  ring?: THREE.LineLoop;
  ray?: THREE.Line;
  cone?: THREE.Mesh;
  kind: string;
}

interface OrbitalAsset3D {
  id: string;
  systemId: string;
  name: string;
  assetKind: 'station' | 'telescope' | 'harvester' | 'satellite';
  mission: string;
  civId: CivId;
  orbitLabel: string;
  mesh: THREE.Group;
  worldPos: THREE.Vector3;
}

interface ActivePlanetMesh {
  id: string;
  systemId: string;
  mesh: THREE.Mesh;
  group: THREE.Group;
  clouds?: THREE.Mesh;
  atmosphere?: THREE.Mesh;
  moons: THREE.Mesh[];
  name: string;
  worldPos: THREE.Vector3;
}

// Reusable scratch objects (zero per-frame GC)
const _v3 = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _v3c = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _planeY0 = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const _sphere = new THREE.Sphere();
const WHITE = new THREE.Color(0xffffff);
const HOME_STEM_COLOR = new THREE.Color(0x38bdf8);
const STEM_COLOR = new THREE.Color(0x2a3952);

const VESSEL_NEUTRAL_COLOR = new THREE.Color(0x94a3b8);
const VESSEL_ATTACK_COLOR = new THREE.Color(0xfb7185);

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function getDiskHeight(id: string, r: number, scale = 1, yOffset = 0): number {
  const n = hashString(id) * 2 - 1; // -1..1
  const bulgeFactor = Math.exp(-r / 950) * 320 + 150;
  return yOffset + n * bulgeFactor * scale;
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function shipSize(v: Vessel, from: StarSystem | undefined, to: StarSystem | undefined): number {
  let nearest = Infinity;
  for (const s of [from, to]) if (s) nearest = Math.min(nearest, Math.hypot(s.x - v.x, s.y - v.y));
  return THREE.MathUtils.clamp((nearest - 25) / 150, 0.07, 1);
}

function getVesselDisplayName(v: Vessel, civShort?: string): string {
  if (v.name) return v.name;
  if (v.kind === 'rkv') return `RKV ${civShort ?? ''}`.trim();
  if (v.kind === 'asteroid') return 'Asteroide';
  if (v.kind === 'colony') return `Colonia ${civShort ?? ''}`.trim();
  return `Sonda ${civShort ?? ''}`.trim();
}

export class GalaxyRenderer3D {
  private container: HTMLElement;
  private labelCanvas: HTMLCanvasElement;
  private labelCtx: CanvasRenderingContext2D;
  private isSoftwareGl = detectSoftwareWebGL();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  // Groups
  private bgBandGroups: Array<{ points: THREE.Points; angularSpeed: number }> = [];
  private gridGroup = new THREE.Group();
  private nebulaGroup = new THREE.Group();
  private territoryGroup = new THREE.Group();
  private starGroup = new THREE.Group();
  private pulsarGroup = new THREE.Group();
  private blackHoleGroup = new THREE.Group();
  private wormholeGroup = new THREE.Group();
  private signalGroup = new THREE.Group();
  private vesselGroup = new THREE.Group();
  private systemDetailGroup = new THREE.Group();
  private selectionGroup = new THREE.Group();
  private galacticDustGroup = new THREE.Group();
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  // Shared procedural textures & geometries
  private starGlowTex: THREE.CanvasTexture;
  private starSpikeTex: THREE.CanvasTexture;
  private spiralDustTex: THREE.Texture;
  private nebulaTex: THREE.Texture;
  private accretionTex: THREE.CanvasTexture;
  private starGeo = new THREE.SphereGeometry(1, 14, 14);
  private unitCircleGeo: THREE.BufferGeometry;
  private signalWireGeo = new THREE.SphereGeometry(1, 14, 10);
  private signalRayGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 1),
  ]);
  private signalConeGeo: THREE.BufferGeometry;
  private starById = new Map<string, StarSystem>();
  private selectionRing: THREE.Mesh;
  private hoverRing: THREE.Mesh;

  // Object pools keyed by id
  private starNodes = new Map<string, StarNode3D>();
  // Every star shares a handful of draw calls: bodies, halos, stems, territory rings, relics and Dyson hoops
  private starBodies!: InstanceBatch;
  private starHalos!: InstanceBatch;
  private starSpikes!: InstanceBatch;
  private starRings!: InstanceBatch;
  private starRelics!: InstanceBatch;
  private starStems = createVertexBatch(
    (geo) => new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true }))
  );
  /** One batch per star size, because the hoops keep the same thickness on every star. */
  private dysonBatches = new Map<number, InstanceBatch>();
  private dysonMaterial = new THREE.MeshStandardMaterial({
    map: getSolarCells(),
    metalness: 0.55,
    roughness: 0.28,
  });
  private pulsarNodes = new Map<string, PulsarNode3D>();
  private blackHoleNodes = new Map<string, BlackHoleNode3D>();
  private nebulaNodes = new Map<string, NebulaNode3D>();
  private vesselNodes = new Map<string, VesselNode3D>();
  // Every ship shares one draw call for its dot and one for its trail
  private vesselDots = createVertexBatch(
    (geo) => new THREE.Points(geo, new THREE.PointsMaterial({ size: 2.5, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false }))
  );
  private vesselTrails = createVertexBatch(
    (geo) => new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true }))
  );
  private vesselPaths = createVertexBatch(
    (geo) => new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true }))
  );
  private signalNodes = new Map<string, SignalNode3D>();
  private wormholeKey = '';
  private wormholeLines: THREE.Object3D[] = [];

  // Deep local planetary system state
  private activeDetailSystemId: string | null = null;
  /** What the detailed system looked like when it was built: a change builds it again. */
  private activeDetailLook = '';
  /** Colours of the civilizations the last time they were drawn. */
  private livery = '';
  private strikes: Array<{ effect: StrikeEffect; systemId: string; planetId?: string; startedAt: number }> = [];
  private seenStrikes = new Set<string>();
  private activePlanets: ActivePlanetMesh[] = [];
  private activeSkins: PlanetSkin[] = [];
  /** Where the star of the detailed system is, for the light on air and rings. */
  private detailStarPos = new THREE.Vector3();
  private activeOrbitalAssets: OrbitalAsset3D[] = [];

  // Camera transition state
  private flying = false;
  private targetGoal = new THREE.Vector3(0, 0, 0);
  private cameraGoal = new THREE.Vector3(0, 7800, 10800);
  private lockPlanetRef: { systemId: string; planetId: string } | null = null;
  private lockPlanetDist = 11;
  private enteringPlanetLock = false;
  private lockVesselId: string | null = null;
  private lockVesselDist = 36;
  private enteringVesselLock = false;
  private lastTrackedPos = new THREE.Vector3();
  private hasLastTrackedPos = false;

  // Cinematic fly-around state
  private cinematicActive = false;
  private cinematicElapsed = 0;
  private cinematicDuration = 8.5;
  private cinematicTarget = new THREE.Vector3();
  private cinematicSystemId: string | null = null;
  private cinematicRadius = 190;
  private cinematicBaseAngle = 0;
  private onCinematicEnd?: () => void;

  // Interaction & filters
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private isDragging = false;
  private lastRaycastMs = 0;
  private hoveredStarId: string | null = null;
  private hoveredVesselId: string | null = null;
  private activeTool: ObserverTool = 'select';
  private wormholeStartStarId: string | null = null;
  private selected: SelectedObject | null = null;

  private showGrid = true;
  private showSignals = true;
  private showLabels = true;
  private showVessels = true;
  private showNebulae = true;
  private showExotics = true;
  private showTerritories = true;
  private civFilter: CivId | 'all' = 'all';
  private currentColors: string | null = null;
  private threat: ThreatBody | null = null;
  private bloomEnabled = true;
  private fpsFrames = 0;
  private fpsWindowStartMs = performance.now();
  private lastLabelDrawMs = 0;
  /** Multiplies map label sizes so they follow the user's text-size preference. */
  private labelScale = 1;
  /** Pixels covered by the panels on the right and at the bottom, and the value being eased towards it. */
  private insetGoal = { right: 0, bottom: 0 };
  private inset = { right: 0, bottom: 0 };
  private appliedView = '';
  private reducedMotion = false;

  private callbacks: RendererCallbacks;
  private latestState: SimulationSnapshot | null = null;
  private currentSeed = -1;
  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;
  private lastFrameMs = performance.now();
  private pendingRenderRaf = 0;

  constructor(container: HTMLElement, callbacks: RendererCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.25));
    this.renderer.setClearColor(0x05070b, 1);

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    this.renderer.setSize(width, height);

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.15, 95000);
    this.camera.position.set(-4200, 13500, 19500);

    this.renderer.domElement.style.touchAction = 'none';
    this.vesselGroup.add(this.vesselDots.object, this.vesselTrails.object, this.vesselPaths.object);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.enableZoom = true;
    this.controls.enableRotate = true;
    this.controls.enablePan = true;
    this.controls.zoomToCursor = true;
    this.controls.minDistance = 1.4;
    this.controls.maxDistance = 38000;
    this.controls.screenSpacePanning = true;
    this.controls.zoomSpeed = 1.65;
    this.controls.rotateSpeed = 0.78;
    this.controls.addEventListener('start', () => {
      this.flying = false;
      this.enteringPlanetLock = false;
      this.enteringVesselLock = false;
      if (this.cinematicActive) {
        this.stopCinematic();
      }
      // Keep lockPlanetRef & lockVesselId alive so user can freely orbit 360° around tracked targets
    });

    // Crisp 2D HUD canvas overlay for razor-sharp anti-overlap telemetry labels
    this.labelCanvas = document.createElement('canvas');
    this.labelCanvas.style.position = 'absolute';
    this.labelCanvas.style.inset = '0';
    this.labelCanvas.style.width = '100%';
    this.labelCanvas.style.height = '100%';
    this.labelCanvas.style.pointerEvents = 'none';
    this.labelCtx = this.labelCanvas.getContext('2d')!;

    // Procedural textures
    this.starGlowTex = createStarGlowTexture();
    this.starSpikeTex = createStarDiffractionTexture();
    this.spiralDustTex = createSpiralDustTexture();
    this.nebulaTex = createNebulaCloudTexture();
    this.accretionTex = createAccretionDiskTexture();

    // Shared hairline circle geometry (zero fill-rate overdraw for signals & pulsar zones)
    const circlePts: THREE.Vector3[] = [];
    const segs = 72;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      circlePts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    this.unitCircleGeo = new THREE.BufferGeometry().setFromPoints(circlePts);

    const sCone = new THREE.ConeGeometry(1, 1, 10, 1, true);
    sCone.translate(0, -0.5, 0);
    sCone.rotateX(-Math.PI / 2);
    this.signalConeGeo = sCone;

    // High dynamic range glow on real GPUs: only what is brighter than white spreads light
    if (!this.isSoftwareGl) {
      // Half floats keep how bright things really are, and the samples keep edges smooth
      this.composer = new EffectComposer(
        this.renderer,
        new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 })
      );
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(width, height);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.24, 0.4, 1);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.createStarBatches();

    // Selection & hover reticles
    const selGeo = new THREE.RingGeometry(0.86, 1.0, 48);
    selGeo.rotateX(-Math.PI / 2);
    this.selectionRing = new THREE.Mesh(
      selGeo,
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.selectionRing.visible = false;

    const hovGeo = new THREE.RingGeometry(0.9, 1.0, 36);
    hovGeo.rotateX(-Math.PI / 2);
    this.hoverRing = new THREE.Mesh(
      hovGeo,
      new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.hoverRing.visible = false;
    this.selectionGroup.add(this.selectionRing, this.hoverRing);

    this.setupScene();
  }

  private setupScene(): void {
    this.scene.background = new THREE.Color(0x05070b);
    this.scene.fog = new THREE.FogExp2(0x05070b, 0.000018);

    // High dynamic range surroundings: a warm sun, a cool rim and dark space in between
    this.scene.environment = getStudioEnvironment(0x6f8fc8);
    this.scene.environmentIntensity = 0.6;

    this.scene.add(new THREE.HemisphereLight(0x8bb8ff, 0x161b26, 0.32));

    const coreLight = new THREE.PointLight(0xffebd0, 3.0, 18000, 0.25);
    coreLight.position.set(0, 400, 0);
    this.scene.add(coreLight);

    const rim = new THREE.DirectionalLight(0xa5d8ff, 0.5);
    rim.position.set(5200, 6800, -4800);
    this.scene.add(rim);

    // Outer deep-space background star dome so orbiting edge-on or below feels infinite
    this.buildDeepSpaceDome();

    // Polar telemetry grid resting on XZ galactic plane (y = 0)
    this.buildStaticGrid();

    this.scene.add(
      this.gridGroup,
      this.nebulaGroup,
      this.territoryGroup,
      this.wormholeGroup,
      this.signalGroup,
      this.pulsarGroup,
      this.blackHoleGroup,
      this.starGroup,
      this.vesselGroup,
      this.systemDetailGroup,
      this.selectionGroup
    );
  }

  private buildDeepSpaceDome(): void {
    const rng = createRng(7773);

    // 1. Full 360° enveloping deep-space star sphere
    const count = 2000;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const c = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const u = rng() * 2 - 1;
      const phi = rng() * Math.PI * 2;
      const r = 28000 + rng() * 19000;
      const s = Math.sqrt(1 - u * u);
      positions[i * 3] = Math.cos(phi) * s * r;
      positions[i * 3 + 1] = u * r;
      positions[i * 3 + 2] = Math.sin(phi) * s * r;

      const tint = rng();
      const lum = 0.42 + rng() * 0.58;
      c.setRGB(
        (0.62 + (tint > 0.65 ? 0.28 : 0)) * lum,
        (0.7 + tint * 0.14) * lum,
        (0.82 + (tint < 0.35 ? 0.18 : 0)) * lum
      );
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 95,
      map: this.starGlowTex,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(geo, mat));

    // 2. Tilted outer cosmic dust ring (subtle 3D sky parallax)
    const skyGroup = new THREE.Group();
    skyGroup.rotation.z = 0.54;
    skyGroup.rotation.x = 0.24;
    const dustColors = [0x2a4575, 0x3b2d5a, 0x243b61, 0x4e3552];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (rng() - 0.5) * 0.16;
      const r = 32000 + rng() * 5500;
      const spr = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.spiralDustTex,
          color: dustColors[i % dustColors.length],
          transparent: true,
          opacity: 0.12 + rng() * 0.08,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const sz = 6800 + rng() * 4400;
      spr.position.set(Math.cos(a) * r, (rng() - 0.5) * 3600, Math.sin(a) * r);
      spr.scale.set(sz, sz * 0.6, 1);
      skyGroup.add(spr);
    }

    // 3. Distant faint background galaxies scattered in deep 3D space
    for (let i = 0; i < 9; i++) {
      const u = (rng() * 1.4 - 0.7);
      const phi = rng() * Math.PI * 2;
      const r = 34000 + rng() * 9000;
      const s = Math.sqrt(Math.max(0.05, 1 - u * u));
      const gal = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.starGlowTex,
          color: i % 2 === 0 ? 0x9bb8eb : 0xdbc5a8,
          transparent: true,
          opacity: 0.22 + rng() * 0.14,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const w = 1800 + rng() * 1500;
      gal.position.set(Math.cos(phi) * s * r, u * r, Math.sin(phi) * s * r);
      gal.scale.set(w, w * (0.28 + rng() * 0.3), 1);
      gal.material.rotation = rng() * Math.PI;
      skyGroup.add(gal);
    }
    this.scene.add(skyGroup);
  }

  private buildStaticGrid(): void {
    const radii = [1800, 3600, 5800, 8200];
    for (const r of radii) {
      const pts: THREE.Vector3[] = [];
      const segs = 128;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, -2, Math.sin(a) * r));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: r === 8200 ? 0x2a3b58 : 0x1a263a,
        transparent: true,
        opacity: r === 8200 ? 0.45 : 0.22,
      });
      this.gridGroup.add(new THREE.Line(geo, mat));
    }

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      const c = Math.cos(a) * 8300;
      const s = Math.sin(a) * 8300;
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-c, -2, -s),
        new THREE.Vector3(c, -2, s),
      ]);
      const mat = new THREE.LineBasicMaterial({
        color: 0x182336,
        transparent: true,
        opacity: 0.18,
      });
      this.gridGroup.add(new THREE.Line(geo, mat));
    }

    // Subtle vertical galactic axis line reinforcing 3D spatial reference
    const axisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -1050, 0),
      new THREE.Vector3(0, 1050, 0),
    ]);
    this.gridGroup.add(
      new THREE.Line(
        axisGeo,
        new THREE.LineBasicMaterial({ color: 0x334e75, transparent: true, opacity: 0.28 })
      )
    );
  }

  private buildSpiralGalaxyBands(seed: number): void {
    for (const old of this.bgBandGroups) {
      this.scene.remove(old.points);
      old.points.geometry.dispose();
      (old.points.material as THREE.Material).dispose();
    }
    this.bgBandGroups = [];

    while (this.galacticDustGroup.children.length > 0) {
      this.galacticDustGroup.remove(this.galacticDustGroup.children[0]);
    }

    const rng = createRng(seed + 9137);
    const spectralKeys = ['O', 'B', 'A', 'F', 'G', 'K', 'M'] as const;
    const tmpColor = new THREE.Color();

    for (const gal of GALAXIES) {
      const bands = [
        { rMin: 0, rMax: gal.radius * 0.3, share: 0.32, size: 84 },
        { rMin: gal.radius * 0.28, rMax: gal.radius * 0.62, share: 0.32, size: 76 },
        { rMin: gal.radius * 0.6, rMax: gal.radius * 1.08, share: 0.36, size: 66 },
      ];
      const galStarBudget = Math.round(BACKGROUND_STAR_COUNT * gal.starShare);

      for (const band of bands) {
        const count = Math.max(120, Math.round(galStarBudget * band.share));
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);

        for (let i = 0; i < count; i++) {
          const inArm = rng() < 0.78;
          const r = band.rMin + Math.pow(rng(), inArm ? 0.92 : 1.08) * (band.rMax - band.rMin);
          let theta: number;
          if (inArm) {
            const arm = Math.floor(rng() * gal.arms);
            const spread = (rng() - 0.5) * (0.5 + (1 - r / Math.max(1, gal.radius)) * 0.4);
            theta = (arm / gal.arms) * Math.PI * 2 + (r / gal.radius) * gal.spiralTwist + spread;
          } else {
            theta = rng() * Math.PI * 2;
          }
          const diskSigma = Math.exp(-r / (gal.radius * 0.32)) * 310 + 115;
          const y = (rng() + rng() + rng() - 1.5) * diskSigma * 0.85;

          positions[i * 3] = Math.cos(theta) * r;
          positions[i * 3 + 1] = y;
          positions[i * 3 + 2] = Math.sin(theta) * r;

          if (r < gal.radius * 0.16 && rng() < 0.65) {
            tmpColor.setHex(gal.coreTint);
          } else {
            const sp = spectralKeys[Math.floor(Math.pow(rng(), 0.72) * spectralKeys.length)];
            tmpColor.set(SPECTRAL_TABLE[sp].color);
          }
          const brightness = 0.55 + rng() * 0.75;
          colors[i * 3] = tmpColor.r * brightness;
          colors[i * 3 + 1] = tmpColor.g * brightness;
          colors[i * 3 + 2] = tmpColor.b * brightness;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        const mat = new THREE.PointsMaterial({
          size: band.size,
          map: this.starGlowTex,
          vertexColors: true,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });

        const pts = new THREE.Points(geo, mat);
        pts.position.set(gal.cx, gal.yOffset, gal.cy);
        this.scene.add(pts);
        this.bgBandGroups.push({
          points: pts,
          angularSpeed: computeAngularSpeed(Math.max(260, (band.rMin + band.rMax) / 2)),
        });
      }

      // Per-galaxy core bulge haze & H-II spiral dust wisps
      const coreHaze = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.starGlowTex,
          color: gal.coreTint,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      coreHaze.position.set(gal.cx, gal.yOffset, gal.cy);
      coreHaze.scale.set(gal.radius * 1.25, gal.radius * 0.62, 1);
      this.galacticDustGroup.add(coreHaze);

      const coreGlowInner = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.starGlowTex,
          color: 0xffe8c6,
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      coreGlowInner.position.set(gal.cx, gal.yOffset, gal.cy);
      coreGlowInner.scale.set(gal.radius * 0.26, gal.radius * 0.16, 1);
      this.galacticDustGroup.add(coreGlowInner);

      const armDustColors = [gal.armTint, 0x6b5aa8, 0x3b679e, 0xa8647c, 0x5c89c9];
      for (let i = 0; i < 12; i++) {
        const arm = i % gal.arms;
        const r = gal.radius * (0.2 + rng() * 0.76);
        const theta = (arm / gal.arms) * Math.PI * 2 + (r / gal.radius) * gal.spiralTwist + (rng() - 0.5) * 0.45;
        const y = gal.yOffset + (rng() - 0.5) * (Math.exp(-r / 700) * 110 + 35);
        const isHii = rng() < 0.32;
        const dustSprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.spiralDustTex,
            color: isHii ? 0xc06c8e : armDustColors[i % armDustColors.length],
            transparent: true,
            opacity: isHii ? 0.34 : 0.28,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        const sz = isHii ? 320 + rng() * 320 : 700 + rng() * 700;
        dustSprite.position.set(gal.cx + Math.cos(theta) * r, y, gal.cy + Math.sin(theta) * r);
        dustSprite.scale.set(sz, sz * 0.65, 1);
        this.galacticDustGroup.add(dustSprite);
      }
    }

    // Intergalactic stellar bridges & rogue halo stars connecting the 4 galaxies
    const bridgeCount = 5500;
    const bridgePos = new Float32Array(bridgeCount * 3);
    const bridgeCol = new Float32Array(bridgeCount * 3);
    const bridgePairs: Array<[number, number]> = [
      [0, 1],
      [0, 2],
      [1, 2],
      [1, 3],
      [2, 3],
      [0, 3],
    ];
    for (let i = 0; i < bridgeCount; i++) {
      let x = 0;
      let y = 0;
      let z = 0;
      if (rng() < 0.72) {
        const [aIdx, bIdx] = bridgePairs[i % bridgePairs.length];
        const ga = GALAXIES[aIdx];
        const gb = GALAXIES[bIdx];
        const t = 0.18 + rng() * 0.64;
        const dx = gb.cx - ga.cx;
        const dy = gb.cy - ga.cy;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const curve = Math.sin(t * Math.PI) * (aIdx % 2 === 0 ? 320 : -280);
        const scatter = (rng() + rng() - 1) * 920;
        x = ga.cx + dx * t + nx * (curve + scatter);
        z = ga.cy + dy * t + ny * (curve + scatter);
        y = ga.yOffset * (1 - t) + gb.yOffset * t + (rng() + rng() - 1) * 220;
      } else {
        const r = 400 + rng() * 6800;
        const a = rng() * Math.PI * 2;
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
        y = (rng() + rng() - 1) * 420;
      }
      bridgePos[i * 3] = x;
      bridgePos[i * 3 + 1] = y;
      bridgePos[i * 3 + 2] = z;

      const sp = spectralKeys[Math.floor(Math.pow(rng(), 0.72) * spectralKeys.length)];
      tmpColor.set(SPECTRAL_TABLE[sp].color);
      const lum = 0.24 + rng() * 0.48;
      bridgeCol[i * 3] = tmpColor.r * lum;
      bridgeCol[i * 3 + 1] = tmpColor.g * lum;
      bridgeCol[i * 3 + 2] = tmpColor.b * lum;
    }

    const bridgeGeo = new THREE.BufferGeometry();
    bridgeGeo.setAttribute('position', new THREE.BufferAttribute(bridgePos, 3));
    bridgeGeo.setAttribute('color', new THREE.BufferAttribute(bridgeCol, 3));
    const bridgeMat = new THREE.PointsMaterial({
      size: 22,
      map: this.starGlowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const bridgePts = new THREE.Points(bridgeGeo, bridgeMat);
    this.scene.add(bridgePts);
    this.bgBandGroups.push({
      points: bridgePts,
      angularSpeed: computeAngularSpeed(4400) * 0.35,
    });

    for (const [aIdx, bIdx] of bridgePairs) {
      const ga = GALAXIES[aIdx];
      const gb = GALAXIES[bIdx];
      const wisp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.spiralDustTex,
          color: 0x3b598a,
          transparent: true,
          opacity: 0.055,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      wisp.position.set((ga.cx + gb.cx) * 0.5, (ga.yOffset + gb.yOffset) * 0.5, (ga.cy + gb.cy) * 0.5);
      wisp.scale.set(1600, 750, 1);
      this.galacticDustGroup.add(wisp);
    }

    if (!this.galacticDustGroup.parent) {
      this.scene.add(this.galacticDustGroup);
    }
  }

  public async init(initialState: SimulationSnapshot): Promise<void> {
    this.latestState = initialState;
    this.currentSeed = initialState.seed;
    for (const s of initialState.strikes ?? []) this.seenStrikes.add(s.id);

    // Forcing it on a container that is already placed would tie its height to the canvas
    if (getComputedStyle(this.container).position === 'static') this.container.style.position = 'relative';
    this.container.appendChild(this.renderer.domElement);
    this.container.appendChild(this.labelCanvas);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.syncOverlaySize();
    this.buildSpiralGalaxyBands(initialState.seed);
    this.rebuildStaticUniverseObjects(initialState);
    this.fitGalaxy();
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed) return;
      const w = Math.max(320, this.container.clientWidth);
      const h = Math.max(240, this.container.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer?.setSize(w, h);
      this.bloomPass?.resolution.set(w, h);
      this.syncOverlaySize();
    });
    this.resizeObserver.observe(this.container);
  }

  private syncOverlaySize(): void {
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    this.labelCanvas.width = Math.round(w * dpr);
    this.labelCanvas.height = Math.round(h * dpr);
    this.labelCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** With HDR glow by default; the direct drawing is the light option for modest computers. */
  private drawFrame(): void {
    if (this.bloomEnabled && this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Draws the current view again with up to 4K width and returns it as a picture. */
  public capture(): HTMLCanvasElement | null {
    if (!this.latestState) return null;
    const width = Math.max(320, this.container.clientWidth);
    const height = Math.max(240, this.container.clientHeight);
    const normal = this.renderer.getPixelRatio();
    const fine = this.isSoftwareGl ? normal : Math.max(normal, Math.min(4, 3840 / width));
    const setScale = (ratio: number) => {
      this.renderer.setPixelRatio(ratio);
      this.composer?.setPixelRatio(ratio);
    };
    const photo = document.createElement('canvas');
    setScale(fine);
    try {
      this.drawFrame();
      photo.width = this.renderer.domElement.width;
      photo.height = this.renderer.domElement.height;
      const ctx = photo.getContext('2d')!;
      ctx.drawImage(this.renderer.domElement, 0, 0);
      if (this.showLabels) {
        this.labelCanvas.width = photo.width;
        this.labelCanvas.height = photo.height;
        this.labelCtx.setTransform(photo.width / width, 0, 0, photo.height / height, 0, 0);
        this.renderProjectedLabels(this.latestState);
        ctx.drawImage(this.labelCanvas, 0, 0);
      }
    } finally {
      setScale(normal);
      this.syncOverlaySize();
      this.drawFrame();
    }
    return photo;
  }

  public setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
  }

  private rebuildStaticUniverseObjects(state: SimulationSnapshot): void {
    // Clear old stars/pulsars/BHs/nebulae/vessels/signals
    this.starNodes.clear();
    for (const node of this.pulsarNodes.values()) this.pulsarGroup.remove(node.group);
    this.pulsarNodes.clear();
    for (const node of this.blackHoleNodes.values()) this.blackHoleGroup.remove(node.group);
    this.blackHoleNodes.clear();
    for (const node of this.nebulaNodes.values()) this.nebulaGroup.remove(node.group);
    this.nebulaNodes.clear();
    for (const node of this.vesselNodes.values()) {
      this.dropVesselRig(node);
    }
    this.vesselNodes.clear();
    for (const node of this.signalNodes.values()) this.signalGroup.remove(node.group);
    this.signalNodes.clear();
    this.clearSystemDetail();

    // 1. Stars
    for (const star of state.stars) {
      this.createStarNode(star);
    }

    // 2. Pulsars (neutron star + dual tilted synchrotron radiation cones + EM noise shell)
    for (const psr of state.pulsars) {
      this.createPulsarNode(psr);
    }

    // 3. Black Holes (Galactic SMBHs & stellar BHs)
    for (const bh of state.blackHoles) {
      this.createBlackHoleNode(bh);
    }

    // 4. Dense Molecular Nebulae (volumetric multi-puff clouds)
    for (const neb of state.nebulae) {
      const yHeight = getDiskHeight(neb.id, neb.r, 0.45, neb.yOffset ?? 0);
      const group = new THREE.Group();
      group.position.set(neb.x, yHeight, neb.y);
      const tintColor = new THREE.Color(neb.tint).offsetHSL(0, 0.08, 0.12);

      // Proxy hit sphere for click inspection
      const proxy = new THREE.Mesh(
        new THREE.SphereGeometry(neb.radius * 0.65, 10, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      proxy.userData = { kind: 'nebula', id: neb.id };
      group.add(proxy);

      const lobeLimit = Math.min(3, neb.lobes.length);
      for (let i = 0; i < lobeLimit; i++) {
        const lobe = neb.lobes[i];
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.nebulaTex,
            color: tintColor,
            transparent: true,
            opacity: Math.min(0.45, lobe.alpha * 1.45),
            depthWrite: false,
          })
        );
        const ly = (hashString(`${neb.id}-${i}`) - 0.5) * neb.radius * 0.45;
        sprite.position.set(lobe.dx, ly, lobe.dy);
        sprite.scale.set(lobe.rx * 2.2, lobe.ry * 2.2, 1);
        group.add(sprite);
      }

      this.nebulaGroup.add(group);
      this.nebulaNodes.set(neb.id, { group, yHeight });
    }
  }

  private clearSystemDetail(): void {
    while (this.systemDetailGroup.children.length > 0) {
      const child = this.systemDetailGroup.children[0];
      this.systemDetailGroup.remove(child);
      child.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && !mesh.geometry.userData.shared) mesh.geometry.dispose();
        const m = mesh.material as THREE.Material | undefined;
        if (m && !m.userData.shared) m.dispose();
      });
    }
    for (const skin of this.activeSkins) skin.dispose();
    this.activeSkins = [];
    this.activeDetailSystemId = null;
    this.activePlanets = [];
    this.activeOrbitalAssets = [];
  }

  private detailLook(star: StarSystem, state: SimulationSnapshot): string {
    const civ = star.ownerId ? state.civilizations[star.ownerId] : null;
    return `${star.ownerId}|${civ?.colorHex}|${civ !== null && isUnited(civ.politicalState)}|${scarsKey(star.planets, state.year)}`;
  }

  /** Starts the effect of every new attack and moves the ones already going on. */
  private syncStrikes(state: SimulationSnapshot, nowMs: number): void {
    const recent = Math.max(6, state.speed * 0.2);
    for (const s of state.strikes ?? []) {
      if (this.seenStrikes.has(s.id)) break;
      this.seenStrikes.add(s.id);
      if (state.year - s.year > recent || this.strikes.length >= 12) continue;
      const defender = s.defenderId ? state.civilizations[s.defenderId].colorHex : 0x9fd8ff;
      const from = new THREE.Vector3(-s.dirX, 0.35, -s.dirY);
      const effect = createStrikeEffect(s.kind, defender, from, 4.5 * this.renderer.getPixelRatio(), 0.42);
      this.scene.add(effect.group);
      this.strikes.push({ effect, systemId: s.systemId, planetId: s.planetId, startedAt: nowMs });
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const { effect, systemId, planetId, startedAt } = this.strikes[i];
      const star = this.starById.get(systemId);
      const node = this.starNodes.get(systemId);
      if (!star || !node || !effect.update((nowMs - startedAt) / 1000)) {
        effect.dispose();
        this.strikes.splice(i, 1);
        continue;
      }
      const planet =
        this.systemDetailGroup.visible && this.activeDetailSystemId === systemId
          ? this.activePlanets.find((p) => p.id === planetId)
          : undefined;
      if (planet) {
        effect.group.position.copy(planet.worldPos);
        effect.group.scale.setScalar(planet.mesh.geometry.boundingSphere!.radius * 1.6);
      } else {
        // From afar it grows with the distance, so a war can be followed from anywhere
        effect.group.position.set(star.x, node.yHeight, star.y);
        effect.group.scale.setScalar(Math.max(30, this.camera.position.distanceTo(effect.group.position) * 0.017));
      }
    }
  }

  /** In a guardian game, what is coming can be seen getting closer. */
  private syncThreat(state: SimulationSnapshot, nowMs: number): void {
    const g = state.guardian;
    const shown = g && !(g.phase === 'fin' && g.result?.won);
    if (!shown || this.threat?.kind !== g.threat) {
      this.threat?.dispose();
      this.threat = null;
      if (!shown) return;
      this.threat = createThreatBody(g.threat, 4.2 * this.renderer.getPixelRatio(), g.threat === 'silencio' ? 0.3 : g.threat === 'marea' ? 0.85 : 1);
      this.scene.add(this.threat.group);
    }
    const progress = (state.year - g.startYear) / (g.arrival - g.startYear);
    threatPosition(progress, this.threat!.group.position);
    this.threat!.group.scale.setScalar(700 + Math.min(1.1, progress) * 900);
    this.threat!.update(nowMs / 1000);
  }

  private buildSystemDetail(star: StarSystem, state: SimulationSnapshot): void {
    this.clearSystemDetail();
    this.activeDetailSystemId = star.id;
    const civ = star.ownerId ? state.civilizations[star.ownerId] : null;
    this.activeDetailLook = this.detailLook(star, state);

    // Real local star point light for authentic planetary day/night terminators!
    const localStarLight = new THREE.PointLight(
      parseInt(star.color.replace('#', ''), 16),
      26,
      140,
      0.7
    );
    localStarLight.position.set(0, 0, 0);
    this.systemDetailGroup.add(localStarLight);

    const body = this.starNodes.get(star.id);
    if (body && !this.isSoftwareGl) {
      this.systemDetailGroup.add(createStarSurface(body.baseRadius * 1.012, body.color));
    }
    const skinWidth = this.isSoftwareGl ? 256 : 512;
    const newSkin = (planet: Planet, seed: number, width: number) => {
      const skin = createPlanetSkin(planet, civ, seed, width, state.year);
      this.activeSkins.push(skin);
      return skin;
    };

    // Orbit rings and planets
    for (let pIdx = 0; pIdx < star.planets.length; pIdx++) {
      const planet = star.planets[pIdx];
      const pSeed = Math.round(hashString(planet.id) * 99999);
      const orbitPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        orbitPts.push(new THREE.Vector3(Math.cos(a) * planet.orbitRadius, 0, Math.sin(a) * planet.orbitRadius));
      }
      const orbitLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(orbitPts),
        new THREE.LineBasicMaterial({
          color: planet.homeworld && civ ? civ.colorHex : 0x334155,
          transparent: true,
          opacity: planet.homeworld ? 0.5 : 0.25,
        })
      );
      this.systemDetailGroup.add(orbitLine);

      const pGroup = new THREE.Group();
      const skin = newSkin(planet, pSeed, planet.homeworld ? skinWidth * 2 : skinWidth);
      const pMesh = new THREE.Mesh(new THREE.SphereGeometry(planet.radius, 72, 48), skin.surface);
      pMesh.geometry.computeBoundingSphere();
      pMesh.userData = { kind: 'planet', id: planet.id, systemId: star.id };
      pGroup.add(pMesh);

      let clouds: THREE.Mesh | undefined;
      if (skin.clouds) {
        clouds = new THREE.Mesh(new THREE.SphereGeometry(planet.radius * 1.018, 64, 40), skin.clouds);
        pGroup.add(clouds);
      }

      // Air: thick on living worlds, a thin veil on gas and ice
      let atmosphere: THREE.Mesh | undefined;
      const air =
        planet.homeworld && civ
          ? new THREE.Color(civ.colorHex).lerp(new THREE.Color(0x7cc4ff), 0.45)
          : planet.habitable || planet.kind === 'oceánico'
          ? new THREE.Color(0x7cc4ff)
          : planet.kind === 'gigante_gaseoso'
          ? new THREE.Color(0x8a7458)
          : null;
      if (air) {
        atmosphere = createAtmosphere(planet.radius, air, this.detailStarPos);
        pGroup.add(atmosphere);
      }

      if (planet.kind === 'gigante_gaseoso') {
        const ring = createPlanetRings(planet.radius, pSeed, this.detailStarPos);
        ring.rotation.z = 0.28;
        pGroup.add(ring);
      }

      const moons: THREE.Mesh[] = [];
      const moonSkin =
        planet.moons.length > 0
          ? newSkin({ ...planet, kind: 'rocoso', homeworld: false, habitable: false, scars: undefined }, pSeed % 5, skinWidth)
          : null;
      for (const m of planet.moons) {
        const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(m.radius * 0.65, 32, 22), moonSkin!.surface);
        pGroup.add(moonMesh);
        moons.push(moonMesh);
      }

      this.systemDetailGroup.add(pGroup);
      this.activePlanets.push({
        id: planet.id,
        systemId: star.id,
        mesh: pMesh,
        group: pGroup,
        clouds,
        atmosphere,
        moons,
        name: planet.name,
        worldPos: new THREE.Vector3(),
      });
    }

    // Build 3D composite orbital stations, telescopes, harvesters & satellites around homeworld/owned star
    if (civ) {
      const stationCount = Math.min(8, Math.max(star.isHomeworld ? 2 : 1, star.orbitalStations));
      const scopeCount = Math.min(4, Math.max(star.isHomeworld ? 1 : 0, star.spaceTelescopes));
      const harvesterCount = Math.min(4, star.asteroidHarvesters);
      const satCount = star.isHomeworld ? Math.min(10, Math.max(4, civ.nations.reduce((s, n) => s + n.satellites, 0))) : 0;

      const pushAssets = (
        count: number,
        kind: OrbitalAsset3D['assetKind'],
        names: string[],
        mission: string,
        orbitLabel: string
      ) => {
        for (let i = 0; i < count; i++) {
          const id = `${star.id}-${kind}-${i}`;
          const mesh = buildOrbitalAsset(kind, civ.colorHex, civ.doctrine);
          mesh.userData = {
            kind: 'station',
            id,
            systemId: star.id,
            name: names[i % names.length],
            assetKind: kind,
            mission,
            civId: civ.id,
            orbitLabel,
          };
          this.systemDetailGroup.add(mesh);
          this.activeOrbitalAssets.push({
            id,
            systemId: star.id,
            name: names[i % names.length],
            assetKind: kind,
            mission,
            civId: civ.id,
            orbitLabel,
            mesh,
            worldPos: new THREE.Vector3(),
          });
        }
      };

      pushAssets(stationCount, 'station', STATION_NAMES[civ.id], 'Asamblea y logística orbital', 'Órbita media');
      pushAssets(scopeCount, 'telescope', TELESCOPE_NAMES[civ.id], 'Espectroscopia profunda', 'Órbita alta');
      pushAssets(harvesterCount, 'harvester', HARVESTER_NAMES[civ.id], 'Minería de asteroides', 'Cinturón exterior');
      pushAssets(
        satCount,
        'satellite',
        Array.from({ length: 12 }, (_, i) => `Satélite ${civ.shortName}-${i + 1}`),
        'Telemetría y comunicaciones',
        'Órbita baja'
      );
    }
  }

  private dropVesselRig(node: VesselNode3D): void {
    if (!node.rig) return;
    this.vesselGroup.remove(node.rig.group);
    node.rig.group.traverse((ch) => {
      if (!(ch instanceof THREE.Mesh)) return;
      if (!ch.geometry.userData.shared) ch.geometry.dispose();
      for (const m of Array.isArray(ch.material) ? ch.material : [ch.material]) if (!m.userData.shared) m.dispose();
    });
    node.rig = null;
  }

  private createVesselMesh(v: Vessel, civ: Civilization | null): DetailedVesselRig {
    const rig = buildDetailedVesselRig(v.kind, civ?.colorHex ?? 0x94a3b8, v.id, 'galaxy', civ?.doctrine);
    rig.group.traverse((ch) => {
      if (ch instanceof THREE.Mesh) ch.userData = { kind: 'vessel', id: v.id };
    });
    return rig;
  }

  private clearAllLocks(notify = true): void {
    const hadLock = this.lockPlanetRef !== null || this.lockVesselId !== null;
    this.lockPlanetRef = null;
    this.enteringPlanetLock = false;
    this.lockVesselId = null;
    this.enteringVesselLock = false;
    this.hasLastTrackedPos = false;
    if (notify && hadLock) {
      this.callbacks.onTrackingChange?.(null);
    }
  }

  public unlockTracking(): void {
    this.clearAllLocks(true);
  }

  public isTrackingPlanet(): boolean {
    return this.lockPlanetRef !== null;
  }

  public isTrackingVessel(): boolean {
    return this.lockVesselId !== null;
  }

  public startCinematic(
    x: number,
    y: number,
    systemId?: string | null,
    durationSec = 8.5,
    onComplete?: () => void
  ): void {
    this.clearAllLocks(true);
    this.flying = false;
    this.enteringPlanetLock = false;
    const star = systemId ? this.latestState?.stars.find((s) => s.id === systemId) : undefined;
    const sy = star ? this.starNodes.get(star.id)?.yHeight ?? 0 : 0;
    const tx = star ? star.x : x;
    const tz = star ? star.y : y;

    this.cinematicActive = true;
    this.cinematicElapsed = 0;
    this.cinematicDuration = Math.max(3, durationSec);
    this.cinematicSystemId = star ? star.id : null;
    this.cinematicTarget.set(tx, sy, tz);
    this.cinematicRadius = star ? 210 : 340;
    this.cinematicBaseAngle = Math.atan2(this.camera.position.z - tz, this.camera.position.x - tx);
    this.onCinematicEnd = onComplete;
  }

  public stopCinematic(): void {
    if (!this.cinematicActive) return;
    this.cinematicActive = false;
    this.cinematicSystemId = null;
    const cb = this.onCinematicEnd;
    this.onCinematicEnd = undefined;
    cb?.();
  }

  /** Forgets the models of what is no longer in the universe. */
  private dropMissing(nodes: Map<string, { group: THREE.Group }>, items: Array<{ id: string }>, parent: THREE.Group): void {
    if (nodes.size <= items.length) return;
    const present = new Set(items.map((i) => i.id));
    for (const [id, node] of nodes) {
      if (present.has(id)) continue;
      parent.remove(node.group);
      node.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry && mesh.geometry !== this.unitCircleGeo) mesh.geometry.dispose();
        const m = mesh.material as THREE.Material | undefined;
        m?.dispose();
      });
      nodes.delete(id);
    }
  }

  private createStarBatches(): void {
    this.starBodies = createInstanceBatch(this.starGeo.clone(), new THREE.MeshBasicMaterial());
    const halo = (map: THREE.Texture) =>
      createInstanceBatch(
        new THREE.PlaneGeometry(1, 1),
        withInstanceAlpha(
          new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
          true
        )
      );
    this.starHalos = halo(this.starGlowTex);
    this.starSpikes = halo(this.starSpikeTex);
    this.starRings = createInstanceBatch(
      new THREE.RingGeometry(0.92, 1.0, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false })
    );
    this.starRelics = createInstanceBatch(
      new THREE.OctahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.9,
        metalness: 0.9,
        roughness: 0.2,
      })
    );
    this.starGroup.add(this.starStems.object, ...this.starBatches().map((b) => b.object));
  }

  private starBatches(): InstanceBatch[] {
    return [
      this.starBodies,
      this.starHalos,
      this.starSpikes,
      this.starRings,
      this.starRelics,
      ...this.dysonBatches.values(),
    ];
  }

  private dysonBatchFor(radius: number): InstanceBatch {
    let batch = this.dysonBatches.get(radius);
    if (!batch) {
      batch = createInstanceBatch(createDysonGeometry(radius, mergeGeometries), this.dysonMaterial);
      batch.begin();
      this.dysonBatches.set(radius, batch);
      this.starGroup.add(batch.object);
    }
    return batch;
  }

  private createStarNode(star: StarSystem): StarNode3D {
    const yHeight = getDiskHeight(star.id, star.r, star.isHomeworld ? 0.45 : 1.0, star.yOffset ?? 0);
    const spikes = star.isHomeworld || star.spectralType === 'O' || star.spectralType === 'B';
    const node: StarNode3D = {
      position: new THREE.Vector3(star.x, yHeight, star.y),
      yHeight,
      color: new THREE.Color(star.color),
      baseRadius: star.isHomeworld ? 8.2 : Math.max(4.0, star.radius * 1.55),
      spikes,
      haloScale: star.isHomeworld ? 5.6 : spikes ? 4.6 : 3.4,
      dysonTurn: new THREE.Euler(),
      relicTurn: new THREE.Euler(),
    };
    this.starNodes.set(star.id, node);
    return node;
  }

  private createPulsarNode(psr: SimulationSnapshot['pulsars'][number]): {
    group: THREE.Group;
    beamGroup: THREE.Group;
    field: THREE.Object3D;
    maskSphere: THREE.Mesh;
    maskRing: THREE.LineLoop;
    yHeight: number;
  } {
    const yHeight = getDiskHeight(psr.id, psr.r, 0.72, psr.yOffset ?? 0);
    const group = new THREE.Group();
    group.position.set(psr.x, yHeight, psr.y);

    const core = createStarSurface(7.5, 0xbfe3ff);
    core.userData = { kind: 'pulsar', id: psr.id };
    group.add(core);

    const beamGroup = new THREE.Group();
    const north = createBeam(15, 200, 0x38bdf8, 1.5);
    const south = createBeam(15, 200, 0x38bdf8, 1.5);
    south.rotation.x = Math.PI;
    beamGroup.rotation.z = 0.62;
    const field = createMagneticField(7.5, 0x3a8fd6);
    beamGroup.add(north, south, field);
    group.add(beamGroup);

    const maskSphere = new THREE.Mesh(
      new THREE.SphereGeometry(psr.maskRadius, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.022,
        wireframe: true,
        depthWrite: false,
      })
    );
    group.add(maskSphere);

    const maskRing = new THREE.LineLoop(
      this.unitCircleGeo,
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );
    maskRing.scale.setScalar(psr.maskRadius);
    group.add(maskRing);

    this.pulsarGroup.add(group);
    const node = { group, beamGroup, field, maskSphere, maskRing, yHeight };
    this.pulsarNodes.set(psr.id, node);
    return node;
  }

  private createBlackHoleNode(bh: SimulationSnapshot['blackHoles'][number]): {
    group: THREE.Group;
    disk: THREE.Mesh;
    yHeight: number;
  } {
    const yOffset = bh.yOffset ?? 0;
    const yHeight = bh.supermassive ? yOffset : getDiskHeight(bh.id, bh.r, 0.55, yOffset);
    const group = new THREE.Group();
    group.position.set(bh.x, yHeight, bh.y);

    const horizon = new THREE.Mesh(
      new THREE.SphereGeometry(bh.eventHorizonRadius, 24, 24),
      // The traced hole draws its own shadow; there this ball only catches the clicks
      new THREE.MeshBasicMaterial({ color: 0x000000, colorWrite: this.isSoftwareGl, depthWrite: this.isSoftwareGl })
    );
    horizon.userData = { kind: 'black_hole', id: bh.id };
    group.add(horizon);

    let disk: THREE.Mesh;
    if (this.isSoftwareGl) {
      disk = new THREE.Mesh(
        new THREE.PlaneGeometry(bh.accretionRadius * 2.5, bh.accretionRadius * 2.5).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          map: this.accretionTex,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
    } else {
      disk = createBlackHole(bh.eventHorizonRadius * 0.5, bh.accretionRadius * 1.3, 120);
    }
    const tilt = new THREE.Group();
    tilt.rotation.z = bh.supermassive ? 0.16 : 0.38;
    tilt.add(disk);
    group.add(tilt);

    // Behind the hole, or it would wash out the shadow
    const bhGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.starGlowTex,
        color: 0xff9e54,
        transparent: true,
        opacity: bh.supermassive ? 0.3 : 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    bhGlow.renderOrder = -1;
    bhGlow.scale.setScalar(bh.accretionRadius * (bh.supermassive ? 3.4 : 2.9));
    group.add(bhGlow);

    if (bh.supermassive) {
      const j1 = createBeam(18, 520, 0x93c5fd, 0.8);
      const j2 = createBeam(18, 520, 0x93c5fd, 0.8);
      j2.rotation.x = Math.PI;
      tilt.add(j1, j2);
    }

    this.blackHoleGroup.add(group);
    const node = { group, disk, yHeight };
    this.blackHoleNodes.set(bh.id, node);
    return node;
  }

  /** Keeps the centre of the scene in the part of the map that no panel covers. */
  public setViewInset(right: number, bottom: number): void {
    this.insetGoal = { right: Math.max(0, right), bottom: Math.max(0, bottom) };
  }

  private updateViewInset(dtSec: number): void {
    const ease = this.reducedMotion ? 1 : 1 - Math.exp(-6 * dtSec);
    for (const side of ['right', 'bottom'] as const) {
      const diff = this.insetGoal[side] - this.inset[side];
      this.inset[side] = Math.abs(diff) < 0.5 ? this.insetGoal[side] : this.inset[side] + diff * ease;
    }
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    const view = `${w}|${h}|${this.inset.right}|${this.inset.bottom}`;
    if (view === this.appliedView) return;
    this.appliedView = view;
    this.camera.setViewOffset(w, h, this.inset.right / 2, this.inset.bottom / 2, w, h);
  }

  /** Narrow maps see less width, so the overview has to step back. */
  private fitScale(): number {
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    const aspect = (w - this.insetGoal.right) / Math.max(1, h - this.insetGoal.bottom);
    // The visible part is smaller than the whole picture, so distances grow in the same measure
    const cropped = h / Math.max(1, h - this.insetGoal.bottom);
    return THREE.MathUtils.clamp((1.15 / aspect) * cropped, 0.84, 2.7);
  }

  public fitGalaxy(): void {
    this.stopCinematic();
    this.clearAllLocks(true);
    this.flying = true;
    this.targetGoal.set(0, 0, 0);
    this.cameraGoal.set(0, 7800, 10800).multiplyScalar(this.fitScale());
  }

  public setCameraPreset(preset: CameraPreset3D): void {
    this.stopCinematic();
    this.clearAllLocks(true);
    this.flying = true;
    this.targetGoal.set(0, 0, 0);
    if (preset === 'top') {
      this.cameraGoal.set(0, 15800, 400);
    } else if (preset === 'edge') {
      this.cameraGoal.set(0, 900, 14500);
    } else {
      this.cameraGoal.set(0, 7800, 10800);
    }
    this.cameraGoal.multiplyScalar(this.fitScale());
  }

  public focusOn(x: number, y: number, zoom?: number): void {
    this.stopCinematic();
    this.clearAllLocks(true);
    const star = this.latestState?.stars.find(
      (s) => Math.hypot(s.x - x, s.y - y) < 8
    );
    const heightY = star ? this.starNodes.get(star.id)?.yHeight ?? 0 : 0;
    const dist =
      zoom !== undefined ? Math.max(8, Math.min(8200, 1800 / Math.max(0.15, zoom))) : 520;

    this.targetGoal.set(x, heightY, y);
    _dir.subVectors(this.camera.position, this.controls.target).normalize();
    if (_dir.lengthSq() < 0.001) _dir.set(0, 0.65, 0.76).normalize();
    this.cameraGoal.copy(this.targetGoal).addScaledVector(_dir, dist);
    this.flying = true;
  }

  public focusOnPlanet(systemId: string, planetId: string, zoom = 30): void {
    this.stopCinematic();
    this.lockVesselId = null;
    this.enteringVesselLock = false;
    this.lockPlanetRef = { systemId, planetId };
    this.lockPlanetDist = Math.max(5.2, Math.min(60, 260 / Math.max(4, zoom)));
    this.enteringPlanetLock = true;
    this.hasLastTrackedPos = false;
    this.flying = false;
    this.callbacks.onTrackingChange?.({ kind: 'planet', systemId, planetId });
  }

  public focusOnVessel(vesselId: string, dist = 36): void {
    this.stopCinematic();
    this.lockPlanetRef = null;
    this.enteringPlanetLock = false;
    this.lockVesselId = vesselId;
    this.lockVesselDist = Math.max(14, Math.min(180, dist));
    this.enteringVesselLock = true;
    this.hasLastTrackedPos = false;
    this.flying = false;
    this.callbacks.onTrackingChange?.({ kind: 'vessel', vesselId });
  }

  public zoomBy(factor: number): void {
    this.flying = false;
    this.enteringPlanetLock = false;
    this.enteringVesselLock = false;
    if (this.cinematicActive) this.stopCinematic();
    _dir.subVectors(this.camera.position, this.controls.target);
    const nextLen = THREE.MathUtils.clamp(_dir.length() / factor, 1.4, 38000);
    _dir.setLength(nextLen);
    this.camera.position.copy(this.controls.target).add(_dir);
  }

  /** Slides the view sideways (keyboard alternative to dragging). dx/dy are fractions of the view distance. */
  public panBy(dx: number, dy: number): void {
    this.stopCinematic();
    this.clearAllLocks(true);
    this.flying = false;
    const dist = this.camera.position.distanceTo(this.controls.target);
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0).setY(0);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const forward = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), right).normalize();
    const move = right.multiplyScalar(dx * dist).addScaledVector(forward, dy * dist);
    this.controls.target.add(move);
    this.camera.position.add(move);
  }

  /** Camera jumps straight to its destination instead of flying there. */
  public setReducedMotion(on: boolean): void {
    this.reducedMotion = on;
  }

  public setLabelScale(scale: number): void {
    this.labelScale = Math.max(1, Math.min(2, scale));
  }

  public setTool(tool: ObserverTool): void {
    this.activeTool = tool;
    if (tool !== 'wormhole') this.wormholeStartStarId = null;
    this.renderer.domElement.style.cursor = tool === 'select' ? 'grab' : 'crosshair';
  }

  public setWormholeStart(starId: string | null): void {
    this.wormholeStartStarId = starId;
  }

  public setSelected(obj: SelectedObject | null): void {
    this.selected = obj;
  }

  public setVisibility(opts: {
    grid?: boolean;
    signals?: boolean;
    labels?: boolean;
    vessels?: boolean;
    nebulae?: boolean;
    exotics?: boolean;
    territories?: boolean;
    civFilter?: CivId | 'all';
  }): void {
    if (opts.grid !== undefined) {
      this.showGrid = opts.grid;
      this.gridGroup.visible = opts.grid;
    }
    if (opts.signals !== undefined) {
      this.showSignals = opts.signals;
      this.signalGroup.visible = opts.signals;
    }
    if (opts.labels !== undefined) this.showLabels = opts.labels;
    if (opts.vessels !== undefined) {
      this.showVessels = opts.vessels;
      this.vesselGroup.visible = opts.vessels;
    }
    if (opts.nebulae !== undefined) {
      this.showNebulae = opts.nebulae;
      this.nebulaGroup.visible = opts.nebulae;
    }
    if (opts.exotics !== undefined) {
      this.showExotics = opts.exotics;
      this.pulsarGroup.visible = opts.exotics;
      this.blackHoleGroup.visible = opts.exotics;
    }
    if (opts.territories !== undefined) this.showTerritories = opts.territories;
    if (opts.civFilter !== undefined) this.civFilter = opts.civFilter;
  }

  private onWheel = (): void => {
    this.flying = false;
    this.enteringPlanetLock = false;
    this.enteringVesselLock = false;
    if (this.cinematicActive) {
      this.stopCinematic();
    }
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('dblclick', this.onDoubleClick);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
  }

  private updatePointerNdc(e: PointerEvent | MouseEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickObject(tolerancePx = 12): { kind: string; id: string; userData: Record<string, unknown> } | null {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const targets: THREE.Object3D[] = [];
    // Tools act on stars, so ships must not get in the way
    if (this.showVessels && this.activeTool === 'select') {
      for (const node of this.vesselNodes.values()) if (node.rig) targets.push(node.rig.group);
    }
    if (this.showExotics) {
      for (const node of this.pulsarNodes.values()) targets.push(node.group.children[0]);
      for (const node of this.blackHoleNodes.values()) targets.push(node.group.children[0]);
    }
    for (const p of this.activePlanets) targets.push(p.mesh);
    for (const a of this.activeOrbitalAssets) targets.push(a.mesh);

    let starId: string | null = null;
    let starDist = Infinity;
    const { ray } = this.raycaster;
    for (const [id, node] of this.starNodes) {
      if (this.starById.get(id)?.collapsedType) continue;
      if (!ray.intersectSphere(_sphere.set(node.position, node.baseRadius), _v3c)) continue;
      const d = ray.origin.distanceTo(_v3c);
      if (d < starDist) {
        starDist = d;
        starId = id;
      }
    }

    const hits = this.raycaster.intersectObjects(targets, true);
    for (const h of hits) {
      if (h.distance > starDist) break;
      const ud = h.object.userData as Record<string, unknown>;
      if (ud && typeof ud.kind === 'string' && typeof ud.id === 'string') {
        return { kind: ud.kind, id: ud.id, userData: ud };
      }
    }
    if (starId) return { kind: 'star', id: starId, userData: {} };
    return this.pickNearestOnScreen(tolerancePx);
  }

  /** Stars can be 1-2 px wide when zoomed out, so accept a click that lands close enough. */
  private pickNearestOnScreen(
    tolerancePx: number
  ): { kind: string; id: string; userData: Record<string, unknown> } | null {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    let best: { kind: string; id: string; userData: Record<string, unknown> } | null = null;
    let bestScore = Infinity;

    const consider = (pos: THREE.Vector3, kind: string, id: string, userData: Record<string, unknown>, reach: number) => {
      _v3c.copy(pos).project(this.camera);
      if (_v3c.z < -1 || _v3c.z > 1) return;
      const d = Math.hypot((_v3c.x - this.pointerNdc.x) * 0.5 * w, (_v3c.y - this.pointerNdc.y) * 0.5 * h);
      if (d > reach) return;
      const score = d / reach;
      if (score < bestScore) {
        bestScore = score;
        best = { kind, id, userData };
      }
    };

    for (const p of this.activePlanets) {
      consider(p.worldPos, 'planet', String(p.mesh.userData.id), p.mesh.userData, tolerancePx);
    }
    for (const [id, node] of this.starNodes) {
      const star = this.starById.get(id);
      if (!star || star.collapsedType) continue;
      consider(node.position, 'star', id, {}, star.isHomeworld ? tolerancePx * 2 : tolerancePx);
    }
    if (this.showVessels && this.activeTool === 'select') {
      for (const [id, node] of this.vesselNodes) consider(node.worldPos, 'vessel', id, {}, tolerancePx * 0.7);
    }
    if (this.showExotics) {
      for (const [id, node] of this.pulsarNodes) {
        consider(node.group.position, 'pulsar', id, {}, tolerancePx);
      }
      for (const [id, node] of this.blackHoleNodes) {
        consider(node.group.position, 'black_hole', id, {}, tolerancePx * 1.5);
      }
    }
    return best;
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.isDragging = true;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.updatePointerNdc(e);
    const now = performance.now();
    if (now - this.lastRaycastMs < 45) return;
    this.lastRaycastMs = now;

    // Cursor projection on y = 0 galactic plane for telemetry coords
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hitPoint = _v3.set(0, 0, 0);
    this.raycaster.ray.intersectPlane(_planeY0, hitPoint);
    const dist = this.camera.position.distanceTo(this.controls.target);
    const zoomReadout = Math.max(0.1, Math.min(60, 1800 / Math.max(1, dist)));

    let hoveredStar: StarSystem | null = null;
    if (!this.isDragging) {
      const picked = this.pickObject();
      this.hoveredStarId = picked?.kind === 'star' ? picked.id : null;
      this.hoveredVesselId = picked?.kind === 'vessel' ? picked.id : null;
      if (this.hoveredStarId && this.latestState) {
        hoveredStar = this.latestState.stars.find((s) => s.id === this.hoveredStarId) ?? null;
      }
      this.renderer.domElement.style.cursor =
        this.activeTool !== 'select'
          ? 'crosshair'
          : picked
          ? 'pointer'
          : 'grab';
    }

    this.callbacks.onCursorMove?.({ x: hitPoint.x, y: hitPoint.z }, zoomReadout, hoveredStar);
  };

  private onPointerUp = (e: PointerEvent): void => {
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    this.isDragging = false;
    if (moved > 6 || !this.latestState) return;

    this.updatePointerNdc(e);
    const picked = this.pickObject(e.pointerType === 'touch' ? 24 : 12);

    if (this.activeTool !== 'select') {
      // Clicking a planet or station counts as clicking its star
      const starId =
        picked?.kind === 'star' ? picked.id : (picked?.userData.systemId as string | undefined);
      const star = starId ? this.latestState.stars.find((s) => s.id === starId) ?? null : null;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      this.raycaster.ray.intersectPlane(_planeY0, _v3);
      this.callbacks.onToolClick?.(this.activeTool, star, { x: _v3.x, y: _v3.z });
      return;
    }

    if (!picked) {
      this.callbacks.onSelect?.(null);
      return;
    }

    if (picked.kind === 'planet') {
      this.callbacks.onSelect?.({
        kind: 'planet',
        id: picked.id,
        systemId: String(picked.userData.systemId),
      });
    } else if (picked.kind === 'station') {
      this.callbacks.onSelect?.({
        kind: 'station',
        id: picked.id,
        systemId: String(picked.userData.systemId),
        name: String(picked.userData.name),
        assetKind: picked.userData.assetKind as 'station' | 'telescope' | 'harvester' | 'satellite',
        mission: String(picked.userData.mission),
        civId: picked.userData.civId as CivId,
        orbitLabel: String(picked.userData.orbitLabel),
      });
    } else {
      this.callbacks.onSelect?.({
        kind: picked.kind as 'star' | 'pulsar' | 'black_hole' | 'nebula' | 'wormhole' | 'vessel',
        id: picked.id,
      });
    }
  };

  private onDoubleClick = (e: MouseEvent): void => {
    this.updatePointerNdc(e);
    const picked = this.pickObject();
    if (picked?.kind === 'star' && this.latestState) {
      const star = this.latestState.stars.find((s) => s.id === picked.id);
      if (star) {
        this.callbacks.onSelect?.({ kind: 'star', id: star.id });
        this.focusOn(star.x, star.y, 18);
      }
    } else if (picked?.kind === 'planet') {
      this.focusOnPlanet(String(picked.userData.systemId), picked.id, 30);
    }
  };

  public render(state: SimulationSnapshot): void {
    if (this.disposed) return;
    this.latestState = state;

    const nowMs = performance.now();
    const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    const colors = Object.values(state.civilizations).map((c) => c.color).join();
    if (state.seed !== this.currentSeed) {
      this.currentSeed = state.seed;
      for (const s of state.strikes ?? []) this.seenStrikes.add(s.id);
      this.buildSpiralGalaxyBands(state.seed);
      this.rebuildStaticUniverseObjects(state);
    } else if (this.currentColors !== null && colors !== this.currentColors) {
      // Ships, stations and planets carry the colour of their owner
      this.rebuildStaticUniverseObjects(state);
    }
    this.currentColors = colors;

    // 1. Differential rotation of 5,000+ spiral background stars
    for (const band of this.bgBandGroups) {
      band.points.rotation.y = -state.year * band.angularSpeed * 0.6;
    }

    // Build reusable O(1) star lookup map once per frame
    this.starById.clear();
    for (const s of state.stars) this.starById.set(s.id, s);

    // 2. Sync Stars, Territories, Dyson Swarms, Relics & Stems
    const camDist = this.camera.position.distanceTo(this.controls.target);
    let nearestStar: StarSystem | null = null;
    let nearestStarDist = Infinity;

    const civColors = {} as Record<CivId, THREE.Color>;
    for (const civ of Object.values(state.civilizations)) civColors[civ.id] = new THREE.Color(civ.colorHex);
    // Somebody has changed the colours: ships already made would keep the old ones
    const livery = Object.values(state.civilizations).map((c) => c.colorHex).join();
    if (this.livery && livery !== this.livery) for (const node of this.vesselNodes.values()) this.dropVesselRig(node);
    this.livery = livery;
    const selectedStarId = this.selected?.kind === 'star' ? this.selected.id : null;

    for (const batch of this.starBatches()) batch.begin();
    this.starStems.begin();
    // Seen from afar stars would shrink to nothing, so their glow grows with the distance
    const farGlow = THREE.MathUtils.clamp((camDist - 2500) / 6000, 0, 1);

    for (const star of state.stars) {
      const node = this.starNodes.get(star.id) ?? this.createStarNode(star);
      const pos = node.position.set(star.x, node.yHeight, star.y);

      const d = pos.distanceTo(this.controls.target);
      if (d < nearestStarDist) {
        nearestStarDist = d;
        nearestStar = star;
      }
      if (star.collapsedType) continue;

      const isFocused = this.hoveredStarId === star.id || selectedStarId === star.id;
      const matchesFilter = this.civFilter === 'all' || star.ownerId === this.civFilter || isFocused;

      const upClose = star.id === this.activeDetailSystemId && this.systemDetailGroup.visible;

      this.starBodies.push(pos, node.baseRadius, node.color);

      // Halo, with a pulse while the star is newborn
      if (matchesFilter || camDist < 9500) {
        const isNewborn = star.bornYear !== undefined && state.year - star.bornYear < 20;
        const pulse = isNewborn ? 1.4 + 0.35 * Math.sin(nowMs * 0.008) : 1.0;
        // Up close the halo steps aside so the boiling surface can be seen
        const alpha = (upClose ? 0.3 : 1) * (matchesFilter ? (isNewborn ? 0.85 : star.isHomeworld ? 0.58 + farGlow * 0.3 : 0.36 + farGlow * 0.3) : 0.1);
        (node.spikes ? this.starSpikes : this.starHalos).push(
          pos,
          node.baseRadius * node.haloScale * pulse * (1 + farGlow * 1.3),
          node.color,
          alpha
        );
      }

      // Territory halo on owned stars
      if (this.showTerritories && star.ownerId && matchesFilter && camDist < 16000 && camDist > 170) {
        this.starRings.push(pos, star.isHomeworld ? 78 : 42, civColors[star.ownerId]);
      }

      // Vertical stem to galactic plane (prominent for homeworlds/hovered/selected)
      if (star.isHomeworld || isFocused || (star.ownerId && matchesFilter && camDist < 5200)) {
        const color = star.isHomeworld ? HOME_STEM_COLOR : STEM_COLOR;
        const alpha = star.isHomeworld ? 0.42 : 0.16;
        this.starStems.push(star.x, node.yHeight, star.y, color, alpha);
        this.starStems.push(star.x, 0, star.y, color, alpha);
      }

      // Dyson swarm hoops
      if (star.dysonProgress >= 0.08) {
        node.dysonTurn.y += dtSec * 0.45;
        node.dysonTurn.z += dtSec * 0.18;
        this.dysonBatchFor(node.baseRadius).push(
          pos,
          // Next to its planets it gathers around the star, or the panels would hide them
          (0.65 + star.dysonProgress * 0.55) * (upClose ? 0.55 : 1),
          WHITE,
          1,
          _quat.setFromEuler(node.dysonTurn)
        );
      }

      // Derelict relic beacon
      if (star.derelictCount > 0) {
        node.relicTurn.y += dtSec * 1.4;
        this.starRelics.push(
          _v3.set(star.x + node.baseRadius * 2.4, node.yHeight + node.baseRadius * 1.4, star.y),
          node.baseRadius * 0.9,
          WHITE,
          1,
          _quat.setFromEuler(node.relicTurn)
        );
      }
    }

    for (const batch of this.starBatches()) batch.end();
    this.starStems.end();

    cosmicClock.value = nowMs * 0.001;

    this.dropMissing(this.pulsarNodes, state.pulsars, this.pulsarGroup);
    this.dropMissing(this.blackHoleNodes, state.blackHoles, this.blackHoleGroup);
    if (this.starNodes.size > state.stars.length) {
      for (const id of this.starNodes.keys()) if (!this.starById.has(id)) this.starNodes.delete(id);
    }

    // 3. Sync Pulsars & rotating radiation beams
    for (const psr of state.pulsars) {
      const node = this.pulsarNodes.get(psr.id) ?? this.createPulsarNode(psr);
      node.group.position.set(psr.x, node.yHeight, psr.y);
      node.beamGroup.rotation.y = psr.spinAngle;
      node.maskSphere.visible = camDist < 6800;
      node.maskRing.visible = camDist < 6800;
      // From afar the field lines are smaller than a pixel
      node.field.visible = camDist < 2600;
    }

    // 4. Sync Black Holes & spinning accretion disks
    for (const bh of state.blackHoles) {
      const node = this.blackHoleNodes.get(bh.id) ?? this.createBlackHoleNode(bh);
      node.group.position.set(bh.x, node.yHeight, bh.y);
      node.disk.rotation.y += dtSec * (bh.supermassive ? 0.22 : 0.72);
    }

    // 5. Sync Nebulae
    for (const neb of state.nebulae) {
      const node = this.nebulaNodes.get(neb.id);
      if (node) node.group.position.set(neb.x, node.yHeight, neb.y);
    }

    // 6. Sync Einstein-Rosen 3D arched wormhole bridges
    this.syncWormholes(state);

    // 7. Sync 3D Signal wavefronts & laser cones
    this.syncSignals(state);

    // 8. Sync 3D Vessels, trails & mission trajectories
    this.syncVessels(state, dtSec);

    // 9. Deep 3D Planetary System View when camera approaches a star
    const detailStar =
      nearestStar && !nearestStar.collapsedType && (nearestStarDist < 260 || this.lockPlanetRef?.systemId === nearestStar.id)
        ? nearestStar
        : this.lockPlanetRef
        ? state.stars.find((s) => s.id === this.lockPlanetRef!.systemId) ?? null
        : null;

    if (detailStar) {
      const starNode = this.starNodes.get(detailStar.id);
      const sy = starNode?.yHeight ?? 0;
      if (this.activeDetailSystemId !== detailStar.id || this.activeDetailLook !== this.detailLook(detailStar, state)) {
        this.buildSystemDetail(detailStar, state);
      }
      this.systemDetailGroup.visible = true;
      this.systemDetailGroup.position.set(detailStar.x, sy, detailStar.y);
      this.detailStarPos.set(detailStar.x, sy, detailStar.y);

      for (let i = 0; i < detailStar.planets.length; i++) {
        const pd = detailStar.planets[i];
        const pm = this.activePlanets[i];
        if (!pm) continue;
        const px = Math.cos(pd.angle) * pd.orbitRadius;
        const pz = Math.sin(pd.angle) * pd.orbitRadius;
        pm.group.position.set(px, 0, pz);
        pm.mesh.rotation.y += dtSec * (pd.homeworld ? 0.35 : 0.2);
        if (pm.clouds) pm.clouds.rotation.y += dtSec * 0.46;
        pm.worldPos.set(detailStar.x + px, sy, detailStar.y + pz);

        for (let m = 0; m < pd.moons.length; m++) {
          const md = pd.moons[m];
          const mm = pm.moons[m];
          if (mm) {
            mm.position.set(
              Math.cos(md.angle) * md.orbitRadius,
              Math.sin(md.angle * 0.5) * 0.35,
              Math.sin(md.angle) * md.orbitRadius
            );
          }
        }
      }

      // Orbit composite stations/telescopes/harvesters/satellites around the homeworld or star
      const homePlanetIdx = detailStar.planets.findIndex((p) => p.homeworld);
      const hostPlanet = homePlanetIdx >= 0 ? detailStar.planets[homePlanetIdx] : detailStar.planets[0];
      const hostX = hostPlanet ? Math.cos(hostPlanet.angle) * hostPlanet.orbitRadius : 0;
      const hostZ = hostPlanet ? Math.sin(hostPlanet.angle) * hostPlanet.orbitRadius : 0;
      const hostR = hostPlanet?.radius ?? 2;

      const t = nowMs * 0.001;
      for (let i = 0; i < this.activeOrbitalAssets.length; i++) {
        const a = this.activeOrbitalAssets[i];
        const ang = t * (a.assetKind === 'satellite' ? 1.1 : a.assetKind === 'station' ? 0.55 : 0.3) + i * 1.37;
        const orbR =
          a.assetKind === 'satellite'
            ? hostR * 1.48 + (i % 3) * 0.25
            : a.assetKind === 'station'
            ? hostR * 2.15 + (i % 2) * 0.45
            : a.assetKind === 'telescope'
            ? hostR * 2.9
            : 18 + (i % 3) * 4.5;
        const oy = Math.sin(ang * 0.9 + i) * (a.assetKind === 'satellite' ? 0.55 : 0.85);
        const ax = (a.assetKind === 'harvester' ? 0 : hostX) + Math.cos(ang) * orbR;
        const az = (a.assetKind === 'harvester' ? 0 : hostZ) + Math.sin(ang) * orbR;
        a.mesh.position.set(ax, oy, az);
        a.mesh.rotation.y += dtSec * 0.8;
        a.worldPos.set(detailStar.x + ax, sy + oy, detailStar.y + az);
      }
    } else {
      this.systemDetailGroup.visible = false;
    }

    this.syncStrikes(state, nowMs);
    this.syncThreat(state, nowMs);

    // 10. Event cinematic sweep, seamless moving planet lock-on, or smooth fly-to transition
    if (this.cinematicActive) {
      this.cinematicElapsed += dtSec;
      const t = Math.min(1, this.cinematicElapsed / this.cinematicDuration);
      if (this.cinematicSystemId) {
        const star = state.stars.find((s) => s.id === this.cinematicSystemId);
        if (star) {
          const sy = this.starNodes.get(star.id)?.yHeight ?? 0;
          this.cinematicTarget.set(star.x, sy, star.y);
        }
      }
      // Smooth ease-in-out dramatic orbital arc
      const ease = this.reducedMotion ? 0 : t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const angle = this.cinematicBaseAngle + ease * Math.PI * 0.92;
      const zoomWave = Math.sin(t * Math.PI);
      const radius = this.cinematicRadius * (1.55 - 0.78 * zoomWave);
      const elevation = radius * (0.42 + 0.14 * Math.cos(t * Math.PI * 1.1));

      _v3.set(
        this.cinematicTarget.x + Math.cos(angle) * radius,
        this.cinematicTarget.y + elevation,
        this.cinematicTarget.z + Math.sin(angle) * radius
      );
      const alpha = 1 - Math.exp(-3.4 * dtSec);
      this.controls.target.lerp(this.cinematicTarget, alpha);
      this.camera.position.lerp(_v3, alpha);

      if (t >= 1) {
        this.stopCinematic();
      }
    } else if (this.lockPlanetRef) {
      const targetPlanet = this.activePlanets.find(
        (p) => p.systemId === this.lockPlanetRef!.systemId && p.id === this.lockPlanetRef!.planetId
      );
      if (targetPlanet) {
        if (this.hasLastTrackedPos) {
          // Translate both camera & target by planet delta so user can freely orbit 360°
          _v3.subVectors(targetPlanet.worldPos, this.lastTrackedPos);
          this.controls.target.add(_v3);
          this.camera.position.add(_v3);
        }
        this.lastTrackedPos.copy(targetPlanet.worldPos);
        this.hasLastTrackedPos = true;

        if (this.enteringPlanetLock) {
          const alphaT = 1 - Math.exp(-6.5 * dtSec);
          const alphaC = 1 - Math.exp(-4.2 * dtSec);
          this.controls.target.lerp(targetPlanet.worldPos, this.reducedMotion ? 1 : alphaT);
          _v3.copy(targetPlanet.worldPos).addScaledVector(_v3b.set(0.5, 0.45, 0.74).normalize(), this.lockPlanetDist);
          this.camera.position.lerp(_v3, this.reducedMotion ? 1 : alphaC);
          if (
            this.controls.target.distanceTo(targetPlanet.worldPos) < 0.45 &&
            this.camera.position.distanceTo(_v3) < 0.9
          ) {
            this.enteringPlanetLock = false;
          }
        }
      }
    } else if (this.lockVesselId) {
      const targetVessel = this.vesselNodes.get(this.lockVesselId);
      if (!targetVessel) {
        this.clearAllLocks(true);
      } else {
        if (this.hasLastTrackedPos) {
          _v3.subVectors(targetVessel.worldPos, this.lastTrackedPos);
          this.controls.target.add(_v3);
          this.camera.position.add(_v3);
        }
        this.lastTrackedPos.copy(targetVessel.worldPos);
        this.hasLastTrackedPos = true;

        if (this.enteringVesselLock) {
          const alphaT = 1 - Math.exp(-6.5 * dtSec);
          const alphaC = 1 - Math.exp(-4.2 * dtSec);
          this.controls.target.lerp(targetVessel.worldPos, this.reducedMotion ? 1 : alphaT);
          _v3
            .copy(targetVessel.worldPos)
            .addScaledVector(_v3b.set(0.62, 0.42, 0.66).normalize(), this.lockVesselDist);
          this.camera.position.lerp(_v3, this.reducedMotion ? 1 : alphaC);
          if (
            this.controls.target.distanceTo(targetVessel.worldPos) < 0.8 &&
            this.camera.position.distanceTo(_v3) < 1.6
          ) {
            this.enteringVesselLock = false;
          }
        }
      }
    } else if (this.flying) {
      const alpha = this.reducedMotion ? 1 : 1 - Math.exp(-5.5 * dtSec);
      this.controls.target.lerp(this.targetGoal, alpha);
      this.camera.position.lerp(this.cameraGoal, alpha);
      if (
        this.camera.position.distanceTo(this.cameraGoal) < 4 &&
        this.controls.target.distanceTo(this.targetGoal) < 2
      ) {
        this.flying = false;
      }
    }

    this.controls.update();
    this.updateViewInset(dtSec);

    // Update selection & hover rings
    this.updateSelectionRings(state, nowMs * 0.001);

    // Subtle differential drift on volumetric spiral dust haze
    this.galacticDustGroup.rotation.y = -state.year * 0.000032;

    this.drawFrame();

    // Throttle crisp 2D projected HUD labels to ~30 Hz for lower CPU overhead
    if (nowMs - this.lastLabelDrawMs >= 32) {
      this.lastLabelDrawMs = nowMs;
      this.renderProjectedLabels(state);
    }

    // Emit live rolling FPS every 450 ms
    this.fpsFrames++;
    const fpsElapsed = nowMs - this.fpsWindowStartMs;
    if (fpsElapsed >= 450) {
      const fps = Math.round((this.fpsFrames * 1000) / fpsElapsed);
      this.fpsFrames = 0;
      this.fpsWindowStartMs = nowMs;
      this.callbacks.onFpsUpdate?.(fps);
    }
  }

  private syncWormholes(state: SimulationSnapshot): void {
    const key = state.wormholes.map((w) => w.id).join('|');
    if (key !== this.wormholeKey) {
      this.wormholeKey = key;
      for (const obj of this.wormholeLines) this.wormholeGroup.remove(obj);
      this.wormholeLines = [];

      for (const wh of state.wormholes) {
        const sa = state.stars.find((s) => s.id === wh.systemAId);
        const sb = state.stars.find((s) => s.id === wh.systemBId);
        if (!sa || !sb) continue;
        const ya = this.starNodes.get(sa.id)?.yHeight ?? 0;
        const yb = this.starNodes.get(sb.id)?.yHeight ?? 0;
        const p0 = new THREE.Vector3(sa.x, ya, sa.y);
        const p2 = new THREE.Vector3(sb.x, yb, sb.y);
        const dist = p0.distanceTo(p2);
        const p1 = new THREE.Vector3((sa.x + sb.x) / 2, Math.max(ya, yb) + Math.min(720, dist * 0.34), (sa.y + sb.y) / 2);

        const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 48, 3.8, 8, false),
          new THREE.MeshBasicMaterial({
            color: 0xe2e8f0,
            transparent: true,
            opacity: 0.45,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        const ringGeo = new THREE.TorusGeometry(22, 1.8, 10, 32);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.85 });
        const rA = new THREE.Mesh(ringGeo, ringMat);
        rA.position.copy(p0);
        const rB = new THREE.Mesh(ringGeo, ringMat);
        rB.position.copy(p2);

        this.wormholeGroup.add(tube, rA, rB);
        this.wormholeLines.push(tube, rA, rB);
      }
    }
  }

  private disposeSignalNode(node: SignalNode3D): void {
    this.signalGroup.remove(node.group);
    if (node.sphere) (node.sphere.material as THREE.Material).dispose();
    if (node.ring) (node.ring.material as THREE.Material).dispose();
    if (node.ray) (node.ray.material as THREE.Material).dispose();
    if (node.cone) (node.cone.material as THREE.Material).dispose();
  }

  private syncSignals(state: SimulationSnapshot): void {
    const aliveIds = new Set<string>();
    if (!this.showSignals) {
      this.signalGroup.visible = false;
      return;
    }
    this.signalGroup.visible = true;

    // Prioritize supernovae + most recent signals and cap count to prevent visual washout & GPU overdraw
    const filtered = state.signals.filter(
      (sig) => this.civFilter === 'all' || !sig.originCivId || sig.originCivId === this.civFilter
    );
    const supernovae = filtered.filter((s) => s.kind === 'supernova_front');
    const others = filtered.filter((s) => s.kind !== 'supernova_front').slice(-10);
    const visibleSignals = [...supernovae, ...others];

    for (const sig of visibleSignals) {
      aliveIds.add(sig.id);
      const colInt = parseInt(sig.color.replace('#', ''), 16);
      const life = Math.max(0, 1 - sig.radius / sig.maxRadius);
      const starNode = this.starNodes.get(sig.originSystemId);
      const sy = starNode?.yHeight ?? 0;

      let node = this.signalNodes.get(sig.id);
      if (!node) {
        const group = new THREE.Group();
        if (sig.kind === 'laser_beam' && sig.targetAngle !== undefined) {
          // Crisp razor-thin directional laser ray + subtle slender halo cone
          const ray = new THREE.Line(
            this.signalRayGeo,
            new THREE.LineBasicMaterial({
              color: colInt,
              transparent: true,
              opacity: 0.48,
              depthWrite: false,
            })
          );
          const cone = new THREE.Mesh(
            this.signalConeGeo,
            new THREE.MeshBasicMaterial({
              color: colInt,
              transparent: true,
              opacity: 0.08,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          group.add(ray, cone);
          node = { group, ray, cone, kind: sig.kind };
        } else {
          // Ultra-clean hairline wavefront circle (no blinding stacked additive spheres/doughnuts)
          const ring = new THREE.LineLoop(
            this.unitCircleGeo,
            new THREE.LineBasicMaterial({
              color: colInt,
              transparent: true,
              opacity: sig.kind === 'supernova_front' ? 0.42 : 0.24,
              depthWrite: false,
            })
          );
          group.add(ring);
          let sphere: THREE.Mesh | undefined;
          if (sig.kind === 'supernova_front') {
            sphere = new THREE.Mesh(
              this.signalWireGeo,
              new THREE.MeshBasicMaterial({
                color: colInt,
                transparent: true,
                opacity: 0.06,
                wireframe: true,
                depthWrite: false,
              })
            );
            group.add(sphere);
          }
          node = { group, ring, sphere, kind: sig.kind };
        }
        this.signalGroup.add(group);
        this.signalNodes.set(sig.id, node);
      }

      node.group.position.set(sig.originX, sy, sig.originY);
      if (sig.kind === 'laser_beam' && sig.targetAngle !== undefined) {
        const yaw = Math.atan2(Math.cos(sig.targetAngle), Math.sin(sig.targetAngle));
        const len = Math.max(10, Math.min(sig.radius, 1800));
        if (node.ray) {
          node.ray.rotation.y = yaw;
          node.ray.scale.set(1, 1, len);
          (node.ray.material as THREE.LineBasicMaterial).opacity = Math.max(0.08, life * 0.45);
        }
        if (node.cone) {
          const slenderRadius = Math.min(20, Math.max(3, len * 0.016));
          node.cone.rotation.y = yaw;
          node.cone.scale.set(slenderRadius, slenderRadius, len);
          (node.cone.material as THREE.MeshBasicMaterial).opacity = Math.max(0.02, life * 0.09);
        }
      } else {
        if (node.ring) {
          node.ring.scale.setScalar(sig.radius);
          (node.ring.material as THREE.LineBasicMaterial).opacity =
            (sig.kind === 'supernova_front' ? 0.45 : 0.26) * life;
        }
        if (node.sphere) {
          node.sphere.scale.setScalar(sig.radius);
          (node.sphere.material as THREE.MeshBasicMaterial).opacity = 0.06 * life;
        }
      }
    }

    for (const [id, node] of this.signalNodes) {
      if (!aliveIds.has(id)) {
        this.disposeSignalNode(node);
        this.signalNodes.delete(id);
      }
    }
  }

  private syncVessels(state: SimulationSnapshot, dtSec: number): void {
    const shimmerBase = performance.now() * 0.012;
    flameClock.value = performance.now() * 0.001;
    const aliveIds = new Set<string>();
    const near: Array<{ v: Vessel; node: VesselNode3D; dist: number; lookY: number; size: number }> = [];
    const colors = {} as Record<CivId, THREE.Color>;
    for (const civ of Object.values(state.civilizations)) colors[civ.id] = new THREE.Color(civ.colorHex);
    const selectedId = this.selected?.kind === 'vessel' ? this.selected.id : null;

    this.vesselDots.begin();
    this.vesselTrails.begin();
    this.vesselPaths.begin();

    for (const v of state.vessels) {
      if (v.arrived || v.destroyed) continue;
      if (this.civFilter !== 'all' && v.civId && v.civId !== this.civFilter) continue;
      aliveIds.add(v.id);

      let node = this.vesselNodes.get(v.id);
      if (!node) {
        node = { worldPos: new THREE.Vector3(), rig: null };
        this.vesselNodes.set(v.id, node);
      }

      const targetStar = this.starById.get(v.toSystemId);
      const fromStar = v.fromSystemId ? this.starById.get(v.fromSystemId) : undefined;
      const yFrom = fromStar ? this.starNodes.get(fromStar.id)?.yHeight ?? 0 : 0;
      const yTo = targetStar ? this.starNodes.get(targetStar.id)?.yHeight ?? 0 : 0;
      const totalDist =
        fromStar && targetStar
          ? Math.max(1, Math.hypot(targetStar.x - fromStar.x, targetStar.y - fromStar.y))
          : 1;
      const computeYAt = (px: number, py: number): number => {
        if (!fromStar || !targetStar) return yTo;
        const rem = Math.hypot(targetStar.x - px, targetStar.y - py);
        const prog = THREE.MathUtils.clamp(1 - rem / totalDist, 0, 1);
        return THREE.MathUtils.lerp(yFrom, yTo, prog);
      };
      const vy = computeYAt(v.x, v.y);
      node.worldPos.set(v.x, vy, v.y);
      if (!this.showVessels) continue;

      // Ships in focus always get their model; the rest compete by distance
      const focused = v.id === selectedId || v.id === this.hoveredVesselId || v.id === this.lockVesselId;
      const camD = this.camera.position.distanceTo(node.worldPos);
      if (camD < VESSEL_DETAIL_DIST * (node.rig ? 1.2 : 1)) {
        near.push({
          v,
          node,
          dist: focused ? -1 : camD,
          lookY: targetStar ? computeYAt(v.x + v.vx, v.y + v.vy) : vy,
          // Inside a system ships shrink, or they would be bigger than its planets
          size: v.id === this.lockVesselId ? 1 : shipSize(v, fromStar, targetStar),
        });
      }

      const isAttack = v.kind === 'rkv';
      const color = isAttack ? VESSEL_ATTACK_COLOR : v.civId ? colors[v.civId] : VESSEL_NEUTRAL_COLOR;
      this.vesselDots.push(v.x, vy, v.y, color, 0.95);

      const alpha = isAttack ? 0.72 : 0.42;
      let px = 0;
      let py = 0;
      let pz = 0;
      for (let i = 0; i <= v.trail.length; i++) {
        const tp = v.trail[i] ?? v;
        const ty = tp === v ? vy : computeYAt(tp.x, tp.y);
        if (i > 0) {
          this.vesselTrails.push(px, py, pz, color, alpha);
          this.vesselTrails.push(tp.x, ty, tp.y, color, alpha);
        }
        px = tp.x;
        py = ty;
        pz = tp.y;
      }

      // Planned route of the hovered or selected ship
      if (targetStar && (v.id === selectedId || v.id === this.hoveredVesselId)) {
        this.vesselPaths.push(v.x, vy, v.y, color, 0.42);
        this.vesselPaths.push(targetStar.x, yTo, targetStar.y, color, 0.42);
      }
    }

    this.vesselDots.end();
    this.vesselTrails.end();
    this.vesselPaths.end();

    near.sort((a, b) => a.dist - b.dist);
    const detailed = new Set<VesselNode3D>();
    let built = 0;
    for (const { v, node, lookY, size } of near.slice(0, MAX_DETAILED_VESSELS)) {
      detailed.add(node);
      if (!node.rig) {
        if (built >= MAX_RIGS_PER_FRAME) continue;
        built++;
        node.rig = this.createVesselMesh(v, v.civId ? state.civilizations[v.civId] : null);
        this.vesselGroup.add(node.rig.group);
      }
      const { group, spinners, plumes } = node.rig;
      group.position.copy(node.worldPos);
      group.scale.setScalar(size);
      if (v.kind === 'asteroid') {
        group.rotation.x += dtSec * 0.6;
        group.rotation.y += dtSec * 0.48;
      } else {
        group.lookAt(_v3.set(v.x + v.vx, lookY, v.y + v.vy));
      }
      for (const s of spinners) {
        if (s.axis === 'z') s.obj.rotation.z += dtSec * s.speed;
        else s.obj.rotation.y += dtSec * s.speed;
      }
      const shimmer = 0.88 + Math.sin(shimmerBase + v.x) * 0.14;
      for (const p of plumes) p.scale.set(1, 1, shimmer);
    }

    for (const [id, node] of this.vesselNodes) {
      if (node.rig && !detailed.has(node)) this.dropVesselRig(node);
      if (!aliveIds.has(id)) this.vesselNodes.delete(id);
    }
  }

  private updateSelectionRings(state: SimulationSnapshot, nowSec: number): void {
    const pulse = 1 + Math.sin(nowSec * 3.5) * 0.06;
    if (this.hoveredStarId) {
      const sn = this.starNodes.get(this.hoveredStarId);
      if (sn) {
        this.hoverRing.visible = true;
        this.hoverRing.position.copy(sn.position);
        this.hoverRing.scale.setScalar(sn.baseRadius * 3.1);
      }
    } else {
      this.hoverRing.visible = false;
    }

    if (!this.selected) {
      this.selectionRing.visible = false;
      return;
    }
    if (this.selected.kind === 'star') {
      const sn = this.starNodes.get(this.selected.id);
      if (sn) {
        this.selectionRing.visible = true;
        this.selectionRing.position.copy(sn.position);
        this.selectionRing.scale.setScalar(sn.baseRadius * 3.7 * pulse);
      }
    } else if (this.selected.kind === 'vessel') {
      const vn = this.vesselNodes.get(this.selected.id);
      if (vn) {
        this.selectionRing.visible = true;
        this.selectionRing.position.copy(vn.worldPos);
        this.selectionRing.scale.setScalar(26 * pulse);
      }
    } else if (this.selected.kind === 'planet') {
      const selPlanet = this.selected;
      const pm = this.activePlanets.find(
        (p) => p.systemId === selPlanet.systemId && p.id === selPlanet.id
      );
      if (pm) {
        this.selectionRing.visible = true;
        this.selectionRing.position.copy(pm.worldPos);
        this.selectionRing.scale.setScalar(4.2 * pulse);
      }
    } else if (this.selected.kind === 'black_hole') {
      const bh = this.blackHoleNodes.get(this.selected.id);
      const data = state.blackHoles.find((b) => b.id === this.selected!.id);
      if (bh && data) {
        this.selectionRing.visible = true;
        this.selectionRing.position.copy(bh.group.position);
        this.selectionRing.scale.setScalar(data.accretionRadius * 1.15 * pulse);
      }
    } else if (this.selected.kind === 'pulsar') {
      const pn = this.pulsarNodes.get(this.selected.id);
      if (pn) {
        this.selectionRing.visible = true;
        this.selectionRing.position.copy(pn.group.position);
        this.selectionRing.scale.setScalar(34 * pulse);
      }
    } else {
      this.selectionRing.visible = false;
    }

    // Highlight wormhole start if placing bridge
    if (this.wormholeStartStarId) {
      const sn = this.starNodes.get(this.wormholeStartStarId);
      if (sn) {
        this.selectionRing.visible = true;
        this.selectionRing.position.copy(sn.position);
        this.selectionRing.scale.setScalar(sn.baseRadius * 4.4 * pulse);
      }
    }
  }

  private renderProjectedLabels(state: SimulationSnapshot): void {
    const ctx = this.labelCtx;
    const w = this.labelCanvas.clientWidth || 1;
    const h = this.labelCanvas.clientHeight || 1;
    ctx.clearRect(0, 0, w, h);
    if (!this.showLabels) return;

    const camDist = this.camera.position.distanceTo(this.controls.target);
    const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

    let activeFont = '';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(5, 7, 11, 0.85)';

    /** Draws a name in the first free spot among the given vertical offsets; forced ones always show. */
    const drawLabel = (
      worldPos: THREE.Vector3,
      label: string,
      color: string,
      baseSizePx: number,
      offsetsPx: number | number[],
      force = false,
      weight = 500
    ) => {
      const text = localize(label);
      const sizePx = Math.round(Math.max(12, baseSizePx + 1) * this.labelScale);
      _v3c.copy(worldPos).project(this.camera);
      if (_v3c.z < -1 || _v3c.z > 1) return;
      const sx = (_v3c.x * 0.5 + 0.5) * w;
      const baseY = (-_v3c.y * 0.5 + 0.5) * h;
      if (sx < -40 || sx > w + 40 || baseY < -40 || baseY > h + 40) return;

      const font = `${weight} ${sizePx}px "IBM Plex Sans", system-ui, sans-serif`;
      if (font !== activeFont) {
        activeFont = font;
        ctx.font = font;
      }
      const bw = ctx.measureText(text).width + 12;
      const bh = sizePx + 6;
      const offsets = Array.isArray(offsetsPx) ? offsetsPx : [offsetsPx];
      let sy: number | null = null;
      for (const dy of offsets) {
        const y = baseY + dy;
        const taken = placed.some(
          (r) => sx - bw / 2 < r.x2 && sx + bw / 2 > r.x1 && y - bh / 2 < r.y2 && y + bh / 2 > r.y1
        );
        if (!taken) {
          sy = y;
          break;
        }
      }
      if (sy === null) {
        if (!force) return;
        sy = baseY + offsets[0];
      }
      placed.push({ x1: sx - bw / 2, y1: sy - bh / 2, x2: sx + bw / 2, y2: sy + bh / 2 });
      ctx.strokeText(text, sx, sy);
      ctx.fillStyle = color;
      ctx.fillText(text, sx, sy);
    };

    if (this.threat && state.guardian) {
      const { name, color } = THREATS[state.guardian.threat];
      drawLabel(_v3b.copy(this.threat.group.position).setY(this.threat.group.position.y + this.threat.group.scale.y), name, color, 18, [-16, -40], true, 700);
    }

    // From afar, the capitals and the galaxies are what matters
    const overview = camDist > 4200;
    if (overview) {
      for (const star of state.stars) {
        if (!star.isHomeworld || star.collapsedType) continue;
        if (this.civFilter !== 'all' && star.ownerId !== this.civFilter) continue;
        const node = this.starNodes.get(star.id);
        const home = Object.values(state.civilizations).find((c) => c.homeSystemId === star.id);
        if (node && home) {
          drawLabel(node.position, home.shortName, star.ownerId ? home.color : '#A9B8CB', 18, [-24, 26, -46], true, 600);
        }
      }
      for (const gal of GALAXIES) {
        _v3b.set(gal.cx, gal.yOffset, gal.cy);
        drawLabel(_v3b, gal.name, '#C3CFDD', 12, [30, 50, -40, 70]);
      }
    }

    // Priority 1: Homeworlds, hovered, selected, owned stars
    for (const star of state.stars) {
      if (star.collapsedType) continue;
      const isHovered = this.hoveredStarId === star.id;
      const isSel = this.selected?.kind === 'star' && this.selected.id === star.id;
      const matchesFilter = this.civFilter === 'all' || star.ownerId === this.civFilter || isHovered || isSel;
      if (!matchesFilter) continue;

      const show =
        (star.isHomeworld && !overview) ||
        isHovered ||
        isSel ||
        (Boolean(star.ownerId) && camDist < 6000) ||
        camDist < 2400;
      if (!show || camDist < 90) continue;

      const sn = this.starNodes.get(star.id);
      if (!sn) continue;
      const label =
        star.isHomeworld && star.ownerId
          ? `${state.civilizations[star.ownerId].shortName}, ${star.catalogName}`
          : star.catalogName;
      drawLabel(
        sn.position,
        label,
        star.ownerId ? state.civilizations[star.ownerId].color : '#CBD5E1',
        star.isHomeworld ? 15 : 11,
        star.isHomeworld ? [-22, 24] : [-15, 16],
        star.isHomeworld || isHovered || isSel,
        star.isHomeworld ? 600 : 500
      );
    }

    // Priority 2: Exotic objects (Galactic SMBHs, stellar BHs, pulsars)
    if (this.showExotics && camDist > 110) {
      for (const bh of state.blackHoles) {
        if (overview) break;
        const bn = this.blackHoleNodes.get(bh.id);
        if (bn) drawLabel(bn.group.position, bh.name, '#FBBF24', 11, [20, -20], bh.supermassive);
      }
      for (const psr of state.pulsars) {
        if (overview) break;
        const pn = this.pulsarNodes.get(psr.id);
        if (pn) drawLabel(pn.group.position, psr.name, '#7DD3FC', 10, 16);
      }
    }

    // Priority 3: Deep planetary system planets & orbital assets
    if (this.systemDetailGroup.visible && camDist < 420) {
      for (const p of this.activePlanets) {
        drawLabel(p.worldPos, p.name, '#E2E8F0', 11, -16);
      }
      if (camDist < 130) {
        for (const a of this.activeOrbitalAssets) {
          drawLabel(a.worldPos, a.name, '#7DD3FC', 10, -12);
        }
      }
    }

    // Priority 4: Active vessels with ETA when close/hovered/selected
    if (this.showVessels && camDist < 4400) {
      let count = 0;
      for (const v of state.vessels) {
        if (v.arrived || v.destroyed || count > 24) continue;
        const vn = this.vesselNodes.get(v.id);
        if (!vn) continue;
        const isSel = this.selected?.kind === 'vessel' && this.selected.id === v.id;
        const isHov = this.hoveredVesselId === v.id;
        if (!isSel && !isHov && camDist > 2100) continue;
        const civ = v.civId ? state.civilizations[v.civId] : null;
        let label = getVesselDisplayName(v, civ?.shortName);
        if (isSel || isHov) {
          const target = state.stars.find((s) => s.id === v.toSystemId);
          if (target) {
            const distUnits = Math.hypot(target.x - v.x, target.y - v.y);
            const eta = Math.max(1, Math.round((distUnits * LY_PER_UNIT) / Math.max(0.05, v.speedC)));
            label = `${label} · llega en ${eta} ${eta === 1 ? 'año' : 'años'}`;
          }
        }
        drawLabel(
          vn.worldPos,
          label,
          v.kind === 'rkv' ? '#FDA4AF' : civ?.color ?? '#CBD5E1',
          10,
          -14,
          isSel || isHov
        );
        count++;
      }
    }
  }

  public destroy(): void {
    this.threat?.dispose();
    this.disposed = true;
    cancelAnimationFrame(this.pendingRenderRaf);
    this.resizeObserver?.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('dblclick', this.onDoubleClick);
    dom.removeEventListener('wheel', this.onWheel);
    this.controls.dispose();
    this.starGeo.dispose();
    for (const batch of this.starBatches()) batch.dispose();
    this.unitCircleGeo.dispose();
    this.signalWireGeo.dispose();
    this.signalRayGeo.dispose();
    this.signalConeGeo.dispose();
    this.starGlowTex.dispose();
    this.starSpikeTex.dispose();
    this.spiralDustTex.dispose();
    this.nebulaTex.dispose();
    this.accretionTex.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    dom.remove();
    this.labelCanvas.remove();
  }
}
