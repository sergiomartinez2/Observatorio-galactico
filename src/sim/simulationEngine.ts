import {
  CATALOG_PREFIXES,
  CIV_IDS,
  CIV_METADATA,
  GALAXIES,
  LY_PER_UNIT,
  SAVE_VERSION,
  SPECTRAL_TABLE,
  SPEED_OF_LIGHT_UNITS_PER_YEAR,
  STAR_SYSTEM_COUNT,
} from './constants';
import {
  computeAngularSpeed,
  generatePlanets,
  generateUniverse,
  pickSpectralType,
} from './galaxyGenerator';
import {
  askCivilizationModel,
  buildDialogueLine,
  computeRelationLabel,
  type NegotiationHistoryTurn,
  runParallelCouncils,
} from './decisionEngine';
import {
  governmentAggression,
  isMinorEvent,
  isUnited,
  LAST_STAGE,
  moodFor,
  mostAggressiveFaction,
  mostPeacefulFaction,
  putInCharge,
  shiftTechnology,
  stageProgress,
  STAGES,
  stirAggression,
  UNITY_TO_UNITE,
} from './history';
import { findDilemma, resolveDilemma, stillStands, type DilemmaOutcome, type DilemmaWorld } from './dilemmas';
import { appointLeader, feelingAbout, remember } from './leaders';
import type {
  BrainMode,
  Council,
  CallPhase,
  CouncilLine,
  WhisperKind,
  ChronicleCategory,
  ChronicleEntry,
  CivId,
  Civilization,
  CivPhase,
  InterrogationRecord,
  KnownContact,
  LiveNegotiationStatus,
  NegotiationIntent,
  NegotiationOfferKind,
  OllamaConfig,
  SimulationSnapshot,
  StarSystem,
  StrikeKind,
  ThoughtRecord,
  BattleResult,
  GameResult,
  Identities,
  PowerId,
  Temper,
  Challenge,
  TimeWarpSpeed,
  TransmissionRecord,
  Vec2,
} from '../types/simulation';

import { stepFeats } from './feats';
import { judgeChallenge } from './challenges';
import { whisper } from './whispers';
import { closeCouncil, closeEve, dealOf, matterOf, nextPhase, openCouncil, readyLine, spokenLine, type CallRequest } from './councils';
import { answerCard, beginGuardian, finish, stepGuardian, usePower, type GuardianOptions, type LastStand, picture } from './guardian';
import { hostilityBetween, type GuardianWorld } from './guardianCards';

export type SociologyAction = 'treaty' | 'caution' | 'science';

export interface SimulationCallbacks {
  onChallengeEnd?: (challenge: Challenge, won: boolean, stars: number) => void;
  onCriticalEvent?: (entry: ChronicleEntry) => void;
  onFocusRequest?: (x: number, y: number, zoom?: number) => void;
  onAIStatusChange?: (inFlight: boolean) => void;
  onTransmissionRecorded?: (tx: TransmissionRecord) => void;
  onLiveNegotiationChange?: (status: LiveNegotiationStatus | null) => void;
  /** Somebody has spoken in a council of a guardian game, or is about to. */
  onCouncilChange?: () => void;
}

