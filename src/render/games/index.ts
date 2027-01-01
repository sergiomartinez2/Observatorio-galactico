import { ConstellationGame } from '../../games/constellation';
import { DomeGame } from '../../games/dome';
import { FlightGame } from '../../games/flight';
import { HuntGame } from '../../games/hunt';
import type { Minigame, Setup } from '../../games/kit';
import { LandingGame } from '../../games/landing';
import { MirrorsGame } from '../../games/mirrors';
import { PulseGame } from '../../games/pulse';
import { ShieldGame } from '../../games/shield';
import { SlingGame } from '../../games/sling';
import { TuningGame } from '../../games/tuning';
import type { GameKind } from '../../types/simulation';
import { constellationView, flightView, shieldView, slingView, tuningView } from './classicViews';
import { domeView, huntView, landingView, mirrorsView, pulseView } from './newViews';
import type { GameView, Stage } from './stage';

export interface Play {
  game: Minigame;
  build: (stage: Stage) => GameView;
}

const play =
  <G extends Minigame>(Game: new (setup: Setup) => G, view: (stage: Stage, game: G) => GameView) =>
  (setup: Setup): Play => {
    const game = new Game(setup);
    return { game, build: (stage) => view(stage, game) };
  };

/** The rules of each minigame together with what it looks like. */
export const PLAYS: Record<GameKind, (setup: Setup) => Play> = {
  escudo: play(ShieldGame, shieldView),
  sintonia: play(TuningGame, tuningView),
  vuelo: play(FlightGame, flightView),
  constelacion: play(ConstellationGame, constellationView),
  honda: play(SlingGame, slingView),
  aterrizaje: play(LandingGame, landingView),
  cupula: play(DomeGame, domeView),
  caza: play(HuntGame, huntView),
  espejos: play(MirrorsGame, mirrorsView),
  latido: play(PulseGame, pulseView),
};
