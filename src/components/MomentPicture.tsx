import { useEffect, useRef, useState } from 'react';
import { Color, Points } from 'three';
import { makeView } from '../games/kit';
import { Stage } from '../render/games/stage';
import type { FleetLook } from '../render/scenes/fleets';
import { buildMoment, MOMENT_SECONDS } from '../render/scenes/moments';
import { isSoftwareGl } from '../render/softwareGl';
import { createStudio } from '../render/studio';
import { THREATS } from '../sim/guardianCards';
import type { MomentKind, ThreatId } from '../types/simulation';

interface MomentPictureProps {
  kind: MomentKind | undefined;
  cast: FleetLook[];
  threat?: ThreatId;
}

/** The picture of a card: a short scene that plays over and over. */
export function MomentPicture({ kind, cast, threat }: MomentPictureProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [broken] = useState(() => isSoftwareGl());
  // Those two are whole scenes of their own, too much for a picture
  const shown = kind === 'discurso' ? 'mensaje' : kind === 'despegue' ? 'caravana' : kind;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !shown) return;
    const [a, b = a, c = a] = cast;
    const studio = createStudio(host, { accent: a.color, fov: 34, exposure: 1, background: new Color(0x010207), bloom: 0.34, shadowArea: 13 });
    const view = () => makeView(Math.max(120, host.clientWidth), Math.max(60, host.clientHeight));
    const stage = new Stage(studio, view, {
      color: '#FFE08A',
      other: `#${a.color.toString(16).padStart(6, '0')}`,
      danger: threat ? THREATS[threat].color : '#FF4D5E',
      style: a.style,
      reduceMotion: false,
    });
    // So small, all those stars would be a snowfall
    stage.far.traverse((o) => {
      if (o instanceof Points) o.geometry.setDrawRange(0, 900);
    });
    const scene = buildMoment(stage, shown, { a, b, c, threat }, 0);
    // Between one time and the next it goes dark for an instant, so it does not jump
    const whole = MOMENT_SECONDS + 0.5;
    let clock = 0;
    const show = (dt: number) => {
      const t = clock % whole;
      stage.begin(dt);
      scene.update(Math.min(t, MOMENT_SECONDS), dt);
      stage.end(dt);
      studio.renderer.toneMappingExposure = Math.min(1, t * 4, Math.max(0, (whole - t) * 3));
    };
    studio.onFrame = (dt) => {
      clock += dt;
      show(dt);
    };
    studio.startWhenReady(() => show(0.001));
    return () => {
      scene.dispose();
      stage.dispose();
      studio.dispose();
    };
    // The card it belongs to gives it a key, so it is always the same picture
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  if (broken || !shown) return null;
  return <div ref={hostRef} aria-hidden="true" className="-mx-5 -mt-5 mb-4 h-28 shrink-0 overflow-hidden bg-[#010207] md:h-40" />;
}
