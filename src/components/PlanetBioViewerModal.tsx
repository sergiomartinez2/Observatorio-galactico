import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Layers, Sparkles } from 'lucide-react';
import { createCutaway, type Cutaway } from '../render/planets/cutaway';
import { createDiorama } from '../render/planets/diorama';
import { createPlanetSkin, scarsKey, type PlanetSkin } from '../render/planets/planetSkin';
import { isRayTracingSupported, type TraceStatus } from '../render/rayTracing';
import { createStudio, enableShadows, type Studio } from '../render/studio';
import { RayTracingControl } from './RayTracingControl';
import { saveImage } from '../ui/saveImage';
import { isRenamed } from '../sim/identity';
import { btnToggle, Dialog, Fact } from '../ui/controls';
import { formatPopulation, formatYear, PLANET_TEXT } from '../ui/glossary';
import type { Civilization, Planet, StarSystem } from '../types/simulation';

interface PlanetBioViewerModalProps {
  planet: Planet;
  star: StarSystem;
  owner: Civilization | null;
  year: number;
  onClose: () => void;
}

type ViewTab = 'interior' | 'biosphere';

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 99999;
}

/** Own light of each layer, from the core outwards. */
function layerHeat(planet: Planet, index: number, count: number): number {
  if (index === count - 1) return 0;
  if (planet.kind === 'helado') return [1.6, 0.12, 0][index] ?? 0;
  if (planet.kind === 'gigante_gaseoso') return [4.5, 1.5, 0.12][index] ?? 0;
  return [5.5, 2.6, 0.55][index] ?? 0;
}

function getLayerSpecs(planet: Planet, owner: Civilization | null) {
  if (planet.kind === 'gigante_gaseoso') {
    return [
      { label: 'Núcleo rocoso-hielo', color: '#FEF08A', radius: 0.42, temp: '~22.000 K', comp: 'Silicatos e hielo comprimido' },
      { label: 'Hidrógeno metálico', color: '#F59E0B', radius: 1.05, temp: '~10.000 K', comp: 'Hidrógeno líquido conductor' },
      { label: 'Manto molecular', color: '#92400E', radius: 1.65, temp: '~1.800 K', comp: 'H₂ y He supercríticos' },
      { label: 'Cubierta nubosa', color: '#D6BFA0', radius: 2.15, temp: '-145 °C', comp: 'Amoníaco, metano y tormentas' },
    ];
  }
  if (planet.kind === 'helado') {
    return [
      { label: 'Núcleo silicato', color: '#CBD5E1', radius: 0.52, temp: '~2.100 K', comp: 'Hierro y roca densa' },
      { label: 'Océano subsuperficial', color: '#0EA5E9', radius: 1.25, temp: '2 °C', comp: 'Agua líquida salada' },
      { label: 'Manto criogénico', color: '#38BDF8', radius: 1.72, temp: '-60 °C', comp: 'Hielo de alta presión' },
      { label: 'Corteza glacial', color: '#DCEEF8', radius: 2.15, temp: '-175 °C', comp: 'Nitrógeno e hielo cristalino' },
    ];
  }
  if (planet.kind === 'desértico') {
    return [
      { label: 'Núcleo interno sólido', color: '#FEF9C3', radius: 0.48, temp: '~4.900 K', comp: 'Aleación Fe-Ni' },
      { label: 'Núcleo externo líquido', color: '#F97316', radius: 0.96, temp: '~3.700 K', comp: 'Hierro fundido convectivo' },
      { label: 'Manto basáltico', color: '#9A3412', radius: 1.68, temp: '~1.600 K', comp: 'Silicatos de magnesio' },
      { label: 'Corteza árida', color: '#C79B6B', radius: 2.15, temp: '+58 °C', comp: 'Óxidos de hierro y sílice' },
    ];
  }
  return [
    {
      label: 'Núcleo interno sólido',
      color: '#FEF3C7',
      radius: 0.5,
      temp: '~5.600 K',
      comp: 'Cristal de hierro-níquel',
    },
    {
      label: 'Núcleo externo líquido',
      color: '#F59E0B',
      radius: 1.0,
      temp: '~4.200 K',
      comp: 'Dinamo metálica (campo magnético)',
    },
    {
      label: 'Manto convectivo',
      color: '#B91C1C',
      radius: 1.72,
      temp: '~2.100 K',
      comp: 'Magma denso y silicatos',
    },
    {
      label: 'Corteza y biosfera',
      color: planet.homeworld && owner ? owner.color : '#4DA6C8',
      radius: 2.15,
      temp: planet.homeworld ? '+16 °C' : '+11 °C',
      comp: planet.homeworld ? 'Océanos, continentes y ciudades' : 'Placa oceánica y continental',
    },
  ];
}

const speciesOf = (owner: Civilization, usual: string) => (isRenamed(owner.id) ? `Habitantes de ${owner.shortName}` : usual);

