import type { ReactNode } from 'react';
import { Crosshair, Eye, Navigation, Rocket, X } from 'lucide-react';
import { LY_PER_UNIT } from '../sim/constants';
import { btnPrimary, btnSecondary, Fact, glass } from '../ui/controls';
import { formatPopulation, formatYear, PLANET_TEXT, STAR_TYPE_TEXT, yearsText } from '../ui/glossary';
import type { SelectedObject, SimulationSnapshot, VesselKind } from '../types/simulation';

interface SystemInspectorProps {
  selected: SelectedObject | null;
  state: SimulationSnapshot;
  trackedPlanetId?: string | null;
  trackedVesselId?: string | null;
  onClose: () => void;
  onZoomSystem: (x: number, y: number, zoom: number) => void;
  onZoomPlanet: (systemId: string, planetId: string, zoom?: number) => void;
  onToggleTrackPlanet: (systemId: string, planetId: string) => void;
  onToggleTrackVessel: (vesselId: string) => void;
  onOpenPlanetBio: (systemId: string, planetId: string) => void;
  onOpenVesselDetail: (vesselId: string) => void;
  onSelectStar: (starId: string) => void;
}

const VESSEL_TEXT: Record<VesselKind, { label: string; about: string }> = {
  von_neumann: {
    label: 'Sonda exploradora',
    about: 'Viaja sin tripulación y fabrica copias de sí misma al llegar.',
  },
  colony: { label: 'Nave colonizadora', about: 'Lleva todo lo necesario para fundar un mundo nuevo.' },
  rkv: { label: 'Proyectil de ataque', about: 'Va casi tan rápido como la luz. Es muy difícil pararlo.' },
  asteroid: { label: 'Asteroide', about: 'Una roca enorme en rumbo de choque.' },
};

const ASSET_TEXT = {
  station: 'Estación espacial',
  telescope: 'Telescopio espacial',
  harvester: 'Mina de asteroides',
  satellite: 'Satélite',
};

function Card({
  title,
  kind,
  about,
  color,
  onClose,
  facts,
  children,
}: {
  title: string;
  kind: string;
  about?: string;
  color?: string;
  onClose: () => void;
  facts?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section
      aria-label={`Ficha de ${title}`}
      className={`${glass} aparece w-80 max-w-full max-h-full overflow-y-auto select-text rounded-2xl p-4 space-y-3 pointer-events-auto`}
    >
      <div className="flex items-start justify-between gap-2">
        <div role="status" className="min-w-0">
          <h2 className="text-2xl font-semibold tracking-tight leading-tight" style={{ color }}>
            {title}
          </h2>
          <p className="text-sm text-[#B8C6D8]">{kind}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar ficha"
          title="Cerrar"
          className="w-9 h-9 -mt-1 -mr-1 shrink-0 flex items-center justify-center rounded text-[#B8C6D8] hover:text-white hover:bg-[#1A273D] cursor-pointer"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
      {about && <p className="text-sm leading-relaxed text-[#D5DEE9]">{about}</p>}
      {children && <div className="flex flex-col gap-2">{children}</div>}
      {facts && <dl className="border-t border-white/10 pt-2 text-sm">{facts}</dl>}
    </section>
  );
}

function speedText(c: number): string {
  return `${Math.round(c * 100)} % de la velocidad de la luz`;
}

