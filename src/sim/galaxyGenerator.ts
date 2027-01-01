import {
  BLACK_HOLE_NAMES,
  CATALOG_PREFIXES,
  CIV_IDS,
  CIV_METADATA,
  GALAXIES,
  INTERGALACTIC_STAR_COUNT,
  NEBULA_NAMES,
  PULSAR_NAMES,
  SAVE_VERSION,
  SPECTRAL_TABLE,
  STAR_SYSTEM_COUNT,
} from './constants';
import type {
  BlackHole,
  ChronicleEntry,
  CivId,
  Civilization,
  Nation,
  Nebula,
  Planet,
  Pulsar,
  SimulationSnapshot,
  SpectralType,
  StarSystem,
  Temper,
} from '../types/simulation';

/** Seeded PRNG (Mulberry32) so universes are reproducible */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickSpectralType(rng: () => number, youngStarBias = false): SpectralType {
  const entries = Object.entries(SPECTRAL_TABLE) as Array<[SpectralType, { weight: number }]>;
  const weighted = entries.map(([type, s]) => {
    const mult = youngStarBias && (type === 'O' || type === 'B' || type === 'A' || type === 'F') ? 2.4 : 1;
    return [type, s.weight * mult] as const;
  });
  const total = weighted.reduce((sum, [, w]) => sum + w, 0);
  let r = rng() * total;
  for (const [type, w] of weighted) {
    r -= w;
    if (r <= 0) return type;
  }
  return 'M';
}

/** Realistic differential rotation curve (flat outer curve + gentle inner Keplerian rise) */
export function computeAngularSpeed(r: number): number {
  const safeR = Math.max(260, r);
  const baseLinearSpeed = 0.11;
  return (baseLinearSpeed / safeR) * 1.1;
}

export function generatePlanets(
  systemId: string,
  catalogName: string,
  spectralType: SpectralType,
  rng: () => number,
  isHomeworld: boolean,
  homePlanetName?: string
): Planet[] {
  const count = isHomeworld ? 4 + Math.floor(rng() * 2) : 1 + Math.floor(rng() * 4);
  const planets: Planet[] = [];
  const romans = ['I', 'II', 'III', 'IV', 'V', 'VI'];
  const hzIndex = isHomeworld
    ? 1 + Math.floor(rng() * 2)
    : spectralType === 'G' || spectralType === 'K'
    ? 1
    : -1;

  for (let i = 0; i < count; i++) {
    const orbitRadius = 11 + i * 7.5 + rng() * 2.2;
    const homeHere = isHomeworld && i === hzIndex;
    const kind: Planet['kind'] = homeHere
      ? rng() > 0.4
        ? 'oceánico'
        : 'rocoso'
      : i >= count - 1
      ? rng() > 0.4
        ? 'gigante_gaseoso'
        : 'helado'
      : i === 0
      ? 'desértico'
      : rng() > 0.5
      ? 'rocoso'
      : 'helado';

    const colorMap: Record<Planet['kind'], string> = {
      rocoso: '#9BA3AF',
      oceánico: '#4DA6C8',
      desértico: '#C79B6B',
      gigante_gaseoso: '#C4B198',
      helado: '#B6D0E0',
    };

    const moonCount =
      homeHere ? 1 + (rng() > 0.55 ? 1 : 0) : kind === 'gigante_gaseoso' ? 2 + Math.floor(rng() * 2) : rng() > 0.72 ? 1 : 0;

    const moons = Array.from({ length: moonCount }, (_, m) => ({
      radius: 0.7 + rng() * 0.4,
      orbitRadius: (homeHere ? 3.5 : 2.8) + m * 1.6,
      angle: rng() * Math.PI * 2,
      speed: 0.8 + rng() * 0.6,
    }));

    planets.push({
      id: `${systemId}-p${i}`,
      name: homeHere && homePlanetName ? homePlanetName : `${catalogName} ${romans[i] ?? i + 1}`,
      orbitRadius,
      orbitSpeed: 0.24 / Math.pow(orbitRadius / 11, 1.35),
      angle: rng() * Math.PI * 2,
      radius: kind === 'gigante_gaseoso' ? 2.6 + rng() * 0.7 : homeHere ? 1.85 : 1.15 + rng() * 0.55,
      kind,
      habitable: homeHere || (i === hzIndex && rng() > 0.45),
      homeworld: homeHere,
      moons,
      cfcLevel: homeHere ? 0.14 : 0,
      populationB: homeHere ? 6.4 + rng() * 2.1 : 0,
      color: homeHere ? '#5DA9C9' : colorMap[kind],
    });
  }
  return planets;
}

