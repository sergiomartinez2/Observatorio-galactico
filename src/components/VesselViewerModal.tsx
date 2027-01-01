import { useEffect, useRef, useState } from 'react';
import { Crosshair } from 'lucide-react';
import { RayTracingControl } from './RayTracingControl';
import { saveImage } from '../ui/saveImage';
import { createStudio, enableShadows, type Studio } from '../render/studio';
import { isRayTracingSupported, type TraceStatus } from '../render/rayTracing';
import { LY_PER_UNIT } from '../sim/constants';
import { buildDetailedVesselRig, flameClock } from '../render/vesselMeshBuilder3D';
import { btnSecondary, Dialog, Fact } from '../ui/controls';
import { yearsText } from '../ui/glossary';
import type { Civilization, StarSystem, Vessel } from '../types/simulation';

interface VesselViewerModalProps {
  vessel: Vessel;
  owner: Civilization | null;
  origin: StarSystem | null;
  destination: StarSystem | null;
  onTrackInGalaxy: () => void;
  onClose: () => void;
}

function getVesselSpecs(v: Vessel) {
  if (v.kind === 'colony') {
    return {
      classLabel: 'Arca Colonizadora Interestelar',
      length: '1.850 m',
      propulsion: 'Cuádruple fusión D-³He',
      hull: 'Doble casco titanio + escudo Whipple',
      habitat: 'Centrífuga rotatoria 0,85 g',
      notes:
        'Transporta embriones, semillas, reactores modulares y maquinaria pesada para establecer una colonia autónoma al llegar al sistema destino.',
    };
  }
  if (v.kind === 'rkv') {
    return {
      classLabel: 'Vehículo de Impacto Relativista (RKV)',
      length: '420 m',
      propulsion: 'Motor de plasma pulsado',
      hull: 'Penetrador de carburo de tungsteno',
      habitat: 'No tripulado (autónomo)',
      notes:
        'Proyectil cinético de ultra alta velocidad rodeado por un cono de choque Cherenkov. Su energía de impacto equivale a millones de megatones.',
    };
  }
  if (v.kind === 'asteroid') {
    return {
      classLabel: 'Asteroide Desviado',
      length: '6,4 km (diámetro est.)',
      propulsion: 'Impulsores de deflexión anexos',
      hull: 'Roca carbonácea y silicatos',
      habitat: 'Cuerpo natural sin atmósfera',
      notes:
        'Cuerpo menor alterado en su trayectoria orbital mediante remolcadores o impacto cinético con balizas de seguimiento.',
    };
  }
  return {
    classLabel: 'Sonda Von Neumann Autorreplicante',
    length: '145 m',
    propulsion: 'Propulsor iónico de alta eficiencia',
    hull: 'Carbono-titanio + paneles láser',
    habitat: 'No tripulada (IA embarcada)',
    notes:
      'Diseñada para explorar sistemas vírgenes, cartografiar exoplanetas, transmitir telemetría direccional y replicarse usando asteroides metálicos.',
  };
}

