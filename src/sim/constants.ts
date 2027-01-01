import type { CivId, OllamaConfig, SpectralType, TimeWarpSpeed } from '../types/simulation';

/**
 * Spatial & Physical Scale
 * 1 world unit = 0.25 light-years.
 * Local Cluster spans 4 distinct galaxies across ~8,400 units radius (~4,200 ly across).
 * Speed of light c = 1 ly / sim-year = 4 world units / sim-year.
 */
export const LY_PER_UNIT = 0.25;
export const UNITS_PER_LY = 1 / LY_PER_UNIT;
export const SPEED_OF_LIGHT_UNITS_PER_YEAR = UNITS_PER_LY; // exact c = 1 ly / sim-year
export const GALAXY_RADIUS = 2250;
export const CLUSTER_RADIUS = 8400;
export const STAR_SYSTEM_COUNT = 750;
export const INTERGALACTIC_STAR_COUNT = 280;
export const BACKGROUND_STAR_COUNT = 10500;
export const SAVE_VERSION = 7;
export const AUTOSAVE_KEY = 'observatorio_galactico_save_v7';
export const OLLAMA_CONFIG_KEY = 'observatorio_galactico_ollama_v1';
export const AUTOSAVE_INTERVAL_MS = 30000;

export interface GalaxyClusterDef {
  index: number;
  name: string;
  cx: number;
  cy: number;
  yOffset: number;
  radius: number;
  arms: number;
  spiralTwist: number;
  starShare: number;
  smbhName: string;
  coreTint: number;
  armTint: number;
  homeCivId?: CivId;
}

export const GALAXIES: GalaxyClusterDef[] = [
  {
    index: 0,
    name: 'Espiral Boreal de Aethel',
    cx: -3900,
    cy: -2200,
    yOffset: 180,
    radius: 2250,
    arms: 4,
    spiralTwist: 2.65,
    starShare: 0.28,
    smbhName: 'Aethel-Sgr A*',
    coreTint: 0xffd7a1,
    armTint: 0x4c79c4,
    homeCivId: 'aethel',
  },
  {
    index: 1,
    name: 'Galaxia Forja Austral',
    cx: 4100,
    cy: -1700,
    yOffset: -220,
    radius: 2150,
    arms: 3,
    spiralTwist: 2.4,
    starShare: 0.27,
    smbhName: 'Kryll-Core X*',
    coreTint: 0xffcfa0,
    armTint: 0xa8647c,
    homeCivId: 'kryll',
  },
  {
    index: 2,
    name: 'Galaxia Silente de Vesper',
    cx: -300,
    cy: 4300,
    yOffset: 260,
    radius: 2200,
    arms: 4,
    spiralTwist: 2.8,
    starShare: 0.27,
    smbhName: 'Vesper-Nadir*',
    coreTint: 0xdbeafe,
    armTint: 0x5c89c9,
    homeCivId: 'vesper',
  },
  {
    index: 3,
    name: 'Cúmulo Errante Nereida',
    cx: 3600,
    cy: 3600,
    yOffset: -280,
    radius: 1550,
    arms: 2,
    spiralTwist: 2.1,
    starShare: 0.18,
    smbhName: 'Nereida-Core*',
    coreTint: 0xfde68a,
    armTint: 0x6b5aa8,
  },
];

export const TIME_WARP_OPTIONS: Array<{ value: TimeWarpSpeed; label: string }> = [
  { value: 0, label: 'Pausa' },
  { value: 1, label: '×1' },
  { value: 5, label: '×5' },
  { value: 50, label: '×50' },
  { value: 500, label: '×500' },
  { value: 5000, label: '×5.000' },
  { value: 25000, label: '×25.000' },
];

export interface SpectralSpec {
  color: string;
  tempMin: number;
  tempMax: number;
  lumMin: number;
  lumMax: number;
  massMin: number;
  massMax: number;
  radiusPx: number;
  weight: number;
}

export const SPECTRAL_TABLE: Record<SpectralType, SpectralSpec> = {
  O: { color: '#9BB8FF', tempMin: 30000, tempMax: 44000, lumMin: 30000, lumMax: 120000, massMin: 16, massMax: 45, radiusPx: 5.0, weight: 2 },
  B: { color: '#B4CBFF', tempMin: 10500, tempMax: 29000, lumMin: 80, lumMax: 14000, massMin: 2.5, massMax: 15, radiusPx: 4.3, weight: 6 },
  A: { color: '#E8EEFF', tempMin: 7500, tempMax: 10000, lumMin: 8, lumMax: 45, massMin: 1.5, massMax: 2.4, radiusPx: 3.8, weight: 10 },
  F: { color: '#FFF7E4', tempMin: 6000, tempMax: 7400, lumMin: 1.5, lumMax: 6.5, massMin: 1.05, massMax: 1.45, radiusPx: 3.5, weight: 14 },
  G: { color: '#FFE4B5', tempMin: 5200, tempMax: 5950, lumMin: 0.6, lumMax: 1.45, massMin: 0.85, massMax: 1.04, radiusPx: 3.3, weight: 18 },
  K: { color: '#FFC28A', tempMin: 3800, tempMax: 5150, lumMin: 0.12, lumMax: 0.55, massMin: 0.5, massMax: 0.84, radiusPx: 3.0, weight: 24 },
  M: { color: '#FF8D64', tempMin: 2500, tempMax: 3750, lumMin: 0.005, lumMax: 0.08, massMin: 0.1, massMax: 0.48, radiusPx: 2.6, weight: 26 },
};

export const CIV_METADATA: Record<
  CivId,
  {
    name: string;
    shortName: string;
    color: string;
    colorHex: number;
    doctrine: 'cientifica' | 'industrial' | 'cautelosa';
    homeName: string;
    planetName: string;
    nations: string[];
    description: string;
  }