const TEMPER_SHIFT: Record<Temper, number> = { pacifica: -0.17, guerrera: 0.2 };

function createInitialNations(civId: CivId, rng: () => number, temper?: Temper): Nation[] {
  const shift = temper ? TEMPER_SHIFT[temper] : 0;
  const names = CIV_METADATA[civId].nations;
  const rawShares = names.map(() => 0.6 + rng() * 0.9);
  const sum = rawShares.reduce((a, b) => a + b, 0);
  return names.map((name, idx) => ({
    id: `${civId}-n${idx}`,
    name,
    share: rawShares[idx] / sum,
    spaceBudget: 0.18 + rng() * 0.28,
    aggression: Math.max(
      0.05,
      shift + (civId === 'kryll' ? 0.42 + rng() * 0.25 : civId === 'vesper' ? 0.22 + rng() * 0.18 : 0.2 + rng() * 0.22)
    ),
    satellites: 1 + Math.floor(rng() * 3),
    lunarProbes: idx < 2 ? 1 : 0,
  }));
}

export function generateUniverse(
  seed = Math.floor(Date.now() % 1_000_000),
  tempers: Partial<Record<CivId, Temper>> = {}
): SimulationSnapshot {
  const rng = createRng(seed);
  const stars: StarSystem[] = [];
  const usedNames = new Set<string>();

  const makeCatalogName = (): string => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const prefix = CATALOG_PREFIXES[Math.floor(rng() * CATALOG_PREFIXES.length)];
      const num = 100 + Math.floor(rng() * 9800);
      const name = `${prefix}-${num}`;
      if (!usedNames.has(name)) {
        usedNames.add(name);
        return name;
      }
    }
    return `SYS-${Math.floor(rng() * 99999)}`;
  };

  // Place each of the 3 civilizations in its OWN distant spiral galaxy (farther apart: ~1,900 - 2,400 ly!)
  const homePositions: Array<{ x: number; y: number; civId: CivId; systemId: string }> = [];
  for (const gal of GALAXIES) {
    if (!gal.homeCivId) continue;
    const civId = gal.homeCivId;
    const meta = CIV_METADATA[civId];
    const outerArmIdx = civId === 'aethel' ? 2 : civId === 'kryll' ? 0 : 1;
    const r = gal.radius * (0.64 + rng() * 0.14);
    const theta =
      (outerArmIdx / gal.arms) * Math.PI * 2 +
      (r / gal.radius) * gal.spiralTwist +
      (rng() - 0.5) * 0.14;
    const x = gal.cx + Math.cos(theta) * r;
    const y = gal.cy + Math.sin(theta) * r;
    const id = `star-home-${civId}`;
    const spectralType: SpectralType = civId === 'kryll' ? 'K' : 'G';
    const spec = SPECTRAL_TABLE[spectralType];
    const richness = Number((0.78 + rng() * 0.2).toFixed(2));
    const mineralMax = Math.round(richness * 2600);

    stars.push({
      id,
      catalogName: meta.homeName,
      spectralType,
      temperatureK: Math.round(spec.tempMin + rng() * (spec.tempMax - spec.tempMin)),
      luminositySolar: Number((spec.lumMin + rng() * (spec.lumMax - spec.lumMin)).toFixed(2)),
      massSolar: Number((spec.massMin + rng() * (spec.massMax - spec.massMin)).toFixed(2)),
      galaxyIndex: gal.index,
      centerX: gal.cx,
      centerY: gal.cy,
      yOffset: gal.yOffset,
      r,
      theta,
      angularSpeed: computeAngularSpeed(r),
      x,
      y,
      color: spec.color,
      radius: 4.1,
      richness,
      mineralMax,
      mineralRemaining: mineralMax,
      planets: generatePlanets(id, meta.homeName, spectralType, rng, true, meta.planetName),
      ownerId: civId,
      isHomeworld: true,
      outpostLevel: 1,
      dysonProgress: 0,
      orbitalStations: 0,
      asteroidHarvesters: 0,
      spaceTelescopes: 0,
      derelictCount: 0,
      derelictStudiedBy: [],
      radarPulseCooldown: 12 + rng() * 20,
      unstable: false,
      collapsedType: null,
    });

    usedNames.add(meta.homeName);
    homePositions.push({ x, y, civId, systemId: id });
  }

  // Distribute galactic stars across all 4 galaxies, reserving INTERGALACTIC_STAR_COUNT for the space between galaxies
  const galacticTargetTotal = STAR_SYSTEM_COUNT - INTERGALACTIC_STAR_COUNT;
  const remainingInGalaxies = galacticTargetTotal - stars.length;
  let globalStarIdx = 0;
  for (let gIdx = 0; gIdx < GALAXIES.length; gIdx++) {
    const gal = GALAXIES[gIdx];
    const targetForGal =
      gIdx === GALAXIES.length - 1
        ? galacticTargetTotal - stars.length
        : Math.round(remainingInGalaxies * gal.starShare);

    for (let i = 0; i < targetForGal; i++) {
      let r = 0;
      let theta = 0;
      let x = 0;
      let y = 0;
      let valid = false;

      for (let attempt = 0; attempt < 55; attempt++) {
        const inArm = rng() < 0.78;
        r = 280 + Math.pow(rng(), 0.78) * (gal.radius - 340);
        if (inArm) {
          const arm = Math.floor(rng() * gal.arms);
          const spread = (rng() - 0.5) * (0.6 + (1 - r / gal.radius) * 0.34);
          theta = (arm / gal.arms) * Math.PI * 2 + (r / gal.radius) * gal.spiralTwist + spread;
        } else {
          theta = rng() * Math.PI * 2;
        }
        x = gal.cx + Math.cos(theta) * r;
        y = gal.cy + Math.sin(theta) * r;

        if (!stars.some((s) => Math.hypot(s.x - x, s.y - y) < 120)) {
          valid = true;
          break;
        }
      }

      if (!valid) {
        for (let attempt = 0; attempt < 30; attempt++) {
          r = 320 + rng() * (gal.radius - 380);
          theta = rng() * Math.PI * 2;
          x = gal.cx + Math.cos(theta) * r;
          y = gal.cy + Math.sin(theta) * r;
          if (!stars.some((s) => Math.hypot(s.x - x, s.y - y) < 82)) break;
        }
      }

      const spectralType = pickSpectralType(rng);
      const spec = SPECTRAL_TABLE[spectralType];
      const catalogName = makeCatalogName();
      const id = `star-${globalStarIdx++}`;
      const unstable = (spectralType === 'O' || spectralType === 'B') && rng() < 0.72;
      const richness = Number((0.35 + rng() * 0.65).toFixed(2));
      const mineralMax = Math.round(richness * 1950);

      stars.push({
        id,
        catalogName,
        spectralType,
        temperatureK: Math.round(spec.tempMin + rng() * (spec.tempMax - spec.tempMin)),
        luminositySolar: Number((spec.lumMin + rng() * (spec.lumMax - spec.lumMin)).toFixed(spectralType === 'M' ? 3 : 2)),
        massSolar: Number((spec.massMin + rng() * (spec.massMax - spec.massMin)).toFixed(2)),
        galaxyIndex: gal.index,
        centerX: gal.cx,
        centerY: gal.cy,
        yOffset: gal.yOffset,
        r,
        theta,
        angularSpeed: computeAngularSpeed(r),
        x,
        y,
        color: spec.color,
        radius: spec.radiusPx,
        richness,
        mineralMax,
        mineralRemaining: mineralMax,
        planets: generatePlanets(id, catalogName, spectralType, rng, false),
        ownerId: null,
        isHomeworld: false,
        outpostLevel: 0,
        dysonProgress: 0,
        orbitalStations: 0,
        asteroidHarvesters: 0,
        spaceTelescopes: 0,
        derelictCount: 0,
        derelictStudiedBy: [],
        radarPulseCooldown: 0,
        unstable,
        collapsedType: null,
      });
    }
  }

  // Generate intergalactic rogue stars & tidal stellar bridges between the 4 galaxies
  const bridgePairs: Array<[number, number]> = [
    [0, 1],
    [0, 2],
    [1, 2],
    [1, 3],
    [2, 3],
    [0, 3],
  ];
  for (let i = 0; i < INTERGALACTIC_STAR_COUNT; i++) {
    let x = 0;
    let y = 0;
    let yOffset = 0;
    let valid = false;

    for (let attempt = 0; attempt < 60; attempt++) {
      if (rng() < 0.72) {
        const [aIdx, bIdx] = bridgePairs[(i + attempt) % bridgePairs.length];
        const ga = GALAXIES[aIdx];
        const gb = GALAXIES[bIdx];
        const t = 0.22 + rng() * 0.56;
        const dx = gb.cx - ga.cx;
        const dy = gb.cy - ga.cy;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const curve = Math.sin(t * Math.PI) * (aIdx % 2 === 0 ? 320 : -280);
        const scatter = (rng() + rng() - 1) * 760;
        x = ga.cx + dx * t + nx * (curve + scatter);
        y = ga.cy + dy * t + ny * (curve + scatter);
        yOffset = ga.yOffset * (1 - t) + gb.yOffset * t + (rng() - 0.5) * 160;
      } else {
        const rad = 550 + rng() * 5800;
        const ang = rng() * Math.PI * 2;
        x = Math.cos(ang) * rad;
        y = Math.sin(ang) * rad;
        yOffset = (rng() - 0.5) * 320;
      }

      const insideGalaxyCore = GALAXIES.some(
        (g) => Math.hypot(x - g.cx, y - g.cy) < g.radius * 0.78
      );
      if (insideGalaxyCore) continue;
      if (!stars.some((s) => Math.hypot(s.x - x, s.y - y) < 115)) {
        valid = true;
        break;
      }
    }

    if (!valid) {
      for (let attempt = 0; attempt < 25; attempt++) {
        const rad = 400 + rng() * 4800;
        const ang = rng() * Math.PI * 2;
        x = Math.cos(ang) * rad;
        y = Math.sin(ang) * rad;
        yOffset = (rng() - 0.5) * 260;
        if (!stars.some((s) => Math.hypot(s.x - x, s.y - y) < 82)) break;
      }
    }

    const r = Math.max(300, Math.hypot(x, y));
    const theta = Math.atan2(y, x);
    const spectralType = pickSpectralType(rng);
    const spec = SPECTRAL_TABLE[spectralType];
    const catalogName = makeCatalogName();
    const id = `star-${globalStarIdx++}`;
    const unstable = (spectralType === 'O' || spectralType === 'B') && rng() < 0.6;
    const richness = Number((0.4 + rng() * 0.6).toFixed(2));
    const mineralMax = Math.round(richness * 2050);

    stars.push({
      id,
      catalogName,
      spectralType,
      temperatureK: Math.round(spec.tempMin + rng() * (spec.tempMax - spec.tempMin)),
      luminositySolar: Number((spec.lumMin + rng() * (spec.lumMax - spec.lumMin)).toFixed(spectralType === 'M' ? 3 : 2)),
      massSolar: Number((spec.massMin + rng() * (spec.massMax - spec.massMin)).toFixed(2)),
      galaxyIndex: -1,
      centerX: 0,
      centerY: 0,
      yOffset,
      r,
      theta,
      angularSpeed: computeAngularSpeed(r) * 0.35,
      x,
      y,
      color: spec.color,
      radius: spec.radiusPx,
      richness,
      mineralMax,
      mineralRemaining: mineralMax,
      planets: generatePlanets(id, catalogName, spectralType, rng, false),
      ownerId: null,
      isHomeworld: false,
      outpostLevel: 0,
      dysonProgress: 0,
      orbitalStations: 0,
      asteroidHarvesters: 0,
      spaceTelescopes: 0,
      derelictCount: 0,
      derelictStudiedBy: [],
      radarPulseCooldown: 0,
      unstable,
      collapsedType: null,
    });
  }

  // Generate 8 Pulsars spread across the 4 galaxies (2 per galaxy)
  const pulsars: Pulsar[] = [];
  for (let i = 0; i < 8; i++) {
    const gal = GALAXIES[i % GALAXIES.length];
    const r = gal.radius * (0.28 + (i >= 4 ? 0.34 : 0.12) + rng() * 0.18);
    const theta = (i * 1.45) + rng() * 0.6;
    pulsars.push({
      id: `pulsar-${i}`,
      name: PULSAR_NAMES[i] ?? `PSR J${1000 + i * 213}`,
      galaxyIndex: gal.index,
      centerX: gal.cx,
      centerY: gal.cy,
      yOffset: gal.yOffset,
      r,
      theta,
      angularSpeed: computeAngularSpeed(r),
      x: gal.cx + Math.cos(theta) * r,
      y: gal.cy + Math.sin(theta) * r,
      spinAngle: rng() * Math.PI * 2,
      spinSpeed: 1.8 + rng() * 2.4,
      periodMs: Math.round(1.6 + rng() * 52),
      maskRadius: 210 + rng() * 80,
    });
  }

  // Generate 1 Supermassive central BH per galaxy + 8 Stellar Black Holes
  const blackHoles: BlackHole[] = GALAXIES.map((gal) => ({
    id: `bh-smbh-${gal.index}`,
    name: gal.smbhName,
    supermassive: true,
    galaxyIndex: gal.index,
    centerX: gal.cx,
    centerY: gal.cy,
    yOffset: gal.yOffset,
    r: 0,
    theta: 0,
    angularSpeed: 0,
    x: gal.cx,
    y: gal.cy,
    eventHorizonRadius: gal.index === 3 ? 34 : 44,
    accretionRadius: gal.index === 3 ? 98 : 126,
    gravityRadius: gal.index === 3 ? 195 : 240,
    massSolar: gal.index === 3 ? 1_850_000 : 4_150_000,
    penroseHarvestedBy: [],
  }));

  for (let i = 0; i < 8; i++) {
    const gal = GALAXIES[i % GALAXIES.length];
    const r = gal.radius * (0.34 + (i >= 4 ? 0.3 : 0.08) + rng() * 0.16);
    const theta = i * 1.9 + 0.8 + rng() * 0.5;
    blackHoles.push({
      id: `bh-stellar-${i}`,
      name: BLACK_HOLE_NAMES[i] ?? `Cygnus-X${i + 3}`,
      supermassive: false,
      galaxyIndex: gal.index,
      centerX: gal.cx,
      centerY: gal.cy,
      yOffset: gal.yOffset,
      r,
      theta,
      angularSpeed: computeAngularSpeed(r),
      x: gal.cx + Math.cos(theta) * r,
      y: gal.cy + Math.sin(theta) * r,
      eventHorizonRadius: 15 + rng() * 4,
      accretionRadius: 46 + rng() * 14,
      gravityRadius: 165 + rng() * 40,
      massSolar: Math.round(12 + rng() * 42),
      penroseHarvestedBy: [],
    });
  }

  // Generate 12 Dense Molecular Nebulae (3 per galaxy — star-forming nurseries & optical/radio shields)
  const nebulae: Nebula[] = [];
  const tints = ['#2E3B52', '#3B3048', '#253944', '#40343A', '#263442', '#342F46'];
  for (let i = 0; i < 12; i++) {
    const gal = GALAXIES[i % GALAXIES.length];
    const slot = Math.floor(i / GALAXIES.length); // 0..2 inside each galaxy
    const r = gal.radius * (0.28 + slot * 0.24 + (rng() - 0.5) * 0.1);
    const theta = (slot / 3) * Math.PI * 2 + 0.4 + (rng() - 0.5) * 0.35;
    const radius = 190 + rng() * 110;
    const lobes = Array.from({ length: 6 }, () => ({
      dx: (rng() - 0.5) * radius * 0.72,
      dy: (rng() - 0.5) * radius * 0.72,
      rx: radius * (0.42 + rng() * 0.42),
      ry: radius * (0.35 + rng() * 0.36),
      rot: rng() * Math.PI,
      alpha: 0.14 + rng() * 0.14,
    }));

    nebulae.push({
      id: `nebula-${i}`,
      name: NEBULA_NAMES[i] ?? `Nube Molecular M-${40 + i}`,
      galaxyIndex: gal.index,
      centerX: gal.cx,
      centerY: gal.cy,
      yOffset: gal.yOffset,
      r,
      theta,
      angularSpeed: computeAngularSpeed(r),
      x: gal.cx + Math.cos(theta) * r,
      y: gal.cy + Math.sin(theta) * r,
      radius,
      density: Number((0.52 + rng() * 0.34).toFixed(2)),
      opticalBlock: Number((0.62 + rng() * 0.32).toFixed(2)),
      radioAttenuation: Number((0.45 + rng() * 0.4).toFixed(2)),
      lobes,
      tint: tints[i % tints.length],
    });
  }

  // Initialize 3 completely blind civilizations in Phase 1, each isolated inside its own galaxy
  const civilizations = {} as Record<CivId, Civilization>;
  for (const civId of CIV_IDS) {
    const meta = CIV_METADATA[civId];
    const home = homePositions.find((h) => h.civId === civId)!;
    const nations = createInitialNations(civId, rng, tempers[civId]);
    civilizations[civId] = {
      id: civId,
      temper: tempers[civId],
      name: meta.name,
      shortName: meta.shortName,
      color: meta.color,
      colorHex: meta.colorHex,
      doctrine: meta.doctrine,
      homeSystemId: home.systemId,
      phase: 1,
      politicalState: 'Divididos',
      kardashev: civId === 'kryll' ? 0.73 : civId === 'aethel' ? 0.72 : 0.71,
      unity: civId === 'aethel' ? 0.44 : civId === 'vesper' ? 0.42 : 0.36,
      caution: civId === 'vesper' ? 0.34 : civId === 'aethel' ? 0.18 : 0.12,
      science: civId === 'aethel' ? 22 : civId === 'vesper' ? 18 : 15,
      industry: civId === 'kryll' ? 26 : civId === 'aethel' ? 16 : 16,
      military: civId === 'kryll' ? 22 : civId === 'vesper' ? 16 : 12,
      minerals: civId === 'kryll' ? 190 : 145,
      energy: civId === 'aethel' ? 135 : 120,
      signaturePower: 0.38,
      nations,
      inhabitedSystemIds: [home.systemId],
      stationsTotal: 0,
      telescopesTotal: 1,
      harvestersTotal: 0,
      crisisTimerYears: 0,
      knownContacts: {},
      knownDerelicts: [],
      knownWormholes: [],
      penroseActive: false,
      lastDecision: 'INVESTIGAR',
      lastThought:
        civId === 'aethel'
          ? 'Cielos mudos: única inteligencia conocida. Competencia interna por órbita.'
          : civId === 'kryll'
          ? 'Universo estéril y vacío. Carrera por minería orbital y recursos.'
          : 'Silencio absoluto desde los primeros telescopios. Consolidación interna.',
      lastPublicMessage: '',
      expansionCooldown: 10,
      spectroscopyCooldown: 9 + rng() * 6,
      decisionCooldown: 8 + rng() * 5,
      defeated: false,
      shipsLostToBH: 0,
    };
  }

  const initialChronicle: ChronicleEntry[] = [
    {
      id: 'chr-init-0',
      year: 0,
      category: 'exotico',
      title: 'Época 0 — Cúmulo Local de 4 Galaxias',
      detail: `Cartografiados ${STAR_SYSTEM_COUNT} sistemas estelares (incluidos ${INTERGALACTIC_STAR_COUNT} puentes y estrellas errantes intergalácticas), 8 púlsares, 4 núcleos supermasivos, 8 agujeros negros estelares y 12 viveros nebulares.`,
      critical: false,
    },
    ...CIV_IDS.map((civId) => {
      const home = homePositions.find((h) => h.civId === civId)!;
      const gal = GALAXIES.find((g) => g.homeCivId === civId)!;
      return {
        id: `chr-init-${civId}`,
        year: 0,
        category: 'interno' as const,
        civId,
        systemId: home.systemId,
        focusX: home.x,
        focusY: home.y,
        title: `${CIV_METADATA[civId].name}: Fase 1 en ${gal.name}`,
        detail: `Planeta natal ${CIV_METADATA[civId].planetName} dividido en ${civilizations[civId].nations.length} potencias rivales, aislado en su propia galaxia.`,
        critical: false,
      };
    }),
  ];

  return {
    version: SAVE_VERSION,
    seed,
    year: 0,
    speed: 50,
    autoBrake: true,
    stars,
    pulsars,
    blackHoles,
    nebulae,
    civilizations,
    signals: [],
    vessels: [],
    wormholes: [],
    chronicle: initialChronicle,
    thoughts: CIV_IDS.map((civId) => ({
      id: `th-init-${civId}`,
      year: 0,
      civId,
      trigger: 'Estado inicial',
      pensamiento_privado: civilizations[civId].lastThought,
      decision: 'INVESTIGAR',
      mensaje_publico: '',
      source: 'matematico',
    })),
    transmissions: [],
    interrogations: [],
  };
}