export function VesselViewerModal({
  vessel,
  owner,
  origin,
  destination,
  onTrackInGalaxy,
  onClose,
}: VesselViewerModalProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const studioRef = useRef<Studio | null>(null);
  const [rayTracing, setRayTracing] = useState(isRayTracingSupported);
  const [trace, setTrace] = useState<TraceStatus>({ phase: 'off', progress: 0 });
  const specs = getVesselSpecs(vessel);
  const distLy = destination ? Math.hypot(destination.x - vessel.x, destination.y - vessel.y) * LY_PER_UNIT : 0;
  const etaYears = Math.max(1, Math.round(distLy / Math.max(0.01, vessel.speedC)));
  const accentColor = owner?.color ?? (vessel.kind === 'rkv' ? '#FB7185' : '#FDE68A');

  const doctrine = owner?.doctrine;
  const colorHex = owner?.colorHex ?? 0x94a3b8;
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const studio = createStudio(host, {
      accent: colorHex,
      fov: 34,
      exposure: 0.95,
      bloom: 0.4,
      shadowArea: 22,
      orbit: { min: 9, max: 120, autoRotate: 0.8 },
      onTrace: setTrace,
    });
    studioRef.current = studio;
    studio.camera.position.set(vessel.kind === 'asteroid' ? 20 : 34, 15, vessel.kind === 'asteroid' ? 24 : 36);

    const rig = buildDetailedVesselRig(vessel.kind, colorHex, vessel.id, 'closeup', doctrine);
    enableShadows(rig.group);
    studio.scene.add(rig.group);

    studio.onFrame = (dt, elapsed) => {
      flameClock.value = elapsed;
      if (vessel.kind === 'asteroid') {
        rig.group.rotation.y += dt * 0.14;
        rig.group.rotation.x += dt * 0.05;
      }
      for (const s of rig.spinners) {
        if (s.axis === 'z') s.obj.rotation.z += dt * s.speed;
        else s.obj.rotation.y += dt * s.speed;
      }
      const flicker = 0.94 + Math.sin(elapsed * 23) * 0.05;
      for (const p of rig.plumes) p.scale.set(1, 1, flicker);
    };
    studio.start();
    return () => {
      studioRef.current = null;
      studio.dispose();
    };
  }, [vessel.id, vessel.kind, colorHex, doctrine]);

  useEffect(() => {
    studioRef.current?.tracer?.setEnabled(rayTracing);
  }, [rayTracing, vessel.id, vessel.kind, colorHex, doctrine]);

  return (
    <Dialog
      title={<span style={{ color: accentColor }}>{vessel.name || specs.classLabel}</span>}
      subtitle={owner ? `${specs.classLabel} de ${owner.shortName}` : specs.classLabel}
      onClose={onClose}
      className="max-w-5xl h-[min(44rem,92dvh)]"
      bodyClassName="flex flex-col md:flex-row min-h-0"
      actions={
        <button type="button" onClick={onTrackInGalaxy} className={btnSecondary}>
          <Crosshair className="w-4 h-4" aria-hidden="true" />
          Seguir en el mapa
        </button>
      }
    >
      <div className="flex-1 relative min-w-0 min-h-48 bg-[#05080F] overflow-hidden">
        <div
          ref={hostRef}
          role="img"
          aria-label={`Modelo 3D de ${vessel.name || specs.classLabel}`}
          className="absolute inset-0"
        />
        <RayTracingControl
          status={trace}
          enabled={rayTracing}
          onChange={setRayTracing}
          hint="Arrastra para girarla"
          onSaveImage={() => {
            if (studioRef.current) void saveImage(studioRef.current.capture(), vessel.name || specs.classLabel);
          }}
        />
      </div>

      <div className="md:w-80 max-md:max-h-[50%] shrink-0 border-[#1C2536] max-md:border-t md:border-l bg-[#070B12] p-5 overflow-y-auto text-sm space-y-4">
        <p className="leading-relaxed">{specs.notes}</p>
        <div>
          <h3 className="text-base font-semibold">Su viaje</h3>
          <dl className="mt-1">
            <Fact label="Misión">{vessel.mission || 'De camino'}</Fact>
            {origin && <Fact label="Sale de">{origin.catalogName}</Fact>}
            <Fact label="Va hacia">{destination ? destination.catalogName : 'Sin destino'}</Fact>
            <Fact label="Llega en">{yearsText(etaYears)}</Fact>
            <Fact label="Velocidad">{Math.round(vessel.speedC * 100)} % de la luz</Fact>
          </dl>
        </div>
        <div>
          <h3 className="text-base font-semibold">Cómo es</h3>
          <dl className="mt-1">
            <Fact label="Tamaño">{specs.length}</Fact>
            <Fact label="Motor">{specs.propulsion}</Fact>
            <Fact label="Casco">{specs.hull}</Fact>
            <Fact label="Interior">{specs.habitat}</Fact>
          </dl>
        </div>
      </div>
    </Dialog>
  );
}