> = {
  aethel: {
    name: 'Unión de Aethel',
    shortName: 'Aethel',
    color: '#00E5FF',
    colorHex: 0x00e5ff,
    doctrine: 'cientifica',
    homeName: 'HD-419 Aethel',
    planetName: 'Aethel-IV',
    nations: [
      'República Boreal',
      'Federación del Meridiano',
      'Consorcio Oceánico',
      'Alianza de las Tierras Altas',
    ],
    description: 'Enfoque científico, radiotelescopios avanzados y espectroscopia atmosférica.',
  },
  kryll: {
    name: 'Colectivo Kryll',
    shortName: 'Kryll',
    color: '#FF6D00',
    colorHex: 0xff6d00,
    doctrine: 'industrial',
    homeName: 'KR-882 Forga',
    planetName: 'Kryll Prime',
    nations: [
      'Sindicato de Hierro',
      'Dominio Ecuatorial',
      'Bloque Industrial del Norte',
      'Unión de Cuencas',
      'Directorado Austral',
    ],
    description: 'Industrialización pesada, minería de asteroides y sondas autorreplicantes.',
  },
  vesper: {
    name: 'Observadores de Vesper',
    shortName: 'Vesper',
    // Told apart from cyan and orange with every common type of colour blindness
    color: '#9D7BFF',
    colorHex: 0x9d7bff,
    doctrine: 'cautelosa',
    homeName: 'VP-204 Silente',
    planetName: 'Vesper-II',
    nations: [
      'Concilio del Hemisferio Frío',
      'Estados del Archipiélago',
      'República del Observatorio',
    ],
    description: 'Cautelosos, analíticos, aplican el principio de precaución del Bosque Oscuro.',
  },
};

export const DEFAULT_OLLAMA_CONFIG: OllamaConfig = {
  endpoint: 'http://localhost:11434/api/generate',
  models: {
    aethel: 'gemma3:4b',
    kryll: 'qwen2.5:3b',
    vesper: 'llama3.2:3b',
  },
  // Cargar los tres modelos en frío puede tardar cerca de un minuto.
  timeoutMs: 90000,
};

export const CATALOG_PREFIXES = ['HD', 'HIP', 'GJ', 'TYC', 'KIC', 'TOI', 'LHS', 'WD', 'BD', 'HR'];

export const NEBULA_NAMES = [
  'Nube Molecular Vela-B',
  'Nebulosa Oscura de Sargo',
  'Complejo de Polvo Carina-IX',
  'Filamento de Orión Menor',
  'Velo de Ceniza Molecular',
  'Caverna Oscura de Lyra',
  'Cuna Estelar Águila-IV',
  'Nube Ionizada Cygnus-Norte',
  'Roseta Austral M-78',
  'Cinturón Oscuro de Perseo',
  'Vivero Estelar Nereida-A',
  'Pilar Molecular Nereida-B',
];

export const PULSAR_NAMES = [
  'PSR J1408-62',
  'PSR B0919+06',
  'PSR J0437-47',
  'PSR B1937+21',
  'PSR J1748-24',
  'PSR B0531+21',
  'PSR J0737-30',
  'PSR B1919+21',
];

export const BLACK_HOLE_NAMES = [
  'Cygnus-M1',
  'Vela X-7',
  'Sagittarius Micro-B',
  'Fornax-X4',
  'Scorpius-BH2',
  'Nereida Micro-X1',
  'Lyra Horizon-9',
  'Carina Singularity-3',
];

export const CIV_IDS: CivId[] = ['aethel', 'kryll', 'vesper'];

export const STATION_NAMES: Record<CivId, string[]> = {
  aethel: [
    'Estación Orbital Horizon',
    'Nodo Científico Helios',
    'Estación Kepler-II',
    'Plataforma Meridian',
    'Estación Astral-V',
    'Estación Aurora',
    'Estación Lagrangiana L4',
    'Anillo Copernicus',
  ],
  kryll: [
    'Fundición Orbital Vulk',
    'Estación Forja-01',
    'Dique Industrial Kryll',
    'Estación Ferro-IX',
    'Nodo de Ensamblaje B',
    'Estación Krag-IV',
    'Plataforma Titanio',
    'Terminal Basal',
  ],
  vesper: [
    'Estación Silente-I',
    'Centinela Orbital Vesper',
    'Estación Umbra',
    'Mirador Zenit',
    'Estación Nadir-III',
    'Refugio Orbital Nocturno',
    'Plataforma Velo',
    'Estación Aislada L2',
  ],
};

export const TELESCOPE_NAMES: Record<CivId, string[]> = {
  aethel: ['Espectrógrafo Aethel-I', 'Matriz Interferométrica Vega', 'Telescopio Corona', 'Observatorio Espectral L2'],
  kryll: ['Sensor Profundo KR-1', 'Telescopio de Alerta', 'Matriz Óptica Forja', 'Ojo Orbital Sud'],
  vesper: ['Ojo Pasivo Vesper-01', 'Interferómetro Sombra', 'Telescopio Silente', 'Matriz de Precaución'],
};

export const HARVESTER_NAMES: Record<CivId, string[]> = {
  aethel: ['Extractor Asteroidal Ceres', 'Mina Orbital Astra', 'Colector Silicio-2', 'Plataforma Mineral IV'],
  kryll: ['Misión Minera Kryll-A', 'Trituradora Orbital K-7', 'Extractor de Hierro B', 'Complejo Asteroidal IX'],
  vesper: ['Colector Discreto V-1', 'Mina de Regolito II', 'Extractor de Hielo', 'Nodo de Recursos S'],
};