function getBioDescription(planet: Planet, owner: Civilization | null) {
  if (planet.homeworld && owner) {
    if (owner.doctrine === 'cientifica') {
      return {
        species: speciesOf(owner, 'Aethelianos'),
        title: 'Seres voladores que brillan',
        summary:
          'Son delgados y tienen membranas para planear sobre el viento del océano. Viven entre torres de cristal que vibran con el aire.',
        traits: ['Producen su propia luz', 'Construyen ciudades flotantes', 'Necesitan un aire muy denso'],
      };
    }
    if (owner.doctrine === 'industrial') {
      return {
        species: speciesOf(owner, 'Kryllianos'),
        title: 'Seres acorazados de seis patas',
        summary:
          'Nacieron junto a los volcanes y su caparazón contiene metal. Usan el calor de la tierra para mover sus fábricas.',
        traits: ['Caparazón metálico', 'Aguantan muchísimo calor', 'Viven en colonias bajo tierra'],
      };
    }
    return {
      species: speciesOf(owner, 'Vesperianos'),
      title: 'Caminantes silenciosos',
      summary:
        'Altos y de colores cambiantes, viven en mesetas frías, bajo cúpulas de espejo casi imposibles de ver desde fuera.',
      traits: ['Ven el calor de los demás', 'Apenas hacen ruido', 'Construyen lo justo'],
    };
  }
  if (planet.habitable || planet.kind === 'oceánico') {
    return {
      species: 'Vida salvaje',
      title: 'Criaturas flotantes y plantas que brillan',
      summary:
        'Hay seres parecidos a medusas que se alimentan de lo que flota en el agua y plantas altas adaptadas a la luz de su estrella.',
      traits: ['No hay seres inteligentes', 'La vida empieza en el océano', 'Brilla de noche'],
    };
  }
  if (planet.kind === 'helado') {
    return {
      species: 'Vida diminuta',
      title: 'Microbios bajo el hielo',
      summary: 'Solo sobreviven seres microscópicos bajo el hielo, cerca de grietas por las que sale calor.',
      traits: ['Crecen muy despacio', 'Viven bajo la superficie', 'Arriba hay demasiada radiación'],
    };
  }
  if (planet.kind === 'gigante_gaseoso') {
    return {
      species: 'Aquí no vive nadie, que se sepa',
      title: 'Un mundo de nubes sin suelo',
      summary: 'Es una bola de gas con tormentas y rayos gigantescos. Quizá floten microbios en las capas más templadas.',
      traits: ['No se puede aterrizar', 'La presión lo aplasta todo', 'Vientos más rápidos que el sonido'],
    };
  }
  return {
    species: 'Quizá algún microbio',
    title: 'Un mundo de roca y polvo',
    summary:
      'Está lleno de cráteres, dunas y roca desnuda. Si hay algo vivo, se esconde en grietas profundas.',
    traits: ['Casi no tiene aire', 'Días abrasadores y noches heladas', 'Caen meteoritos a menudo'],
  };
}

