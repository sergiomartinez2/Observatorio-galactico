import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import {
  BACKGROUND_STAR_COUNT,
  GALAXY_RADIUS,
  HARVESTER_NAMES,
  LY_PER_UNIT,
  SPECTRAL_TABLE,
  STATION_NAMES,
  TELESCOPE_NAMES,
} from '../sim/constants';
import { createRng, computeAngularSpeed } from '../sim/galaxyGenerator';
import type {
  CivId,
  ObserverTool,
  Planet,
  SelectedObject,
  SimulationSnapshot,
  StarSystem,
  Vec2,
  Vessel,
} from '../types/simulation';

export interface RendererCallbacks {
  onSelect?: (obj: SelectedObject | null) => void;
  onToolClick?: (tool: ObserverTool, star: StarSystem | null, worldPos: Vec2) => void;
  onCursorMove?: (worldPos: Vec2, zoom: number, hoveredStar: StarSystem | null) => void;
}

interface StarBandLayer {
  sprite: Sprite;
  angularSpeed: number;
  baseAngle: number;
}

interface OrbitalAssetNode {
  id: string;
  systemId: string;
  name: string;
  assetKind: 'station' | 'telescope' | 'harvester' | 'satellite';
  mission: string;
  civId: CivId;
  orbitLabel: string;
  x: number;
  y: number;
  angle: number;
  outwardAngle: number;
  buildProgress: number; // 0..1 for piece-by-piece station assembly
  hostPlanetX: number;
  hostPlanetY: number;
}