export function SystemInspector({
  selected,
  state,
  trackedPlanetId,
  trackedVesselId,
  onClose,
  onZoomSystem,
  onZoomPlanet,
  onToggleTrackPlanet,
  onToggleTrackVessel,
  onOpenPlanetBio,
  onOpenVesselDetail,
  onSelectStar,
}: SystemInspectorProps) {
  if (!selected) return null;

  if (selected.kind === 'vessel') {
    const v = state.vessels.find((vs) => vs.id === selected.id);
    if (!v) return null;
    const owner = v.civId ? state.civilizations[v.civId] : null;
    const dest = state.stars.find((s) => s.id === v.toSystemId);
    const origin = v.fromSystemId ? state.stars.find((s) => s.id === v.fromSystemId) : null;
    const distLy = dest ? Math.hypot(dest.x - v.x, dest.y - v.y) * LY_PER_UNIT : 0;
    const eta = Math.max(1, Math.round(distLy / Math.max(0.01, v.speedC)));
    const following = trackedVesselId === v.id;
    const text = VESSEL_TEXT[v.kind];

    return (
      <Card
        title={v.name || text.label}
        kind={owner ? `${text.label} de ${owner.shortName}` : text.label}
        about={text.about}
        color={owner?.color}
        onClose={onClose}
        facts={
          <>
            {origin && <Fact label="Sale de">{origin.catalogName}</Fact>}
            <Fact label="Va hacia">{dest ? dest.catalogName : 'Sin destino'}</Fact>
            <Fact label="Llega en">{yearsText(eta)}</Fact>
            <Fact label="Velocidad">{speedText(v.speedC)}</Fact>
          </>
        }
      >
        <button type="button" onClick={() => onToggleTrackVessel(v.id)} className={following ? btnSecondary : btnPrimary}>
          <Crosshair className="w-4 h-4" aria-hidden="true" />
          {following ? 'Dejar de seguir' : 'Seguir con la cámara'}
        </button>
        <button type="button" onClick={() => onOpenVesselDetail(v.id)} className={btnSecondary}>
          <Rocket className="w-4 h-4" aria-hidden="true" />
          Verla de cerca
        </button>
        {dest && (
          <button
            type="button"
            onClick={() => {
              onSelectStar(dest.id);
              onZoomSystem(dest.x, dest.y, 2.6);
            }}
            className={btnSecondary}
          >
            <Navigation className="w-4 h-4" aria-hidden="true" />
            Ir a su destino
          </button>
        )}
      </Card>
    );
  }

  if (selected.kind === 'station') {
    const owner = state.civilizations[selected.civId];
    const sys = state.stars.find((s) => s.id === selected.systemId);
    return (
      <Card
        title={selected.name}
        kind={`${ASSET_TEXT[selected.assetKind]} de ${owner?.shortName ?? 'origen desconocido'}`}
        color={owner?.color}
        onClose={onClose}
        facts={
          <>
            <Fact label="Para qué sirve">{selected.mission}</Fact>
            <Fact label="Gira alrededor de">{sys?.catalogName ?? 'Su mundo'}</Fact>
          </>
        }
      />
    );
  }

  if (selected.kind === 'planet') {
    const sys = state.stars.find((s) => s.id === selected.systemId);
    const planet = sys?.planets.find((p) => p.id === selected.id);
    if (!sys || !planet) return null;
    const owner = sys.ownerId ? state.civilizations[sys.ownerId] : null;
    const following = trackedPlanetId === planet.id;

    return (
      <Card
        title={planet.name}
        kind={planet.homeworld && owner ? `Mundo natal de ${owner.shortName}` : PLANET_TEXT[planet.kind] ?? 'Planeta'}
        about={
          planet.homeworld
            ? undefined
            : planet.habitable
            ? 'Podría albergar vida.'
            : 'Demasiado hostil para vivir en él.'
        }
        color={planet.homeworld ? owner?.color : undefined}
        onClose={onClose}
        facts={
          <>
            {planet.homeworld && <Fact label="Población">{formatPopulation(planet.populationB)}</Fact>}
            <Fact label="Lunas">{planet.moons.length === 0 ? 'Ninguna' : planet.moons.length}</Fact>
            {planet.scars && planet.scars.length > 0 && (
              <Fact label={planet.scars.length === 1 ? 'Un impacto' : `${planet.scars.length} impactos`}>
                el último, año {formatYear(planet.scars[planet.scars.length - 1].year)}
              </Fact>
            )}
            {planet.homeworld && (
              <Fact label="Aire contaminado" hint="Otras civilizaciones pueden verlo desde lejos.">
                {Math.round(planet.cfcLevel * 100)} %
              </Fact>
            )}
          </>
        }
      >
        <button type="button" onClick={() => onOpenPlanetBio(sys.id, planet.id)} className={btnPrimary}>
          <Eye className="w-4 h-4" aria-hidden="true" />
          Ver quién vive aquí
        </button>
        <button type="button" onClick={() => onToggleTrackPlanet(sys.id, planet.id)} className={btnSecondary}>
          <Crosshair className="w-4 h-4" aria-hidden="true" />
          {following ? 'Dejar de seguir' : 'Seguir con la cámara'}
        </button>
      </Card>
    );
  }

  if (selected.kind === 'star') {
    const star = state.stars.find((s) => s.id === selected.id);
    if (!star) return null;
    const owner = star.ownerId ? state.civilizations[star.ownerId] : null;
    const mainPlanet = star.planets.find((p) => p.homeworld) ?? star.planets[0];
    const max = star.mineralMax ?? Math.round(star.richness * (star.isHomeworld ? 1100 : 760));
    const left = Math.round(star.mineralRemaining ?? max);
    const pct = max > 0 ? Math.round((left / max) * 100) : 0;

    return (
      <Card
        title={star.catalogName}
        kind={
          owner
            ? star.isHomeworld
              ? `Aquí nació ${owner.shortName}`
              : `Colonia de ${owner.shortName}`
            : 'Nadie vive aquí'
        }
        about={`${STAR_TYPE_TEXT[star.spectralType]}.`}
        color={owner?.color}
        onClose={onClose}
        facts={
          <>
            <Fact label="Planetas">{star.planets.length === 0 ? 'Ninguno' : star.planets.length}</Fact>
            <Fact label="Minerales">{left <= 0 ? 'Agotados' : `Queda el ${pct} %`}</Fact>
            {star.orbitalStations > 0 && <Fact label="Estaciones espaciales">{star.orbitalStations}</Fact>}
            {star.dysonProgress > 0 && (
              <Fact label="Enjambre de Dyson" hint="Paneles que recogen la energía de la estrella.">
                {Math.round(star.dysonProgress * 100)} %
              </Fact>
            )}
            {star.derelictCount > 0 && <Fact label="Sondas antiguas">{star.derelictCount}</Fact>}
            <Fact label="Temperatura">
              {Math.round(star.temperatureK - 273).toLocaleString('es-ES')} °C
            </Fact>
          </>
        }
      >
        {mainPlanet && (
          <button type="button" onClick={() => onZoomPlanet(star.id, mainPlanet.id, 30)} className={btnPrimary}>
            <Navigation className="w-4 h-4" aria-hidden="true" />
            Ir al planeta {mainPlanet.name}
          </button>
        )}
        <button type="button" onClick={() => onZoomSystem(star.x, star.y, 4.4)} className={btnSecondary}>
          <Crosshair className="w-4 h-4" aria-hidden="true" />
          Acercarme a la estrella
        </button>
        {mainPlanet && (
          <button type="button" onClick={() => onOpenPlanetBio(star.id, mainPlanet.id)} className={btnSecondary}>
            <Eye className="w-4 h-4" aria-hidden="true" />
            Ver quién vive en él
          </button>
        )}
      </Card>
    );
  }

  if (selected.kind === 'pulsar') {
    const p = state.pulsars.find((x) => x.id === selected.id);
    if (!p) return null;
    return (
      <Card
        title={p.name}
        kind="Púlsar"
        about="Es lo que queda de una estrella que explotó. Gira muy deprisa y su ruido de radio esconde a quien esté cerca."
        onClose={onClose}
        facts={
          <>
            <Fact label="Da una vuelta en">{p.periodMs.toLocaleString('es-ES')} milésimas de segundo</Fact>
            <Fact label="Esconde señales hasta">{Math.round(p.maskRadius * LY_PER_UNIT)} años luz</Fact>
          </>
        }
      >
        <button type="button" onClick={() => onZoomSystem(p.x, p.y, 4.4)} className={btnSecondary}>
          <Crosshair className="w-4 h-4" aria-hidden="true" />
          Acercarme
        </button>
      </Card>
    );
  }

  if (selected.kind === 'black_hole') {
    const bh = state.blackHoles.find((x) => x.id === selected.id);
    if (!bh) return null;
    return (
      <Card
        title={bh.name}
        kind={bh.supermassive ? 'Agujero negro gigante, en el centro de una galaxia' : 'Agujero negro'}
        about="Su gravedad es tan fuerte que ni la luz escapa. Desvía las naves que pasan cerca y se traga las que no van protegidas."
        color="#FBBF24"
        onClose={onClose}
        facts={
          <>
            <Fact label="Pesa como">{bh.massSolar.toLocaleString('es-ES')} soles</Fact>
            <Fact label="Le sacan energía">
              {bh.penroseHarvestedBy.length > 0
                ? bh.penroseHarvestedBy.map((id) => state.civilizations[id].shortName).join(' y ')
                : 'Nadie todavía'}
            </Fact>
          </>
        }
      >
        <button type="button" onClick={() => onZoomSystem(bh.x, bh.y, 3)} className={btnSecondary}>
          <Crosshair className="w-4 h-4" aria-hidden="true" />
          Acercarme
        </button>
      </Card>
    );
  }

  if (selected.kind === 'nebula') {
    const n = state.nebulae.find((x) => x.id === selected.id);
    if (!n) return null;
    return (
      <Card
        title={n.name}
        kind="Nebulosa"
        about="Una nube de gas y polvo donde nacen estrellas. Tapa la vista, así que sirve de escondite."
        onClose={onClose}
        facts={
          <>
            <Fact label="Luz que tapa">{Math.round(n.opticalBlock * 100)} %</Fact>
            <Fact label="Radio que tapa">{Math.round(n.radioAttenuation * 100)} %</Fact>
          </>
        }
      />
    );
  }

  return null;
}