export function PlanetBioViewerModal({ planet, star, owner, year, onClose }: PlanetBioViewerModalProps) {
  const [tab, setTab] = useState<ViewTab>('biosphere');
  const [explode, setExplode] = useState(0.28);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const explodeRef = useRef(explode);
  explodeRef.current = explode;
  const studioRef = useRef<Studio | null>(null);
  const [rayTracing, setRayTracing] = useState(isRayTracingSupported);
  const [trace, setTrace] = useState<TraceStatus>({ phase: 'off', progress: 0 });

  const layers = getLayerSpecs(planet, owner);
  const bio = getBioDescription(planet, owner);
  const lastScar = planet.scars?.at(-1);

  // The simulation hands over new objects all the time; the models only change with these facts
  const latest = useRef({ planet, owner, year });
  latest.current = { planet, owner, year };
  const look = `${planet.id}|${planet.kind}|${planet.homeworld}|${planet.habitable}|${owner?.id}|${owner?.colorHex}|${owner?.politicalState}|${scarsKey([planet], year)}`;

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;
    const { planet: world, owner: civ, year: now } = latest.current;
    const seed = hashSeed(world.id);
    const inside = tab === 'interior';
    const studio = createStudio(host, {
      accent: civ?.colorHex ?? 0x4d8fd6,
      fov: 40,
      exposure: inside ? 0.95 : 1,
      bloom: inside ? 0.45 : 0.3,
      shadowArea: 3.8,
      orbit: { min: 2.2, max: 26, target: new THREE.Vector3(0, inside ? 0 : 0.25, 0) },
      onTrace: setTrace,
    });
    studioRef.current = studio;

    let skin: PlanetSkin | null = null;
    if (inside) {
      studio.camera.position.set(-4.6, 2.6, 5.4);
      skin = createPlanetSkin(world, civ, seed, 1536, now);
      skin.surface.envMapIntensity = 0.7;
      if (skin.clouds) skin.clouds.envMapIntensity = 0.7;
      const specs = getLayerSpecs(world, civ);
      const model: Cutaway = createCutaway(
        specs.map((l, i) => ({ color: l.color, radius: l.radius, heat: layerHeat(world, i, specs.length) })),
        skin
      );
      enableShadows(model.group);
      studio.scene.add(model.group);
      const core = new THREE.PointLight(0xffb566, world.kind === 'helado' ? 1 : 7, 9, 1.4);
      studio.scene.add(core);
      void skin.ready.then(() => studio.tracer?.interrupt());
      studio.onFrame = (_dt, time) => {
        model.explode(explodeRef.current);
        model.update(time);
        model.group.rotation.y = Math.sin(time * 0.22) * 0.45;
      };
    } else {
      studio.camera.position.set(1.4, 3.4, 7.6);
      const diorama = createDiorama(world, civ, seed);
      enableShadows(diorama.group);
      studio.scene.add(diorama.group);
      studio.onFrame = (dt, time) => diorama.update(dt, time);
    }
    studio.start();
    return () => {
      studioRef.current = null;
      studio.dispose();
      skin?.dispose();
    };
  }, [tab, look]);

  useEffect(() => {
    studioRef.current?.tracer?.setEnabled(rayTracing);
  }, [rayTracing, tab, look]);

  // Moving the layers changes the picture, so the ray tracing starts over
  useEffect(() => {
    studioRef.current?.tracer?.interrupt();
  }, [explode]);

  return (
    <Dialog
      title={<span style={{ color: planet.homeworld && owner ? owner.color : undefined }}>{planet.name}</span>}
      subtitle={`${PLANET_TEXT[planet.kind] ?? 'Planeta'} de ${star.catalogName}`}
      onClose={onClose}
      className="max-w-5xl h-[min(44rem,92dvh)]"
      bodyClassName="flex flex-col md:flex-row min-h-0"
      actions={
        <div role="group" aria-label="Qué quieres ver" className="flex gap-2">
          <button
            type="button"
            aria-pressed={tab === 'biosphere'}
            onClick={() => setTab('biosphere')}
            className={btnToggle(tab === 'biosphere')}
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            Quién vive
          </button>
          <button
            type="button"
            aria-pressed={tab === 'interior'}
            onClick={() => setTab('interior')}
            className={btnToggle(tab === 'interior')}
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
            Por dentro
          </button>
        </div>
      }
    >
      <div className="flex-1 relative min-w-0 min-h-48 bg-[#05080F] overflow-hidden">
        <div
          ref={mountRef}
          role="img"
          aria-label={
            tab === 'interior'
              ? `Modelo 3D de ${planet.name} cortado por capas`
              : `Modelo 3D de lo que vive en ${planet.name}: ${bio.title}`
          }
          className="absolute inset-0"
        />
        <RayTracingControl
          status={trace}
          enabled={rayTracing}
          onChange={setRayTracing}
          hint="Arrastra para girarlo"
          onSaveImage={() => {
            if (studioRef.current) void saveImage(studioRef.current.capture(), `${planet.name} ${tab === 'interior' ? 'por dentro' : 'quién vive'}`);
          }}
        />
      </div>

      <div className="md:w-80 max-md:max-h-[50%] shrink-0 border-[#1C2536] max-md:border-t md:border-l bg-[#070B12] p-5 overflow-y-auto text-sm">
        {tab === 'interior' ? (
          <div className="space-y-4">
            <label className="block">
              Separar las capas
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={explode}
                aria-valuetext={`${Math.round(explode * 100)} por ciento`}
                onChange={(e) => setExplode(Number(e.target.value))}
                className="mt-2 w-full h-6 accent-[#00E5FF] cursor-pointer"
              />
            </label>
            <div>
              <h3 className="text-base font-semibold">De dentro hacia fuera</h3>
              <ol className="mt-2 space-y-3">
                {layers.map((layer) => (
                  <li key={layer.label} className="flex items-start gap-3">
                    <span
                      className="mt-1 w-3.5 h-3.5 rounded-sm shrink-0"
                      style={{ backgroundColor: layer.color }}
                      aria-hidden="true"
                    />
                    <span>
                      <span className="block font-medium">{layer.label}</span>
                      <span className="block text-[#B8C6D8]">{layer.comp}</span>
                      <span className="block text-[#B8C6D8]">{layer.temp}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold">{bio.species}</h3>
              <p className="text-[#B8C6D8]">{bio.title}</p>
            </div>
            <p className="leading-relaxed">{bio.summary}</p>
            <ul className="list-disc list-inside space-y-1 text-[#D5DEE9]">
              {bio.traits.map((trait) => (
                <li key={trait}>{trait}</li>
              ))}
            </ul>
            {(planet.homeworld || lastScar) && (
              <dl className="border-t border-[#1C2536] pt-3">
                {planet.homeworld && (
                  <>
                    <Fact label="Población">{formatPopulation(planet.populationB)}</Fact>
                    <Fact label="Aire contaminado">{Math.round(planet.cfcLevel * 100)} %</Fact>
                  </>
                )}
                {lastScar && (
                  <Fact label="Último impacto" hint="El cráter todavía se ve en el terreno.">
                    Año {formatYear(lastScar.year)}
                  </Fact>
                )}
              </dl>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
