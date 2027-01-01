import type { ActiveCinematicData } from '../components/CinematicSceneOverlay';
import type { FleetLook } from '../render/scenes/fleets';
import { THREATS } from '../sim/guardianCards';
import type { SimulationSnapshot, ThreatId } from '../types/simulation';

export const fleetOf = (civ: { colorHex: number; doctrine: FleetLook['style'] }): FleetLook => ({ color: civ.colorHex, style: civ.doctrine });

/**
 * The great moments of the story have a scene of their own. They are known by the title they were
 * written down with, so those of games saved long ago can be seen again too.
 */
export function sceneOf(title: string, state: SimulationSnapshot): Pick<ActiveCinematicData, 'kind' | 'threat' | 'fleets' | 'friendly'> | null {
  const civs = Object.values(state.civilizations);
  for (const [id, { name }] of Object.entries(THREATS)) {
    const threat = id as ThreatId;
    if (title === `${name} te habla`) return { kind: 'voice', threat };
    if (title.startsWith(`${name} llega a un mundo de `)) return { kind: 'raid', threat };
    if (title === `${name} se detiene`) return { kind: 'victory', threat, fleets: civs.filter((c) => !c.defeated).map(fleetOf) };
    if (title === `${name} llega`) return { kind: 'defeat', threat, fleets: civs.map(fleetOf) };
  }
  if (title.endsWith(' sabe que existes')) {
    const civ = civs.find((c) => title.startsWith(c.shortName));
    return { kind: 'found', friendly: !civ || (state.observer?.trust[civ.id] ?? 0) >= 0 };
  }
  if (title.startsWith('Alianza sellada: ')) {
    const both = civs.filter((c) => title.includes(c.shortName));
    if (both.length === 2) return { kind: 'alliance', fleets: both.map(fleetOf) };
  }
  return null;
}