function colorToHexInt(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

function drawDashedLine(
  g: Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  dashLen: number,
  gapLen: number,
  width: number,
  color: number,
  alpha: number
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const total = Math.hypot(dx, dy);
  if (total < 1e-4) return;
  const ux = dx / total;
  const uy = dy / total;
  let dist = 0;
  while (dist < total) {
    const end = Math.min(total, dist + dashLen);
    g.moveTo(x1 + ux * dist, y1 + uy * dist)
      .lineTo(x1 + ux * end, y1 + uy * end)
      .stroke({ width, color, alpha });
    dist += dashLen + gapLen;
  }
}

function getVesselDisplayName(v: Vessel, civShort?: string): string {
  if (v.name) return v.name;
  if (v.kind === 'rkv') return `RKV ${civShort ?? ''}`.trim();
  if (v.kind === 'asteroid') return 'Asteroide';
  if (v.kind === 'colony') return `Colonia ${civShort ?? ''}`.trim();
  return `Sonda ${civShort ?? ''}`.trim();
}

function getVesselMissionTag(v: Vessel): string {
  if (v.mission) return v.mission;
  if (v.kind === 'rkv') return 'Impacto';
  if (v.kind === 'asteroid') return 'Colisión';
  if (v.kind === 'colony') return 'Colonizando';
  return 'Explorando';
}

/**
 * Generates 4 concentric high-resolution spiral galaxy textures totaling 5,000 crisp stars
 * so differential rotation runs in pure GPU transforms at 60-144 FPS.
 */
function buildDifferentialStarBands(seed: number): StarBandLayer[] {
  const rng = createRng(seed + 9137);
  const bands: Array<{ rMin: number; rMax: number; count: number; size: number }> = [
    { rMin: 0, rMax: 860, count: 1450, size: 1024 },
    { rMin: 810, rMax: 1720, count: 1400, size: 1408 },
    { rMin: 1650, rMax: 2560, count: 1200, size: 1792 },
    { rMin: 2480, rMax: 3560, count: 950, size: 2048 },
  ];

  const layers: StarBandLayer[] = [];
  const armCount = 4;
  const spiralTwist = 2.65;
  const spectralKeys = ['O', 'B', 'A', 'F', 'G', 'K', 'M'] as const;

  for (let bIdx = 0; bIdx < bands.length; bIdx++) {
    const band = bands[bIdx];
    const canvas = document.createElement('canvas');
    canvas.width = band.size;
    canvas.height = band.size;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    const half = band.size / 2;
    const pxPerUnit = half / (band.rMax + 40);

    if (bIdx === 0) {
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half * 0.92);
      grad.addColorStop(0, 'rgba(235, 224, 200, 0.22)');
      grad.addColorStop(0.22, 'rgba(130, 155, 195, 0.08)');
      grad.addColorStop(0.55, 'rgba(55, 75, 110, 0.035)');
      grad.addColorStop(1, 'rgba(5, 7, 11, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, band.size, band.size);
    }

    for (let arm = 0; arm < armCount; arm++) {
      const samples = 42;
      for (let s = 0; s < samples; s++) {
        const t = s / samples;
        const r = Math.max(45, band.rMin + t * (band.rMax - band.rMin));
        const theta = (arm / armCount) * Math.PI * 2 + (r / GALAXY_RADIUS) * spiralTwist;
        const cx = half + Math.cos(theta) * r * pxPerUnit;
        const cy = half + Math.sin(theta) * r * pxPerUnit;
        const blobR = (38 + (1 - r / GALAXY_RADIUS) * 32) * pxPerUnit * 1.1;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, blobR);
        g.addColorStop(0, arm % 2 === 0 ? 'rgba(92, 134, 188, 0.038)' : 'rgba(148, 128, 168, 0.025)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, blobR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const bandCount = Math.round((band.count / 5000) * BACKGROUND_STAR_COUNT);
    for (let i = 0; i < bandCount; i++) {
      const inArm = rng() < 0.72;
      const r = band.rMin + Math.pow(rng(), inArm ? 0.9 : 1.05) * (band.rMax - band.rMin);
      let theta: number;
      if (inArm) {
        const arm = Math.floor(rng() * armCount);
        const spread = (rng() - 0.5) * (0.58 + (1 - r / 1850) * 0.45);
        theta = (arm / armCount) * Math.PI * 2 + (r / GALAXY_RADIUS) * spiralTwist + spread;
      } else {
        theta = rng() * Math.PI * 2;
      }
      const x = half + Math.cos(theta) * r * pxPerUnit;
      const y = half + Math.sin(theta) * r * pxPerUnit;

      const sp = spectralKeys[Math.floor(Math.pow(rng(), 0.7) * spectralKeys.length)];
      const col = SPECTRAL_TABLE[sp].color;
      const size = rng() < 0.08 ? 1.55 + rng() * 0.65 : 0.65 + rng() * 0.85;
      const alpha = 0.25 + rng() * 0.62;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const texture = Texture.from(canvas);
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    const worldSpan = (band.rMax + 40) * 2;
    sprite.width = worldSpan;
    sprite.height = worldSpan;

    const midR = (band.rMin + band.rMax) / 2;
    layers.push({
      sprite,
      angularSpeed: computeAngularSpeed(Math.max(120, midR)),
      baseAngle: 0,
    });
  }

  return layers;
}

export class GalaxyRenderer {
  private container: HTMLElement;
  private app: Application;
  private world = new Container();
  private bgBandContainer = new Container();
  private gridGraphics = new Graphics();
  private nebulaGraphics = new Graphics();
  private territoryGraphics = new Graphics();
  private wormholeGraphics = new Graphics();
  private signalGraphics = new Graphics();
  private pulsarGraphics = new Graphics();
  private blackHoleGraphics = new Graphics();
  private starGraphics = new Graphics();
  private systemDetailGraphics = new Graphics();
  private trajectoryGraphics = new Graphics();
  private vesselGraphics = new Graphics();
  private overlayGraphics = new Graphics();
  private labelContainer = new Container();

  private starBands: StarBandLayer[] = [];
  private starLabels = new Map<string, Text>();
  private exoticLabels = new Map<string, Text>();
  private dynamicLabelPool: Text[] = [];
  private activeOrbitalAssets: OrbitalAssetNode[] = [];

  private camX = 0;
  private camY = 0;
  private camZoom = 0.56;
  private targetCamX = 0;
  private targetCamY = 0;
  private targetCamZoom = 0.56;
  private flying = false;
  private lockPlanetRef: { systemId: string; planetId: string } | null = null;

  private isDragging = false;
  private dragMoved = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private cursorWorld: Vec2 = { x: 0, y: 0 };
  private hoveredStarId: string | null = null;
  private hoveredVesselId: string | null = null;
  private hoveredStationId: string | null = null;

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

  private callbacks: RendererCallbacks;
  private currentSeed = 0;
  private disposed = false;
  private initialized = false;
  private resizeObserver: ResizeObserver | null = null;
  private latestState: SimulationSnapshot | null = null;

  private static readonly MIN_ZOOM = 0.1;
  private static readonly MAX_ZOOM = 56;

  constructor(container: HTMLElement, callbacks: RendererCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.app = new Application();
  }

  public async init(initialState: SimulationSnapshot): Promise<void> {
    this.currentSeed = initialState.seed;
    this.latestState = initialState;

    const width = Math.max(320, this.container.clientWidth);
    const height = Math.max(240, this.container.clientHeight);

    await this.app.init({
      width,
      height,
      background: '#05070B',
      antialias: true,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
      preference: 'webgl',
    });

    if (this.disposed) {
      this.app.destroy(true);
      return;
    }

    this.container.appendChild(this.app.canvas);
    this.app.canvas.style.display = 'block';
    this.app.canvas.style.width = '100%';
    this.app.canvas.style.height = '100%';

    this.world.addChild(
      this.bgBandContainer,
      this.gridGraphics,
      this.nebulaGraphics,
      this.territoryGraphics,
      this.wormholeGraphics,
      this.signalGraphics,
      this.pulsarGraphics,
      this.blackHoleGraphics,
      this.systemDetailGraphics,
      this.starGraphics,
      this.trajectoryGraphics,
      this.vesselGraphics,
      this.labelContainer,
      this.overlayGraphics
    );
    this.app.stage.addChild(this.world);

    this.rebuildBackgroundBands(initialState.seed);
    this.drawStaticGrid();
    this.fitGalaxy(width, height);
    this.bindEvents();
    this.initialized = true;

    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed || !this.initialized) return;
      const w = Math.max(320, this.container.clientWidth);
      const h = Math.max(240, this.container.clientHeight);
      this.app.renderer.resize(w, h);
    });
    this.resizeObserver.observe(this.container);
  }

  private rebuildBackgroundBands(seed: number): void {
    for (const old of this.starBands) {
      this.bgBandContainer.removeChild(old.sprite);
      old.sprite.destroy({ texture: true, textureSource: true });
    }
    this.starBands = buildDifferentialStarBands(seed);
    for (const layer of this.starBands) {
      this.bgBandContainer.addChild(layer.sprite);
    }
    for (const t of this.starLabels.values()) t.destroy();
    for (const t of this.exoticLabels.values()) t.destroy();
    for (const t of this.dynamicLabelPool) t.destroy();
    this.starLabels.clear();
    this.exoticLabels.clear();
    this.dynamicLabelPool = [];
    this.labelContainer.removeChildren();
  }

  private drawStaticGrid(): void {
    const g = this.gridGraphics;
    g.clear();
    const radii = [600, 1200, 1800, 2400, 3200];
    for (const r of radii) {
      g.circle(0, 0, r).stroke({ width: 1, color: 0x1c283d, alpha: r === 3200 ? 0.52 : 0.25 });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      const c = Math.cos(a) * 3260;
      const s = Math.sin(a) * 3260;
      g.moveTo(-c, -s).lineTo(c, s).stroke({ width: 1, color: 0x182336, alpha: 0.2 });
    }
  }

  public fitGalaxy(w = this.container.clientWidth, h = this.container.clientHeight): void {
    const minDim = Math.min(w, h);
    const z = Math.max(0.11, Math.min(0.32, (minDim * 0.44) / GALAXY_RADIUS));
    this.camX = 0;
    this.camY = 0;
    this.camZoom = z;
    this.targetCamX = 0;
    this.targetCamY = 0;
    this.targetCamZoom = z;
    this.flying = false;
    this.lockPlanetRef = null;
  }

  public focusOn(x: number, y: number, zoom?: number): void {
    this.lockPlanetRef = null;
    this.targetCamX = x;
    this.targetCamY = y;
    if (zoom !== undefined) {
      this.targetCamZoom = Math.max(GalaxyRenderer.MIN_ZOOM, Math.min(GalaxyRenderer.MAX_ZOOM, zoom));
    } else if (this.camZoom < 1.1) {
      this.targetCamZoom = 1.45;
    }
    this.flying = true;
  }

  /** Smoothly tracks and zooms directly onto a moving planet's orbital shell */
  public focusOnPlanet(systemId: string, planetId: string, zoom = 26): void {
    this.lockPlanetRef = { systemId, planetId };
    this.targetCamZoom = Math.max(GalaxyRenderer.MIN_ZOOM, Math.min(GalaxyRenderer.MAX_ZOOM, zoom));
    this.flying = true;
  }

  public zoomBy(factor: number): void {
    this.targetCamZoom = Math.max(
      GalaxyRenderer.MIN_ZOOM,
      Math.min(GalaxyRenderer.MAX_ZOOM, this.targetCamZoom * factor)
    );
    this.flying = true;
  }

  public setTool(tool: ObserverTool): void {
    this.activeTool = tool;
    if (tool !== 'wormhole') this.wormholeStartStarId = null;
    if (this.initialized) {
      this.app.canvas.style.cursor = tool === 'select' ? 'grab' : 'crosshair';
    }
  }

  public setWormholeStart(starId: string | null): void {
    this.wormholeStartStarId = starId;
  }

  public setSelected(obj: SelectedObject | null): void {
    this.selected = obj;
    if (!obj || (obj.kind !== 'planet' && obj.kind !== 'station')) {
      this.lockPlanetRef = null;
    }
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
      this.gridGraphics.visible = opts.grid;
    }
    if (opts.signals !== undefined) this.showSignals = opts.signals;
    if (opts.labels !== undefined) this.showLabels = opts.labels;
    if (opts.vessels !== undefined) {
      this.showVessels = opts.vessels;
      this.vesselGraphics.visible = opts.vessels;
      this.trajectoryGraphics.visible = opts.vessels;
    }
    if (opts.nebulae !== undefined) {
      this.showNebulae = opts.nebulae;
      this.nebulaGraphics.visible = opts.nebulae;
    }
    if (opts.exotics !== undefined) {
      this.showExotics = opts.exotics;
      this.pulsarGraphics.visible = opts.exotics;
      this.blackHoleGraphics.visible = opts.exotics;
    }
    if (opts.territories !== undefined) {
      this.showTerritories = opts.territories;
      this.territoryGraphics.visible = opts.territories;
    }
    if (opts.civFilter !== undefined) {
      this.civFilter = opts.civFilter;
    }
  }

  private screenToWorld(sx: number, sy: number): Vec2 {
    const cx = this.app.screen.width / 2;
    const cy = this.app.screen.height / 2;
    return {
      x: (sx - cx) / this.camZoom + this.camX,
      y: (sy - cy) / this.camZoom + this.camY,
    };
  }

  private computeOrbitalAssets(state: SimulationSnapshot, star: StarSystem, nowSec: number): OrbitalAssetNode[] {
    if (!star.ownerId) return [];
    const civ = state.civilizations[star.ownerId];
    if (!civ) return [];
    const hostPlanet: Planet | undefined = star.planets.find((p) => p.homeworld) ?? star.planets[0];
    if (!hostPlanet) return [];

    const px = star.x + Math.cos(hostPlanet.angle) * hostPlanet.orbitRadius;
    const py = star.y + Math.sin(hostPlanet.angle) * hostPlanet.orbitRadius;
    const nodes: OrbitalAssetNode[] = [];

    // 1. Early Low-Orbit Satellites (LEO)
    const totalSats = star.isHomeworld
      ? Math.min(8, Math.max(2, civ.nations.reduce((a, n) => a + n.satellites, 0)))
      : 2;
    const leoR = hostPlanet.radius + 1.05;
    for (let i = 0; i < totalSats; i++) {
      const nation = civ.nations[i % Math.max(1, civ.nations.length)];
      const a = nowSec * 0.52 + (i / totalSats) * Math.PI * 2;
      nodes.push({
        id: `sat-${star.id}-${i}`,
        systemId: star.id,
        name: nation ? `Satélite ${nation.name.split(' ')[0]}-${i + 1}` : `Satélite ${civ.shortName}-${i + 1}`,
        assetKind: 'satellite',
        mission: civ.phase === 1 ? 'Telecomunicaciones y observación' : 'Red de navegación global',
        civId: civ.id,
        orbitLabel: 'Órbita baja (LEO)',
        x: px + Math.cos(a) * leoR,
        y: py + Math.sin(a) * leoR,
        angle: a,
        outwardAngle: a,
        buildProgress: 1,
        hostPlanetX: px,
        hostPlanetY: py,
      });
    }

    // 2. Orbital Stations (MEO) — rotating segmented rings assembling piece by piece
    const stCount = Math.min(6, star.orbitalStations);
    const meoR = hostPlanet.radius + 2.15;
    for (let i = 0; i < stCount; i++) {
      const a = -nowSec * 0.22 + (i / Math.max(1, stCount)) * Math.PI * 2 + 0.5;
      const stNames = STATION_NAMES[civ.id];
      const progress = Math.min(1, civ.phase === 3 ? 1 : 0.45 + civ.unity * 0.45 - i * 0.08);
      nodes.push({
        id: `st-${star.id}-${i}`,
        systemId: star.id,
        name: stNames[i % stNames.length],
        assetKind: 'station',
        mission: progress < 0.9 ? `En construcción (${Math.round(progress * 100)}%)` : 'Hábitat y astillero orbital',
        civId: civ.id,
        orbitLabel: 'Órbita media (MEO)',
        x: px + Math.cos(a) * meoR,
        y: py + Math.sin(a) * meoR,
        angle: a,
        outwardAngle: a,
        buildProgress: Math.max(0.25, progress),
        hostPlanetX: px,
        hostPlanetY: py,
      });
    }

    // 3. Space Telescopes (HEO) — pointing strictly outward from host star/planet
    const telCount = Math.min(4, Math.max(star.isHomeworld ? 1 : 0, star.spaceTelescopes));
    const heoR = hostPlanet.radius + 3.2;
    for (let i = 0; i < telCount; i++) {
      const a = nowSec * 0.09 + (i / Math.max(1, telCount)) * Math.PI * 2 + 1.2;
      const tx = px + Math.cos(a) * heoR;
      const ty = py + Math.sin(a) * heoR;
      const telNames = TELESCOPE_NAMES[civ.id];
      nodes.push({
        id: `tel-${star.id}-${i}`,
        systemId: star.id,
        name: telNames[i % telNames.length],
        assetKind: 'telescope',
        mission: 'Espectroscopia atmosférica pasiva',
        civId: civ.id,
        orbitLabel: 'Órbita alta (HEO / L2)',
        x: tx,
        y: ty,
        angle: a,
        outwardAngle: Math.atan2(ty - star.y, tx - star.x),
        buildProgress: 1,
        hostPlanetX: px,
        hostPlanetY: py,
      });
    }

    // 4. Asteroid Harvesters (Outer system ring)
    const harvCount = Math.min(4, star.asteroidHarvesters);
    const harvR = Math.max(8.5, hostPlanet.orbitRadius + 3.4);
    for (let i = 0; i < harvCount; i++) {
      const a = nowSec * 0.06 + (i / Math.max(1, harvCount)) * Math.PI * 2 + 2.4;
      const harvNames = HARVESTER_NAMES[civ.id];
      nodes.push({
        id: `harv-${star.id}-${i}`,
        systemId: star.id,
        name: harvNames[i % harvNames.length],
        assetKind: 'harvester',
        mission: 'Minería de metales y volátiles',
        civId: civ.id,
        orbitLabel: 'Cinturón de asteroides',
        x: star.x + Math.cos(a) * harvR,
        y: star.y + Math.sin(a) * harvR,
        angle: a,
        outwardAngle: a,
        buildProgress: 1,
        hostPlanetX: px,
        hostPlanetY: py,
      });
    }

    return nodes;
  }

  private pickVessel(worldPos: Vec2, pixelTolerance = 14): Vessel | null {
    const state = this.latestState;
    if (!state) return null;
    const tol = Math.max(2.5, pixelTolerance / this.camZoom);
    let best: Vessel | null = null;
    let bestD = tol;
    for (const v of state.vessels) {
      const d = Math.hypot(v.x - worldPos.x, v.y - worldPos.y);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private pickStation(worldPos: Vec2, pixelTolerance = 13): OrbitalAssetNode | null {
    if (this.camZoom < 2.2) return null;
    const tol = Math.max(0.45, pixelTolerance / this.camZoom);
    let best: OrbitalAssetNode | null = null;
    let bestD = tol;
    for (const node of this.activeOrbitalAssets) {
      const d = Math.hypot(node.x - worldPos.x, node.y - worldPos.y);
      if (d < bestD) {
        bestD = d;
        best = node;
      }
    }
    return best;
  }

  private pickPlanet(worldPos: Vec2, pixelTolerance = 12): { system: StarSystem; planet: Planet } | null {
    const state = this.latestState;
    if (!state || this.camZoom < 2.2) return null;
    const pad = Math.max(0.4, pixelTolerance / this.camZoom);
    for (const s of state.stars) {
      if (s.collapsedType) continue;
      for (const p of s.planets) {
        const px = s.x + Math.cos(p.angle) * p.orbitRadius;
        const py = s.y + Math.sin(p.angle) * p.orbitRadius;
        if (Math.hypot(px - worldPos.x, py - worldPos.y) <= p.radius + pad) {
          return { system: s, planet: p };
        }
      }
    }
    return null;
  }

  private pickStar(worldPos: Vec2, pixelTolerance = 16): StarSystem | null {
    const state = this.latestState;
    if (!state) return null;
    const tol = Math.max(3.5, pixelTolerance / this.camZoom);
    let best: StarSystem | null = null;
    let bestD = tol;
    for (const s of state.stars) {
      if (s.collapsedType) continue;
      const d = Math.hypot(s.x - worldPos.x, s.y - worldPos.y);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  private pickObject(worldPos: Vec2): SelectedObject | null {
    const state = this.latestState;
    if (!state) return null;

    // Prioritize fine orbital assets & ships when zoomed in
    const stNode = this.pickStation(worldPos, 13);
    if (stNode) {
      return {
        kind: 'station',
        id: stNode.id,
        systemId: stNode.systemId,
        name: stNode.name,
        assetKind: stNode.assetKind,
        mission: stNode.mission,
        civId: stNode.civId,
        orbitLabel: stNode.orbitLabel,
      };
    }

    const vessel = this.pickVessel(worldPos, 14);
    if (vessel) return { kind: 'vessel', id: vessel.id };

    const planetHit = this.pickPlanet(worldPos, 11);
    if (planetHit) {
      return { kind: 'planet', id: planetHit.planet.id, systemId: planetHit.system.id };
    }

    const star = this.pickStar(worldPos, 16);
    if (star) return { kind: 'star', id: star.id };

    const tol = 18 / this.camZoom;
    for (const bh of state.blackHoles) {
      if (Math.hypot(bh.x - worldPos.x, bh.y - worldPos.y) < Math.max(bh.accretionRadius * 0.75, tol)) {
        return { kind: 'black_hole', id: bh.id };
      }
    }
    for (const p of state.pulsars) {
      if (Math.hypot(p.x - worldPos.x, p.y - worldPos.y) < Math.max(14, tol)) {
        return { kind: 'pulsar', id: p.id };
      }
    }
    for (const n of state.nebulae) {
      if (Math.hypot(n.x - worldPos.x, n.y - worldPos.y) < n.radius * 0.7) {
        return { kind: 'nebula', id: n.id };
      }
    }
    return null;
  }

  private bindEvents(): void {
    const canvas = this.app.canvas;

    canvas.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.dragMoved = false;
      this.flying = false;
      this.lockPlanetRef = null;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (this.activeTool === 'select') {
        canvas.style.cursor = 'grabbing';
      }
    });

    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const before = this.screenToWorld(mx, my);

        const zoomFactor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
        const nextZoom = Math.max(
          GalaxyRenderer.MIN_ZOOM,
          Math.min(GalaxyRenderer.MAX_ZOOM, this.camZoom * zoomFactor)
        );
        this.camZoom = nextZoom;
        this.targetCamZoom = nextZoom;
        this.flying = false;
        this.lockPlanetRef = null;

        const cx = this.app.screen.width / 2;
        const cy = this.app.screen.height / 2;
        this.camX = before.x - (mx - cx) / this.camZoom;
        this.camY = before.y - (my - cy) / this.camZoom;
        this.targetCamX = this.camX;
        this.targetCamY = this.camY;
      },
      { passive: false }
    );
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.initialized || this.disposed) return;
    const rect = this.app.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (this.isDragging) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      if (Math.hypot(dx, dy) > 2) this.dragMoved = true;
      this.camX -= dx / this.camZoom;
      this.camY -= dy / this.camZoom;
      this.targetCamX = this.camX;
      this.targetCamY = this.camY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }

    if (sx >= 0 && sy >= 0 && sx <= rect.width && sy <= rect.height) {
      this.cursorWorld = this.screenToWorld(sx, sy);
      const hv = this.pickVessel(this.cursorWorld, 16);
      const hsNode = this.pickStation(this.cursorWorld, 13);
      const hs = this.pickStar(this.cursorWorld, 18);
      this.hoveredVesselId = hv?.id ?? null;
      this.hoveredStationId = hsNode?.id ?? null;
      this.hoveredStarId = !hv && !hsNode ? hs?.id ?? null : null;
      this.callbacks.onCursorMove?.(this.cursorWorld, this.camZoom, hs);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    this.isDragging = false;
    if (this.initialized) {
      this.app.canvas.style.cursor = this.activeTool === 'select' ? 'grab' : 'crosshair';
    }

    if (!this.dragMoved && this.initialized) {
      const rect = this.app.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      if (sx >= 0 && sy >= 0 && sx <= rect.width && sy <= rect.height) {
        const worldPos = this.screenToWorld(sx, sy);
        if (this.activeTool !== 'select') {
          const star = this.pickStar(worldPos, 24);
          this.callbacks.onToolClick?.(this.activeTool, star, worldPos);
        } else {
          const obj = this.pickObject(worldPos);
          this.callbacks.onSelect?.(obj);
        }
      }
    }
  };

  private acquireDynamicLabel(index: number, text: string, color: string, size: number, alpha = 0.92): Text {
    let t = this.dynamicLabelPool[index];
    if (!t) {
      t = new Text({
        text,
        style: {
          fontFamily: 'IBM Plex Mono, monospace',
          fontSize: size,
          fill: color,
          letterSpacing: 0.3,
          stroke: { color: '#05070B', width: 3 },
        },
      });
      t.anchor.set(0.5, 1);
      this.dynamicLabelPool.push(t);
      this.labelContainer.addChild(t);
    } else {
      if (t.text !== text) t.text = text;
      if (t.style.fill !== color) t.style.fill = color;
      if (t.style.fontSize !== size) t.style.fontSize = size;
    }
    t.alpha = alpha;
    t.visible = true;
    return t;
  }

  public render(state: SimulationSnapshot): void {
    if (!this.initialized || this.disposed) return;
    this.latestState = state;

    if (state.seed !== this.currentSeed) {
      this.currentSeed = state.seed;
      this.rebuildBackgroundBands(state.seed);
    }

    // Track locked moving planet smoothly
    if (this.lockPlanetRef) {
      const s = state.stars.find((st) => st.id === this.lockPlanetRef!.systemId);
      const p = s?.planets.find((pl) => pl.id === this.lockPlanetRef!.planetId);
      if (s && p) {
        this.targetCamX = s.x + Math.cos(p.angle) * p.orbitRadius;
        this.targetCamY = s.y + Math.sin(p.angle) * p.orbitRadius;
        this.flying = true;
      } else {
        this.lockPlanetRef = null;
      }
    }

    if (this.flying) {
      this.camX += (this.targetCamX - this.camX) * 0.12;
      this.camY += (this.targetCamY - this.camY) * 0.12;
      this.camZoom += (this.targetCamZoom - this.camZoom) * 0.12;
      if (
        !this.lockPlanetRef &&
        Math.hypot(this.targetCamX - this.camX, this.targetCamY - this.camY) < 0.08 &&
        Math.abs(this.targetCamZoom - this.camZoom) < 0.01
      ) {
        this.flying = false;
      }
    }

    const cx = this.app.screen.width / 2;
    const cy = this.app.screen.height / 2;
    this.world.position.set(cx - this.camX * this.camZoom, cy - this.camY * this.camZoom);
    this.world.scale.set(this.camZoom);

    for (const band of this.starBands) {
      band.sprite.rotation = band.baseAngle + band.angularSpeed * state.year;
    }

    const invZoom = 1 / this.camZoom;
    const nowSec = performance.now() / 1000;
    const dynamicLabelsToDraw: Array<{ text: string; x: number; y: number; color: string; size: number; alpha?: number }> = [];

    // 1. Dense Molecular Nebulae
    const ng = this.nebulaGraphics;
    ng.clear();
    for (const neb of state.nebulae) {
      const tint = colorToHexInt(neb.tint);
      for (const l of neb.lobes) {
        ng.ellipse(neb.x + l.dx, neb.y + l.dy, l.rx, l.ry).fill({
          color: tint,
          alpha: l.alpha,
        });
      }
      ng.circle(neb.x, neb.y, neb.radius * 0.88).stroke({
        width: Math.max(0.6, 1.0 * invZoom),
        color: 0x5c7296,
        alpha: 0.18,
      });
    }

    // 2. Civilization territory rings (faded out during close planetary zoom & respects civ filter)
    const tg = this.territoryGraphics;
    tg.clear();
    if (this.showTerritories && this.camZoom < 8) {
      const tFade = Math.max(0.15, 1 - (this.camZoom - 2) / 6);
      for (const star of state.stars) {
        if (!star.ownerId || star.collapsedType) continue;
        if (this.civFilter !== 'all' && star.ownerId !== this.civFilter) continue;
        const civ = state.civilizations[star.ownerId];
        if (!civ) continue;
        tg.circle(star.x, star.y, star.isHomeworld ? 58 : 34).fill({
          color: civ.colorHex,
          alpha: (star.isHomeworld ? 0.085 : 0.048) * tFade,
        });
        tg.circle(star.x, star.y, star.isHomeworld ? 58 : 34).stroke({
          width: Math.max(0.45, 1.15 * invZoom),
          color: civ.colorHex,
          alpha: 0.4 * tFade,
        });
      }
    }

    // 3. Einstein-Rosen Wormhole Bridges
    const wg = this.wormholeGraphics;
    wg.clear();
    for (const wh of state.wormholes) {
      const sa = state.stars.find((s) => s.id === wh.systemAId);
      const sb = state.stars.find((s) => s.id === wh.systemBId);
      if (!sa || !sb) continue;
      const mx = (sa.x + sb.x) / 2;
      const my = (sa.y + sb.y) / 2;
      const nx = -(sb.y - sa.y) * 0.14;
      const ny = (sb.x - sa.x) * 0.14;

      wg.moveTo(sa.x, sa.y)
        .quadraticCurveTo(mx + nx, my + ny, sb.x, sb.y)
        .stroke({ width: Math.max(1.2, 2.2 * invZoom), color: 0xa78bfa, alpha: 0.7 });
      wg.moveTo(sa.x, sa.y)
        .quadraticCurveTo(mx + nx, my + ny, sb.x, sb.y)
        .stroke({ width: Math.max(0.5, 0.9 * invZoom), color: 0xe9d5ff, alpha: 0.9 });

      const pulseR = (8 + Math.sin(nowSec * 3.5) * 2) * Math.min(1.4, Math.max(0.35, invZoom * 0.7));
      wg.circle(sa.x, sa.y, pulseR).stroke({ width: Math.max(0.8, 1.4 * invZoom), color: 0xc4b5fd, alpha: 0.85 });
      wg.circle(sb.x, sb.y, pulseR).stroke({ width: Math.max(0.8, 1.4 * invZoom), color: 0xc4b5fd, alpha: 0.85 });
    }

    // 4. Light-speed wavefronts
    const sg = this.signalGraphics;
    sg.clear();
    if (this.showSignals) {
      for (const sig of state.signals) {
        if (this.civFilter !== 'all' && sig.originCivId && sig.originCivId !== this.civFilter) continue;
        const life = Math.max(0, 1 - sig.radius / sig.maxRadius);
        const col = colorToHexInt(sig.color);

        if (sig.kind === 'laser_beam' && sig.targetAngle !== undefined) {
          const hw = sig.beamHalfWidth ?? 0.14;
          const a1 = sig.targetAngle - hw * 0.35;
          const a2 = sig.targetAngle + hw * 0.35;
          sg.poly([
            sig.originX,
            sig.originY,
            sig.originX + Math.cos(a1) * sig.radius,
            sig.originY + Math.sin(a1) * sig.radius,
            sig.originX + Math.cos(a2) * sig.radius,
            sig.originY + Math.sin(a2) * sig.radius,
          ]).fill({ color: col, alpha: 0.08 * life });
          sg.arc(sig.originX, sig.originY, sig.radius, a1, a2).stroke({
            width: Math.max(1.2, 2.5 * invZoom),
            color: col,
            alpha: 0.9 * life,
          });
        } else if (sig.kind === 'supernova_front') {
          sg.circle(sig.originX, sig.originY, sig.radius).fill({ color: 0xf43f5e, alpha: 0.06 * life });
          sg.circle(sig.originX, sig.originY, sig.radius).stroke({
            width: Math.max(1.6, 3.2 * invZoom),
            color: 0xfb7185,
            alpha: 0.88 * life,
          });
        } else if (sig.kind === 'radar_burst') {
          sg.circle(sig.originX, sig.originY, sig.radius).stroke({
            width: Math.max(1.0, 2.0 * invZoom),
            color: col,
            alpha: 0.72 * life,
          });
        } else if (sig.kind === 'dyson_ir') {
          sg.circle(sig.originX, sig.originY, sig.radius).stroke({
            width: Math.max(0.8, 1.5 * invZoom),
            color: 0xf59e0b,
            alpha: 0.52 * life,
          });
        } else {
          sg.circle(sig.originX, sig.originY, sig.radius).stroke({
            width: Math.max(0.5, 1.0 * invZoom),
            color: col,
            alpha: (sig.kind === 'cfc_light' ? 0.24 : 0.3) * life,
          });
        }
      }
    }

    // 5. Pulsars
    const pg = this.pulsarGraphics;
    pg.clear();
    for (const p of state.pulsars) {
      pg.circle(p.x, p.y, p.maskRadius).fill({ color: 0x38bdf8, alpha: 0.025 });
      pg.circle(p.x, p.y, p.maskRadius).stroke({
        width: Math.max(0.6, 0.9 * invZoom),
        color: 0x38bdf8,
        alpha: 0.22,
      });

      const jetLen = 36 + Math.min(28, 12 * invZoom);
      const spread = 0.095;
      for (const dir of [0, Math.PI]) {
        const a = p.spinAngle + dir;
        pg.poly([
          p.x,
          p.y,
          p.x + Math.cos(a - spread) * jetLen,
          p.y + Math.sin(a - spread) * jetLen,
          p.x + Math.cos(a + spread) * jetLen,
          p.y + Math.sin(a + spread) * jetLen,
        ]).fill({ color: 0x7dd3fc, alpha: 0.28 });
        pg.moveTo(p.x, p.y)
          .lineTo(p.x + Math.cos(a) * jetLen, p.y + Math.sin(a) * jetLen)
          .stroke({ width: Math.max(0.8, 1.3 * invZoom), color: 0xe0f2fe, alpha: 0.65 });
      }

      pg.circle(p.x, p.y, Math.max(2.0, 3.4 * Math.min(1.4, invZoom * 0.7))).fill({
        color: 0xe0f2fe,
        alpha: 1,
      });
    }

    // 6. Black Holes
    const bhg = this.blackHoleGraphics;
    bhg.clear();
    for (const bh of state.blackHoles) {
      bhg.circle(bh.x, bh.y, bh.gravityRadius).stroke({
        width: Math.max(0.5, 0.85 * invZoom),
        color: 0xf59e0b,
        alpha: bh.supermassive ? 0.16 : 0.11,
      });
      bhg.circle(bh.x, bh.y, bh.accretionRadius).fill({ color: 0xf97316, alpha: bh.supermassive ? 0.16 : 0.14 });
      bhg.circle(bh.x, bh.y, bh.accretionRadius * 0.66).fill({ color: 0xfbbf24, alpha: bh.supermassive ? 0.26 : 0.22 });
      bhg.circle(bh.x, bh.y, bh.eventHorizonRadius * 1.48).fill({ color: 0xfff7ed, alpha: 0.55 });

      const arcStart = nowSec * (bh.supermassive ? 0.45 : 1.1) + bh.theta;
      bhg.arc(bh.x, bh.y, bh.accretionRadius * 0.72, arcStart, arcStart + Math.PI * 0.85).stroke({
        width: Math.max(1.0, (bh.supermassive ? 3.5 : 2.0) * invZoom * 0.7),
        color: 0xfef3c7,
        alpha: 0.78,
      });

      bhg.circle(bh.x, bh.y, bh.eventHorizonRadius).fill({ color: 0x010204, alpha: 1 });
      bhg.circle(bh.x, bh.y, bh.eventHorizonRadius + 0.8).stroke({
        width: Math.max(0.8, 1.3 * invZoom),
        color: 0xfde68a,
        alpha: 0.9,
      });

      if (bh.penroseHarvestedBy.length > 0) {
        bhg.circle(bh.x, bh.y, bh.eventHorizonRadius * 2.2).stroke({
          width: Math.max(1.0, 1.6 * invZoom),
          color: 0x00e5ff,
          alpha: 0.75,
        });
      }
    }

    // 7. DEEP PLANETARY SYSTEM & ORBITAL INFRASTRUCTURE VIEW (LOD >= 2.0)
    const dg = this.systemDetailGraphics;
    dg.clear();
    this.activeOrbitalAssets = [];

    if (this.camZoom >= 1.9) {
      const detailAlpha = Math.min(1, (this.camZoom - 1.9) / 1.1);
      const deepPlanetMode = this.camZoom >= 4.2;

      for (const star of state.stars) {
        if (star.collapsedType) continue;
        const sx = cx + (star.x - this.camX) * this.camZoom;
        const sy = cy + (star.y - this.camY) * this.camZoom;
        if (sx < -420 || sx > this.app.screen.width + 420 || sy < -420 || sy > this.app.screen.height + 420) {
          continue;
        }

        const ownerCiv = star.ownerId ? state.civilizations[star.ownerId] : null;
        for (const planet of star.planets) {
          // Orbital ellipse around host star
          dg.circle(star.x, star.y, planet.orbitRadius).stroke({
            width: Math.max(0.06, 0.8 * invZoom),
            color: planet.habitable ? 0x38bdf8 : 0x334155,
            alpha: (planet.habitable ? 0.36 : 0.22) * detailAlpha,
          });

          const px = star.x + Math.cos(planet.angle) * planet.orbitRadius;
          const py = star.y + Math.sin(planet.angle) * planet.orbitRadius;

          // Atmospheric Rayleigh glow for habitable/homeworld planets
          if (planet.homeworld || planet.habitable) {
            dg.circle(px, py, planet.radius * 1.24).fill({
              color: ownerCiv ? ownerCiv.colorHex : 0x38bdf8,
              alpha: (deepPlanetMode ? 0.14 : 0.09) * detailAlpha,
            });
          }

          // Planet sphere base
          dg.circle(px, py, planet.radius).fill({
            color: colorToHexInt(planet.color),
            alpha: 0.96 * detailAlpha,
          });

          // DEEP PLANET CLOSE-UP: continents/political borders, city lights, terminator & rocket launches
          if (deepPlanetMode && planet.homeworld && ownerCiv) {
            const toStarAngle = Math.atan2(star.y - py, star.x - px);
            const nightAngle = toStarAngle + Math.PI;
            const unified = ownerCiv.politicalState === 'Unificados';

            // Day/night terminator shadow hemisphere
            dg.arc(px, py, planet.radius * 0.98, nightAngle - Math.PI * 0.5, nightAngle + Math.PI * 0.5)
              .lineTo(px, py)
              .closePath()
              .fill({ color: 0x050914, alpha: 0.58 * detailAlpha });

            // Crisp atmospheric limb ring
            dg.circle(px, py, planet.radius * 1.03).stroke({
              width: Math.max(0.04, 1.3 * invZoom),
              color: ownerCiv.colorHex,
              alpha: 0.55 * detailAlpha,
            });

            // Political nation borders (divided) OR global integrated grid (unified)
            const nationCount = ownerCiv.nations.length;
            if (!unified) {
              for (let n = 0; n < nationCount; n++) {
                const ba = nowSec * 0.04 + (n / nationCount) * Math.PI * 2;
                dg.moveTo(px + Math.cos(ba) * planet.radius * 0.12, py + Math.sin(ba) * planet.radius * 0.12)
                  .lineTo(px + Math.cos(ba) * planet.radius * 0.96, py + Math.sin(ba) * planet.radius * 0.96)
                  .stroke({ width: Math.max(0.02, 0.8 * invZoom), color: 0xf59e0b, alpha: 0.62 * detailAlpha });

                // Separated regional city light clusters per nation
                const midA = ba + Math.PI / nationCount;
                for (let k = -1; k <= 1; k++) {
                  const ca = midA + k * 0.16;
                  const cr = planet.radius * (0.48 + (Math.abs(k) * 0.18));
                  dg.circle(px + Math.cos(ca) * cr, py + Math.sin(ca) * cr, Math.max(0.04, 1.5 * invZoom)).fill({
                    color: 0xfde68a,
                    alpha: 0.85 * detailAlpha,
                  });
                }
              }
            } else {
              // Unified global network rings & interconnected hubs
              dg.circle(px, py, planet.radius * 0.56).stroke({
                width: Math.max(0.02, 0.75 * invZoom),
                color: ownerCiv.colorHex,
                alpha: 0.45 * detailAlpha,
              });
              for (let h = 0; h < 8; h++) {
                const ha = nowSec * 0.05 + (h / 8) * Math.PI * 2;
                const hr = planet.radius * (h % 2 === 0 ? 0.56 : 0.78);
                dg.circle(px + Math.cos(ha) * hr, py + Math.sin(ha) * hr, Math.max(0.045, 1.7 * invZoom)).fill({
                  color: ownerCiv.colorHex,
                  alpha: 0.9 * detailAlpha,
                });
              }
            }

            // Concentric orbital altitude rings around homeworld (LEO / MEO / HEO)
            for (const [alt, alpha] of [
              [planet.radius + 1.05, 0.34],
              [planet.radius + 2.15, 0.28],
              [planet.radius + 3.2, 0.22],
            ] as Array<[number, number]>) {
              dg.circle(px, py, alt).stroke({
                width: Math.max(0.03, 0.75 * invZoom),
                color: ownerCiv.colorHex,
                alpha: alpha * detailAlpha,
              });
            }

            // Ascending rocket launches from surface to LEO!
            const launchPhase = (nowSec * 0.38) % 1;
            const launchAngle = Math.sin(nowSec * 0.12) * 1.4 - 0.8;
            const startR = planet.radius * 0.98;
            const endR = planet.radius + 1.05;
            const rCur = startR + (endR - startR) * launchPhase;
            const arcCurve = launchPhase * 0.35;
            const lx = px + Math.cos(launchAngle + arcCurve) * rCur;
            const ly = py + Math.sin(launchAngle + arcCurve) * rCur;
            const lx0 = px + Math.cos(launchAngle) * startR;
            const ly0 = py + Math.sin(launchAngle) * startR;

            drawDashedLine(
              dg,
              lx0,
              ly0,
              lx,
              ly,
              0.09,
              0.07,
              Math.max(0.025, 0.9 * invZoom),
              0xfbbf24,
              0.7 * (1 - launchPhase * 0.5)
            );
            dg.circle(lx, ly, Math.max(0.05, 2.0 * invZoom)).fill({
              color: 0xfef3c7,
              alpha: 0.95 * (1 - launchPhase * 0.3),
            });
          }

          // Planet moons
          for (const moon of planet.moons) {
            const mx = px + Math.cos(moon.angle) * moon.orbitRadius;
            const my = py + Math.sin(moon.angle) * moon.orbitRadius;
            dg.circle(px, py, moon.orbitRadius).stroke({
              width: Math.max(0.03, 0.5 * invZoom),
              color: 0x475569,
              alpha: 0.25 * detailAlpha,
            });
            dg.circle(mx, my, moon.radius * 0.55).fill({
              color: 0xcbd5e1,
              alpha: 0.85 * detailAlpha,
            });
          }

          // Planet label at deep zoom
          if (this.showLabels && (this.camZoom >= 4.2 || (planet.homeworld && this.camZoom >= 2.6))) {
            dynamicLabelsToDraw.push({
              text: planet.homeworld && ownerCiv ? `${planet.name} (${ownerCiv.politicalState})` : planet.name,
              x: px,
              y: py - planet.radius - 3.5 * invZoom,
              color: planet.homeworld && ownerCiv ? ownerCiv.color : '#CBD5E1',
              size: 10,
              alpha: detailAlpha,
            });
          }
        }

        // Compute & render crisp distinctive orbital asset silhouettes
        if (ownerCiv) {
          const assets = this.computeOrbitalAssets(state, star, nowSec);
          for (const node of assets) {
            this.activeOrbitalAssets.push(node);
            const col = ownerCiv.colorHex;
            const isHi = this.hoveredStationId === node.id || (this.selected?.kind === 'station' && this.selected.id === node.id);

            if (node.assetKind === 'satellite') {
              // Small dot + dual solar panel wings orbiting low
              const sSz = Math.max(0.09, 2.2 * invZoom);
              const tang = node.angle + Math.PI / 2;
              const wx = Math.cos(tang) * sSz * 2.1;
              const wy = Math.sin(tang) * sSz * 2.1;
              dg.moveTo(node.x - wx, node.y - wy)
                .lineTo(node.x + wx, node.y + wy)
                .stroke({ width: Math.max(0.05, 1.5 * invZoom), color: 0x38bdf8, alpha: 0.92 * detailAlpha });
              dg.circle(node.x, node.y, sSz * 0.72).fill({ color: col, alpha: detailAlpha });
            } else if (node.assetKind === 'station') {
              // Rotating segmented ring / cross truss assembling piece-by-piece!
              const rSz = Math.max(0.18, 4.2 * invZoom);
              const spin = nowSec * 0.65;
              const arcSpan = Math.PI * 2 * node.buildProgress;
              dg.arc(node.x, node.y, rSz, spin, spin + arcSpan).stroke({
                width: Math.max(0.06, 1.8 * invZoom),
                color: col,
                alpha: 0.95 * detailAlpha,
              });
              // Cross spokes
              for (const k of [0, 1]) {
                const sa = spin + k * (Math.PI / 2);
                dg.moveTo(node.x - Math.cos(sa) * rSz, node.y - Math.sin(sa) * rSz)
                  .lineTo(node.x + Math.cos(sa) * rSz, node.y + Math.sin(sa) * rSz)
                  .stroke({ width: Math.max(0.035, 1.0 * invZoom), color: 0xe2e8f0, alpha: 0.8 * detailAlpha });
              }
              dg.circle(node.x, node.y, rSz * 0.28).fill({ color: 0xffffff, alpha: detailAlpha });
            } else if (node.assetKind === 'telescope') {
              // Dish / hexagonal mirror aimed strictly outward from star!
              const tSz = Math.max(0.16, 3.6 * invZoom);
              const oa = node.outwardAngle;
              const perp = oa + Math.PI / 2;
              dg.moveTo(node.x + Math.cos(perp) * tSz, node.y + Math.sin(perp) * tSz)
                .lineTo(node.x - Math.cos(perp) * tSz, node.y - Math.sin(perp) * tSz)
                .stroke({ width: Math.max(0.06, 1.8 * invZoom), color: 0x7dd3fc, alpha: 0.95 * detailAlpha });
              // Outward pointing optical baffle
              dg.moveTo(node.x, node.y)
                .lineTo(node.x + Math.cos(oa) * tSz * 1.6, node.y + Math.sin(oa) * tSz * 1.6)
                .stroke({ width: Math.max(0.04, 1.1 * invZoom), color: 0xe0f2fe, alpha: 0.88 * detailAlpha });
            } else {
              // Asteroid Harvester hexagonal platform
              const hSz = Math.max(0.2, 4.0 * invZoom);
              const pts: number[] = [];
              for (let k = 0; k < 6; k++) {
                const ha = (k / 6) * Math.PI * 2;
                pts.push(node.x + Math.cos(ha) * hSz, node.y + Math.sin(ha) * hSz);
              }
              dg.poly(pts).stroke({ width: Math.max(0.05, 1.4 * invZoom), color: 0xf59e0b, alpha: 0.9 * detailAlpha });
              dg.circle(node.x, node.y, hSz * 0.32).fill({ color: col, alpha: detailAlpha });
            }

            if (isHi) {
              dg.circle(node.x, node.y, Math.max(0.32, 8 * invZoom)).stroke({
                width: Math.max(0.05, 1.3 * invZoom),
                color: 0xffffff,
                alpha: 0.9,
              });
            }

            // LOD labels for orbital stations/telescopes/harvesters
            const showAssetLabel =
              this.showLabels &&
              (isHi ||
                (node.assetKind === 'station' && this.camZoom >= 6.0) ||
                (node.assetKind === 'telescope' && this.camZoom >= 7.5) ||
                (node.assetKind === 'harvester' && this.camZoom >= 3.2) ||
                (node.assetKind === 'satellite' && this.camZoom >= 16));

            if (showAssetLabel) {
              dynamicLabelsToDraw.push({
                text: node.name,
                x: node.x,
                y: node.y - Math.max(0.28, 7 * invZoom),
                color: isHi ? '#FFFFFF' : ownerCiv.color,
                size: 9,
                alpha: 0.92,
              });
            }
          }
        }
      }
    }

    // 8. Star Systems (130 real spectral stars)
    const stg = this.starGraphics;
    stg.clear();
    const scaleClamp = Math.min(1.8, Math.max(0.22, invZoom * 0.72));
    for (const star of state.stars) {
      if (star.collapsedType) continue;
      const col = colorToHexInt(star.color);
      const r = star.radius * scaleClamp * 0.85;

      stg.circle(star.x, star.y, r * 2.4).fill({
        color: col,
        alpha: star.isHomeworld ? 0.16 : 0.09,
      });
      stg.circle(star.x, star.y, r).fill({ color: col, alpha: 0.96 });

      if (star.unstable) {
        stg.circle(star.x, star.y, r * 3.1).stroke({
          width: Math.max(0.4, 0.9 * invZoom),
          color: 0xf43f5e,
          alpha: 0.35 + Math.sin(nowSec * 3) * 0.15,
        });
      }

      if (star.dysonProgress >= 0.05) {
        const endAngle = Math.PI * 2 * star.dysonProgress;
        stg.arc(star.x, star.y, Math.max(5.5, r * 2.9), -Math.PI / 2, -Math.PI / 2 + endAngle).stroke({
          width: Math.max(0.9, 2.0 * invZoom),
          color: 0xf59e0b,
          alpha: 0.9,
        });
      }

      if (star.derelictCount > 0) {
        const dr = Math.max(3.5, 7 * scaleClamp);
        const dx = star.x + dr * 1.15;
        const dy = star.y - dr * 1.15;
        stg.poly([dx, dy - 3.2, dx + 3.2, dy, dx, dy + 3.2, dx - 3.2, dy]).stroke({
          width: Math.max(0.7, 1.3 * invZoom),
          color: 0x34d399,
          alpha: 0.95,
        });
      }

      if (star.ownerId && star.isHomeworld && this.camZoom < 5) {
        const civ = state.civilizations[star.ownerId];
        if (civ) {
          stg.circle(star.x, star.y, Math.max(6.5, r * 2.8)).stroke({
            width: Math.max(0.8, 1.4 * invZoom),
            color: civ.colorHex,
            alpha: 0.85,
          });
        }
      }
    }

    // 9. Mission Trajectory Dashed Lines + ETA (on hovered/selected vessel or hovered star)
    const trj = this.trajectoryGraphics;
    trj.clear();
    for (const v of state.vessels) {
      const isSelected = this.selected?.kind === 'vessel' && this.selected.id === v.id;
      const isHovered = this.hoveredVesselId === v.id;
      const showTraj = isSelected || isHovered || (this.hoveredStarId !== null && v.fromSystemId === this.hoveredStarId);
      if (!showTraj) continue;

      const dest = state.stars.find((s) => s.id === v.toSystemId);
      if (!dest) continue;

      const col =
        v.kind === 'rkv'
          ? 0xf43f5e
          : v.kind === 'asteroid'
          ? 0xfbbf24
          : v.civId
          ? state.civilizations[v.civId].colorHex
          : 0xffffff;

      drawDashedLine(
        trj,
        v.x,
        v.y,
        dest.x,
        dest.y,
        Math.max(2, 7 * invZoom),
        Math.max(1.5, 5 * invZoom),
        Math.max(0.5, 1.2 * invZoom),
        col,
        0.78
      );
      trj.circle(dest.x, dest.y, Math.max(2, 9 * invZoom)).stroke({
        width: Math.max(0.5, 1.2 * invZoom),
        color: col,
        alpha: 0.72,
      });

      const distUnits = Math.hypot(dest.x - v.x, dest.y - v.y);
      const distLy = distUnits * LY_PER_UNIT;
      const etaY = Math.max(1, Math.round(distLy / Math.max(0.01, v.speedC)));
      if (this.showLabels) {
        dynamicLabelsToDraw.push({
          text: `→ ${dest.catalogName} · ${distLy.toFixed(0)} al · ETA ${etaY} a`,
          x: (v.x + dest.x) / 2,
          y: (v.y + dest.y) / 2 - 4 * invZoom,
          color: v.kind === 'rkv' ? '#FDA4AF' : v.kind === 'asteroid' ? '#FDE68A' : '#E2E8F0',
          size: 9,
          alpha: 0.95,
        });
      }
    }

    // 10. Distinctive Vector Silhouettes for Vessels, Probes, Colony Ships, RKVs & Asteroids
    const vg = this.vesselGraphics;
    vg.clear();
    for (const v of state.vessels) {
      if (!this.showVessels) break;
      if (this.civFilter !== 'all' && v.civId && v.civId !== this.civFilter) continue;
      const civ = v.civId ? state.civilizations[v.civId] : null;
      const col =
        v.kind === 'rkv' ? 0xf43f5e : v.kind === 'asteroid' ? 0xfbbf24 : civ ? civ.colorHex : 0xffffff;
      const angle = Math.atan2(v.vy, v.vx);
      const sz = Math.max(0.9, (v.kind === 'colony' ? 5.2 : v.kind === 'rkv' ? 5.6 : 4.1) * Math.max(0.28, Math.min(1.5, invZoom * 0.75)));

      // Tapered propulsion exhaust trail
      if (v.trail.length > 1) {
        vg.moveTo(v.trail[0].x, v.trail[0].y);
        for (let i = 1; i < v.trail.length; i++) {
          vg.lineTo(v.trail[i].x, v.trail[i].y);
        }
        vg.lineTo(v.x, v.y).stroke({
          width: Math.max(0.45, (v.kind === 'rkv' ? 2.0 : 1.15) * invZoom),
          color: col,
          alpha: v.kind === 'rkv' ? 0.85 : 0.45,
        });
      }

      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const px = -sin;
      const py = cos;

      if (v.kind === 'colony') {
        // Larger hexagonal twin-hull colony/cargo vessel
        vg.poly([
          v.x + cos * sz * 1.15, v.y + sin * sz * 1.15,
          v.x + cos * sz * 0.35 + px * sz * 0.78, v.y + sin * sz * 0.35 + py * sz * 0.78,
          v.x - cos * sz * 0.95 + px * sz * 0.65, v.y - sin * sz * 0.95 + py * sz * 0.65,
          v.x - cos * sz * 1.1, v.y - sin * sz * 1.1,
          v.x - cos * sz * 0.95 - px * sz * 0.65, v.y - sin * sz * 0.95 - py * sz * 0.65,
          v.x + cos * sz * 0.35 - px * sz * 0.78, v.y + sin * sz * 0.35 - py * sz * 0.78,
        ]).fill({ color: col, alpha: 0.92 });
        vg.poly([
          v.x + cos * sz * 0.85, v.y + sin * sz * 0.85,
          v.x - cos * sz * 0.7 + px * sz * 0.25, v.y - sin * sz * 0.7 + py * sz * 0.25,
          v.x - cos * sz * 0.7 - px * sz * 0.25, v.y - sin * sz * 0.7 - py * sz * 0.25,
        ]).fill({ color: 0xffffff, alpha: 0.65 });
      } else if (v.kind === 'rkv') {
        // High-energy sharp red/amber RKV dart with forward shock chevron
        vg.poly([
          v.x + cos * sz * 1.85, v.y + sin * sz * 1.85,
          v.x - cos * sz * 1.0 + px * sz * 0.62, v.y - sin * sz * 1.0 + py * sz * 0.62,
          v.x - cos * sz * 0.55, v.y - sin * sz * 0.55,
          v.x - cos * sz * 1.0 - px * sz * 0.62, v.y - sin * sz * 1.0 - py * sz * 0.62,
        ]).fill({ color: 0xf43f5e, alpha: 1 });
        vg.moveTo(v.x + cos * sz * 1.2 + px * sz * 1.1, v.y + sin * sz * 1.2 + py * sz * 1.1)
          .lineTo(v.x + cos * sz * 2.15, v.y + sin * sz * 2.15)
          .lineTo(v.x + cos * sz * 1.2 - px * sz * 1.1, v.y + sin * sz * 1.2 - py * sz * 1.1)
          .stroke({ width: Math.max(0.6, 1.4 * invZoom), color: 0xfbbf24, alpha: 0.95 });
      } else if (v.kind === 'asteroid') {
        // Faceted irregular asteroid polygon
        vg.poly([
          v.x + sz * 0.95, v.y - sz * 0.2,
          v.x + sz * 0.35, v.y + sz * 0.9,
          v.x - sz * 0.85, v.y + sz * 0.55,
          v.x - sz * 0.75, v.y - sz * 0.65,
          v.x + sz * 0.2, v.y - sz * 0.95,
        ]).fill({ color: 0xd97706, alpha: 0.95 });
      } else {
        // Von Neumann / Exploration Probe: sharp slim triangle + ion glow dot
        vg.poly([
          v.x + cos * sz * 1.55, v.y + sin * sz * 1.55,
          v.x - cos * sz * 0.85 + px * sz * 0.68, v.y - sin * sz * 0.85 + py * sz * 0.68,
          v.x - cos * sz * 0.4, v.y - sin * sz * 0.4,
          v.x - cos * sz * 0.85 - px * sz * 0.68, v.y - sin * sz * 0.85 - py * sz * 0.68,
        ]).fill({ color: col, alpha: 1 });
        vg.circle(v.x - cos * sz * 0.95, v.y - sin * sz * 0.95, sz * 0.32).fill({
          color: 0xffffff,
          alpha: 0.85,
        });
      }

      // LOD ship labels: show on hover/selection OR when zoomed >= 1.05
      const isHi = this.hoveredVesselId === v.id || (this.selected?.kind === 'vessel' && this.selected.id === v.id);
      if (this.showLabels && (isHi || this.camZoom >= 1.05)) {
        const vName = getVesselDisplayName(v, civ?.shortName);
        const vMission = getVesselMissionTag(v);
        dynamicLabelsToDraw.push({
          text: `${vName} [${vMission}]`,
          x: v.x,
          y: v.y - Math.max(2.2, 8 * invZoom),
          color: isHi ? '#FFFFFF' : v.kind === 'rkv' ? '#FDA4AF' : v.kind === 'asteroid' ? '#FDE68A' : civ?.color ?? '#E2E8F0',
          size: isHi ? 10 : 9,
          alpha: isHi ? 1 : 0.86,
        });
      }
    }

    // 11. Selection / Hover / Wormhole Tool Preview Overlay
    const og = this.overlayGraphics;
    og.clear();

    if (this.hoveredStarId) {
      const hs = state.stars.find((s) => s.id === this.hoveredStarId);
      if (hs) {
        og.circle(hs.x, hs.y, Math.max(2, 16 * invZoom)).stroke({
          width: Math.max(0.6, 1.3 * invZoom),
          color: this.activeTool === 'supernova' ? 0xf43f5e : 0xe2e8f0,
          alpha: 0.8,
        });
      }
    }

    if (this.selected) {
      let sx = 0;
      let sy = 0;
      let sr = 18;
      let found = false;
      if (this.selected.kind === 'star') {
        const s = state.stars.find((st) => st.id === this.selected!.id);
        if (s) {
          sx = s.x;
          sy = s.y;
          sr = Math.max(2.4, 18 * invZoom);
          found = true;
        }
      } else if (this.selected.kind === 'planet') {
        const s = state.stars.find((st) => st.id === (this.selected as { systemId: string }).systemId);
        const p = s?.planets.find((pl) => pl.id === this.selected!.id);
        if (s && p) {
          sx = s.x + Math.cos(p.angle) * p.orbitRadius;
          sy = s.y + Math.sin(p.angle) * p.orbitRadius;
          sr = p.radius * 1.4;
          found = true;
        }
      } else if (this.selected.kind === 'vessel') {
        const v = state.vessels.find((vs) => vs.id === this.selected!.id);
        if (v) {
          sx = v.x;
          sy = v.y;
          sr = Math.max(2, 12 * invZoom);
          found = true;
        }
      } else if (this.selected.kind === 'station') {
        const node = this.activeOrbitalAssets.find((n) => n.id === this.selected!.id);
        if (node) {
          sx = node.x;
          sy = node.y;
          sr = Math.max(0.35, 9 * invZoom);
          found = true;
        }
      } else if (this.selected.kind === 'pulsar') {
        const p = state.pulsars.find((st) => st.id === this.selected!.id);
        if (p) {
          sx = p.x;
          sy = p.y;
          sr = Math.max(4, 20 * invZoom);
          found = true;
        }
      } else if (this.selected.kind === 'black_hole') {
        const b = state.blackHoles.find((st) => st.id === this.selected!.id);
        if (b) {
          sx = b.x;
          sy = b.y;
          sr = b.accretionRadius + 6 * invZoom;
          found = true;
        }
      } else if (this.selected.kind === 'nebula') {
        const n = state.nebulae.find((st) => st.id === this.selected!.id);
        if (n) {
          sx = n.x;
          sy = n.y;
          sr = n.radius * 0.92;
          found = true;
        }
      }

      if (found) {
        og.circle(sx, sy, sr).stroke({
          width: Math.max(0.06, 1.4 * invZoom),
          color: 0x00e5ff,
          alpha: 0.88,
        });
        const tk = sr * 0.25;
        og.moveTo(sx - sr - tk, sy).lineTo(sx - sr + tk, sy).stroke({ width: Math.max(0.05, 1.2 * invZoom), color: 0x00e5ff });
        og.moveTo(sx + sr - tk, sy).lineTo(sx + sr + tk, sy).stroke({ width: Math.max(0.05, 1.2 * invZoom), color: 0x00e5ff });
      }
    }

    if (this.activeTool === 'wormhole' && this.wormholeStartStarId) {
      const start = state.stars.find((s) => s.id === this.wormholeStartStarId);
      if (start) {
        drawDashedLine(
          og,
          start.x,
          start.y,
          this.cursorWorld.x,
          this.cursorWorld.y,
          6 * invZoom,
          4 * invZoom,
          Math.max(1.2, 1.8 * invZoom),
          0xa78bfa,
          0.85
        );
        og.circle(start.x, start.y, Math.max(8, 18 * invZoom)).stroke({
          width: Math.max(1.2, 2 * invZoom),
          color: 0xc4b5fd,
          alpha: 0.95,
        });
      }
    }

    // 12. LOD-managed labels (static stars + pooled dynamic labels for ships/stations/planets/ETAs)
    this.updateLabels(state, invZoom, dynamicLabelsToDraw);
  }

  private updateLabels(
    state: SimulationSnapshot,
    invZoom: number,
    dynamicLabels: Array<{ text: string; x: number; y: number; color: string; size: number; alpha?: number }>
  ): void {
    this.labelContainer.visible = this.showLabels;
    if (!this.showLabels) return;

    const fontScale = Math.min(2.2, Math.max(0.02, invZoom));
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const cx = sw / 2;
    const cy = sh / 2;

    // Screen-space collision boxes so labels NEVER overlap each other!
    const placedRects: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const tryReserve = (wx: number, wy: number, textLen: number, fontSizePx: number, anchorTop: boolean): boolean => {
      const sx = cx + (wx - this.camX) * this.camZoom;
      const sy = cy + (wy - this.camY) * this.camZoom;
      if (sx < -60 || sx > sw + 60 || sy < -40 || sy > sh + 40) return false;
      const w = textLen * fontSizePx * 0.62 + 12;
      const h = fontSizePx + 8;
      const rect = anchorTop
        ? { x1: sx - w / 2, y1: sy - 2, x2: sx + w / 2, y2: sy + h }
        : { x1: sx - w / 2, y1: sy - h, x2: sx + w / 2, y2: sy + 2 };
      for (const r of placedRects) {
        if (rect.x1 < r.x2 && rect.x2 > r.x1 && rect.y1 < r.y2 && rect.y2 > r.y1) {
          return false;
        }
      }
      placedRects.push(rect);
      return true;
    };

    // Priority 1: Homeworlds, hovered, selected, then owned/catalog stars
    const orderedStars = [...state.stars].sort((a, b) => {
      const pa = (a.isHomeworld ? 4 : 0) + (this.hoveredStarId === a.id ? 8 : 0) + (this.selected?.kind === 'star' && this.selected.id === a.id ? 6 : 0) + (a.ownerId ? 2 : 0);
      const pb = (b.isHomeworld ? 4 : 0) + (this.hoveredStarId === b.id ? 8 : 0) + (this.selected?.kind === 'star' && this.selected.id === b.id ? 6 : 0) + (b.ownerId ? 2 : 0);
      return pb - pa;
    });

    for (const star of orderedStars) {
      const passesCivFilter = this.civFilter === 'all' || star.ownerId === this.civFilter || this.hoveredStarId === star.id || (this.selected?.kind === 'star' && this.selected.id === star.id);
      const shouldConsider =
        !star.collapsedType &&
        passesCivFilter &&
        this.camZoom < 14 &&
        (star.isHomeworld ||
          this.hoveredStarId === star.id ||
          (this.selected?.kind === 'star' && this.selected.id === star.id) ||
          (Boolean(star.ownerId) && this.camZoom >= 0.26) ||
          this.camZoom >= 0.9);

      let txt = this.starLabels.get(star.id);
      const label =
        star.isHomeworld && star.ownerId
          ? `${state.civilizations[star.ownerId].shortName.toUpperCase()} · ${star.catalogName}`
          : star.catalogName;
      const ly = star.y + (star.isHomeworld ? 16 : 9) * fontScale;
      const force = star.isHomeworld || this.hoveredStarId === star.id || (this.selected?.kind === 'star' && this.selected.id === star.id);
      const fits = shouldConsider && (force ? (tryReserve(star.x, ly, label.length, star.isHomeworld ? 12 : 10, true), true) : tryReserve(star.x, ly, label.length, 10, true));

      if (fits) {
        if (!txt) {
          txt = new Text({
            text: label,
            style: {
              fontFamily: 'IBM Plex Mono, monospace',
              fontSize: star.isHomeworld ? 12 : 10,
              fill: star.ownerId ? state.civilizations[star.ownerId].color : '#CBD5E1',
              letterSpacing: star.isHomeworld ? 0.8 : 0.3,
              stroke: { color: '#05070B', width: 3 },
            },
          });
          txt.anchor.set(0.5, 0);
          this.starLabels.set(star.id, txt);
          this.labelContainer.addChild(txt);
        }
        if (txt.text !== label) txt.text = label;
        txt.scale.set(fontScale);
        txt.position.set(star.x, ly);
        txt.visible = true;
      } else if (txt) {
        txt.visible = false;
      }
    }

    // Priority 2: Exotic objects (if filter enabled)
    const exotics = [
      ...state.blackHoles.map((b) => ({ id: b.id, name: b.name, x: b.x, y: b.y, dy: b.accretionRadius * 0.72 + 12, color: '#FBBF24' })),
      ...state.pulsars.map((p) => ({ id: p.id, name: p.name, x: p.x, y: p.y, dy: 14, color: '#7DD3FC' })),
    ];
    for (const ex of exotics) {
      let txt = this.exoticLabels.get(ex.id);
      const show = this.showExotics && this.camZoom < 12 && (this.camZoom >= 0.16 || ex.id === 'bh-sgra');
      const ey = ex.y + ex.dy * Math.min(1.2, fontScale);
      if (show && tryReserve(ex.x, ey, ex.name.length, 10, true)) {
        if (!txt) {
          txt = new Text({
            text: ex.name,
            style: {
              fontFamily: 'IBM Plex Mono, monospace',
              fontSize: 10,
              fill: ex.color,
              letterSpacing: 0.35,
              stroke: { color: '#05070B', width: 3 },
            },
          });
          txt.anchor.set(0.5, 0);
          this.exoticLabels.set(ex.id, txt);
          this.labelContainer.addChild(txt);
        }
        txt.scale.set(fontScale * 0.94);
        txt.position.set(ex.x, ey);
        txt.alpha = 0.85;
        txt.visible = true;
      } else if (txt) {
        txt.visible = false;
      }
    }

    // Priority 3: Dynamic pooled labels (vessels, ETAs, stations, planets) — filtered for zero overlap
    let placedIdx = 0;
    for (let i = 0; i < dynamicLabels.length && placedIdx < 48; i++) {
      const item = dynamicLabels[i];
      if (!this.showVessels && item.text.includes('[')) continue;
      if (!tryReserve(item.x, item.y, item.text.length, item.size, false)) continue;
      const lbl = this.acquireDynamicLabel(placedIdx, item.text, item.color, item.size, item.alpha ?? 0.92);
      lbl.scale.set(fontScale);
      lbl.position.set(item.x, item.y);
      placedIdx++;
    }
    for (let i = placedIdx; i < this.dynamicLabelPool.length; i++) {
      this.dynamicLabelPool[i].visible = false;
    }
  }

  public getCursorLabel(pos: Vec2): string {
    return `${(pos.x * LY_PER_UNIT).toFixed(0)} al, ${(pos.y * LY_PER_UNIT).toFixed(0)} al`;
  }

  public destroy(): void {
    this.disposed = true;
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.resizeObserver?.disconnect();
    for (const old of this.starBands) {
      old.sprite.destroy({ texture: true, textureSource: true });
    }
    this.starBands = [];
    if (this.initialized) {
      this.app.destroy(true, { children: true });
    }
  }
}