/** Check if line segment (ax,ay)->(bx,by) passes through circle (cx,cy,r) */
function segmentCircleAttenuation(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  radius: number
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return false;
  let t = ((cx - ax) * dx + (cy - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const px = ax + t * dx;
  const py = ay + t * dy;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy) <= radius * radius;
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/** Weakest signal that the most advanced civilization can notice. */
const BEST_DETECTION_THRESHOLD = 0.11;

/** Slack for the quick distance filters, so rounding never discards a real hit. */
const ROUNDING_MARGIN = 1;

/** The sky keeps its balance around these numbers, however long the game is. */
const MAX_LIVING_STARS = 1150;
const MAX_PULSARS = 45;
const MAX_BLACK_HOLES = 26;

const MAX_RECORDS = 240;
const MAX_MILESTONES = 500;

/** How well each kind of signal keeps its strength over distance. */
function signalGain(kind: SignalWaveKind): number {
  return kind === 'laser_beam' ? 14_000_000 : kind === 'dyson_ir' ? 7_500_000 : 220_000;
}

export class SimulationEngine {
  public state: SimulationSnapshot;
  public brainMode: BrainMode = 'offline';
  public ollamaConfig: OllamaConfig;
  private callbacks: SimulationCallbacks;
  private aiInFlight = false;
  private negotiationInFlight = false;
  private pendingTriggers: Partial<Record<CivId, string>> = {};
  private pendingNegotiation: { civA: CivId; civB: CivId; topic: string } | null = null;
  private lastCouncilWallMs = 0;
  private lastNegotiationWallMs = 0;
  /** Models are slow: after thinking once, whoever is waiting to talk goes first. */
  private talkFirst = false;
  private gathered = false;
  /** Free game: something is happening on screen, and time stands still until it is over. */
  public held = false;
  private lastGatheringWallMs = -1e9;
  private negotiationCooldownYears = 24;
  private randomEventCooldown = 28;
  private stellarCycleCooldown = 36;
  private pendingStarBirths = 0;
  private ticks = 0;
  private starMap = new Map<string, StarSystem>();
  private dilemmasOn = true;
  private lastDilemmaWallMs = performance.now();

  constructor(ollamaConfig: OllamaConfig, callbacks: SimulationCallbacks = {}, seed?: number) {
    this.ollamaConfig = ollamaConfig;
    this.callbacks = callbacks;
    this.state = generateUniverse(seed);
    this.rebuildStarMap();
  }

  private rebuildStarMap(): void {
    this.starMap.clear();
    for (const s of this.state.stars) {
      this.starMap.set(s.id, s);
    }
  }

  public getIsAIInFlight(): boolean {
    return this.aiInFlight;
  }

  public setSpeed(speed: TimeWarpSpeed): void {
    this.state.speed = speed;
  }

  public setAutoBrake(enabled: boolean): void {
    this.state.autoBrake = enabled;
  }

  public setDilemmas(on: boolean): void {
    this.dilemmasOn = on;
    if (!on) this.state.dilemma = null;
  }

  /** Names are only for showing, but the colour is part of ships, planets and signals. */
  public setIdentities(identities: Identities | undefined): void {
    this.state.identities = identities;
    for (const id of CIV_IDS) {
      const civ = this.state.civilizations[id];
      const color = identities?.[id]?.color ?? CIV_METADATA[id].color;
      if (color === civ.color) continue;
      for (const sig of this.state.signals) {
        if (sig.originCivId === id && sig.color === civ.color) sig.color = color;
      }
      civ.color = color;
      civ.colorHex = parseInt(color.slice(1), 16);
    }
  }

  /** For what happens outside the simulation, such as taking a photo. */
  public grantFeat(id: string): void {
    const feats = (this.state.feats ??= { got: {}, best: {} });
    feats.got[id] ??= { year: Math.floor(this.state.year) };
  }

  /** Writes down where everybody stands, for the chart. */
  private stepRecords(): void {
    const records = (this.state.records ??= []);
    const every = (this.state.recordEvery ??= 10);
    const last = records[records.length - 1];
    if (last && this.state.year - last.year < every) return;
    const civs = CIV_IDS.map((id) => this.state.civilizations[id]);
    records.push({
      year: Math.round(this.state.year),
      worlds: civs.map((c) => c.inhabitedSystemIds.length),
      tech: civs.map((c) => Number(c.kardashev.toFixed(3))),
      army: civs.map((c) => Math.round(c.military)),
    });
    if (records.length > MAX_RECORDS) {
      this.state.records = records.filter((_, i) => i % 2 === 0);
      this.state.recordEvery = every * 2;
    }
  }

  private world(): GuardianWorld {
    return {
      loseWorlds: (civ, count, kind = 'impacto') => this.loseWorlds(civ, count, kind),
      giveWorld: (civ) => this.giveWorld(civ),
      bridge: (a, b) => this.createWormhole(a.homeSystemId, b.homeSystemId),
      flash: (civ, kind) => {
        const home = this.getStar(civ.homeSystemId);
        if (home) this.pushStrike(kind, home);
      },
      state: this.state,
      star: (id) => this.getStar(id),
      log: (category, title, detail, opts) => this.logEvent(category, title, detail, opts),
      syncRelations: (a, b) => this.syncRelationLabels(a, b),
    };
  }

  // ---------------------------------------------------------------- Guardian game

  /** A new universe, some centuries old, with something on its way. */
  public startGuardian(options: GuardianOptions, seed?: number): void {
    this.resetUniverse(seed);
    const mode = this.brainMode;
    const { callbacks } = this;
    // The first centuries, when nobody knows of anybody, are not part of the game
    this.brainMode = 'offline';
    this.callbacks = {};
    this.state.autoBrake = false;
    this.state.speed = 500;
    const civs = CIV_IDS.map((id) => this.state.civilizations[id]);
    while (this.state.year < 1600 && (this.state.year < 900 || civs.some((c) => c.phase < 3))) {
      // Nobody is watching yet: nothing that happens can stop time
      this.held = false;
      this.tick(0.03);
    }
    this.held = false;
    this.brainMode = mode;
    this.callbacks = callbacks;
    this.pendingTriggers = {};
    this.state.dilemma = null;
    // Nobody starts in the middle of a disaster
    for (const c of civs) {
      if (!isUnited(c.politicalState)) c.politicalState = 'Unificados';
      c.unity = Math.max(c.unity, 0.7);
      c.crisisTimerYears = 0;
    }
    beginGuardian(this.world(), options);
    this.state.speed = 0;
  }

  public answerCard(optionId: string, played?: GameResult) {
    return answerCard(this.world(), optionId, played);
  }

  public usePower(power: PowerId, a: CivId, b?: CivId) {
    return usePower(this.world(), power, a, b);
  }

  public endGuardian(how: LastStand, battle?: BattleResult) {
    const result = finish(this.world(), how, battle);
    stepFeats(this.state);
    return result;
  }

  /** The person spends a little to make two of them talk about what is coming. */
  public askForCouncil(a: CivId, b: CivId): boolean {
    const g = this.state.guardian;
    if (!g || g.phase !== 'jugando' || this.gathered || g.energy + 1e-6 < 1) return false;
    if (this.state.civilizations[a].defeated || this.state.civilizations[b].defeated) return false;
    g.energy -= 1;
    void this.gather({ pair: [a, b], about: 'amenaza', asked: true });
    return true;
  }

  private stepCouncils(): void {
    const g = this.state.guardian!;
    if (g.phase !== 'jugando' || g.card || this.gathered) return;
    // A game closed in the middle of a conversation goes on from there
    if (this.state.call && !this.state.call.done) {
      this.state.call = closeCouncil(this.world(), this.state.call);
      return;
    }
    if (!g.eve && g.arrival - this.state.year < 60) {
      g.eve = true;
      const civs = CIV_IDS.map((id) => this.state.civilizations[id]).filter((c) => !c.defeated);
      const pairs = civs.flatMap((a, i) => civs.slice(i + 1).map((b) => [a, b] as const)).sort(([a, b], [c, d]) => hostilityBetween(a, b) - hostilityBetween(c, d));
      if (pairs.length > 0) void this.gather({ pair: [pairs[0][0].id, pairs[0][1].id], about: 'libre', eve: true });
      return;
    }
    g.nextCouncil ??= this.state.year + 110;
    if (this.state.year < g.nextCouncil) return;
    // Models take their time: one conversation has to be read before the next
    if (this.brainMode === 'ollama' && (this.negotiationInFlight || performance.now() - this.lastGatheringWallMs < 16000)) return;
    // Now and then they call about their own business, and not about yours
    const own = this.pendingNegotiation;
    this.pendingNegotiation = null;
    if (own && Math.random() < 0.4) void this.startLiveNegotiation(own.civA, own.civB, own.topic);
    else void this.gather();
  }

  /** Somebody is watching the calls and may want to whisper. Without a screen nobody waits for it. */
  public allowWhispers = false;
  private answerWhisper: ((kind: WhisperKind | null) => void) | null = null;

  /** What the person whispers to the two that are talking, or nothing at all. */
  public whisper(kind: WhisperKind | null): void {
    this.answerWhisper?.(kind);
  }

  private waitForWhisper(): Promise<WhisperKind | null> {
    return new Promise((resolve) => {
      // Nobody stays on the line forever
      const timer = setTimeout(() => this.answerWhisper?.(null), 120_000);
      this.answerWhisper = (kind) => {
        clearTimeout(timer);
        this.answerWhisper = null;
        resolve(kind);
      };
    });
  }

  /** Without models everything is said at once, and the screen takes its time to tell it. */
  private async gather(request: CallRequest = {}): Promise<boolean> {
    const { state } = this;
    const g = state.guardian;
    const opened = openCouncil(state, request);
    if (g) g.nextCouncil = state.year + 350 + Math.random() * 150;
    if (!opened) return false;
    const live = this.brainMode === 'ollama';
    const free = opened.about === 'libre';
    this.gathered = true;
    state.call = opened;
    const launched = new Set<CivId>();
    /** What they say about something they think they have thought. */
    let ready: CouncilLine[] = [];
    let earlier: ReturnType<typeof picture> | undefined;
    let offered = Boolean(opened.eve) || !this.allowWhispers;
    /** Another game may have been opened meanwhile, or the end may have come. */
    const gone = () => this.state !== state || state.guardian !== g || (g !== undefined && g.phase !== 'jugando');
    try {
      for (;;) {
        const phase: CallPhase | null = ready[0]?.phase ?? nextPhase(state.call, 8);
        if (!phase) break;
        const me: CivId = state.call.lines.length % 2 === 0 ? opened.a : opened.b;
        const other = me === opened.a ? opened.b : opened.a;
        if (phase === 'despedida' && !offered) {
          offered = true;
          if (!state.challenge || state.challenge.moves > 0) {
            state.call = { ...state.call, speaking: undefined, open: true };
            this.callbacks.onCouncilChange?.();
            const kind = await this.waitForWhisper();
            if (gone()) return false;
            state.call = { ...state.call, open: false };
            if (kind && !state.civilizations[me].defeated && !state.civilizations[other].defeated) {
              this.spendMove();
              earlier = state.guardian && picture(state);
              const said = whisper(this.world(), state.call, kind, state.civilizations[me]);
              ready = said.lines;
              state.call = { ...state.call, whisper: { kind, noticed: said.noticed, result: said.result } };
            }
            this.callbacks.onCouncilChange?.();
            continue;
          }
        }
        const [speaker, listener] = [state.civilizations[me], state.civilizations[other]];
        const told = ready.shift();
        if (live && !told) {
          state.call = { ...state.call, speaking: me };
          this.callbacks.onCouncilChange?.();
        }
        const line: CouncilLine = told ?? (live ? await spokenLine(state, state.call, me, phase, this.ollamaConfig) : readyLine(state, state.call, me, phase));
        if (gone()) return false;
        if (speaker.defeated || listener.defeated) break;
        const deal = dealOf(line.view);
        // War is never just talk
        if (line.view === 'atacar') {
          if (speaker.phase >= 3 && (speaker.minerals ?? 0) >= 85 && (speaker.energy ?? 0) >= 65 && this.launchRKV(speaker, other)) launched.add(me);
          else line.view = 'amenazar';
        }
        state.call = { ...state.call, lines: [...state.call.lines, line] };
        const home = this.getStar(speaker.homeSystemId);
        const far = speaker.knownContacts[other];
        const heard = listener.knownContacts[me];
        if (heard) {
          heard.lastMessageReceived = line.message;
          heard.lastMessageYear = state.year;
        }
        speaker.lastPublicMessage = line.message;
        this.recordTransmission({
          fromCivId: me,
          toCivId: other,
          channel: far?.method === 'gusano' ? 'gusano' : 'laser',
          delayYears: far?.method === 'gusano' ? 0 : far?.lightDelayYears ?? 0,
          message: line.message,
          tone: free ? dealOf(line.view).tone : line.view === 'unirse' || line.view === 'confiar' ? 'cooperacion' : 'negociacion',
          escalated: line.view === 'amenazar' || line.view === 'atacar' || line.view === 'romper',
          threadId: opened.id,
          turnIndex: state.call.lines.length,
          intent: free ? deal.intent : undefined,
          offerKind: free && line.view !== 'charlar' ? deal.offerKind : undefined,
          privateThought: line.thought,
          council: { about: opened.about, view: line.view, phase, mood: line.mood, hangs: line.hangs },
          source: line.source,
          modelUsed: line.modelUsed,
          latencyMs: line.latencyMs,
          x: home?.x,
          y: home?.y,
        });
        // The call can be seen on the map, once each way
        const theirs = this.getStar(listener.homeSystemId);
        if (phase === 'saludo' && home && theirs && far?.method !== 'gusano') {
          const reach = Math.hypot(theirs.x - home.x, theirs.y - home.y);
          this.emitSignal({
            kind: 'laser_beam',
            originCivId: me,
            originSystemId: home.id,
            x: home.x,
            y: home.y,
            maxRadius: Math.max(1800, reach * 1.15),
            power: 1.7,
            color: speaker.color,
            targetCivId: other,
            targetAngle: Math.atan2(theirs.y - home.y, theirs.x - home.x),
            beamHalfWidth: 0.2,
            message: line.message,
          });
        }
      }
      state.call = opened.eve ? closeEve(this.world(), state.call) : free ? this.closeFreeCall(state.call, launched) : closeCouncil(this.world(), state.call, earlier);
      const { verdict } = state.call;
      state.calls = [{ year: state.year, a: opened.a, b: opened.b, about: opened.about, verdict: verdict ?? '', matter: matterOf(opened) }, ...(state.calls ?? [])].slice(0, 12);
      return true;
    } finally {
      if (!gone() && state.call && !state.call.done) state.call = { ...state.call, speaking: undefined, open: false, done: true };
      this.gathered = false;
      this.lastGatheringWallMs = performance.now();
      this.callbacks.onCouncilChange?.();
    }
  }

  /** A call about their own business ends in pacts, quarrels or nothing at all. */
  private closeFreeCall(call: Council, launched: Set<CivId>): Council {
    const a = this.state.civilizations[call.a];
    const b = this.state.civilizations[call.b];
    const home = this.getStar(a.homeSystemId);
    const over = { ...call, speaking: undefined, done: true };
    if (a.defeated || b.defeated || !home) return over;
    // With a doubt in their heads nobody signs anything
    if (call.whisper?.kind === 'duda' && !call.whisper.noticed) return { ...over, verdict: 'Se despiden con la mosca detrás de la oreja.' };
    const allies = a.knownContacts[b.id]?.activePact === 'alianza';
    const before = this.state.chronicle[0];
    // What counts is the business, and only if there has been any
    const business = call.lines.filter((l) => l.view !== 'charlar');
    const outputs = (business.length > 0 ? business : call.lines.slice(-2)).map((l) => ({ speaker: l.civId, partner: l.civId === a.id ? b.id : a.id, ...dealOf(l.view) }));
    this.applyNegotiationOutcome(a, b, outputs, home, call.topic ?? '', launched);
    const event = this.state.chronicle[0];
    const sealed = !allies && a.knownContacts[b.id]?.activePact === 'alianza';
    return { ...over, verdict: launched.size > 0 ? 'La llamada termina con un proyectil en camino.' : event && event !== before ? event.detail : undefined, allied: sealed ? [a.id, b.id] : undefined };
  }

  /** The game is over, but the universe goes on. */
  public leaveGuardian(): void {
    delete this.state.guardian;
    this.state.autoBrake = true;
  }

  private pushStrike(kind: StrikeKind, star: StarSystem): void {
    const angle = Math.random() * Math.PI * 2;
    const strikes = (this.state.strikes ??= []);
    strikes.unshift({
      id: `golpe-${Math.round(this.state.year)}-${Math.random().toString(36).slice(2, 7)}`,
      year: this.state.year,
      kind,
      systemId: star.id,
      defenderId: star.ownerId ?? undefined,
      dirX: Math.cos(angle),
      dirY: Math.sin(angle),
    });
    if (strikes.length > 40) strikes.length = 40;
  }

  /** Colonies fall before the capital, and the furthest ones first. */
  private loseWorlds(civ: Civilization, count: number, kind: StrikeKind): number {
    const home = this.getStar(civ.homeSystemId);
    const worlds = civ.inhabitedSystemIds
      .map((id) => this.getStar(id))
      .filter((st): st is StarSystem => st !== undefined)
      .sort((a, b) => (home ? Math.hypot(b.x - home.x, b.y - home.y) - Math.hypot(a.x - home.x, a.y - home.y) : 0));
    // A capital only falls when everything does
    const falling = count >= 999 ? worlds : worlds.filter((st) => st !== home).slice(0, count);
    for (const star of falling) {
      this.pushStrike(kind, star);
      star.ownerId = null;
      star.dysonProgress = 0;
      star.orbitalStations = 0;
      star.spaceTelescopes = 0;
      star.asteroidHarvesters = 0;
      star.outpostLevel = 0;
    }
    const gone = new Set(falling.map((st) => st.id));
    civ.inhabitedSystemIds = civ.inhabitedSystemIds.filter((id) => !gone.has(id));
    this.recountCivAssets(civ);
    if (civ.inhabitedSystemIds.length === 0) {
      civ.defeated = true;
      // Its ships would go on founding colonies for nobody
      this.state.vessels = this.state.vessels.filter((v) => v.civId !== civ.id);
    }
    return falling.length;
  }

  private giveWorld(civ: Civilization): boolean {
    const home = this.getStar(civ.homeSystemId);
    if (!home) return false;
    let best: StarSystem | null = null;
    let bestDist = Infinity;
    for (const star of this.state.stars) {
      if (star.ownerId || star.collapsedType) continue;
      const dist = Math.hypot(star.x - home.x, star.y - home.y);
      if (dist < bestDist) [best, bestDist] = [star, dist];
    }
    if (!best) return false;
    best.ownerId = civ.id;
    best.outpostLevel = 0.6;
    best.orbitalStations = 1;
    best.spaceTelescopes = 1;
    best.asteroidHarvesters = 1;
    civ.inhabitedSystemIds.push(best.id);
    this.recountCivAssets(civ);
    return true;
  }

  public takeChallenge(challenge: Challenge): void {
    if (this.state.guardian) return;
    // The years count from now, however long it took to decide
    const { year } = this.state;
    this.state.challenge = { ...challenge, startYear: year, deadline: year + challenge.deadline - challenge.startYear };
  }

  /** Leaving one halfway is losing it. */
  public leaveChallenge(): void {
    if (this.state.challenge) this.endChallenge(false);
  }

  /** Each time the person steps in. Without a challenge there is nothing to count. */
  public spendMove(): void {
    const c = this.state.challenge;
    if (c) this.state.challenge = { ...c, moves: Math.max(0, c.moves - 1) };
  }

  /** The minigame for one more chance has been played. */
  public earnMove(won: boolean): void {
    const c = this.state.challenge;
    if (c) this.state.challenge = { ...c, earned: true, moves: c.moves + (won ? 1 : 0) };
  }

  private stepChallenge(): void {
    const c = this.state.challenge;
    const how = c && judgeChallenge(this.state, c);
    if (how) this.endChallenge(how === 'ganado');
  }

  private endChallenge(won: boolean): void {
    const c = this.state.challenge!;
    const record = (this.state.challenges ??= { stars: 0, won: 0, lost: 0, streak: 0, log: [] });
    // A good run is worth something too
    const streak = won ? record.streak + 1 : 0;
    const stars = won ? c.stars + (streak >= 3 ? 1 : 0) : 0;
    this.state.challenges = {
      stars: record.stars + stars,
      won: record.won + (won ? 1 : 0),
      lost: record.lost + (won ? 0 : 1),
      streak,
      log: [{ kind: c.kind, title: c.title, stars, year: Math.round(this.state.year), won }, ...record.log].slice(0, 30),
    };
    this.state.challenge = null;
    this.held = true;
    this.callbacks.onChallengeEnd?.(c, won, stars);
  }

  /** Now and then, something worth asking about. Spaced in years and also in real time. */
  private stepDilemmas(): void {
    const { dilemma, lastDilemma, year } = this.state;
    if (dilemma) {
      if (!stillStands(this.world(), dilemma)) this.state.dilemma = null;
      return;
    }
    if (!this.dilemmasOn || year < 60 || year - (lastDilemma?.year ?? 0) < 90) return;
    const now = performance.now();
    if (now - this.lastDilemmaWallMs < 75_000) return;
    // Looking around costs a little, so it is not done in every frame
    this.lastDilemmaWallMs = now - 73_000;
    const found = findDilemma(this.world(), lastDilemma?.kind);
    if (!found) return;
    this.lastDilemmaWallMs = now;
    this.state.dilemma = found;
    this.state.lastDilemma = { year, kind: found.kind };
    this.held = true;
  }

  public answerDilemma(optionId: string, played?: GameResult): DilemmaOutcome | null {
    const { dilemma } = this.state;
    if (!dilemma) return null;
    this.state.dilemma = null;
    this.lastDilemmaWallMs = performance.now();
    if (!stillStands(this.world(), dilemma)) {
      return { title: 'Ya es tarde', detail: 'Mientras lo pensabas, la historia se adelantó.' };
    }
    return resolveDilemma(this.world(), dilemma, optionId, played);
  }

  public setBrainMode(mode: BrainMode): void {
    this.brainMode = mode;
  }

  public setOllamaConfig(config: OllamaConfig): void {
    this.ollamaConfig = config;
  }

  public resetUniverse(seed?: number, tempers?: Partial<Record<CivId, Temper>>): void {
    this.pendingTriggers = {};
    this.pendingNegotiation = null;
    this.negotiationCooldownYears = 24;
    this.randomEventCooldown = 28;
    this.stellarCycleCooldown = 36;
    this.pendingStarBirths = 0;
    const { identities } = this.state;
    this.state = generateUniverse(seed, tempers);
    this.setIdentities(identities);
    this.rebuildStarMap();
  }

  public serialize(): SimulationSnapshot {
    return JSON.parse(JSON.stringify(this.state)) as SimulationSnapshot;
  }

  public loadSnapshot(snapshot: SimulationSnapshot): boolean {
    if (!snapshot || typeof snapshot !== 'object') return false;
    if (!Array.isArray(snapshot.stars) || !snapshot.civilizations) return false;
    this.pendingTriggers = {};
    this.pendingStarBirths = 0;
    this.stellarCycleCooldown = 36;
    const colorOf = (id: CivId) => snapshot.identities?.[id]?.color ?? CIV_METADATA[id].color;
    this.state = {
      ...snapshot,
      version: SAVE_VERSION,
      stars: snapshot.stars.map((s) => {
        const mMax = s.mineralMax ?? Math.round(s.richness * (s.isHomeworld ? 2600 : 1950));
        return {
          ...s,
          mineralMax: mMax,
          mineralRemaining: s.mineralRemaining ?? mMax,
        };
      }),
      civilizations: Object.fromEntries(
        CIV_IDS.map((cid) => {
          const c = snapshot.civilizations[cid];
          return [
            cid,
            {
              ...c,
              // Colours belong to the app, not to the saved game, so older games get the current ones
              color: colorOf(cid),
              colorHex: parseInt(colorOf(cid).slice(1), 16),
              minerals: c.minerals ?? 150,
              energy: c.energy ?? 120,
            },
          ];
        })
      ) as Record<CivId, Civilization>,
      signals: Array.isArray(snapshot.signals)
        ? snapshot.signals.map((sig) => {
            const origin = sig.originCivId;
            return origin && sig.color === snapshot.civilizations[origin]?.color
              ? { ...sig, color: colorOf(origin) }
              : sig;
          })
        : [],
      vessels: Array.isArray(snapshot.vessels) ? snapshot.vessels : [],
      wormholes: Array.isArray(snapshot.wormholes) ? snapshot.wormholes : [],
      chronicle: Array.isArray(snapshot.chronicle) ? snapshot.chronicle : [],
      thoughts: Array.isArray(snapshot.thoughts) ? snapshot.thoughts : [],
      transmissions: Array.isArray(snapshot.transmissions) ? snapshot.transmissions : [],
      interrogations: Array.isArray(snapshot.interrogations) ? snapshot.interrogations : [],
      strikes: Array.isArray(snapshot.strikes) ? snapshot.strikes : [],
      // A call that was left halfway is over: nobody is at the other end any more
      call: snapshot.call && !snapshot.call.done && !snapshot.guardian ? { ...snapshot.call, speaking: undefined, open: false, done: true } : snapshot.call && { ...snapshot.call, open: false },
    };
    this.rebuildStarMap();
    // Games from before milestones existed start the book with what the chronicle still remembers
    this.state.milestones ??= [...this.state.chronicle]
      .reverse()
      .filter((c) => c.critical && !isMinorEvent(c))
      .map(({ year, title, detail, civId }) => ({ year, title, detail, civId }));
    // Older games carry thousands of repeated signals from civilizations that everybody knows already
    this.state.signals = this.state.signals.filter(
      (sig) => !(sig.viaWormholeId || sig.kind === 'dyson_ir') || !sig.originCivId || !this.isKnownToAll(sig.originCivId)
    );
    return true;
  }

  public async askCivilization(civId: CivId, question: string): Promise<InterrogationRecord> {
    const clean = question.trim();
    const record = await askCivilizationModel(
      this.state,
      civId,
      clean || '¿Por qué estáis tomando estas decisiones?',
      this.brainMode,
      this.ollamaConfig
    );
    if (!this.state.interrogations) this.state.interrogations = [];
    this.state.interrogations.unshift(record);
    if (this.state.interrogations.length > 40) {
      this.state.interrogations.length = 40;
    }
    return record;
  }

  private recordTransmission(params: {
    fromCivId: CivId;
    toCivId: CivId;
    channel: 'laser' | 'radio' | 'gusano';
    delayYears: number;
    message: string;
    tone: TransmissionRecord['tone'];
    escalated: boolean;
    threadId?: string;
    turnIndex?: number;
    intent?: NegotiationIntent;
    privateThought?: string;
    needsSummary?: string;
    offerKind?: NegotiationOfferKind;
    council?: TransmissionRecord['council'];
    source?: 'ollama' | 'matematico';
    modelUsed?: string;
    latencyMs?: number;
    x?: number;
    y?: number;
  }): TransmissionRecord {
    if (!this.state.transmissions) this.state.transmissions = [];
    const tx: TransmissionRecord = {
      id: `tx-${Math.round(this.state.year)}-${Math.random().toString(36).slice(2, 7)}`,
      year: this.state.year,
      fromCivId: params.fromCivId,
      toCivId: params.toCivId,
      channel: params.channel,
      delayYears: Math.round(params.delayYears),
      message: params.message,
      tone: params.tone,
      escalated: params.escalated,
      threadId: params.threadId,
      turnIndex: params.turnIndex,
      intent: params.intent,
      privateThought: params.privateThought,
      needsSummary: params.needsSummary,
      offerKind: params.offerKind,
      council: params.council,
      source: params.source,
      modelUsed: params.modelUsed,
      latencyMs: params.latencyMs,
      focusX: params.x,
      focusY: params.y,
    };
    this.state.transmissions.unshift(tx);
    if (this.state.transmissions.length > 120) {
      this.state.transmissions.length = 120;
    }
    this.callbacks.onTransmissionRecorded?.(tx);
    return tx;
  }

  /** A good deal that both sides will keep in mind. */
  private rememberBoth(civA: Civilization, civB: Civilization, weight: number, did: string, said: string): void {
    for (const [civ, other] of [[civA, civB], [civB, civA]]) {
      remember(civ, other.id, 'pacto', weight, `${other.shortName} ${did}`, said, this.state.year);
    }
  }

  private syncRelationLabels(civA: Civilization, civB: Civilization): void {
    const cA = civA.knownContacts[civB.id];
    if (cA) {
      if (cA.affinity === undefined) {
        cA.affinity = Number((0.35 - cA.hostility).toFixed(2));
      }
      cA.relationLabel = computeRelationLabel(cA.affinity, cA.hostility);
    }
    const cB = civB.knownContacts[civA.id];
    if (cB) {
      if (cB.affinity === undefined) {
        cB.affinity = Number((0.35 - cB.hostility).toFixed(2));
      }
      cB.relationLabel = computeRelationLabel(cB.affinity, cB.hostility);
    }
  }

  public getConnectedPairs(): Array<{ civA: CivId; civB: CivId; relation: NonNullable<KnownContact['relationLabel']>; pact?: string }> {
    const pairs: Array<{ civA: CivId; civB: CivId; relation: NonNullable<KnownContact['relationLabel']>; pact?: string }> = [];
    for (let i = 0; i < CIV_IDS.length; i++) {
      for (let j = i + 1; j < CIV_IDS.length; j++) {
        const a = this.state.civilizations[CIV_IDS[i]];
        const b = this.state.civilizations[CIV_IDS[j]];
        if (a.defeated || b.defeated) continue;
        const cAB = a.knownContacts[b.id];
        const cBA = b.knownContacts[a.id];
        if (!cAB && !cBA) continue;
        const avgHostility = ((cAB?.hostility ?? 0.3) + (cBA?.hostility ?? 0.3)) / 2;
        const avgAffinity = ((cAB?.affinity ?? 0) + (cBA?.affinity ?? 0)) / 2;
        pairs.push({
          civA: a.id,
          civB: b.id,
          relation: computeRelationLabel(avgAffinity, avgHostility),
          pact: cAB?.activePact && cAB.activePact !== 'ninguno' ? cAB.activePact : cBA?.activePact,
        });
      }
    }
    return pairs;
  }

  public queueNegotiation(civA: CivId, civB: CivId, topic: string): void {
    if (!this.pendingNegotiation && civA !== civB) {
      this.pendingNegotiation = { civA, civB, topic };
    }
  }

  public async startLiveNegotiation(
    requestedA?: CivId,
    requestedB?: CivId,
    topic = 'Hace tiempo que no hablan',
    asked = false
  ): Promise<boolean> {
    if (this.negotiationInFlight || this.gathered) return false;
    const pairs = this.getConnectedPairs();
    let civAId = requestedA;
    let civBId = requestedB;
    if (!civAId || !civBId || civAId === civBId) {
      if (pairs.length === 0) return false;
      const picked = pairs[Math.floor(Math.random() * pairs.length)];
      civAId = picked.civA;
      civBId = picked.civB;
    }

    const civA = this.state.civilizations[civAId];
    const civB = this.state.civilizations[civBId];
    if (!civA || !civB || civA.defeated || civB.defeated) return false;

    const homeA = this.getStar(civA.homeSystemId);
    const homeB = this.getStar(civB.homeSystemId);
    if (!homeA || !homeB) return false;

    // Ensure mutual contact if one initiated a direct diplomatic channel
    if (!civA.knownContacts[civB.id]) {
      civA.knownContacts[civB.id] = {
        targetCivId: civB.id,
        firstDetectedYear: this.state.year,
        lastKnownX: homeB.x,
        lastKnownY: homeB.y,
        method: 'laser',
        confidence: 0.9,
        lightDelayYears: Math.hypot(homeB.x - homeA.x, homeB.y - homeA.y) * LY_PER_UNIT,
        hostility: civA.doctrine === 'cautelosa' ? 0.45 : 0.25,
        affinity: 0,
      };
    }
    if (!civB.knownContacts[civA.id]) {
      civB.knownContacts[civA.id] = {
        targetCivId: civA.id,
        firstDetectedYear: this.state.year,
        lastKnownX: homeA.x,
        lastKnownY: homeA.y,
        method: 'laser',
        confidence: 0.9,
        lightDelayYears: Math.hypot(homeA.x - homeB.x, homeA.y - homeB.y) * LY_PER_UNIT,
        hostility: civB.doctrine === 'cautelosa' ? 0.45 : 0.25,
        affinity: 0,
      };
    }
    this.syncRelationLabels(civA, civB);

    this.negotiationInFlight = true;
    this.lastNegotiationWallMs = performance.now();
    try {
      return await this.gather({ pair: [civA.id, civB.id], about: 'libre', topic, asked });
    } finally {
      this.negotiationInFlight = false;
    }
  }

  private applyNegotiationOutcome(
    civA: Civilization,
    civB: Civilization,
    outputs: Array<{
      speaker: CivId;
      partner: CivId;
      offerKind: NegotiationOfferKind;
      tone: TransmissionRecord['tone'];
      intent: NegotiationIntent;
    }>,
    homeA: StarSystem,
    topic: string,
    rkvLaunchedBy: Set<CivId>
  ): void {
    const cAB = civA.knownContacts[civB.id];
    const cBA = civB.knownContacts[civA.id];
    if (!cAB || !cBA) return;

    const first = outputs[0];
    const last = outputs[outputs.length - 1];
    const replyB = outputs.find((o) => o.speaker === civB.id);
    const someoneLied = outputs.some((o) => o.intent === 'mentira');
    const warDeclaredBy = outputs.filter((o) => o.tone === 'guerra');
    const hostileSpeakers = outputs.filter(
      (o) =>
        o.tone === 'guerra' ||
        o.tone === 'ultimatum' ||
        o.tone === 'rechazo' ||
        o.tone === 'amenaza' ||
        o.offerKind === 'ruptura' ||
        o.offerKind === 'ultimatum'
    );
    const finalHostile = hostileSpeakers.length > 0;
    const isCoopTone = (t?: TransmissionRecord['tone']) =>
      t === 'amistoso' || t === 'cooperacion' || t === 'tregua' || t === 'negociacion';
    const bothCooperative =
      !finalHostile &&
      (last.tone === 'amistoso' ||
        last.tone === 'cooperacion' ||
        last.tone === 'tregua' ||
        (first?.offerKind === 'alianza' && isCoopTone(last.tone)) ||
        (replyB !== undefined && (replyB.tone === 'amistoso' || replyB.tone === 'cooperacion' || replyB.tone === 'tregua')));

    if (finalHostile) {
      cAB.hostility = Math.min(1, cAB.hostility + 0.18);
      cBA.hostility = Math.min(1, cBA.hostility + 0.18);
      cAB.affinity = Math.max(-1, (cAB.affinity ?? 0) - 0.24);
      cBA.affinity = Math.max(-1, (cBA.affinity ?? 0) - 0.24);
      cAB.activePact = 'ninguno';
      cBA.activePact = 'ninguno';
      this.syncRelationLabels(civA, civB);

      let rkvLaunchedCount = rkvLaunchedBy.size;
      for (const h of warDeclaredBy) {
        if (rkvLaunchedBy.has(h.speaker)) continue;
        const spk = this.state.civilizations[h.speaker];
        if (
          spk.phase >= 3 &&
          (spk.minerals ?? 0) >= 85 &&
          (spk.energy ?? 0) >= 65 &&
          this.launchRKV(spk, h.partner)
        ) {
          rkvLaunchedCount += 1;
        }
      }

      // Any hostile stance immediately translates into real visible mobilization on the map
      for (const h of hostileSpeakers) {
        const spk = this.state.civilizations[h.speaker];
        const spkHome = this.getStar(spk.homeSystemId);
        if (spkHome) {
          spkHome.orbitalStations = Math.min(12, spkHome.orbitalStations + 1);
          this.recountCivAssets(spk);
        }
        spk.military += 14;
        this.launchExpansionMission(spk);
      }

      if (rkvLaunchedCount === 0) {
        this.logEvent(
          'contacto',
          `Ruptura y despliegue: ${civA.shortName} ↔ ${civB.shortName}`,
          'La conversación acaba a gritos y las dos mandan naves a la frontera.',
          { civId: civA.id, x: homeA.x, y: homeA.y }
        );
      }
      return;
    }

    if (bothCooperative && someoneLied) {
      // Tactical deception succeeded temporarily: apparent friendliness while secret tension brews!
      const liar = outputs.find((o) => o.intent === 'mentira');
      const victim = liar?.speaker === civA.id ? civB : civA;
      const victimContact = victim.knownContacts[liar?.speaker === civA.id ? civB.id : civA.id];
      if (victimContact) {
        victimContact.affinity = Math.min(1, (victimContact.affinity ?? 0) + 0.16);
        victimContact.hostility = Math.max(0.08, victimContact.hostility - 0.18);
      }
      if (liar && Math.random() < 0.6) {
        // Lies have short legs, but it may take a century to catch them
        const name = this.state.civilizations[liar.speaker].shortName;
        remember(victim, liar.speaker, 'mentira', -0.7, `${name} mintió en una negociación`, 'nos mentisteis en una negociación', this.state.year, this.state.year + 40 + Math.random() * 160);
      }
      this.syncRelationLabels(civA, civB);
      this.logEvent(
        'contacto',
        `Acuerdo engañoso entre ${civA.shortName} y ${civB.shortName}`,
        'Todo han sido buenas palabras, pero una de las dos no piensa cumplirlas.',
        { civId: liar?.speaker ?? civA.id, x: homeA.x, y: homeA.y }
      );
      return;
    }

    if (bothCooperative) {
      cAB.hostility = Math.max(0.04, cAB.hostility - 0.24);
      cBA.hostility = Math.max(0.04, cBA.hostility - 0.24);
      cAB.affinity = Math.min(1, (cAB.affinity ?? 0) + 0.24);
      cBA.affinity = Math.min(1, (cBA.affinity ?? 0) + 0.24);

      const homeB = this.getStar(civB.homeSystemId);
      const finalOffer = last.offerKind;
      const allianceAgreed =
        finalOffer === 'alianza' ||
        replyB?.offerKind === 'alianza' ||
        (first?.offerKind === 'alianza' && isCoopTone(last.tone));

      const alreadyAllies = cAB.activePact === 'alianza' && cBA.activePact === 'alianza';
      // Allies who also trade or share their science are still allies
      const agree = (pact: 'comercio' | 'investigacion' | 'no_agresion') => {
        if (!alreadyAllies) cAB.activePact = cBA.activePact = pact;
      };

      if (allianceAgreed) {
        cAB.activePact = 'alianza';
        cBA.activePact = 'alianza';
        civA.unity = Math.min(1, civA.unity + 0.06);
        civB.unity = Math.min(1, civB.unity + 0.06);
        civA.science += 12;
        civB.science += 12;
        this.rememberBoth(civA, civB, 0.7, 'selló una alianza', 'sellasteis una alianza con nosotros');
        if (homeB) {
          homeB.spaceTelescopes = Math.min(8, homeB.spaceTelescopes + 1);
          this.recountCivAssets(civB);
        }
        if (civA.phase >= 2) {
          this.launchExpansionMission(civA);
        }
        this.logEvent(
          'contacto',
          alreadyAllies
            ? `${civA.shortName} y ${civB.shortName} renuevan su alianza`
            : `Alianza sellada: ${civA.shortName} + ${civB.shortName}`,
          alreadyAllies ? 'Todo sigue como estaba, que ya es mucho.' : 'Compartirán ciencia, telescopios y enemigos.',
          { civId: civA.id, x: homeA.x, y: homeA.y, critical: !alreadyAllies }
        );
      } else if (finalOffer === 'comercio_minerales' || finalOffer === 'comercio_energia' || replyB?.offerKind === 'comercio_minerales') {
        const minA = civA.minerals ?? 120;
        const minB = civB.minerals ?? 120;
        if (minA < minB && minB >= 45) {
          const qty = Math.min(28, Math.round(minB * 0.2));
          civB.minerals = Number((minB - qty).toFixed(1));
          civA.minerals = Number((minA + qty).toFixed(1));
          const eq = Math.min(24, Math.round((civA.energy ?? 100) * 0.18));
          civA.energy = Math.max(0, Number(((civA.energy ?? 100) - eq).toFixed(1)));
          civB.energy = Number(((civB.energy ?? 100) + eq).toFixed(1));
        } else if (minA >= 45) {
          const qty = Math.min(28, Math.round(minA * 0.2));
          civA.minerals = Number((minA - qty).toFixed(1));
          civB.minerals = Number((minB + qty).toFixed(1));
          const eq = Math.min(24, Math.round((civB.energy ?? 100) * 0.18));
          civB.energy = Math.max(0, Number(((civB.energy ?? 100) - eq).toFixed(1)));
          civA.energy = Number(((civA.energy ?? 100) + eq).toFixed(1));
        }
        homeA.asteroidHarvesters = Math.min(8, homeA.asteroidHarvesters + 1);
        this.recountCivAssets(civA);
        agree('comercio');
        this.rememberBoth(civA, civB, 0.3, 'compartió sus minerales y su energía', 'compartisteis minerales y energía');
        this.logEvent(
          'contacto',
          `Pacto comercial: ${civA.shortName} ↔ ${civB.shortName}`,
          'Una pone el metal, la otra la energía, y las dos abren minas nuevas.',
          { civId: civA.id, x: homeA.x, y: homeA.y }
        );
      } else if (finalOffer === 'intercambio_ciencia') {
        civA.science += 14;
        civB.science += 14;
        homeA.spaceTelescopes = Math.min(8, homeA.spaceTelescopes + 1);
        this.recountCivAssets(civA);
        agree('investigacion');
        this.rememberBoth(civA, civB, 0.35, 'compartió su ciencia', 'compartisteis vuestra ciencia');
        this.logEvent(
          'contacto',
          `Intercambio científico: ${civA.shortName} ↔ ${civB.shortName}`,
          'Abren sus archivos y construyen observatorios juntas.',
          { civId: civA.id, x: homeA.x, y: homeA.y }
        );
      } else {
        agree('no_agresion');
        this.logEvent(
          'contacto',
          `Acuerdo de no agresión: ${civA.shortName} ↔ ${civB.shortName}`,
          'No son amigas, pero prometen no dispararse.',
          { civId: civA.id, x: homeA.x, y: homeA.y }
        );
      }
      this.syncRelationLabels(civA, civB);
      return;
    }

    // Witty banter / sharp mutual interrogation without full deal or military rupture
    const hadMockery = outputs.some(
      (o) => o.tone === 'burla' || o.tone === 'arrogante' || o.tone === 'desprecio'
    );
    if (hadMockery) {
      cAB.hostility = Math.min(0.85, cAB.hostility + 0.06);
      cBA.hostility = Math.min(0.85, cBA.hostility + 0.06);
      cAB.affinity = Math.max(-0.85, (cAB.affinity ?? 0) - 0.05);
      cBA.affinity = Math.max(-0.85, (cBA.affinity ?? 0) - 0.05);
    } else {
      cAB.affinity = Math.min(1, (cAB.affinity ?? 0) + 0.04);
      cBA.affinity = Math.min(1, (cBA.affinity ?? 0) + 0.04);
    }
    this.syncRelationLabels(civA, civB);
    this.logEvent(
      'contacto',
      hadMockery
        ? `Pique dialéctico: ${civA.shortName} ↔ ${civB.shortName}`
        : `Sondeo diplomático: ${civA.shortName} ↔ ${civB.shortName}`,
      hadMockery
        ? 'Se ríen la una de la otra un buen rato. De momento, solo son palabras.'
        : 'Muchas preguntas, pocas respuestas y nada decidido.',
      { civId: civA.id, x: homeA.x, y: homeA.y }
    );
  }

  private getStar(id: string | null | undefined): StarSystem | undefined {
    if (!id) return undefined;
    return this.starMap.get(id);
  }

  private logEvent(
    category: ChronicleCategory,
    title: string,
    detail: string,
    opts: { civId?: CivId; systemId?: string; x?: number; y?: number; critical?: boolean } = {}
  ): void {
    const entry: ChronicleEntry = {
      id: `chr-${Math.round(this.state.year)}-${Math.random().toString(36).slice(2, 7)}`,
      year: this.state.year,
      category,
      civId: opts.civId,
      systemId: opts.systemId,
      focusX: opts.x,
      focusY: opts.y,
      title,
      detail,
      critical: Boolean(opts.critical),
    };
    this.state.chronicle.unshift(entry);
    if ((entry.critical || category === 'intervencion') && !isMinorEvent(entry)) {
      const milestones = (this.state.milestones ??= []);
      milestones.push({ year: entry.year, title, detail, civId: opts.civId });
      // In endless games the first half thins out, but the beginning is always remembered
      if (milestones.length > MAX_MILESTONES) {
        this.state.milestones = milestones.filter((_, i) => i < 20 || i > MAX_MILESTONES / 2 || i % 2 === 0);
      }
    }
    if (this.state.chronicle.length > 160) {
      // Forget the oldest everyday event before any turning point
      const log = this.state.chronicle;
      let oldest = log.length - 1;
      while (oldest > 40 && !isMinorEvent(log[oldest])) oldest--;
      log.splice(oldest > 40 ? oldest : log.length - 1, 1);
    }

    if (opts.critical && this.state.autoBrake && !this.state.guardian) {
      this.held = true;
      this.callbacks.onCriticalEvent?.(entry);
    }
  }

  private queueCouncil(civId: CivId, trigger: string): void {
    if (!this.pendingTriggers[civId]) {
      this.pendingTriggers[civId] = trigger;
    }
  }

  /** Step simulation by `dtRealSec` real seconds (visual animations run even when paused) */
  public tick(dtRealSec: number): void {
    const clampedReal = Math.min(0.05, Math.max(0, dtRealSec));

    // Pulsar rotation visual spin always feels alive
    for (const p of this.state.pulsars) {
      p.spinAngle += p.spinSpeed * clampedReal;
    }

    const simYears = this.state.speed * clampedReal;
    if (this.state.guardian) this.held = false;
    if (simYears <= 0 || this.held) return;

    // Sub-step huge time warps so light-speed detection & vessel hits never tunnel
    const maxStepYears = Math.max(2, this.state.speed / 200);
    const steps = Math.min(12, Math.max(1, Math.ceil(simYears / maxStepYears)));
    const dtY = simYears / steps;

    for (let s = 0; s < steps; s++) {
      this.stepPhysics(dtY);
      // Nothing else happens on top of what has just happened
      if (this.held) break;
    }

    // Planetary & moon orbital motion once per frame (saves sub-step trig overhead)
    const planetDt = Math.min(simYears, 0.45);
    for (const star of this.state.stars) {
      if (star.collapsedType) continue;
      for (const planet of star.planets) {
        planet.angle += planet.orbitSpeed * planetDt;
        for (const moon of planet.moons) {
          moon.angle += moon.speed * planetDt;
        }
      }
    }

    if (this.state.guardian) {
      stepGuardian(this.world());
      this.stepCouncils();
    } else {
      this.stepChallenge();
      this.stepDilemmas();
    }
    this.stepRecords();
    if (++this.ticks % 10 === 0) stepFeats(this.state);

    // Flush queued isolated AI councils & live negotiations asynchronously (non-blocking!)
    this.flushCouncils();
    this.flushNegotiations();
  }

  private stepPhysics(dtY: number): void {
    this.state.year += dtY;

    // 1. Differential galactic rotation for stars, pulsars, black holes, nebulae
    for (const star of this.state.stars) {
      star.theta += star.angularSpeed * dtY;
      const cx = star.centerX ?? 0;
      const cy = star.centerY ?? 0;
      star.x = cx + Math.cos(star.theta) * star.r;
      star.y = cy + Math.sin(star.theta) * star.r;

      if (star.radarPulseCooldown > 0) {
        star.radarPulseCooldown = Math.max(0, star.radarPulseCooldown - dtY);
      }
    }

    for (const pulsar of this.state.pulsars) {
      pulsar.theta += pulsar.angularSpeed * dtY;
      const cx = pulsar.centerX ?? 0;
      const cy = pulsar.centerY ?? 0;
      pulsar.x = cx + Math.cos(pulsar.theta) * pulsar.r;
      pulsar.y = cy + Math.sin(pulsar.theta) * pulsar.r;
    }

    for (const bh of this.state.blackHoles) {
      if (!bh.supermassive) {
        bh.theta += bh.angularSpeed * dtY;
        const cx = bh.centerX ?? 0;
        const cy = bh.centerY ?? 0;
        bh.x = cx + Math.cos(bh.theta) * bh.r;
        bh.y = cy + Math.sin(bh.theta) * bh.r;
      }
    }

    for (const neb of this.state.nebulae) {
      neb.theta += neb.angularSpeed * dtY;
      const cx = neb.centerX ?? 0;
      const cy = neb.centerY ?? 0;
      neb.x = cx + Math.cos(neb.theta) * neb.r;
      neb.y = cy + Math.sin(neb.theta) * neb.r;
    }

    // 2. Evolve civilizations (Phases 1 -> 2 -> 3)
    for (const civId of CIV_IDS) {
      const civ = this.state.civilizations[civId];
      if (!civ.defeated) {
        this.evolveCivilization(civ, dtY);
      }
    }

    // 3. Propagate light-speed wavefronts (`c = 1 ly/yr = 4 units/yr`)
    this.updateSignals(dtY);

    // 4. Propagate subluminal vessels, RKVs, and redirected asteroids
    this.updateVessels(dtY);

    // 5. Passive wormhole observation & instant visual link check
    this.updateWormholes();

    // 6. Unpredictable emergent cosmic, political & human events
    this.stepRandomEvents(dtY);

    // 7. Cosmic stellar lifecycle: old stars collapse, new stars condense in nebulae
    this.stepStellarLifecycle(dtY);

    // 7. Periodic autonomous bilateral AI negotiations when connected
    this.negotiationCooldownYears -= dtY;
    if (this.negotiationCooldownYears <= 0) {
      const connectedPairs: Array<{ civA: CivId; civB: CivId }> = [];
      for (let i = 0; i < CIV_IDS.length; i++) {
        for (let j = i + 1; j < CIV_IDS.length; j++) {
          const a = this.state.civilizations[CIV_IDS[i]];
          const b = this.state.civilizations[CIV_IDS[j]];
          if (a.defeated || b.defeated) continue;
          if (a.knownContacts[b.id] && b.knownContacts[a.id]) {
            connectedPairs.push({ civA: a.id, civB: b.id });
          }
        }
      }
      this.negotiationCooldownYears = connectedPairs.length > 0 ? 110 + Math.random() * 70 : 50;
      if (connectedPairs.length > 0) {
        const picked = connectedPairs[Math.floor(Math.random() * connectedPairs.length)];
        const ca = this.state.civilizations[picked.civA];
        const cb = this.state.civilizations[picked.civB];
        const contactA = ca.knownContacts[picked.civB];
        const isFirstContactWindow = (contactA?.firstDetectedYear ?? 0) >= this.state.year - 40;
        const topic = isFirstContactWindow
          ? 'Primer contacto: asombro, dudas e incertidumbre cósmica'
          : (ca.minerals ?? 120) < 60
          ? 'Suministro urgente de minerales'
          : (contactA?.hostility ?? 0) >= 0.5
          ? 'Tensión y desconfianza en la frontera'
          : 'Dudas sobre intenciones y silencio estelar';
        this.queueNegotiation(picked.civA, picked.civB, topic);
      }
    }
  }

  /** Leaders come and go, each one leaves a mark, and old lies come to light. */
  private stepLeader(civ: Civilization, dtY: number, home: StarSystem): void {
    const year = this.state.year;
    if (!civ.leader) appointLeader(civ, year, '');
    const at = { civId: civ.id, systemId: home.id, x: home.x, y: home.y };
    if (year >= civ.leader!.until && civ.politicalState !== 'Guerra Civil') {
      const before = civ.leader!.name;
      const { name } = appointLeader(civ, year, Math.random() < 0.6 ? 'terminó su mandato' : 'murió en el cargo');
      this.logEvent('interno', `Relevo en ${civ.shortName}: ${name}`, `Sustituye a ${before}. El gobierno ahora es ${moodFor(governmentAggression(civ))}.`, at);
    }

    switch (civ.leader!.trait) {
      case 'sabio':
        civ.science += dtY * 0.04;
        break;
      case 'comerciante':
        civ.minerals = (civ.minerals ?? 0) + dtY * 0.06;
        break;
      case 'visionario':
        civ.expansionCooldown -= dtY * 0.35;
        break;
      case 'populista':
        civ.unity = Math.min(0.97, civ.unity + dtY * 0.0003);
        break;
      case 'paranoico':
        civ.caution = Math.min(1, civ.caution + dtY * 0.001);
        break;
      default:
        break;
    }

    for (const lie of civ.memories ?? []) {
      if (lie.hiddenUntil === undefined || year < lie.hiddenUntil) continue;
      lie.hiddenUntil = undefined;
      lie.year = year;
      const before = civ.memories!.filter((m) => m !== lie && m.about === lie.about && m.text === lie.text && m.hiddenUntil === undefined);
      if (before.length > 0) {
        lie.weight = Math.max(-1, lie.weight - 0.1 * before.length);
        civ.memories = civ.memories!.filter((m) => !before.includes(m));
      }
      const liar = this.state.civilizations[lie.about];
      const contact = civ.knownContacts[lie.about];
      if (contact) {
        contact.hostility = Math.min(1, contact.hostility + 0.2);
        contact.affinity = Math.max(-1, (contact.affinity ?? 0) - 0.35);
        contact.activePact = 'ninguno';
        this.syncRelationLabels(civ, liar);
      }
      this.logEvent(
        'contacto',
        `${civ.shortName} descubre que ${liar.shortName} mintió`,
        'Los documentos de una negociación antigua demuestran que nunca pensó cumplir lo que prometía.',
        { ...at, critical: true }
      );
      this.queueCouncil(civ.id, 'Descubrís que os mintieron en una negociación antigua');
    }
  }

  private evolveCivilization(civ: Civilization, dtY: number): void {
    const home = this.getStar(civ.homeSystemId);
    if (!home) return;
    const homePlanet = home.planets.find((p) => p.homeworld) ?? home.planets[0];
    this.stepLeader(civ, dtY, home);

    // Decay crisis timer
    if (civ.crisisTimerYears > 0) {
      civ.crisisTimerYears = Math.max(0, civ.crisisTimerYears - dtY);
      if (civ.crisisTimerYears === 0) this.endPoliticalPeriod(civ, home, homePlanet?.name ?? home.catalogName);
    }

    // Derelict relic study bonus
    if (home.derelictCount > 0 && !home.derelictStudiedBy.includes(civ.id)) {
      home.derelictStudiedBy.push(civ.id);
      civ.knownDerelicts.push(home.id);
      civ.science += 24;
      civ.unity = Math.min(1, civ.unity + 0.22);
      shiftTechnology(civ, 0.3);
      this.logEvent(
        'exotico',
        `${civ.name} estudia una sonda inerte`,
        'Nadie sabe quién la hizo, pero funciona con ideas que no se les habían ocurrido.',
        { civId: civ.id, systemId: home.id, x: home.x, y: home.y, critical: true }
      );
      this.queueCouncil(civ.id, `Hallazgo de sonda interestelar inerte en ${home.catalogName}`);
    }

    const pausedSpace =
      civ.politicalState === 'Guerra Fría' ||
      civ.politicalState === 'Crisis Nuclear' ||
      civ.politicalState === 'Guerra Civil';
    const slowFactor =
      civ.politicalState === 'Guerra Civil'
        ? 0.1
        : pausedSpace
        ? 0.22
        : civ.politicalState === 'Crisis Climática'
        ? 0.55
        : civ.politicalState === 'Edad de Oro'
        ? 1.6
        : 1.0;
    const aggression = governmentAggression(civ);
    const stage = STAGES[civ.phase];
    const seasonedMilitary = 0.7 + aggression * 0.86;

    // Decay active radio silence ordered by the AI
    if ((civ.radioSilenceYears ?? 0) > 0) {
      civ.radioSilenceYears = Math.max(0, (civ.radioSilenceYears ?? 0) - dtY);
    }
    const inRadioSilence = (civ.radioSilenceYears ?? 0) > 0;

    // Multipliers genuinely steered by AI's chosen `prioridad_imperio`
    const prio = civ.currentPriority;
    const prioSciMult = prio === 'INVESTIGACION_TECNOLOGICA' ? 1.48 : 1.0;
    const prioIndMult = prio === 'MINERIA_RECURSOS' ? 1.48 : prio === 'MILITARIZACION' ? 1.08 : 1.0;
    const prioMilMult = prio === 'MILITARIZACION' ? 1.7 : prio === 'SIGILO_DEFENSIVO' ? 1.2 : 1.0;
    const prioSigMult = prio === 'SIGILO_DEFENSIVO' ? 0.48 : prio === 'EXPANSION_RAPIDA' ? 1.22 : 1.0;

    if (prio === 'SIGILO_DEFENSIVO') {
      civ.caution = Math.min(1, civ.caution + dtY * 0.004);
    }

    // Rate multipliers by doctrine + autonomous AI priority
    const sciRate = (civ.doctrine === 'cientifica' ? 1.32 : civ.doctrine === 'cautelosa' ? 1.05 : 0.92) * prioSciMult;
    const indRate = (civ.doctrine === 'industrial' ? 1.38 : civ.doctrine === 'cientifica' ? 0.98 : 0.95) * prioIndMult;

    // Finite resource extraction & energy balance across inhabited systems
    const miningBoost = prio === 'MINERIA_RECURSOS' ? 1.55 : 1.0;
    const mineralCap = 320 + civ.inhabitedSystemIds.length * 70;
    const energyCap = 900 + civ.inhabitedSystemIds.length * 140 + (civ.penroseActive ? 600 : 0);
    let mineralsGained = 0;
    let energyGained = dtY * (civ.phase === 1 ? 1.8 : civ.phase === 2 ? 3.2 : 4.6) * (civ.penroseActive ? 1.9 : 1.0);

    for (const sid of civ.inhabitedSystemIds) {
      const st = this.getStar(sid);
      if (!st || st.collapsedType) continue;
      if (st.mineralMax === undefined) st.mineralMax = Math.round(st.richness * (st.isHomeworld ? 2600 : 1950));
      if (st.mineralRemaining === undefined) st.mineralRemaining = st.mineralMax;

      if (st.mineralRemaining > 0) {
        const rate =
          dtY *
          (0.28 + st.asteroidHarvesters * 0.28 + st.orbitalStations * 0.09) *
          (0.55 + st.richness) *
          miningBoost *
          (civ.doctrine === 'industrial' ? 1.2 : 1.0);
        const extracted = Math.min(st.mineralRemaining, rate);
        st.mineralRemaining = Math.max(0, Number((st.mineralRemaining - extracted).toFixed(2)));
        mineralsGained += extracted;

        if (st.mineralRemaining <= 0) {
          this.logEvent(
            'interno',
            `${st.catalogName}: reservas agotadas`,
            `Las vetas asteroidales y planetarias de ${st.catalogName} han quedado exhaustas. ${civ.shortName} deberá buscar nuevos sistemas.`,
            { civId: civ.id, systemId: st.id, x: st.x, y: st.y }
          );
          this.queueCouncil(civ.id, `Agotamiento mineral total en ${st.catalogName}`);
        }
      }
      // Recycling keeps an exhausted world from dragging the whole civilization to a standstill
      if (st.mineralRemaining <= 0) mineralsGained += dtY * (civ.phase === LAST_STAGE ? 0.5 : 0.08);
      energyGained += dtY * (st.orbitalStations * 0.45 + st.dysonProgress * 5.2);
    }

    civ.minerals = Math.min(mineralCap, Number(((civ.minerals ?? 150) + mineralsGained).toFixed(1)));
    civ.energy = Math.min(energyCap, Number(((civ.energy ?? 120) + energyGained).toFixed(1)));

    // Trigger AI council when critical mineral scarcity hits
    if ((civ.minerals ?? 0) < 34 && civ.phase >= 2 && civ.decisionCooldown < 12) {
      this.queueCouncil(civ.id, 'Escasez crítica de minerales: reservas insuficientes para nuevas flotas');
    }

    // Technology: every stage takes longer than the previous one, and a well governed, united
    // civilization with plenty of worlds gets through it sooner
    if (civ.kardashev < stage.end) {
      const talent = 0.55 + 0.225 * (sciRate + indRate);
      const reach = civ.phase < 3 ? 1 : 0.6 + 0.8 * Math.min(1, civ.inhabitedSystemIds.length / stage.maxWorlds);
      const pace = talent * reach * (0.55 + 0.55 * civ.unity) * slowFactor;
      civ.kardashev = Math.min(stage.end, civ.kardashev + ((stage.end - stage.start) / stage.years) * pace * dtY);
    }

    // Phase 1: Divided World & Internal Space Race
    if (civ.phase === 1) {
      civ.science += dtY * 0.12 * sciRate * slowFactor;
      civ.industry += dtY * 0.12 * indRate * slowFactor;
      civ.military += dtY * 0.1 * prioMilMult * seasonedMilitary * slowFactor;

      // Nations frantically launch satellites and lunar probes
      if (!pausedSpace && Math.random() < dtY * 0.1) {
        const nation = civ.nations[Math.floor(Math.random() * civ.nations.length)];
        if (nation) {
          nation.satellites = Math.min(28, nation.satellites + 1);
          if (nation.satellites > 4 && nation.lunarProbes < 6 && Math.random() < 0.55) {
            nation.lunarProbes += 1;
          }
        }
      }

      // Proud industrial CFC emission builds up quickly
      if (homePlanet) {
        homePlanet.cfcLevel = Math.min(0.95, homePlanet.cfcLevel + dtY * 0.006 * indRate);
      }

      // Local cislunar radar / telemetry pulses (too weak to span the galaxy in Phase 1)
      if (home.radarPulseCooldown <= 0 && !pausedSpace && !inRadioSilence) {
        home.radarPulseCooldown = 26 + Math.random() * 20;
        this.emitSignal({
          kind: 'radar_burst',
          originCivId: civ.id,
          originSystemId: home.id,
          x: home.x,
          y: home.y,
          maxRadius: 900,
          power: (civ.doctrine === 'cautelosa' ? 0.34 : 0.45) * prioSigMult,
          color: civ.color,
        });
      }

      this.stepRivalry(civ, aggression, dtY, home, homePlanet?.name ?? home.catalogName);
      if (civ.crisisTimerYears <= 0) {
        civ.unity = Math.min(1, civ.unity + dtY * 0.0014 * (1.3 - aggression));
      }

      // Transition to Phase 2: Orbital Stations & Unification Push
      if (stageProgress(civ) >= 1) {
        civ.phase = 2;
        civ.stationsTotal = 3;
        civ.telescopesTotal = 2;
        civ.harvestersTotal = 2;
        home.orbitalStations = 3;
        home.spaceTelescopes = 2;
        home.asteroidHarvesters = 2;
        this.logEvent(
          'interno',
          `${civ.name} alcanza Fase 2`,
          'Construye sus primeras estaciones, telescopios y minas fuera de su planeta.',
          { civId: civ.id, systemId: home.id, x: home.x, y: home.y, critical: true }
        );
        this.queueCouncil(civ.id, 'Comienza la era espacial: primeras estaciones y minas en órbita');
      }
    }

    // Phase 2: Aggressive Orbital Infrastructure & Rapid Unification
    else if (civ.phase === 2) {
      civ.science += dtY * 0.2 * sciRate * slowFactor;
      civ.industry += dtY * 0.2 * indRate * slowFactor;
      civ.military += dtY * 0.12 * prioMilMult * seasonedMilitary * slowFactor;
      this.stepRivalry(civ, aggression, dtY, home, homePlanet?.name ?? home.catalogName);

      if (!pausedSpace && Math.random() < dtY * 0.05 && (civ.minerals ?? 0) >= 14 && (civ.energy ?? 0) >= 8) {
        civ.minerals = Math.max(0, (civ.minerals ?? 0) - 14);
        civ.energy = Math.max(0, (civ.energy ?? 0) - 8);
        home.orbitalStations = Math.min(12, home.orbitalStations + 1);
        home.asteroidHarvesters = Math.min(10, home.asteroidHarvesters + 1);
        home.spaceTelescopes = Math.min(8, home.spaceTelescopes + (Math.random() < 0.75 ? 1 : 0));
        this.recountCivAssets(civ);
      }

      if (civ.crisisTimerYears <= 0) {
        civ.unity = Math.min(1, civ.unity + dtY * 0.0034 * (1.3 - aggression));
      }

      if (homePlanet) {
        homePlanet.cfcLevel = Math.min(1.0, homePlanet.cfcLevel + dtY * 0.004);
      }

      if (home.radarPulseCooldown <= 0 && !pausedSpace && !inRadioSilence) {
        home.radarPulseCooldown = 28 + Math.random() * 20;
        this.emitSignal({
          kind: 'radar_burst',
          originCivId: civ.id,
          originSystemId: home.id,
          x: home.x,
          y: home.y,
          maxRadius: 1650,
          power: 0.68 * prioSigMult,
          color: civ.color,
        });
      }

      // Global unification -> unlocks Phase 3 + IMMEDIATE 3-SHIP FLEET BURST!
      if (civ.unity >= UNITY_TO_UNITE && stageProgress(civ) >= 1 && civ.crisisTimerYears <= 0) {
        civ.politicalState = 'Unificados';
        civ.phase = 3;
        civ.expansionCooldown = 12;
        this.logEvent(
          'interno',
          `${civ.name}: Unificación y orgullo imperial`,
          'Los países se ponen de acuerdo por fin, y las primeras naves salen hacia otras estrellas.',
          { civId: civ.id, systemId: home.id, x: home.x, y: home.y, critical: true }
        );
        // Launch 3 immediate expansion ships in fan formation!
        for (let i = 0; i < 3; i++) {
          this.launchExpansionMission(civ);
        }
        this.queueCouncil(civ.id, 'Unificación global alcanzada — despliegue masivo de flotas hacia estrellas vecinas');
      }
    }

    // Phases 3 to 6: Expansion Between Stars, Dyson Swarms & Territory Conflicts
    else {
      this.stepInterstellarPolitics(civ, aggression, dtY, home);
      this.tryNextStage(civ, home);
      const systemsFactor = 1 + Math.min(3.2, (civ.inhabitedSystemIds.length - 1) * 0.34);
      civ.science += dtY * 0.78 * sciRate * systemsFactor;
      civ.industry += dtY * 0.85 * indRate * systemsFactor;
      civ.military += dtY * 0.35 * (civ.doctrine === 'industrial' ? 1.3 : 1.15) * prioMilMult * seasonedMilitary * systemsFactor;

      // Build Dyson Swarms with what is left over: the reserve pays for new colonies
      const dysonReserve = 90;
      if (civ.kardashev >= 1.12 && (civ.minerals ?? 0) >= dysonReserve && civ.politicalState !== 'Guerra Civil') {
        let emittedIR = false;
        for (const sid of civ.inhabitedSystemIds) {
          const st = this.getStar(sid);
          if (!st || st.collapsedType) continue;
          if (st.dysonProgress < 1 && (civ.minerals ?? 0) >= dysonReserve) {
            const prev = st.dysonProgress;
            const delta = dtY * 0.0018 * (civ.doctrine === 'industrial' ? 1.35 : 1.0);
            civ.minerals = Math.max(0, (civ.minerals ?? 0) - delta * 260);
            st.dysonProgress = Math.min(1, st.dysonProgress + delta);
            if (prev < 0.2 && st.dysonProgress >= 0.2) {
              const isFirst = !civ.inhabitedSystemIds.some(
                (id) => id !== st.id && (this.getStar(id)?.dysonProgress ?? 0) >= 0.2
              );
              this.logEvent(
                'expansion',
                `${civ.name} exhibe Enjambre de Dyson`,
                `Megaestructura solar en ${st.catalogName}: exceso infrarrojo brillante propagándose sin sigilo.`,
                { civId: civ.id, systemId: st.id, x: st.x, y: st.y, critical: isFirst }
              );
              emittedIR = true;
            }
            if (!emittedIR && st.dysonProgress >= 0.2 && st.radarPulseCooldown <= 0) {
              // Once everybody knows they are there, the glow only has to refresh where they live
              st.radarPulseCooldown = this.isKnownToAll(civ.id) ? 600 : 90;
              this.emitSignal({
                kind: 'dyson_ir',
                originCivId: civ.id,
                originSystemId: st.id,
                x: st.x,
                y: st.y,
                maxRadius: 9600,
                power: 1.35 * st.dysonProgress,
                color: '#F59E0B',
              });
              emittedIR = true;
            }
          }
        }
      }

      // Penrose Process around stellar black holes at Kardashev >= 1.50
      if (civ.kardashev >= 1.5 && !civ.penroseActive) {
        const nearestBH = this.state.blackHoles.find(
          (bh) =>
            !bh.supermassive &&
            civ.inhabitedSystemIds.some((sid) => {
              const st = this.getStar(sid);
              return st && Math.hypot(st.x - bh.x, st.y - bh.y) < 900;
            })
        );
        if (nearestBH && !nearestBH.penroseHarvestedBy.includes(civ.id)) {
          nearestBH.penroseHarvestedBy.push(civ.id);
          civ.penroseActive = true;
          shiftTechnology(civ, 0.25);
          this.logEvent(
            'exotico',
            `${civ.name}: extracción de Penrose`,
            `Dominio energético sobre ${nearestBH.name}. Su arrogancia tecnológica alcanza cotas máximas.`,
            { civId: civ.id, x: nearestBH.x, y: nearestBH.y, critical: true }
          );
          this.queueCouncil(civ.id, `Activado proceso de Penrose en ${nearestBH.name}`);
        }
      }

      // Aggressive subluminal expansion wave (steered by AI priority)
      civ.expansionCooldown -= dtY;
      if (civ.expansionCooldown <= 0) {
        this.launchExpansionMission(civ);
        const doubleRoll =
          prio === 'EXPANSION_RAPIDA' ? 0.65 : civ.doctrine === 'industrial' ? 0.5 : 0.16;
        if (Math.random() < doubleRoll) {
          this.launchExpansionMission(civ);
        }
        const baseCd =
          (civ.doctrine === 'industrial'
            ? 13 + Math.random() * 9
            : civ.doctrine === 'cientifica'
            ? 16 + Math.random() * 10
            : 19 + Math.random() * 11) * (civ.phase === 3 ? 2.6 : civ.phase === 4 ? 1.8 : 1.2);
        civ.expansionCooldown =
          prio === 'EXPANSION_RAPIDA'
            ? baseCd * 0.62
            : prio === 'SIGILO_DEFENSIVO'
            ? baseCd * 1.45
            : baseCd;
      }
    }

    // Active deep-space spectroscopy scans
    civ.spectroscopyCooldown -= dtY;
    if (civ.spectroscopyCooldown <= 0) {
      const baseSpec = civ.doctrine === 'cientifica' ? 14 : 20;
      civ.spectroscopyCooldown = prio === 'INVESTIGACION_TECNOLOGICA' ? baseSpec * 0.68 : baseSpec;
      this.runPassiveSpectroscopy(civ);
    }

    // Update detectable signature metric (steered by radio silence & priority)
    const dysonSum = civ.inhabitedSystemIds.reduce((sum, sid) => sum + (this.getStar(sid)?.dysonProgress ?? 0), 0);
    const silenceMult = inRadioSilence ? 0.28 : 1.0;
    civ.signaturePower = Number(
      Math.max(
        0.08,
        Math.min(
          3.5,
          (0.34 +
            (civ.phase === 1 ? 0.42 : civ.phase === 2 ? 0.72 : 1.05) +
            dysonSum * 0.65) *
            prioSigMult *
            silenceMult
        )
      ).toFixed(2)
    );

    // Periodic autonomous AI governance (runs BOTH when alone and after contact!)
    civ.decisionCooldown -= dtY;
    if (civ.decisionCooldown <= 0) {
      const hasContacts = Object.keys(civ.knownContacts).length > 0;
      civ.decisionCooldown = hasContacts ? 34 + Math.random() * 24 : 58 + Math.random() * 32;
      this.queueCouncil(
        civ.id,
        hasContacts
          ? 'Evaluación periódica de sensores y diplomacia ante contactos confirmados'
          : 'Revisión periódica de gobierno interno y reportes astronómicos'
      );
    }
  }

  // ===== POLITICS: who governs, how aggressive they are and what comes of it =====

  /** Rivalry between countries before they unite. Aggressive ones get into trouble more often. */
  private stepRivalry(civ: Civilization, aggression: number, dtY: number, home: StarSystem, worldName: string): void {
    if (civ.crisisTimerYears > 0) return;
    if (Math.random() >= dtY * (0.003 + aggression * 0.014)) return;

    const at = { civId: civ.id, systemId: home.id, x: home.x, y: home.y };
    const roll = Math.random();
    if (aggression > 0.4 && roll < aggression * 0.6) {
      civ.politicalState = 'Crisis Nuclear';
      civ.crisisTimerYears = 6 + Math.random() * 10;
      this.logEvent('crisis', `${civ.name}, al borde de la guerra nuclear`, `Las potencias de ${worldName} se apuntan con todo lo que tienen.`, { ...at, critical: true });
    } else if (roll < 0.35 + aggression * 0.7) {
      civ.politicalState = 'Guerra Fría';
      civ.crisisTimerYears = 12 + Math.random() * 18;
      civ.unity = Math.max(0.2, civ.unity - 0.05);
      this.logEvent('crisis', `${civ.name}: Guerra Fría`, `Los países de ${worldName} compiten por mandar y gastan más en armas que en ciencia.`, at);
    } else {
      civ.politicalState = 'Crisis Climática';
      civ.crisisTimerYears = 14 + Math.random() * 16;
      this.logEvent('crisis', `${civ.name}: Crisis Climática`, `Las fábricas han calentado ${worldName} y hay que arreglarlo antes de seguir avanzando.`, at);
    }
    this.queueCouncil(civ.id, `Crisis interna: ${civ.politicalState}`);
  }

  private endPoliticalPeriod(civ: Civilization, home: StarSystem, worldName: string): void {
    const at = { civId: civ.id, systemId: home.id, x: home.x, y: home.y };
    const ended = civ.politicalState;

    if (ended === 'Guerra Civil') {
      // The hardest factions have an edge in a war, but anybody can win it
      const weights = civ.nations.map((n) => n.share * (0.5 + n.aggression) * (0.4 + Math.random()));
      const winner = civ.nations[weights.indexOf(Math.max(...weights))];
      // Whoever wins, everybody has had enough of war for a while
      stirAggression(civ, -0.08);
      if (winner) putInCharge(civ, winner.id, 0.65);
      civ.politicalState = 'Unificados';
      civ.unity = 0.74;
      civ.military *= 0.6;
      // A new government does not inherit the old grudges in full
      const chief = appointLeader(civ, this.state.year, 'cayó en la guerra civil');
      const mood = governmentAggression(civ);
      for (const contact of Object.values(civ.knownContacts)) {
        if (contact) contact.hostility = Math.max(0.1, contact.hostility * (0.35 + mood));
      }
      this.logEvent(
        'crisis',
        `Termina la guerra civil en ${civ.shortName}`,
        `${winner?.name ?? 'Una nueva coalición'} se hace con el poder y lo entrega a ${chief.name}. Es un gobierno ${moodFor(mood)}.`,
        { ...at, critical: true }
      );
      this.queueCouncil(civ.id, 'Fin de la guerra civil: un nuevo gobierno toma el mando');
      return;
    }
    if (ended === 'Edad de Oro') {
      civ.politicalState = 'Unificados';
      this.logEvent('interno', `Acaba la edad de oro de ${civ.shortName}`, 'Los buenos tiempos dejan ciencia y colonias, pero la vida vuelve a la normalidad.', at);
      return;
    }
    if (isUnited(ended)) return;

    const nuclearWar = ended === 'Crisis Nuclear' && Math.random() < 0.1 + governmentAggression(civ) * 0.35;
    civ.politicalState = civ.phase >= 3 ? 'Unificados' : 'Divididos';
    if (nuclearWar) {
      shiftTechnology(civ, -0.5);
      stirAggression(civ, -0.16);
      civ.unity = Math.min(1, civ.unity + 0.12);
      const homeworld = home.planets.find((p) => p.homeworld);
      if (homeworld) homeworld.populationB *= 0.65;
      this.logEvent(
        'crisis',
        `Guerra nuclear en ${civ.shortName}`,
        `Muere un tercio de la población de ${worldName}. Los supervivientes prometen que no volverá a pasar.`,
        { ...at, critical: true }
      );
      this.queueCouncil(civ.id, 'Guerra nuclear en el mundo natal: reconstrucción desde las cenizas');
      return;
    }
    civ.unity = Math.min(1, civ.unity + 0.08);
    this.logEvent('interno', `${civ.name} supera su crisis`, `Los países de ${worldName} llegan a un acuerdo y retoman sus proyectos en el espacio.`, at);
  }

  /** Life of a united civilization: its mood drifts, governments change and empires can break apart. */
  private stepInterstellarPolitics(civ: Civilization, aggression: number, dtY: number, home: StarSystem): void {
    const { maxWorlds } = STAGES[civ.phase];
    const crowded = civ.inhabitedSystemIds.length / maxWorlds > 0.75;
    const poor = (civ.minerals ?? 0) < 42;
    const at = { civId: civ.id, systemId: home.id, x: home.x, y: home.y };

    const usual = civ.temper === 'pacifica' ? 0.2 : civ.temper === 'guerrera' ? 0.56 : 0.36;
    for (const n of civ.nations) n.aggression += ((usual - n.aggression) * dtY) / 1000;

    // Feelings about the others follow the character of the government
    for (const contact of Object.values(civ.knownContacts)) {
      if (!contact) continue;
      const allied = contact.activePact === 'alianza' ? 0.0006 : 0;
      // What was done to them, or for them, still counts centuries later
      const past = feelingAbout(civ, contact.targetCivId, this.state.year);
      const drift = (0.003 * (aggression - 0.42) - allied - past * 0.0011) * dtY;
      contact.hostility = Math.min(1, Math.max(0.04, contact.hostility + drift));
      contact.affinity = Math.min(1, Math.max(-1, (contact.affinity ?? 0) - drift * 0.8));
      if (contact.hostility > 0.6 && contact.activePact && contact.activePact !== 'ninguno') {
        contact.activePact = 'ninguno';
      }
    }

    if (civ.crisisTimerYears > 0) return;

    civ.unity = Math.min(
      0.97,
      Math.max(0.15, civ.unity + dtY * (0.0009 * (1 - aggression) - (crowded ? 0.0009 : 0) - (poor ? 0.0008 : 0)))
    );

    if (civ.unity < 0.6 && Math.random() < dtY * 0.0028 * ((0.6 - civ.unity) / 0.3) * (0.4 + aggression * 1.4)) {
      this.startCivilWar(civ, home);
      return;
    }

    if (
      civ.unity > 0.82 &&
      aggression < 0.42 &&
      (civ.minerals ?? 0) > 200 &&
      Math.random() < dtY * 0.0007
    ) {
      civ.politicalState = 'Edad de Oro';
      civ.crisisTimerYears = 70 + Math.random() * 80;
      this.logEvent('interno', `Edad de oro en ${civ.shortName}`, 'Hay paz, sobra de todo y las mejores mentes trabajan juntas. Avanza mucho más deprisa.', { ...at, critical: true });
      this.queueCouncil(civ.id, 'Edad de oro: prosperidad y grandes avances científicos');
      return;
    }

    if (Math.random() < dtY * 0.0011) this.changeGovernment(civ, aggression, home);
    this.maybeOfferTruce(civ, aggression, dtY, at);
  }

  private startCivilWar(civ: Civilization, home: StarSystem): void {
    const colonies = civ.inhabitedSystemIds
      .map((id) => this.getStar(id))
      .filter((s): s is StarSystem => s !== undefined && s.id !== home.id);
    const lost = Math.min(6, Math.ceil(colonies.length * 0.15));
    for (let i = 0; i < lost; i++) {
      const [rebel] = colonies.splice(Math.floor(Math.random() * colonies.length), 1);
      rebel.ownerId = null;
      rebel.outpostLevel *= 0.5;
      civ.inhabitedSystemIds = civ.inhabitedSystemIds.filter((id) => id !== rebel.id);
    }
    this.recountCivAssets(civ);
    civ.politicalState = 'Guerra Civil';
    civ.crisisTimerYears = 40 + Math.random() * 60;
    shiftTechnology(civ, -0.15);
    this.logEvent(
      'crisis',
      `Guerra civil en ${civ.name}`,
      lost > 0
        ? `Las facciones se enfrentan por el poder y ${lost === 1 ? 'un mundo se independiza' : `${lost} mundos se independizan`}.`
        : 'Las facciones se enfrentan por el poder y todo lo demás se detiene.',
      { civId: civ.id, systemId: home.id, x: home.x, y: home.y, critical: true }
    );
    this.queueCouncil(civ.id, 'Estalla la guerra civil');
  }

  /** Coup, reform or takeover: moves the power to another faction. */
  private changeGovernment(civ: Civilization, aggression: number, home?: StarSystem): void {
    const at = { civId: civ.id, systemId: home?.id, x: home?.x, y: home?.y };
    const roll = Math.random();
    const coupChance = 0.18 + aggression * 0.35;

    if (roll < coupChance) {
      const hawks = mostAggressiveFaction(civ);
      hawks.aggression = Math.min(0.95, hawks.aggression + 0.12);
      putInCharge(civ, hawks.id, 0.55);
      civ.caution = Math.min(0.95, civ.caution + 0.18);
      civ.military += 16;
      civ.unity = Math.max(0.3, civ.unity - 0.1);
      const chief = appointLeader(civ, this.state.year, 'perdió el poder en un golpe de Estado');
      this.logEvent('interno', `Golpe de Estado en ${civ.shortName}`, `${hawks.name} toma el poder y pone al frente a ${chief.name}. El gobierno ahora es ${moodFor(governmentAggression(civ))}.`, at);
    } else if (roll < coupChance + 0.4) {
      const doves = mostPeacefulFaction(civ);
      doves.aggression = Math.max(0.05, doves.aggression - 0.1);
      putInCharge(civ, doves.id, 0.55);
      civ.caution = Math.max(0.12, civ.caution - 0.18);
      civ.unity = Math.min(1, civ.unity + 0.12);
      civ.science += 14;
      const chief = appointLeader(civ, this.state.year, 'dejó el poder en paz');
      this.logEvent('interno', `Cambio pacífico en ${civ.shortName}`, `${doves.name} llega al poder con ${chief.name} y ganas de entenderse. El gobierno ahora es ${moodFor(governmentAggression(civ))}.`, at);
    } else {
      civ.industry += 18;
      civ.unity = Math.max(0.28, civ.unity - 0.1);
      this.logEvent('interno', `Los magnates mandan en ${civ.shortName}`, 'Las grandes empresas deciden: más minas, más beneficios y más desigualdad.', at);
    }
  }

  /** Enemies can get tired of fighting when neither government is warlike. */
  private maybeOfferTruce(civ: Civilization, aggression: number, dtY: number, at: { x: number; y: number }): void {
    if (aggression > 0.46) return;
    for (const contact of Object.values(civ.knownContacts)) {
      if (!contact || contact.hostility < 0.6 || Math.random() >= dtY * 0.004) continue;
      const other = this.state.civilizations[contact.targetCivId];
      const back = other.knownContacts[civ.id];
      if (other.defeated || !back || governmentAggression(other) > 0.6) continue;
      for (const c of [contact, back]) {
        c.hostility = Math.min(c.hostility, 0.36);
        c.affinity = Math.max(c.affinity ?? 0, 0.05);
        c.activePact = 'no_agresion';
      }
      this.syncRelationLabels(civ, other);
      remember(civ, other.id, 'tregua', 0.45, `${other.shortName} aceptó una tregua`, 'aceptasteis la tregua', this.state.year);
      remember(other, civ.id, 'tregua', 0.55, `${civ.shortName} propuso dejar de pelear`, 'nos propusisteis dejar de pelear', this.state.year);
      this.logEvent('contacto', `Tregua entre ${civ.shortName} y ${other.shortName}`, `${civ.shortName} propone dejar de atacarse y ${other.shortName} acepta.`, { civId: civ.id, x: at.x, y: at.y, critical: true });
      return;
    }
  }

  private tryNextStage(civ: Civilization, home: StarSystem): void {
    if (civ.phase === LAST_STAGE || !isUnited(civ.politicalState) || stageProgress(civ) < 1) return;
    const worlds = civ.inhabitedSystemIds.length;
    let next = (civ.phase + 1) as CivPhase;
    if (worlds < STAGES[next].worldsToEnter) return;
    // Games from before these stages existed may qualify for several: they are announced once
    while (next < LAST_STAGE && civ.kardashev >= STAGES[next].end && worlds >= STAGES[(next + 1) as CivPhase].worldsToEnter) {
      next = (next + 1) as CivPhase;
    }
    const stage = STAGES[next];

    civ.phase = next;
    civ.unity = Math.min(1, civ.unity + 0.1);
    this.logEvent('interno', `${civ.name} entra en una nueva etapa: ${stage.name}`, stage.summary, {
      civId: civ.id,
      systemId: home.id,
      x: home.x,
      y: home.y,
      critical: true,
    });
    this.queueCouncil(civ.id, `Nueva etapa alcanzada: ${stage.name}`);

    if (next >= 5 && !this.state.wormholes.some((w) => w.systemAId === home.id || w.systemBId === home.id)) {
      // Its first great work: a shortcut from the capital to its most distant world
      const far = civ.inhabitedSystemIds
        .map((id) => this.getStar(id))
        .filter((s): s is StarSystem => s !== undefined && s.id !== home.id && !s.collapsedType)
        .sort((a, b) => Math.hypot(b.x - home.x, b.y - home.y) - Math.hypot(a.x - home.x, a.y - home.y))[0];
      if (far) this.createWormhole(home.id, far.id);
    }
  }

  private recountCivAssets(civ: Civilization): void {
    let st = 0;
    let tel = 0;
    let har = 0;
    for (const sid of civ.inhabitedSystemIds) {
      const sys = this.getStar(sid);
      if (!sys) continue;
      st += sys.orbitalStations;
      tel += sys.spaceTelescopes;
      har += sys.asteroidHarvesters;
    }
    civ.stationsTotal = st;
    civ.telescopesTotal = tel;
    civ.harvestersTotal = har;
  }

  /** Passive optical telescopes inspect ancient light arriving from neighboring systems */
  private runPassiveSpectroscopy(civ: Civilization): void {
    const home = this.getStar(civ.homeSystemId);
    if (!home) return;
    const baseRange = civ.phase === 1 ? 520 : civ.phase === 2 ? 1150 : 6800;
    const rangeBonus = Math.min(2600, civ.telescopesTotal * 120 + (civ.doctrine === 'cientifica' ? 500 : 0));
    const maxRange = baseRange + rangeBonus;

    for (const otherId of CIV_IDS) {
      if (otherId === civ.id) continue;
      const other = this.state.civilizations[otherId];
      if (other.defeated) continue;

      for (const sid of other.inhabitedSystemIds) {
        const targetStar = this.getStar(sid);
        if (!targetStar) continue;
        const dist = Math.hypot(targetStar.x - home.x, targetStar.y - home.y);
        if (dist > maxRange) continue;

        const targetPlanet = targetStar.planets.find((p) => p.homeworld);
        const cfc = targetPlanet?.cfcLevel ?? 0;
        const dyson = targetStar.dysonProgress;

        // Require full light-travel time c and significant industrial/megastructure signature
        const delayYears = dist * LY_PER_UNIT;
        if (this.state.year < delayYears) continue;

        let method: 'espectroscopia' | 'dyson_ir' | null = null;
        let strength = 0;
        if (dyson >= 0.3) {
          method = 'dyson_ir';
          strength = dyson * 1.1;
        } else if (cfc >= 0.58) {
          method = 'espectroscopia';
          strength = cfc * 0.78;
        }
        if (!method) continue;

        // Dense molecular nebula attenuates optical spectroscopy!
        const blockedByNebula = this.state.nebulae.some((n) =>
          segmentCircleAttenuation(home.x, home.y, targetStar.x, targetStar.y, n.x, n.y, n.radius * 0.92)
        );
        if (blockedByNebula && method === 'espectroscopia') continue;

        const confidence = Math.min(0.96, Math.max(0.35, strength * (1 - dist / (maxRange * 1.25))));
        const prev = civ.knownContacts[otherId];
        const isFirstEver = Object.keys(civ.knownContacts).length === 0 && !prev;
        if (!prev || (method === 'dyson_ir' && prev.method === 'espectroscopia')) {
          civ.knownContacts[otherId] = {
            targetCivId: otherId,
            firstDetectedYear: prev?.firstDetectedYear ?? this.state.year,
            lastKnownX: targetStar.x,
            lastKnownY: targetStar.y,
            method,
            confidence,
            lightDelayYears: delayYears,
            hostility: prev?.hostility ?? (civ.doctrine === 'cautelosa' ? 0.65 : 0.28),
            affinity: prev?.affinity ?? (civ.doctrine === 'cientifica' ? 0.15 : civ.doctrine === 'cautelosa' ? -0.2 : 0),
          };
          this.logEvent(
            'deteccion',
            isFirstEver
              ? `¡PRIMER CONTACTO! ${civ.name} descubre vida artificial`
              : method === 'dyson_ir'
              ? `${civ.name}: exceso infrarrojo detectado`
              : `${civ.name}: firma CFC por espectroscopia`,
            method === 'dyson_ir'
              ? `Telescopios de ${civ.shortName} registran megaestructuras artificiales en ${targetStar.catalogName} (${Math.round(delayYears)} años luz).`
              : `Análisis espectral confirma tecnología artificial por primera vez desde ${targetStar.catalogName} (${Math.round(delayYears)} años de retardo).`,
            { civId: civ.id, systemId: targetStar.id, x: targetStar.x, y: targetStar.y, critical: !prev }
          );
          if (isFirstEver) {
            this.pendingTriggers[civ.id] =
              `¡PRIMER CONTACTO ABSOLUTO EN LA HISTORIA DE TU ESPECIE! Durante siglos creíais estar completamente solos en el cosmos, pero acabáis de descubrir una firma artificial real (${method}) en ${targetStar.catalogName} a ${Math.round(delayYears)} años luz.`;
          } else {
            this.queueCouncil(civ.id, `Detección por ${method} en ${targetStar.catalogName} a ${Math.round(delayYears)} años luz`);
          }
        }
      }
    }
  }

  private emitSignal(params: {
    kind: SignalWaveKind;
    originCivId: CivId | null;
    originSystemId: string;
    x: number;
    y: number;
    maxRadius: number;
    power: number;
    color: string;
    targetSystemId?: string;
    targetCivId?: CivId;
    targetAngle?: number;
    beamHalfWidth?: number;
    message?: string;
    viaWormholeId?: string;
  }): void {
    this.state.signals.push({
      id: `sig-${Math.round(this.state.year)}-${Math.random().toString(36).slice(2, 7)}`,
      kind: params.kind,
      originCivId: params.originCivId,
      originSystemId: params.originSystemId,
      originX: params.x,
      originY: params.y,
      targetSystemId: params.targetSystemId,
      targetCivId: params.targetCivId,
      targetAngle: params.targetAngle,
      beamHalfWidth: params.beamHalfWidth,
      radius: 4,
      maxRadius: params.maxRadius,
      power: params.power,
      color: params.color,
      createdYear: this.state.year,
      message: params.message,
      viaWormholeId: params.viaWormholeId,
      detectedBy: [],
      maskedLoggedBy: [],
    });
  }

  private isKnownToAll(civId: CivId): boolean {
    return CIV_IDS.every((id) => {
      const civ = this.state.civilizations[id];
      return id === civId || civ.defeated || (civ.knownContacts[civId]?.confidence ?? 0) >= 0.68;
    });
  }

  private updateSignals(dtY: number): void {
    const alive: typeof this.state.signals = [];
    const oldNews = new Set(CIV_IDS.filter((id) => this.isKnownToAll(id)));

    // Positions of each civilization's systems, plus a circle around them: a wavefront that
    // misses the circle cannot touch any of the systems
    interface Territory { systems: StarSystem[]; x: number; y: number; radius: number }
    const territories: Partial<Record<CivId, Territory>> = {};
    for (const civId of CIV_IDS) {
      const civ = this.state.civilizations[civId];
      if (civ.defeated) continue;
      const systems = civ.inhabitedSystemIds.map((id) => this.getStar(id)).filter((s): s is StarSystem => Boolean(s));
      if (systems.length === 0) continue;
      const x = systems.reduce((sum, s) => sum + s.x, 0) / systems.length;
      const y = systems.reduce((sum, s) => sum + s.y, 0) / systems.length;
      const radius = Math.max(...systems.map((s) => Math.hypot(s.x - x, s.y - y))) + ROUNDING_MARGIN;
      territories[civId] = { systems, x, y, radius };
    }
    const portals: Array<{ id: string; from: StarSystem; to: StarSystem }> = [];
    for (const wh of this.state.wormholes) {
      const from = this.getStar(wh.systemAId);
      const to = this.getStar(wh.systemBId);
      if (from && to) portals.push({ id: wh.id, from, to });
    }

    for (const sig of this.state.signals) {
      const prevR = sig.radius;
      sig.radius += SPEED_OF_LIGHT_UNITS_PER_YEAR * dtY;

      // Instant Einstein-Rosen relay for non-wormhole signals crossing a portal system
      // Copies through a wormhole only matter while somebody can still discover who is behind them
      const worthRelaying = !sig.originCivId || !oldNews.has(sig.originCivId);
      if (!sig.viaWormholeId && sig.kind !== 'supernova_front' && worthRelaying) {
        for (const { id, from, to } of portals) {
          if (from.id === sig.originSystemId) continue;
          const dA = Math.hypot(from.x - sig.originX, from.y - sig.originY);
          if (dA >= prevR && dA <= sig.radius) {
            this.emitSignal({
              kind: sig.kind,
              originCivId: sig.originCivId,
              originSystemId: to.id,
              x: to.x,
              y: to.y,
              maxRadius: sig.maxRadius * 0.75,
              power: sig.power * 0.9,
              color: sig.color,
              message: sig.message,
              viaWormholeId: id,
            });
          }
        }
      }

      // Too faint for anybody by now. It is kept because a wormhole opened later can still relay it
      const spent =
        (sig.kind === 'laser_beam' || sig.kind === 'dyson_ir') &&
        sig.power * signalGain(sig.kind) < BEST_DETECTION_THRESHOLD * prevR * prevR;

      // Cheap squared-distance filter; the exact check runs only on the few that pass it
      const nearSq = Math.max(0, prevR - ROUNDING_MARGIN) ** 2;
      const farSq = (sig.radius + ROUNDING_MARGIN) ** 2;

      // Check wavefront arrival at civilization systems
      for (const civId of CIV_IDS) {
        if (spent) break;
        if (civId === sig.originCivId || sig.detectedBy.includes(civId)) continue;
        const civ = this.state.civilizations[civId];
        const area = territories[civId];
        if (!area) continue;
        const toArea = Math.hypot(area.x - sig.originX, area.y - sig.originY);
        if (sig.radius < toArea - area.radius || prevR > toArea + area.radius) continue;

        for (const st of area.systems) {
          const dx = st.x - sig.originX;
          const dy = st.y - sig.originY;
          const distSq = dx * dx + dy * dy;
          if (distSq < nearSq || distSq > farSq) continue;
          const dist = Math.hypot(dx, dy);
          if (dist < prevR || dist > sig.radius) continue;

          // Laser beam directional check
          if (sig.kind === 'laser_beam' && sig.targetAngle !== undefined) {
            const actualAngle = Math.atan2(st.y - sig.originY, st.x - sig.originX);
            if (angleDiff(actualAngle, sig.targetAngle) > (sig.beamHalfWidth ?? 0.14)) {
              continue;
            }
          }

          // Supernova lethal radiation front!
          if (sig.kind === 'supernova_front') {
            sig.detectedBy.push(civId);
            civ.unity = Math.min(1, civ.unity + 0.15);
            civ.caution = Math.min(1, civ.caution + 0.12);
            shiftTechnology(civ, -0.15);
            if (civ.phase < 3) {
              civ.politicalState = 'Crisis Climática';
              civ.crisisTimerYears = 25;
            }
            this.logEvent(
              'crisis',
              `Onda de supernova alcanza a ${civ.name}`,
              `La luz de una estrella que explotó a ${Math.round(dist * LY_PER_UNIT)} años luz llega a ${st.catalogName} y quema su atmósfera.`,
              { civId, systemId: st.id, x: st.x, y: st.y, critical: true }
            );
            this.queueCouncil(civId, `Impacto de onda de radiación de supernova en ${st.catalogName}`);
            break;
          }

          // Check pulsar electromagnetic masking
          const maskedByPulsar =
            (sig.kind === 'radio_leak' || sig.kind === 'radar_burst') &&
            this.state.pulsars.some(
              (p) =>
                Math.hypot(p.x - sig.originX, p.y - sig.originY) < p.maskRadius ||
                Math.hypot(p.x - st.x, p.y - st.y) < p.maskRadius
            );

          // Check molecular nebula attenuation
          const nebulaAtten = this.state.nebulae.some((n) =>
            segmentCircleAttenuation(sig.originX, sig.originY, st.x, st.y, n.x, n.y, n.radius * 0.9)
          );

          // Realistic inverse-square attenuation (focused lasers & Dyson IR reach intergalactic spans)
          const inverseSq = Math.min(1, (sig.power * signalGain(sig.kind)) / Math.max(2000, dist * dist));
          const threshold = civ.phase === 1 ? 0.38 : civ.phase === 2 ? 0.22 : BEST_DETECTION_THRESHOLD;
          const effectiveStrength = inverseSq * (maskedByPulsar ? 0.18 : 1) * (nebulaAtten ? 0.35 : 1);

          if (effectiveStrength < threshold) {
            if (maskedByPulsar && !sig.maskedLoggedBy.includes(civId) && sig.kind === 'radar_burst') {
              sig.maskedLoggedBy.push(civId);
              this.logEvent(
                'exotico',
                `Púlsar enmascara pulso cercano a ${civ.shortName}`,
                `Ruido electromagnético sincrotrón ocultó el eco de radar originado a ${Math.round(dist * LY_PER_UNIT)} años luz.`,
                { civId, x: st.x, y: st.y }
              );
            }
            continue;
          }

          // Signal detected!
          sig.detectedBy.push(civId);
          if (!sig.originCivId) continue;

          const delayLy = dist * LY_PER_UNIT;
          const method =
            sig.kind === 'laser_beam'
              ? 'laser'
              : sig.kind === 'dyson_ir'
              ? 'dyson_ir'
              : sig.kind === 'cfc_light'
              ? 'espectroscopia'
              : 'radar';

          const prev = civ.knownContacts[sig.originCivId];
          const isFirstEver = Object.keys(civ.knownContacts).length === 0 && !prev;
          civ.knownContacts[sig.originCivId] = {
            targetCivId: sig.originCivId,
            firstDetectedYear: prev?.firstDetectedYear ?? this.state.year,
            lastKnownX: sig.originX,
            lastKnownY: sig.originY,
            // Heat seen from afar says less than what was learned by talking or meeting
            method: prev && method === 'dyson_ir' ? prev.method : method,
            confidence: Math.min(0.99, Math.max(prev?.confidence ?? 0, sig.kind === 'laser_beam' ? 0.96 : sig.kind === 'radar_burst' ? 0.88 : 0.68)),
            lightDelayYears: delayLy,
            hostility: prev?.hostility ?? (civ.doctrine === 'cautelosa' ? 0.6 : 0.3),
            affinity: prev?.affinity ?? (civ.doctrine === 'cientifica' ? 0.15 : civ.doctrine === 'cautelosa' ? -0.2 : 0),
            lastMessageReceived: sig.message ?? prev?.lastMessageReceived,
            lastMessageYear: sig.message ? this.state.year : prev?.lastMessageYear,
          };

          // Seeing again what is already known is not news, and neither is every message of a conversation
          const recentlyHeard = prev?.lastMessageYear !== undefined && this.state.year - prev.lastMessageYear < 150;
          if (prev && (sig.kind === 'dyson_ir' || sig.kind === 'cfc_light' || (sig.message && recentlyHeard))) break;

          this.logEvent(
            sig.kind === 'laser_beam' ? 'contacto' : 'deteccion',
            isFirstEver
              ? `¡PRIMER CONTACTO! ${civ.name} rompe el silencio cósmico`
              : sig.kind === 'laser_beam'
              ? `${civ.name} recibe mensaje láser`
              : sig.kind === 'radar_burst'
              ? `${civ.name} capta pulso de radar`
              : `${civ.name} detecta firma ${method}`,
            sig.message
              ? `Haz coherente decodificado desde ${Math.round(delayLy)} años luz: «${sig.message}»`
              : `Señal (${sig.kind.replace('_', ' ')}) captada en ${st.catalogName} tras ${Math.round(delayLy)} años de viaje a velocidad c.`,
            {
              civId,
              systemId: st.id,
              x: st.x,
              y: st.y,
              critical: !prev,
            }
          );

          if (isFirstEver) {
            this.pendingTriggers[civId] = sig.message
              ? `¡PRIMER CONTACTO ABSOLUTO EN LA HISTORIA DE TU ESPECIE! Creíais estar solos y acabáis de recibir un mensaje láser real a ${Math.round(delayLy)} años luz: "${sig.message}"`
              : `¡PRIMER CONTACTO ABSOLUTO EN LA HISTORIA DE TU ESPECIE! Tras creer durante siglos que erais la única civilización del universo, acabáis de interceptar una señal artificial (${sig.kind}) a ${Math.round(delayLy)} años luz.`;
          } else {
            this.queueCouncil(
              civId,
              sig.message
                ? `Mensaje láser recibido (${Math.round(delayLy)} años luz): "${sig.message}"`
                : `Detección de pulso ${sig.kind} a ${Math.round(delayLy)} años luz`
            );
          }
          break;
        }
      }

      if (sig.radius < sig.maxRadius) {
        alive.push(sig);
      }
    }
    this.state.signals = alive;
  }

  private launchExpansionMission(civ: Civilization): boolean {
    if (civ.politicalState === 'Guerra Civil') return false;
    // Worlds already governed plus those on their way cannot exceed what this stage can manage
    const onTheWay = new Set<string>();
    for (const v of this.state.vessels) {
      if (v.civId === civ.id && (v.kind === 'colony' || v.kind === 'von_neumann')) onTheWay.add(v.toSystemId);
    }
    if (civ.inhabitedSystemIds.length + onTheWay.size >= STAGES[civ.phase].maxWorlds) return false;

    const mineralCost = 42;
    const energyCost = 24;
    if ((civ.minerals ?? 0) < mineralCost || (civ.energy ?? 0) < energyCost) {
      return false;
    }

    const origins = civ.inhabitedSystemIds
      .map((id) => this.getStar(id))
      .filter((s): s is StarSystem => s !== undefined && !s.collapsedType);
    if (origins.length === 0) return false;
    const origin = origins[Math.floor(Math.random() * origins.length)];

    // Single O(N) pass: prefer unowned neighbor with highest remaining mineral reserve per distance
    let target: StarSystem | undefined;
    let bestScore = Infinity;
    for (const s of this.state.stars) {
      if (s.ownerId || s.collapsedType || s.id === origin.id || onTheWay.has(s.id) || (s.mineralRemaining ?? 1) <= 40) continue;
      const dist = Math.hypot(s.x - origin.x, s.y - origin.y);
      const score = dist / (0.6 + s.richness);
      if (score < bestScore) {
        bestScore = score;
        target = s;
      }
    }
    if (!target) return false;

    civ.minerals = Math.max(0, (civ.minerals ?? 0) - mineralCost);
    civ.energy = Math.max(0, (civ.energy ?? 0) - energyCost);

    const kind = civ.doctrine === 'industrial' ? 'von_neumann' : 'colony';
    const engine = civ.phase <= 3 ? 1 : civ.phase === 4 ? 1.4 : civ.phase === 5 ? 1.7 : 2;
    const speedC = (kind === 'von_neumann' ? 0.24 + Math.random() * 0.14 : 0.16 + Math.random() * 0.12) * engine;
    const speedUnits = speedC * SPEED_OF_LIGHT_UNITS_PER_YEAR;
    const angle = Math.atan2(target.y - origin.y, target.x - origin.x);

    const seq = String(this.state.vessels.filter((v) => v.civId === civ.id).length + civ.inhabitedSystemIds.length).padStart(2, '0');
    const name =
      kind === 'von_neumann'
        ? `Sonda ${civ.shortName}-${seq}`
        : `Colonia ${civ.shortName}-${seq}`;
    const mission = kind === 'von_neumann' ? 'Explorando y replicando' : 'Colonizando';

    this.state.vessels.push({
      id: `v-${civ.id}-${Math.round(this.state.year)}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      mission,
      kind,
      civId: civ.id,
      fromSystemId: origin.id,
      toSystemId: target.id,
      x: origin.x,
      y: origin.y,
      vx: Math.cos(angle) * speedUnits,
      vy: Math.sin(angle) * speedUnits,
      speedC,
      shielded: civ.kardashev >= 1.35,
      trail: [{ x: origin.x, y: origin.y }],
      launchedYear: this.state.year,
      arrived: false,
      destroyed: false,
    });
    return true;
  }

  private launchRKV(civ: Civilization, targetCivId: CivId): boolean {
    if (civ.politicalState === 'Guerra Civil') return false;
    const mineralCost = 85;
    const energyCost = 65;
    if ((civ.minerals ?? 0) < mineralCost || (civ.energy ?? 0) < energyCost) {
      this.logEvent(
        'interno',
        `${civ.shortName} cancela lanzamiento RKV`,
        'Quería atacar, pero no le quedan minerales o energía suficientes.',
        { civId: civ.id }
      );
      return false;
    }

    const origin = this.getStar(civ.homeSystemId);
    const contact = civ.knownContacts[targetCivId];
    if (!origin || !contact) return false;

    const targetStar =
      this.state.stars
        .filter((s) => s.ownerId === targetCivId)
        .sort(
          (a, b) =>
            Math.hypot(a.x - contact.lastKnownX, a.y - contact.lastKnownY) -
            Math.hypot(b.x - contact.lastKnownX, b.y - contact.lastKnownY)
        )[0] ?? this.getStar(this.state.civilizations[targetCivId].homeSystemId);

    if (!targetStar) return false;

    civ.minerals = Math.max(0, (civ.minerals ?? 0) - mineralCost);
    civ.energy = Math.max(0, (civ.energy ?? 0) - energyCost);

    const speedC = 0.72;
    const speedUnits = speedC * SPEED_OF_LIGHT_UNITS_PER_YEAR;
    const angle = Math.atan2(targetStar.y - origin.y, targetStar.x - origin.x);

    this.state.vessels.push({
      id: `rkv-${civ.id}-${Math.round(this.state.year)}`,
      name: `RKV ${civ.shortName}-${String(Math.floor(this.state.year % 99)).padStart(2, '0')}`,
      mission: 'Impacto relativista',
      kind: 'rkv',
      civId: civ.id,
      fromSystemId: origin.id,
      toSystemId: targetStar.id,
      x: origin.x,
      y: origin.y,
      vx: Math.cos(angle) * speedUnits,
      vy: Math.sin(angle) * speedUnits,
      speedC,
      shielded: true,
      trail: [{ x: origin.x, y: origin.y }],
      launchedYear: this.state.year,
      arrived: false,
      destroyed: false,
    });

    this.logEvent(
      'crisis',
      `${civ.name} lanza RKV relativista`,
      `El proyectil va hacia ${targetStar.catalogName} a casi tres cuartos de la velocidad de la luz.`,
      { civId: civ.id, systemId: targetStar.id, x: origin.x, y: origin.y, critical: true }
    );
    return true;
  }

  private updateVessels(dtY: number): void {
    const active: typeof this.state.vessels = [];

    for (const v of this.state.vessels) {
      if (v.arrived || v.destroyed) continue;
      const target = this.getStar(v.toSystemId);
      if (!target) {
        v.destroyed = true;
        continue;
      }

      // Wormhole fast-transit check for probes/colony ships
      if (v.kind !== 'asteroid' && v.fromSystemId) {
        const wh = this.state.wormholes.find(
          (w) =>
            (w.systemAId === v.fromSystemId && w.systemBId === v.toSystemId) ||
            (w.systemBId === v.fromSystemId && w.systemAId === v.toSystemId)
        );
        if (wh && Math.hypot(v.x - target.x, v.y - target.y) > 40) {
          v.x = target.x;
          v.y = target.y;
        }
      }

      // Steer gently toward moving target star + steer around black holes if shielded
      let dx = target.x - v.x;
      let dy = target.y - v.y;
      let dist = Math.hypot(dx, dy);
      if (dist < 1e-4) dist = 1e-4;

      const desiredSpeed = v.speedC * SPEED_OF_LIGHT_UNITS_PER_YEAR;
      let dirX = dx / dist;
      let dirY = dy / dist;

      // Gravitational deflection from black holes
      for (const bh of this.state.blackHoles) {
        const bx = bh.x - v.x;
        const by = bh.y - v.y;
        const bDist = Math.hypot(bx, by);
        if (bDist < bh.eventHorizonRadius + 2 && v.kind !== 'asteroid') {
          v.destroyed = true;
          if (v.civId) {
            this.state.civilizations[v.civId].shipsLostToBH += 1;
            this.logEvent(
              'exotico',
              `Nave de ${this.state.civilizations[v.civId].shortName} destruida`,
              `Sonda sin blindaje suficiente capturada por el horizonte de sucesos de ${bh.name}.`,
              { civId: v.civId, x: bh.x, y: bh.y }
            );
          }
          break;
        }
        if (bDist < bh.gravityRadius) {
          const pull = (1 - bDist / bh.gravityRadius) * (v.shielded ? -0.42 : 0.48);
          dirX += (bx / Math.max(1, bDist)) * pull;
          dirY += (by / Math.max(1, bDist)) * pull;
        }
      }
      if (v.destroyed) continue;

      const dLen = Math.hypot(dirX, dirY) || 1;
      v.vx = (dirX / dLen) * desiredSpeed;
      v.vy = (dirY / dLen) * desiredSpeed;

      // Nebula slight drag for solar sails
      const inNebula = this.state.nebulae.some((n) => Math.hypot(v.x - n.x, v.y - n.y) < n.radius * 0.85);
      const drag = inNebula && v.kind !== 'rkv' && v.kind !== 'asteroid' ? 0.65 : 1.0;

      v.x += v.vx * drag * dtY;
      v.y += v.vy * drag * dtY;

      // Keep crisp trail
      const lastPt = v.trail[v.trail.length - 1];
      if (!lastPt || Math.hypot(v.x - lastPt.x, v.y - lastPt.y) > 8) {
        v.trail.push({ x: v.x, y: v.y });
        if (v.trail.length > 26) v.trail.shift();
      }

      // Arrival check
      if (Math.hypot(target.x - v.x, target.y - v.y) <= Math.max(8, desiredSpeed * dtY * 1.15)) {
        v.arrived = true;
        this.handleVesselArrival(v, target);
      } else {
        active.push(v);
      }
    }

    this.state.vessels = active;
  }

  /** Leaves a trace of an attack for the map, and a crater when it hits the ground. */
  private recordStrike(kind: StrikeKind, v: typeof this.state.vessels[number], target: StarSystem): void {
    const world =
      target.planets.find((p) => p.homeworld) ??
      target.planets.find((p) => p.habitable) ??
      target.planets.find((p) => p.kind !== 'gigante_gaseoso');
    const speed = Math.hypot(v.vx, v.vy) || 1;
    const strikes = (this.state.strikes ??= []);
    strikes.unshift({
      id: `golpe-${Math.round(this.state.year)}-${Math.random().toString(36).slice(2, 7)}`,
      year: this.state.year,
      kind,
      systemId: target.id,
      planetId: world?.id,
      attackerId: v.civId ?? undefined,
      defenderId: target.ownerId ?? undefined,
      dirX: v.vx / speed,
      dirY: v.vy / speed,
    });
    if (strikes.length > 40) strikes.length = 40;
    if (world && kind !== 'defensa') {
      const size = kind === 'impacto' ? 0.15 + Math.random() * 0.1 : 0.07 + Math.random() * 0.05;
      const scars = (world.scars ??= []);
      scars.push({ year: this.state.year, seed: Math.floor(Math.random() * 1e6), size });
      if (scars.length > 5) scars.shift();
    }
  }

  private handleVesselArrival(v: typeof this.state.vessels[number], target: StarSystem): void {
    // 1. Redirected Asteroid -> triggers MASSIVE emergency planetary radar pulse at speed c!
    if (v.kind === 'asteroid') {
      const owner = target.ownerId ? this.state.civilizations[target.ownerId] : null;
      if (owner) {
        this.emitSignal({
          kind: 'radar_burst',
          originCivId: owner.id,
          originSystemId: target.id,
          x: target.x,
          y: target.y,
          maxRadius: 3000,
          power: 1.55,
          color: '#38BDF8',
        });
        owner.unity = Math.min(1, owner.unity + 0.09);
        this.logEvent(
          'intervencion',
          `Radares de emergencia en ${target.catalogName}`,
          `${owner.name} desvía el asteroide, pero ha tenido que encender todos sus radares. Ahora cualquiera puede haberla oído.`,
          { civId: owner.id, systemId: target.id, x: target.x, y: target.y, critical: true }
        );
        this.queueCouncil(owner.id, `Defensa planetaria activada por asteroide en ${target.catalogName}; fuga de radar inevitable.`);
      } else {
        this.recordStrike('asteroide', v, target);
        this.logEvent(
          'intervencion',
          `Impacto de asteroide en ${target.catalogName}`,
          'Allí no vive nadie. Queda un cráter más y una nube de polvo.',
          { systemId: target.id, x: target.x, y: target.y }
        );
      }
      return;
    }

    // 2. Relativistic Kill Vehicle impact
    if (v.kind === 'rkv' && v.civId) {
      const attacker = this.state.civilizations[v.civId];
      const victimId = target.ownerId;
      if (victimId && victimId !== v.civId) {
        const victim = this.state.civilizations[victimId];
        const shield = Math.min(0.92, (victim.phase === 6 ? 0.6 : victim.phase === 5 ? 0.35 : 0) + (v.warned ? 0.6 : 0));
        if (Math.random() < shield) {
          this.recordStrike('defensa', v, target);
          remember(victim, attacker.id, 'ataque', -0.55, `${attacker.shortName} intentó destruir ${target.catalogName}`, `intentasteis destruir ${target.catalogName}`, this.state.year);
          this.logEvent(
            'crisis',
            `${victim.shortName} para un ataque de ${attacker.shortName}`,
            `Las defensas de ${target.catalogName} desvían el proyectil en el último momento.`,
            { civId: victim.id, systemId: target.id, x: target.x, y: target.y }
          );
          return;
        }
        // Being attacked hardens even the most peaceful
        stirAggression(victim, 0.05);
        this.recordStrike('impacto', v, target);
        const capital = target.id === victim.homeSystemId;
        remember(victim, attacker.id, 'ataque', capital ? -1 : -0.8, `${attacker.shortName} destruyó ${target.catalogName}`, `destruisteis ${target.catalogName}`, this.state.year);
        if (capital && victim.leader && Math.random() < 0.7) {
          appointLeader(victim, this.state.year, `murió en el ataque de ${attacker.shortName}`);
        }
        target.dysonProgress = 0;
        target.orbitalStations = 0;
        target.outpostLevel = 0;
        target.ownerId = null;
        victim.inhabitedSystemIds = victim.inhabitedSystemIds.filter((id) => id !== target.id);
        this.recountCivAssets(victim);
        victim.caution = Math.min(1, victim.caution + 0.25);

        if (victim.knownContacts[attacker.id]) {
          victim.knownContacts[attacker.id]!.hostility = 1;
        }
        if (victim.inhabitedSystemIds.length === 0) {
          victim.defeated = true;
        }

        this.logEvent(
          'crisis',
          `Impacto RKV en ${target.catalogName}`,
          `El proyectil de ${attacker.name} arrasa todo lo que ${victim.name} había construido allí.`,
          { civId: victim.id, systemId: target.id, x: target.x, y: target.y, critical: true }
        );
        if (!victim.defeated) {
          this.queueCouncil(victim.id, `¡Impacto relativista enemigo en ${target.catalogName}!`);
        }
      }
      return;
    }

    // 3. Colony ship / Von Neumann probe arrival
    if (v.civId && !target.collapsedType) {
      const civ = this.state.civilizations[v.civId];
      if (!target.ownerId) {
        target.ownerId = civ.id;
        target.outpostLevel = v.kind === 'von_neumann' ? 0.85 : 0.6;
        target.orbitalStations = 1;
        target.spaceTelescopes = 1;
        target.asteroidHarvesters = v.kind === 'von_neumann' ? 2 : 1;
        civ.inhabitedSystemIds.push(target.id);
        this.recountCivAssets(civ);

        this.logEvent(
          'expansion',
          `${civ.name} coloniza ${target.catalogName}`,
          v.kind === 'von_neumann'
            ? 'Una sonda llega sola y empieza a fabricar copias de sí misma. Ya hay una colonia.'
            : 'Tras un viaje de generaciones, los colonos bajan de la nave y fundan su primer pueblo.',
          { civId: civ.id, systemId: target.id, x: target.x, y: target.y }
        );
      } else if (target.ownerId !== v.civId) {
        // Unplanned border encounter when a probe reaches an already claimed system!
        const rival = this.state.civilizations[target.ownerId];
        const prevA = civ.knownContacts[rival.id];
        const isFirstA = Object.keys(civ.knownContacts).length === 0 && !prevA;
        civ.knownContacts[rival.id] = {
          targetCivId: rival.id,
          firstDetectedYear: prevA?.firstDetectedYear ?? this.state.year,
          lastKnownX: target.x,
          lastKnownY: target.y,
          method: 'radar',
          confidence: 0.98,
          lightDelayYears: 0,
          hostility: Math.min(1, (prevA?.hostility ?? 0.35) + 0.24),
          affinity: prevA?.affinity ?? (civ.doctrine === 'cientifica' ? 0.05 : -0.15),
        };
        const prevB = rival.knownContacts[civ.id];
        const isFirstB = Object.keys(rival.knownContacts).length === 0 && !prevB;
        rival.knownContacts[civ.id] = {
          targetCivId: civ.id,
          firstDetectedYear: prevB?.firstDetectedYear ?? this.state.year,
          lastKnownX: target.x,
          lastKnownY: target.y,
          method: 'radar',
          confidence: 0.98,
          lightDelayYears: 0,
          hostility: Math.min(1, (prevB?.hostility ?? 0.35) + 0.26),
          affinity: prevB?.affinity ?? (rival.doctrine === 'cientifica' ? 0.05 : -0.18),
        };
        this.syncRelationLabels(civ, rival);
        this.logEvent(
          'contacto',
          isFirstA || isFirstB
            ? `¡PRIMER CONTACTO! Choque en ${target.catalogName}`
            : `Escaramuza fronteriza en ${target.catalogName}`,
          `Una ${v.kind === 'von_neumann' ? 'sonda' : 'nave colonial'} de ${civ.shortName} irrumpió en territorio de ${rival.shortName} y fue interceptada.`,
          { civId: rival.id, systemId: target.id, x: target.x, y: target.y, critical: true }
        );
        if (isFirstA) {
          this.pendingTriggers[civ.id] =
            `¡PRIMER CONTACTO ABSOLUTO EN LA HISTORIA DE TU ESPECIE! Vuestra nave exploradora en ${target.catalogName} acaba de encontrarse cara a cara con infraestructura artificial desconocida cuando creíais estar completamente solos en el universo.`;
        }
        if (isFirstB) {
          this.pendingTriggers[rival.id] =
            `¡PRIMER CONTACTO ABSOLUTO EN LA HISTORIA DE TU ESPECIE! Sensores defensivos en ${target.catalogName} acaban de interceptar una nave no humana cuando creíais ser la única inteligencia del cosmos.`;
        }
        this.queueNegotiation(
          rival.id,
          civ.id,
          `Incidente fronterizo en ${target.catalogName} (intrusión de flota)`
        );
      }
    }
  }

  private updateWormholes(): void {
    for (const wh of this.state.wormholes) {
      const sa = this.getStar(wh.systemAId);
      const sb = this.getStar(wh.systemBId);
      if (!sa || !sb) continue;
      if (sa.ownerId && sb.ownerId && sa.ownerId !== sb.ownerId) {
        const civA = this.state.civilizations[sa.ownerId];
        const civB = this.state.civilizations[sb.ownerId];
        const isFirstA = Object.keys(civA.knownContacts).length === 0;
        const isFirstB = Object.keys(civB.knownContacts).length === 0;
        if (!civA.knownContacts[civB.id]) {
          civA.knownContacts[civB.id] = {
            targetCivId: civB.id,
            firstDetectedYear: this.state.year,
            lastKnownX: sb.x,
            lastKnownY: sb.y,
            method: 'gusano',
            confidence: 1,
            lightDelayYears: 0,
            hostility: civA.doctrine === 'cautelosa' ? 0.58 : 0.25,
            affinity: civA.doctrine === 'cientifica' ? 0.15 : civA.doctrine === 'cautelosa' ? -0.18 : 0,
          };
          civA.knownWormholes.push(wh.id);
          this.logEvent(
            'contacto',
            isFirstA
              ? `¡PRIMER CONTACTO! Puente ${wh.name} conecta a ${civA.shortName}`
              : `Contacto directo por puente ${wh.name}`,
            `${civA.name} observa en tiempo real a ${civB.name} a través de la anomalía Einstein-Rosen.`,
            { civId: civA.id, systemId: sb.id, x: sb.x, y: sb.y, critical: true }
          );
          if (isFirstA) {
            this.pendingTriggers[civA.id] =
              `¡PRIMER CONTACTO ABSOLUTO EN LA HISTORIA DE TU ESPECIE! Al abrirse el puente Einstein-Rosen ${wh.name}, observáis estupefactos otra civilización tecnológica viva al otro lado tras siglos creyendo estar completamente solos.`;
          } else {
            this.queueCouncil(civA.id, `Contacto visual instantáneo a través del agujero de gusano ${wh.name}`);
          }
        }
        if (!civB.knownContacts[civA.id]) {
          civB.knownContacts[civA.id] = {
            targetCivId: civA.id,
            firstDetectedYear: this.state.year,
            lastKnownX: sa.x,
            lastKnownY: sa.y,
            method: 'gusano',
            confidence: 1,
            lightDelayYears: 0,
            hostility: civB.doctrine === 'cautelosa' ? 0.58 : 0.25,
            affinity: civB.doctrine === 'cientifica' ? 0.15 : civB.doctrine === 'cautelosa' ? -0.18 : 0,
          };
          civB.knownWormholes.push(wh.id);
          if (isFirstB) {
            this.pendingTriggers[civB.id] =
              `¡PRIMER CONTACTO ABSOLUTO EN LA HISTORIA DE TU ESPECIE! Al abrirse el puente Einstein-Rosen ${wh.name}, observáis estupefactos otra civilización tecnológica viva al otro lado tras siglos creyendo estar completamente solos.`;
          } else {
            this.queueCouncil(civB.id, `Contacto visual instantáneo a través del agujero de gusano ${wh.name}`);
          }
        }
        this.syncRelationLabels(civA, civB);
      }
    }
  }

  private stepRandomEvents(dtY: number): void {
    this.randomEventCooldown -= dtY;
    if (this.randomEventCooldown > 0) return;
    this.randomEventCooldown = 26 + Math.random() * 44;

    const aliveCivs = CIV_IDS.map((id) => this.state.civilizations[id]).filter((c) => !c.defeated);
    if (aliveCivs.length === 0) return;

    const roll = Math.random();

    // 1. Natural Supernova on an unstable massive star (10%)
    if (roll < 0.1) {
      const unstable = this.state.stars.filter((s) => s.unstable && !s.collapsedType && !s.isHomeworld);
      if (unstable.length > 0) {
        const star = unstable[Math.floor(Math.random() * unstable.length)];
        this.triggerSupernova(star.id);
        for (const civ of aliveCivs) {
          const contactIds = Object.keys(civ.knownContacts) as CivId[];
          if (contactIds.length > 0 && Math.random() < 0.6) {
            this.queueNegotiation(
              civ.id,
              contactIds[0],
              `Emergencia de radiación por supernova en ${star.catalogName}`
            );
            break;
          }
        }
        return;
      }
    }

    // 2. Rogue Comet / Asteroid Swarm (12%)
    if (roll < 0.22) {
      const candidates =
        Math.random() < 0.6
          ? this.state.stars.filter((s) => Boolean(s.ownerId) && !s.collapsedType)
          : this.state.stars.filter((s) => !s.collapsedType);
      if (candidates.length > 0) {
        const target = candidates[Math.floor(Math.random() * candidates.length)];
        const count = Math.random() < 0.35 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          this.triggerAsteroid(target.id);
        }
        return;
      }
    }

    // 3. Spontaneous Ancient Derelict Discovery (9%)
    if (roll < 0.31) {
      const candidates = this.state.stars.filter((s) => !s.collapsedType && s.derelictCount === 0);
      if (candidates.length > 0) {
        const target = candidates[Math.floor(Math.random() * candidates.length)];
        target.derelictCount += 1;
        this.logEvent(
          'exotico',
          `Anomalía silenciosa en ${target.catalogName}`,
          target.ownerId
            ? `Exploradores de ${this.state.civilizations[target.ownerId].shortName} detectan una cápsula antiquísima en órbita exterior.`
            : `Radar de espacio profundo localiza una reliquia a la deriva esperando dueño.`,
          { civId: target.ownerId ?? undefined, systemId: target.id, x: target.x, y: target.y }
        );
        return;
      }
    }

    // 4. Solar / Magnetar Flare Storm (10%)
    if (roll < 0.41) {
      const civ = aliveCivs[Math.floor(Math.random() * aliveCivs.length)];
      const sysId = civ.inhabitedSystemIds[Math.floor(Math.random() * civ.inhabitedSystemIds.length)];
      const star = this.getStar(sysId);
      if (star) {
        civ.science = Math.max(0, civ.science - 6);
        civ.unity = Math.max(0.2, civ.unity - 0.08);
        shiftTechnology(civ, -0.06);
        this.emitSignal({
          kind: 'radar_burst',
          originCivId: civ.id,
          originSystemId: star.id,
          x: star.x,
          y: star.y,
          maxRadius: 2100,
          power: 1.25,
          color: '#F59E0B',
        });
        this.logEvent(
          'crisis',
          `Tormenta estelar golpea ${star.catalogName}`,
          `Una eyección de masa coronal fríe satélites de ${civ.shortName} y lanza una llamarada de radio al vacío.`,
          { civId: civ.id, systemId: star.id, x: star.x, y: star.y }
        );
        return;
      }
    }

    // 5. Spontaneous Transient Einstein-Rosen Wormhole (7%, capped at 5, only after year 180)
    if (roll < 0.48 && this.state.wormholes.length < 5 && this.state.year > 180) {
      const pool = this.state.stars.filter((s) => !s.collapsedType);
      if (pool.length >= 2) {
        const a = pool[Math.floor(Math.random() * pool.length)];
        const crossGal = pool.filter((s) => s.id !== a.id && Math.hypot(s.x - a.x, s.y - a.y) > 2600);
        const far = crossGal.length > 0 ? crossGal : pool.filter((s) => s.id !== a.id && Math.hypot(s.x - a.x, s.y - a.y) > 950);
        if (far.length > 0) {
          const b = far[Math.floor(Math.random() * far.length)];
          this.createWormhole(a.id, b.id);
          return;
        }
      }
    }

    // 6. Empire Schism / Rebel Frontier Colony (11%)
    if (roll < 0.59) {
      const bigCivs = aliveCivs.filter((c) => c.inhabitedSystemIds.length >= 4);
      if (bigCivs.length > 0) {
        const civ = bigCivs[Math.floor(Math.random() * bigCivs.length)];
        const colonies = civ.inhabitedSystemIds
          .map((id) => this.getStar(id))
          .filter((s): s is StarSystem => s !== undefined && !s.isHomeworld && !s.collapsedType);
        if (colonies.length > 0) {
          const rebel = colonies[Math.floor(Math.random() * colonies.length)];
          rebel.ownerId = null;
          rebel.outpostLevel = Math.max(0.2, rebel.outpostLevel * 0.5);
          civ.inhabitedSystemIds = civ.inhabitedSystemIds.filter((id) => id !== rebel.id);
          civ.unity = Math.max(0.25, civ.unity - 0.14);
          this.recountCivAssets(civ);
          this.logEvent(
            'crisis',
            `Cisma rebelde en ${rebel.catalogName}`,
            `Los colonos se cansan de obedecer órdenes de ${civ.shortName}, que llegan con siglos de retraso.`,
            { civId: civ.id, systemId: rebel.id, x: rebel.x, y: rebel.y, critical: true }
          );
          const rivals = Object.keys(civ.knownContacts) as CivId[];
          if (rivals.length > 0) {
            this.queueNegotiation(
              rivals[0],
              civ.id,
              `Cisma rebelde en ${rebel.catalogName} y disputa por el sistema`
            );
          }
          return;
        }
      }
    }

    // 7. Coup / Leadership Mood Swing (11%)
    if (roll < 0.7) {
      const civ = aliveCivs[Math.floor(Math.random() * aliveCivs.length)];
      const home = this.getStar(civ.homeSystemId);
      this.changeGovernment(civ, governmentAggression(civ), home);
      return;
    }

    // 8. Engineering Hubris Accident (9%)
    if (roll < 0.79) {
      const civ = aliveCivs[Math.floor(Math.random() * aliveCivs.length)];
      const star = this.getStar(civ.inhabitedSystemIds[Math.floor(Math.random() * civ.inhabitedSystemIds.length)]);
      if (star) {
        if (star.dysonProgress > 0.1) {
          star.dysonProgress = Math.max(0.05, star.dysonProgress - 0.12);
        }
        civ.industry = Math.max(0, civ.industry - 8);
        this.emitSignal({
          kind: 'radar_burst',
          originCivId: civ.id,
          originSystemId: star.id,
          x: star.x,
          y: star.y,
          maxRadius: 2600,
          power: 1.5,
          color: '#FB7185',
        });
        this.logEvent(
          'crisis',
          `Accidente de orgullo en ${star.catalogName}`,
          `Un experimento energético sin margen de seguridad de ${civ.shortName} genera una cascada de escombros visible a cientos de años luz.`,
          { civId: civ.id, systemId: star.id, x: star.x, y: star.y }
        );
        return;
      }
    }

    // 9. Emergent Bilateral Diplomatic Round (live multi-turn AI-to-AI negotiation when connected!)
    const connectedPairs: Array<{ civA: Civilization; civB: Civilization }> = [];
    for (let i = 0; i < aliveCivs.length; i++) {
      for (let j = i + 1; j < aliveCivs.length; j++) {
        const a = aliveCivs[i];
        const b = aliveCivs[j];
        if (a.knownContacts[b.id] && b.knownContacts[a.id]) {
          connectedPairs.push({ civA: a, civB: b });
        }
      }
    }
    if (connectedPairs.length > 0) {
      const picked = connectedPairs[Math.floor(Math.random() * connectedPairs.length)];
      const civA = picked.civA;
      const civB = picked.civB;
      const contactA = civA.knownContacts[civB.id];
      const isFirstContact = (contactA?.firstDetectedYear ?? 0) >= this.state.year - 45;
      const topic = isFirstContact
        ? 'Asombro y miedo ante la presencia de otra civilización'
        : (civA.minerals ?? 120) < 60
        ? 'Preocupación por escasez de recursos'
        : (contactA?.hostility ?? 0) >= 0.5
        ? 'Dudas y tensión en las fronteras'
        : 'Incertidumbre sobre señales lejanas';
      this.queueNegotiation(civA.id, civB.id, topic);
    }
  }

  private flushNegotiations(): void {
    // In a guardian game calls have their own pace
    if (this.state.guardian?.phase === 'jugando') return;
    if (this.negotiationInFlight || this.aiInFlight || this.gathered || !this.pendingNegotiation) return;
    const now = performance.now();
    if (this.brainMode === 'ollama' && now - this.lastGatheringWallMs < 9000) return;

    const req = this.pendingNegotiation;
    this.pendingNegotiation = null;
    this.talkFirst = false;
    void this.startLiveNegotiation(req.civA, req.civB, req.topic);
  }

  private flushCouncils(): void {
    if (this.aiInFlight) return;
    const keys = Object.keys(this.pendingTriggers) as CivId[];
    if (keys.length === 0) return;

    const now = performance.now();
    // Rate-limit Ollama calls slightly so rapid warps don't spam local GPU
    if (this.brainMode === 'ollama' && now - this.lastCouncilWallMs < 1800) return;
    // While two of them talk, the models are busy with that
    if (this.brainMode === 'ollama' && this.gathered) return;
    if (this.brainMode === 'ollama' && this.talkFirst && this.pendingNegotiation && !this.negotiationInFlight) return;
    this.talkFirst = true;

    const batch = { ...this.pendingTriggers };
    this.pendingTriggers = {};
    this.aiInFlight = true;
    this.lastCouncilWallMs = now;
    this.callbacks.onAIStatusChange?.(true);

    runParallelCouncils(this.state, batch, this.brainMode, this.ollamaConfig)
      .then((records: ThoughtRecord[]) => {
        for (const rec of records) {
          this.state.thoughts.unshift(rec);
          if (this.state.thoughts.length > 90) this.state.thoughts.length = 90;

          const civ = this.state.civilizations[rec.civId];
          civ.lastDecision = rec.decision;
          if (rec.prioridad_imperio) {
            civ.currentPriority = rec.prioridad_imperio;
          }
          if (rec.accion_diplomatica) {
            civ.lastDiplomaticAction = rec.accion_diplomatica;
          }
          civ.lastThought = rec.pensamiento_privado;
          civ.lastPublicMessage = rec.mensaje_publico;

          // Execute physical consequence of decision!
          this.applyCouncilDecision(civ, rec);
        }
      })
      .finally(() => {
        this.aiInFlight = false;
        this.callbacks.onAIStatusChange?.(false);
      });
  }

  private applyCouncilDecision(civ: Civilization, rec: ThoughtRecord): void {
    const home = this.getStar(civ.homeSystemId);
    if (!home) return;

    const action = rec.accion_diplomatica ?? (
      rec.decision === 'ATACAR_RKV'
        ? 'LANZAR_ATAQUE_RKV'
        : rec.decision === 'CONTACTAR_LASER'
        ? 'TRANSMISION_LASER'
        : rec.decision === 'SILENCIO'
        ? 'SILENCIO_RADIO'
        : rec.decision === 'INVESTIGAR'
        ? 'ENVIAR_SONDA_EXPLORACION'
        : 'NINGUNA'
    );

    // 1. Execute concrete physical action for chosen priority (real builds + ship launches)
    if (rec.prioridad_imperio === 'INVESTIGACION_TECNOLOGICA') {
      civ.science += 10;
      home.spaceTelescopes = Math.min(8, home.spaceTelescopes + 1);
      this.recountCivAssets(civ);
      this.runPassiveSpectroscopy(civ);
    } else if (rec.prioridad_imperio === 'MINERIA_RECURSOS') {
      civ.industry += 10;
      if ((civ.minerals ?? 0) >= 12) {
        civ.minerals = Math.max(0, (civ.minerals ?? 0) - 12);
        home.asteroidHarvesters = Math.min(10, home.asteroidHarvesters + 1);
        this.recountCivAssets(civ);
      }
    } else if (rec.prioridad_imperio === 'MILITARIZACION') {
      civ.military += 16;
      if ((civ.minerals ?? 0) >= 14 && (civ.energy ?? 0) >= 8) {
        civ.minerals = Math.max(0, (civ.minerals ?? 0) - 14);
        civ.energy = Math.max(0, (civ.energy ?? 0) - 8);
        home.orbitalStations = Math.min(12, home.orbitalStations + 1);
        this.recountCivAssets(civ);
      }
      if (civ.phase >= 2) {
        this.launchExpansionMission(civ);
      }
    } else if (rec.prioridad_imperio === 'SIGILO_DEFENSIVO') {
      civ.caution = Math.min(1, civ.caution + 0.08);
    } else if (rec.prioridad_imperio === 'EXPANSION_RAPIDA') {
      civ.expansionCooldown = Math.max(0, civ.expansionCooldown - 10);
      if (civ.phase >= 3) {
        this.launchExpansionMission(civ);
      }
    }

    // 2. Execute diplomatic / operational action regardless of contact state
    if (action === 'SILENCIO_RADIO') {
      civ.radioSilenceYears = 45;
      civ.caution = Math.min(1, civ.caution + 0.12);
      this.logEvent(
        'interno',
        `${civ.shortName}: silencio de radio`,
        'Apaga sus radios durante 45 años para que nadie la encuentre.',
        { civId: civ.id, systemId: home.id, x: home.x, y: home.y }
      );
      return;
    }

    if (action === 'ENVIAR_SONDA_EXPLORACION') {
      if (civ.phase >= 3) {
        this.launchExpansionMission(civ);
      } else {
        civ.science += 10;
        home.spaceTelescopes = Math.min(8, home.spaceTelescopes + 1);
        this.recountCivAssets(civ);
      }
      return;
    }

    const contactIds = Object.keys(civ.knownContacts) as CivId[];

    // Strict isolation rule: when alone with zero contacts, do NOT transmit alien-seeking lasers
    if (action === 'TRANSMISION_LASER' && contactIds.length === 0) {
      civ.science += 6;
      return;
    }

    if (contactIds.length === 0) return;

    // Rotate or pick highest hostility rival
    const targetCivId = contactIds.sort(
      (a, b) => (civ.knownContacts[b]?.hostility ?? 0) - (civ.knownContacts[a]?.hostility ?? 0)
    )[0];
    const contact = civ.knownContacts[targetCivId];
    if (!contact) return;

    const targetCiv = this.state.civilizations[targetCivId];
    const channel: 'laser' | 'gusano' = contact.method === 'gusano' ? 'gusano' : 'laser';

    if (action === 'LANZAR_ATAQUE_RKV') {
      // Launch FIRST so we NEVER emit a fake war message if RKV fails!
      const fired = civ.phase >= 3 && this.launchRKV(civ, targetCivId);
      if (fired) {
        contact.hostility = Math.min(1, contact.hostility + 0.32);
        const reciprocal = targetCiv.knownContacts[civ.id];
        if (reciprocal) {
          reciprocal.hostility = Math.min(1, reciprocal.hostility + 0.28);
        }
        this.syncRelationLabels(civ, targetCiv);

        const fallback = buildDialogueLine(civ.id, 0.9, false);
        const message = rec.mensaje_publico || fallback.message;
        const distUnits = Math.hypot(contact.lastKnownX - home.x, contact.lastKnownY - home.y);
        const targetAngle = Math.atan2(contact.lastKnownY - home.y, contact.lastKnownX - home.x);

        civ.radioSilenceYears = 0;
        this.recordTransmission({
          fromCivId: civ.id,
          toCivId: targetCivId,
          channel,
          delayYears: channel === 'gusano' ? 0 : distUnits * LY_PER_UNIT,
          message,
          tone: 'guerra',
          escalated: true,
          privateThought: rec.pensamiento_privado,
          intent: 'honesta',
          source: rec.source,
          modelUsed: rec.modelUsed,
          latencyMs: rec.latencyMs,
          x: home.x,
          y: home.y,
        });

        this.emitSignal({
          kind: 'laser_beam',
          originCivId: civ.id,
          originSystemId: home.id,
          x: home.x,
          y: home.y,
          maxRadius: Math.max(2000, distUnits * 1.25),
          power: 1.85,
          color: civ.color,
          targetCivId,
          targetAngle,
          beamHalfWidth: 0.2,
          message,
        });
      } else {
        civ.military += 16;
        if (civ.phase >= 2) {
          this.launchExpansionMission(civ);
        }
      }
      return;
    }

    if (action === 'TRANSMISION_LASER') {
      civ.radioSilenceYears = 0;
      if (!this.negotiationInFlight && !this.pendingNegotiation && Math.random() < 0.5) {
        this.queueNegotiation(
          civ.id,
          targetCivId,
          rec.trigger || 'Iniciativa diplomática directa'
        );
      } else {
        // Direct single laser pulse without starting multi-turn chatter
        const distUnits = Math.hypot(contact.lastKnownX - home.x, contact.lastKnownY - home.y);
        const targetAngle = Math.atan2(contact.lastKnownY - home.y, contact.lastKnownX - home.x);
        const safeHostility = Math.min(0.8, contact.hostility);
        const fallbackLine = buildDialogueLine(civ.id, safeHostility, !contact.lastMessageReceived);
        const rawMsg = rec.mensaje_publico || fallbackLine.message;
        const msg = /\b(rkv|cin[eé]tic|relativist|ojiva|extermin)/i.test(rawMsg)
          ? fallbackLine.message
          : rawMsg;

        // If emitting a hostile pulse/threat, execute real mobilization on the map right away
        if (safeHostility >= 0.65) {
          home.orbitalStations = Math.min(12, home.orbitalStations + 1);
          this.recountCivAssets(civ);
          civ.military += 12;
          if (civ.phase >= 2) {
            this.launchExpansionMission(civ);
          }
        }

        this.recordTransmission({
          fromCivId: civ.id,
          toCivId: targetCivId,
          channel,
          delayYears: channel === 'gusano' ? 0 : distUnits * LY_PER_UNIT,
          message: msg,
          tone: safeHostility >= 0.65 ? 'amenaza' : 'negociacion',
          escalated: safeHostility >= 0.65,
          privateThought: rec.pensamiento_privado,
          intent: 'honesta',
          source: rec.source,
          modelUsed: rec.modelUsed,
          latencyMs: rec.latencyMs,
          x: home.x,
          y: home.y,
        });
        this.emitSignal({
          kind: 'laser_beam',
          originCivId: civ.id,
          originSystemId: home.id,
          x: home.x,
          y: home.y,
          maxRadius: Math.max(2000, distUnits * 1.2),
          power: 1.75,
          color: civ.color,
          targetCivId,
          targetAngle,
          beamHalfWidth: 0.2,
          message: msg,
        });
      }
    }
  }

  // ===== 5 OBSERVER ("COSMIC CUPID") PHYSICAL INTERVENTION TOOLS =====

  /** Tool 1: Redirect Asteroid / Comet toward a star system */
  public triggerAsteroid(systemId: string): boolean {
    const target = this.getStar(systemId);
    if (!target) return false;
    const angle = Math.random() * Math.PI * 2;
    const spawnDist = 280;
    const sx = target.x + Math.cos(angle) * spawnDist;
    const sy = target.y + Math.sin(angle) * spawnDist;
    const speedC = 0.55;
    const speedUnits = speedC * SPEED_OF_LIGHT_UNITS_PER_YEAR;
    this.state.vessels.push({
      id: `ast-${Math.round(this.state.year)}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Asteroide C-${Math.floor(10 + Math.random() * 89)}`,
      mission: 'Trayectoria de impacto',
      kind: 'asteroid',
      civId: null,
      fromSystemId: null,
      toSystemId: target.id,
      x: sx,
      y: sy,
      vx: ((target.x - sx) / spawnDist) * speedUnits,
      vy: ((target.y - sy) / spawnDist) * speedUnits,
      speedC,
      shielded: false,
      trail: [{ x: sx, y: sy }],
      launchedYear: this.state.year,
      arrived: false,
      destroyed: false,
    });
    this.logEvent(
      'intervencion',
      `Asteroide desviado hacia ${target.catalogName}`,
      target.ownerId
        ? `Trayectoria de impacto programada: obligará a ${this.state.civilizations[target.ownerId].name} a encender radares planetarios.`
        : `Cuerpo menor en rumbo de colisión hacia un sistema deshabitado.`,
      { systemId: target.id, x: target.x, y: target.y }
    );
    return true;
  }

  /** Tool 2: Place Silent Derelict Interstellar Probe */
  public placeDerelict(systemId: string): boolean {
    const target = this.getStar(systemId);
    if (!target) return false;
    target.derelictCount += 1;
    this.logEvent(
      'intervencion',
      `Sonda inerte colocada en ${target.catalogName}`,
      target.ownerId
        ? `Reliquia silenciosa en órbita. ${this.state.civilizations[target.ownerId].name} la analizará acelerando su unificación científica.`
        : `Artefacto silencioso aguardando a la primera especie que colonice este sistema.`,
      { systemId: target.id, x: target.x, y: target.y }
    );
    if (target.ownerId && target.id !== this.state.civilizations[target.ownerId].homeSystemId) {
      const owner = this.state.civilizations[target.ownerId];
      if (!owner.knownDerelicts.includes(target.id)) {
        owner.knownDerelicts.push(target.id);
      }
      this.queueCouncil(owner.id, `Hallazgo de artefacto inerte en órbita de ${target.catalogName}`);
    }
    return true;
  }

  /** Tool 3: Create Einstein-Rosen Wormhole Bridge between two systems */
  public createWormhole(systemAId: string, systemBId: string): boolean {
    if (systemAId === systemBId) return false;
    const sa = this.getStar(systemAId);
    const sb = this.getStar(systemBId);
    if (!sa || !sb) return false;
    const exists = this.state.wormholes.some(
      (w) =>
        (w.systemAId === systemAId && w.systemBId === systemBId) ||
        (w.systemAId === systemBId && w.systemBId === systemAId)
    );
    if (exists) return false;

    const id = `wh-${this.state.wormholes.length + 1}-${Math.round(this.state.year)}`;
    const name = `ER-${this.state.wormholes.length + 1}`;
    this.state.wormholes.push({
      id,
      name,
      systemAId,
      systemBId,
      createdYear: this.state.year,
      stability: 1,
      usedBy: [],
    });
    this.logEvent(
      'intervencion',
      `Puente Einstein-Rosen ${name} abierto`,
      `${sa.catalogName} y ${sb.catalogName} están a miles de años luz, y desde hoy, a un solo paso.`,
      { systemId: sa.id, x: (sa.x + sb.x) / 2, y: (sa.y + sb.y) / 2, critical: true }
    );
    this.updateWormholes();
    return true;
  }

  /** Tool 4: Trigger Supernova / Collapse into Pulsar or Stellar Black Hole */
  public triggerSupernova(systemId: string): boolean {
    const target = this.getStar(systemId);
    if (!target || target.collapsedType) return false;

    const toBlackHole =
      (target.spectralType === 'O' || target.spectralType === 'B') && Math.random() < 0.15;
    target.collapsedType = toBlackHole ? 'black_hole' : 'pulsar';
    target.unstable = false;

    // Emit lethal radiation wavefront at speed c
    this.emitSignal({
      kind: 'supernova_front',
      originCivId: null,
      originSystemId: target.id,
      x: target.x,
      y: target.y,
      maxRadius: 1700,
      power: 2.2,
      color: '#F43F5E',
    });

    if (toBlackHole) {
      this.state.blackHoles.push({
        id: `bh-sn-${Math.round(this.state.year)}-${Math.random().toString(36).slice(2, 5)}`,
        name: `Remanente ${target.catalogName}`,
        supermassive: false,
        galaxyIndex: target.galaxyIndex ?? 0,
        centerX: target.centerX ?? 0,
        centerY: target.centerY ?? 0,
        yOffset: target.yOffset ?? 0,
        r: target.r,
        theta: target.theta,
        angularSpeed: computeAngularSpeed(target.r),
        x: target.x,
        y: target.y,
        eventHorizonRadius: 12,
        accretionRadius: 40,
        gravityRadius: 135,
        massSolar: Math.max(8, Math.round(target.massSolar * 1.4)),
        penroseHarvestedBy: [],
      });
    } else {
      this.state.pulsars.push({
        id: `psr-sn-${Math.round(this.state.year)}-${Math.random().toString(36).slice(2, 5)}`,
        name: `PSR ${target.catalogName}`,
        galaxyIndex: target.galaxyIndex ?? 0,
        centerX: target.centerX ?? 0,
        centerY: target.centerY ?? 0,
        yOffset: target.yOffset ?? 0,
        r: target.r,
        theta: target.theta,
        angularSpeed: computeAngularSpeed(target.r),
        x: target.x,
        y: target.y,
        spinAngle: 0,
        spinSpeed: 3.1,
        periodMs: Math.round(3 + Math.random() * 14),
        maskRadius: 210,
      });
    }

    // Star death compresses surrounding interstellar gas and fuels a new stellar birth
    this.pendingStarBirths = Math.min(8, this.pendingStarBirths + 1);

    // If inhabited, severe impact
    if (target.ownerId) {
      const civ = this.state.civilizations[target.ownerId];
      civ.inhabitedSystemIds = civ.inhabitedSystemIds.filter((id) => id !== target.id);
      target.ownerId = null;
      if (civ.inhabitedSystemIds.length === 0) {
        civ.defeated = true;
      }
      this.recountCivAssets(civ);
    }

    this.logEvent(
      'exotico',
      `Supernova en ${target.catalogName}`,
      toBlackHole
        ? 'La estrella se hunde sobre sí misma y deja un agujero negro.'
        : 'La estrella estalla y deja un púlsar, que gira como un faro y llena la zona de ruido.',
      { systemId: target.id, x: target.x, y: target.y, critical: true }
    );
    return true;
  }

  /** Cosmic Stellar Lifecycle: aging stars collapse while nebulae & shockwaves birth new stars */
  private stepStellarLifecycle(dtY: number): void {
    this.stellarCycleCooldown -= dtY;
    if (this.stellarCycleCooldown > 0) return;
    this.stellarCycleCooldown = 32 + Math.random() * 38;

    const aliveStars = this.state.stars.filter((s) => !s.collapsedType);

    this.fadeOldRemnants();
    if (aliveStars.length > MAX_LIVING_STARS + 60) this.fadeOldStars(aliveStars, 4);

    // 1. Birth new stars inside molecular nebulae / intergalactic bridges, while there is room
    const birthBatch = aliveStars.length < MAX_LIVING_STARS ? 2 : this.pendingStarBirths > 0 ? 1 : 0;

    for (let i = 0; i < birthBatch; i++) {
      if (this.spawnNewStar()) {
        this.pendingStarBirths = Math.max(0, this.pendingStarBirths - 1);
      }
    }

    // 2. Natural stellar death (~12% per cycle): massive stars occasionally collapse
    if (aliveStars.length > 200 && Math.random() < 0.12) {
      const unstablePool = aliveStars.filter((s) => s.unstable && !s.isHomeworld && !s.ownerId);
      const pool = unstablePool.length > 0 ? unstablePool : aliveStars.filter((s) => !s.isHomeworld && !s.ownerId);
      if (pool.length > 0) {
        const dying = pool[Math.floor(Math.random() * pool.length)];
        this.triggerSupernova(dying.id);
      }
    }
  }

  /** Takes stars off the sky without a trace. Never one that something depends on. */
  private removeStars(ids: Set<string>): void {
    if (ids.size === 0) return;
    this.state.stars = this.state.stars.filter((s) => !ids.has(s.id));
    for (const id of ids) this.starMap.delete(id);
  }

  private isNeeded(star: StarSystem): boolean {
    return (
      star.isHomeworld ||
      star.ownerId !== null ||
      this.state.wormholes.some((w) => w.systemAId === star.id || w.systemBId === star.id) ||
      this.state.vessels.some((v) => v.toSystemId === star.id || v.fromSystemId === star.id)
    );
  }

  /** In games that lasted for ages there may be thousands: the oldest newcomers burn out in silence. */
  private fadeOldStars(living: StarSystem[], count: number): void {
    const old = living.filter((s) => s.bornYear !== undefined && !this.isNeeded(s)).slice(0, count);
    this.removeStars(new Set(old.map((s) => s.id)));
  }

  /** What is left of a supernova cools down in the end; otherwise pulsars would pile up by the hundred. */
  private fadeOldRemnants(): void {
    const gone = new Set<string>();
    const forget = (name: string, r: number, prefix: string) => {
      const star = this.state.stars.find((s) => s.collapsedType && s.r === r && name === `${prefix} ${s.catalogName}`);
      if (star && !this.isNeeded(star)) gone.add(star.id);
    };
    while (this.state.pulsars.length > MAX_PULSARS) {
      const i = this.state.pulsars.findIndex((p) => p.id.startsWith('psr-sn-'));
      if (i < 0) break;
      const [p] = this.state.pulsars.splice(i, 1);
      forget(p.name, p.r, 'PSR');
    }
    while (this.state.blackHoles.length > MAX_BLACK_HOLES) {
      const i = this.state.blackHoles.findIndex((b) => b.id.startsWith('bh-sn-'));
      if (i < 0) break;
      const [b] = this.state.blackHoles.splice(i, 1);
      forget(b.name, b.r, 'Remanente');
    }
    this.removeStars(gone);
  }

  private spawnNewStar(): boolean {
    const intergalacticBirth = Math.random() < 0.2;
    const countsByGal = GALAXIES.map((g) => ({
      gal: g,
      count: this.state.stars.filter((s) => !s.collapsedType && (s.galaxyIndex ?? 0) === g.index).length,
    })).sort((a, b) => a.count / Math.max(0.1, a.gal.starShare) - b.count / Math.max(0.1, b.gal.starShare));

    const chosenGal = Math.random() < 0.68 ? countsByGal[0].gal : GALAXIES[Math.floor(Math.random() * GALAXIES.length)];
    const galNebulae = this.state.nebulae.filter((n) => (n.galaxyIndex ?? 0) === chosenGal.index);

    let r = 0;
    let theta = 0;
    let x = 0;
    let y = 0;
    let yOffset = chosenGal.yOffset;
    let centerX = chosenGal.cx;
    let centerY = chosenGal.cy;
    let galaxyIndex = chosenGal.index;
    let angularMult = 1;
    let birthLocationName = chosenGal.name;
    let placed = false;

    for (let attempt = 0; attempt < 35; attempt++) {
      if (intergalacticBirth) {
        const ga = GALAXIES[Math.floor(Math.random() * GALAXIES.length)];
        const gb = GALAXIES[(ga.index + 1 + Math.floor(Math.random() * (GALAXIES.length - 1))) % GALAXIES.length];
        const t = 0.25 + Math.random() * 0.5;
        const dx = gb.cx - ga.cx;
        const dy = gb.cy - ga.cy;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const scatter = (Math.random() + Math.random() - 1) * 720;
        x = ga.cx + dx * t + nx * scatter;
        y = ga.cy + dy * t + ny * scatter;
        yOffset = ga.yOffset * (1 - t) + gb.yOffset * t + (Math.random() - 0.5) * 140;
        centerX = 0;
        centerY = 0;
        galaxyIndex = -1;
        angularMult = 0.35;
        birthLocationName = 'Puente Intergaláctico';
        r = Math.max(300, Math.hypot(x, y));
        theta = Math.atan2(y, x);
      } else if (galNebulae.length > 0 && attempt < 22) {
        const neb = galNebulae[Math.floor(Math.random() * galNebulae.length)];
        const jitterA = Math.random() * Math.PI * 2;
        const jitterD = Math.random() * neb.radius * 0.9;
        x = neb.x + Math.cos(jitterA) * jitterD;
        y = neb.y + Math.sin(jitterA) * jitterD;
        r = Math.max(240, Math.hypot(x - chosenGal.cx, y - chosenGal.cy));
        theta = Math.atan2(y - chosenGal.cy, x - chosenGal.cx);
      } else {
        const arm = Math.floor(Math.random() * chosenGal.arms);
        r = 260 + Math.pow(Math.random(), 0.78) * (chosenGal.radius - 320);
        theta =
          (arm / chosenGal.arms) * Math.PI * 2 +
          (r / chosenGal.radius) * chosenGal.spiralTwist +
          (Math.random() - 0.5) * 0.5;
        x = chosenGal.cx + Math.cos(theta) * r;
        y = chosenGal.cy + Math.sin(theta) * r;
      }

      if (!this.state.stars.some((s) => !s.collapsedType && Math.hypot(s.x - x, s.y - y) < 86)) {
        placed = true;
        break;
      }
    }

    if (!placed) return false;

    const spectralType = pickSpectralType(Math.random, true);
    const spec = SPECTRAL_TABLE[spectralType];
    const prefix = CATALOG_PREFIXES[Math.floor(Math.random() * CATALOG_PREFIXES.length)];
    const catalogName = `${prefix}-${1000 + Math.floor(Math.random() * 8900)}`;
    const id = `star-born-${Math.round(this.state.year)}-${Math.random().toString(36).slice(2, 6)}`;
    const richness = Number((0.45 + Math.random() * 0.55).toFixed(2));
    const mineralMax = Math.round(richness * 2100);

    const newborn: StarSystem = {
      id,
      catalogName,
      spectralType,
      temperatureK: Math.round(spec.tempMin + Math.random() * (spec.tempMax - spec.tempMin)),
      luminositySolar: Number((spec.lumMin + Math.random() * (spec.lumMax - spec.lumMin)).toFixed(spectralType === 'M' ? 3 : 2)),
      massSolar: Number((spec.massMin + Math.random() * (spec.massMax - spec.massMin)).toFixed(2)),
      galaxyIndex,
      centerX,
      centerY,
      yOffset,
      bornYear: this.state.year,
      r,
      theta,
      angularSpeed: computeAngularSpeed(r) * angularMult,
      x,
      y,
      color: spec.color,
      radius: spec.radiusPx,
      richness,
      mineralMax,
      mineralRemaining: mineralMax,
      planets: generatePlanets(id, catalogName, spectralType, Math.random, false),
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
      unstable: (spectralType === 'O' || spectralType === 'B') && Math.random() < 0.5,
      collapsedType: null,
    };

    this.state.stars.push(newborn);
    this.starMap.set(newborn.id, newborn);
    this.emitSignal({
      kind: 'radar_burst',
      originCivId: null,
      originSystemId: newborn.id,
      x: newborn.x,
      y: newborn.y,
      maxRadius: 380,
      power: 0.42,
      color: spec.color,
    });
    this.logEvent(
      'exotico',
      `Nacimiento estelar: ${catalogName}`,
      `Nube molecular en ${birthLocationName} colapsa y enciende una joven estrella tipo ${spectralType} (${mineralMax} Mt).`,
      { systemId: newborn.id, x: newborn.x, y: newborn.y }
    );
    return true;
  }

  /** Tool 5: Sociological Influence on an inhabited star system */
  public applySociology(systemId: string, action: SociologyAction): boolean {
    const target = this.getStar(systemId);
    if (!target || !target.ownerId) return false;
    const civ = this.state.civilizations[target.ownerId];

    if (action === 'treaty') {
      civ.unity = Math.min(1, civ.unity + 0.28);
      civ.caution = Math.max(0.15, civ.caution - 0.14);
      stirAggression(civ, -0.12);
      if (civ.crisisTimerYears > 0 && civ.politicalState !== 'Edad de Oro') {
        civ.crisisTimerYears = 0;
        civ.politicalState = civ.phase >= 3 ? 'Unificados' : 'Divididos';
      }
      this.logEvent(
        'intervencion',
        `Influencia: tratado de paz en ${civ.shortName}`,
        `Mayor cohesión diplomática en ${target.catalogName}; unidad global sube a ${Math.round(civ.unity * 100)}%.`,
        { civId: civ.id, systemId: target.id, x: target.x, y: target.y }
      );
      this.queueCouncil(civ.id, `Giro político interno favorable a la cooperación global y tratados espaciales`);
    } else if (action === 'caution') {
      stirAggression(civ, 0.1);
      civ.caution = Math.min(1, civ.caution + 0.25);
      civ.military += 12;
      if (civ.phase < 3) {
        civ.politicalState = 'Guerra Fría';
        civ.crisisTimerYears = 22;
      }
      this.logEvent(
        'intervencion',
        `Influencia: cautela estratégica en ${civ.shortName}`,
        `Aumenta la doctrina del Bosque Oscuro y la desconfianza frente a señales externas.`,
        { civId: civ.id, systemId: target.id, x: target.x, y: target.y }
      );
      this.queueCouncil(civ.id, `Aumento brusco de cautela estratégica y doctrina de Bosque Oscuro`);
    } else {
      civ.science += 22;
      shiftTechnology(civ, 0.2);
      this.logEvent(
        'intervencion',
        `Influencia: impulso científico en ${civ.shortName}`,
        `Inversión extraordinaria en espectroscopia orbital y física de propulsión.`,
        { civId: civ.id, systemId: target.id, x: target.x, y: target.y }
      );
      this.queueCouncil(civ.id, `Inyección extraordinaria de investigación científica en astrofísica y propulsión`);
    }
    return true;
  }

  public getCounts() {
    return {
      stars: this.state.stars.length,
      pulsars: this.state.pulsars.length,
      blackHoles: this.state.blackHoles.length,
      nebulae: this.state.nebulae.length,
      signals: this.state.signals.length,
      vessels: this.state.vessels.length,
      wormholes: this.state.wormholes.length,
      derelicts: this.state.stars.reduce((sum, s) => sum + s.derelictCount, 0),
    };
  }
}

type SignalWaveKind =
  | 'radio_leak'
  | 'radar_burst'
  | 'cfc_light'
  | 'dyson_ir'
  | 'laser_beam'
  | 'supernova_front';

export function getWorldCoords(pos: Vec2): string {
  const xLy = (pos.x * LY_PER_UNIT).toFixed(1);
  const yLy = (pos.y * LY_PER_UNIT).toFixed(1);
  return `${xLy} al, ${yLy} al`;
}
