import * as THREE from 'three';
import type { ThreatId } from '../../types/simulation';
import type { Studio } from '../studio';
import { createStrikeEffect } from '../strikes';
import { createThreatBody } from '../threat';
import { createFleets, type FleetLook } from './fleets';

/** How it ends: every fleet that is left against what has been coming for three thousand years. */

const CLASH_AT = 2.2;
export const VERDICT_AT = 4.6;
/** How bright each of them has to be, so none of them blinds. */
export const THREAT_LIGHT: Record<ThreatId, number> = { marea: 0.42, devorador: 0.32, silencio: 0.4 };

export function buildFinalScene(
  studio: Studio,
  threat: ThreatId,
  /** One for each civilization that is still standing. */
  looks: FleetLook[],
  won: boolean,
  duration: number
): { update: (elapsed: number, dt: number) => void; dispose: () => void } {
  const { scene, camera, sun } = studio;
  scene.environmentIntensity = 0.35;
  sun.position.set(30, 22, 34);
  sun.intensity = 2.4;

  const enemy = new THREE.Vector3(0, 7, -52);
  const light = THREAT_LIGHT[threat];
  const body = createThreatBody(threat, threat === 'marea' ? 8 : 9, light, 5200);
  body.group.position.copy(enemy);
  scene.add(body.group);
  const fleets = createFleets(scene, looks, enemy);

  const blast = createStrikeEffect('impacto', looks[0]?.color ?? 0xffffff, new THREE.Vector3(0, 0.4, 1), 30, 1.1);
  blast.group.position.copy(enemy);
  blast.group.scale.setScalar(16);
  blast.group.visible = false;
  scene.add(blast.group);
  const flash = new THREE.PointLight(0xffffff, 0, 200, 1.1);
  flash.position.copy(enemy).add(new THREE.Vector3(0, 0, 10));
  scene.add(flash);
  const { smoothstep } = THREE.MathUtils;

  return {
    update(elapsed) {
      const fight = smoothstep(elapsed, CLASH_AT - 0.6, CLASH_AT);
      const after = elapsed - VERDICT_AT;
      const verdict = Math.max(0, after);
      // It grows until something stops it, or nothing does
      const swell = 13 + elapsed * 1.15 + (won ? 0 : verdict * verdict * 6);
      body.group.scale.setScalar(swell * (1 + fight * 0.05 * Math.sin(elapsed * 23)));
      body.update(elapsed * (1 + fight * 0.8), won ? smoothstep(verdict, 0, 3.4) : 0);
      body.setPower(light * (1 + fight * 0.35 + (won ? 0 : verdict * 0.3)));
      // When they lose, the fleets go out one after another
      fleets.update(elapsed + 3, fight * (won ? 1 - smoothstep(verdict, 0.1, 0.9) : 1), (i) =>
        won ? 0 : smoothstep(elapsed, VERDICT_AT - 1.4 + i * 0.7, VERDICT_AT + 0.4 + i * 0.7)
      );

      if (won && after >= 0) {
        blast.group.visible = blast.update(after);
        flash.intensity = Math.exp(-after * 1.5) * 5200;
      } else {
        flash.intensity = fight * 260 * (0.8 + 0.2 * Math.sin(elapsed * 40));
      }
      const shake = fight * 0.05 + (won ? Math.exp(-Math.abs(after) * 1.2) * 0.35 : Math.min(0.5, verdict * 0.12));
      const pull = smoothstep(elapsed, 0, duration);
      camera.position.set(Math.sin(elapsed * 0.16) * 5 + Math.sin(elapsed * 57) * shake, 1.5 + pull * 2.2 + Math.sin(elapsed * 71) * shake, 31 - pull * 5);
      camera.lookAt(enemy.x, enemy.y * 0.62, enemy.z);
      const white = won && after > 0 ? Math.exp(-after * 2.4) * 1.5 : 0;
      const dark = won ? 0 : smoothstep(verdict, 1.1, 2.9);
      studio.renderer.toneMappingExposure = (1.05 + white) * (1 - dark);
    },
    dispose() {
      body.dispose();
      blast.dispose();
      fleets.dispose();
    },
  };
}
