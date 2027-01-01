import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AUTOSAVE_INTERVAL_MS,
  CIV_IDS,
  DEFAULT_OLLAMA_CONFIG,
  LY_PER_UNIT,
  OLLAMA_CONFIG_KEY,
} from './sim/constants';
import { assess, FAST, gameLevel, PACE, type LastStand } from './sim/guardian';
import { THREATS } from './sim/guardianCards';
import type { FeatDef } from './sim/feats';
import type { FleetLook } from './render/scenes/fleets';
import { prepareHome } from './render/scenes/world';
import { ANSWER_MOMENT, CARD_MOMENT, CHALLENGE_MOMENT, DILEMMA_MOMENT, eventMoment, POWER_MOMENT, TOOL_MOMENT } from './ui/moments';
import { fleetOf, sceneOf } from './ui/replay';
import { localize, localizeState, toOriginal } from './sim/identity';
import { LEADER_TITLE } from './sim/leaders';
import { SimulationEngine, type SociologyAction } from './sim/simulationEngine';
import {
  GalaxyRenderer3D,
  type TrackedCameraTarget,
} from './render/GalaxyRenderer3D';
import { X } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { RightTelemetryPanel } from './components/RightTelemetryPanel';
import { ArcadeDialog } from './components/ArcadeDialog';
import { GAMES } from './games/kit';
import { ARCADE_LEVELS, keepMark, keepRun, nextInRun, readArcade, runLevel, type ArcadeLevel } from './ui/arcade';
import { ChallengesDialog, ChallengeStrip } from './components/Challenges';
import { BottomToolBar } from './components/BottomToolBar';
import { SystemInspector } from './components/SystemInspector';
import { OllamaModal } from './components/OllamaModal';
import { SociologyModal } from './components/SociologyModal';
import { PlanetBioViewerModal } from './components/PlanetBioViewerModal';
import { VesselViewerModal } from './components/VesselViewerModal';
import {
  CinematicSceneOverlay,
  type ActiveCinematicData,
} from './components/CinematicSceneOverlay';
import { WelcomeDialog } from './components/WelcomeDialog';
import { GuidedTour } from './components/GuidedTour';
import { HelpDialog } from './components/HelpDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { PlacesDialog, type Place } from './components/PlacesDialog';
import { DilemmaCard } from './components/DilemmaCard';
import { PhotoMode } from './components/PhotoMode';
import { BookDialog } from './components/BookDialog';
import { FeatsDialog } from './components/FeatsDialog';
import { CardSheet, LastStandSheet, TurnSheet, type Turn } from './components/guardian/GuardianCards';
import { BattleOverlay } from './components/guardian/BattleOverlay';
import { EndDialog, PlayDialog } from './components/guardian/GuardianDialogs';
import { MinigameOverlay, type MinigameRequest } from './components/guardian/MinigameOverlay';
import { CallWindow } from './components/CallWindow';
import { MomentPicture } from './components/MomentPicture';
import { GuardianPanel, PowerBar, ThreatStrip } from './components/guardian/GuardianHud';
import { IdentityDialog } from './components/IdentityDialog';
import { NewUniverseDialog } from './components/NewUniverseDialog';
import { RewindDialog } from './components/RewindDialog';
import { SavesDialog } from './components/SavesDialog';
import { MapViewMenu, type MapLayers } from './components/MapViewMenu';
import { btnSecondary, glass } from './ui/controls';
import { formatYear, nameContacts, plainTitle } from './ui/glossary';
import { TEXT_SCALE, usePreferences } from './ui/preferences';
import { saveImage } from './ui/saveImage';
import { musicMood, sound } from './ui/sound';
import { CURRENT_GAME, keepCopy, keepMoment, loadGame, newBranch, restoreGame, saveGame, type SaveInfo } from './ui/saves';
import { collect, keepGuardianGame, readCollection } from './ui/collection';
import { codeOf, type UniverseRecipe } from './ui/universeCode';
import { isSpeechSupported, speakLatest, stopSpeech } from './sim/speechAudio';
import type {
  WhisperKind,
  BattleResult,
  BrainMode,
  ChronicleCategory,
  ChronicleEntry,
  CinematicKind,
  Challenge,
  MomentKind,
  CivId,
  Council,
  Difficulty,
  GameKind,
  GameResult,
  GuardianChange,
  GuardianOutcome,
  Identities,
  PowerId,
  LiveNegotiationStatus,
  ObserverTool,
  OllamaConfig,
  SelectedObject,
  SimulationSnapshot,
  StarSystem,
  TimeWarpSpeed,
  TransmissionRecord,
} from './types/simulation';

/** Long enough to see what happens and to read what it was. */
const EVENT_SECONDS = 6.4;

function classifyCinematicKind(
  title: string,
  detail: string,
  category?: ChronicleCategory
): CinematicKind {
  if (title.startsWith('Impacto RKV')) return 'impact';
  if (/ para un ataque de |^Radares de emergencia en /.test(title)) return 'defense';
  const txt = `${title} ${detail}`.toLowerCase();
  if (
    txt.includes('cohete') ||
    txt.includes('despegue') ||
    txt.includes('flota') ||
    txt.includes('coloniza') ||
    txt.includes('sonda') ||
    txt.includes('fase 2') ||
    txt.includes('rkv') ||
    txt.includes('expansión') ||
    category === 'expansion'
  ) {
    return 'rockets';
  }
  if (
    txt.includes('discurso') ||
    txt.includes('unificación') ||
    txt.includes('guerra fría') ||
    txt.includes('crisis') ||
    txt.includes('tratado') ||
    txt.includes('tregua') ||
    txt.includes('traición') ||
    txt.includes('contacto') ||
    txt.includes('mensaje') ||
    txt.includes('consejo') ||
    txt.includes('influencia') ||
    category === 'contacto' ||
    category === 'interno'
  ) {
    return 'speech';
  }
  return 'cosmic';
}

function loadOllamaConfig(): OllamaConfig {
  try {
    const raw = localStorage.getItem(OLLAMA_CONFIG_KEY);
    if (!raw) return DEFAULT_OLLAMA_CONFIG;
    const parsed = JSON.parse(raw) as Partial<OllamaConfig>;
    return {
      endpoint: typeof parsed.endpoint === 'string' && parsed.endpoint.trim() ? parsed.endpoint : DEFAULT_OLLAMA_CONFIG.endpoint,
      models: {
        aethel: parsed.models?.aethel || DEFAULT_OLLAMA_CONFIG.models.aethel,
        kryll: parsed.models?.kryll || DEFAULT_OLLAMA_CONFIG.models.kryll,
        vesper: parsed.models?.vesper || DEFAULT_OLLAMA_CONFIG.models.vesper,
      },
      timeoutMs: typeof parsed.timeoutMs === 'number' ? parsed.timeoutMs : DEFAULT_OLLAMA_CONFIG.timeoutMs,
    };
  } catch {
    return DEFAULT_OLLAMA_CONFIG;
  }
}

type DialogName = 'welcome' | 'help' | 'settings' | 'brain' | 'places' | 'saves' | 'new' | 'rewind' | 'feats' | 'identity' | 'play' | 'challenges' | 'arcade';

interface Toast {
  /** Small line above the text, such as the year. */
  overline?: string;
  text: string;
  detail?: string;
  tone: 'info' | 'critical';
  /** Free game: time waits until it has been read. */
  event?: boolean;
  /** It stays until somebody answers. */
  stays?: boolean;
  actions?: Array<{ label: string; onClick: () => void }>;
}

const isSmallScreen = () => window.innerWidth < 768;

const BRAIN_MODE_KEY = 'observatorio_galactico_brain_mode_v1';

function loadBrainMode(): BrainMode {
  try {
    return localStorage.getItem(BRAIN_MODE_KEY) === 'ollama' ? 'ollama' : 'offline';
  } catch {
    return 'offline';
  }
}

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const rendererRef = useRef<GalaxyRenderer3D | null>(null);
  /** The map draws one of every so many frames; more than 1 while something covers it. */
  const mapRestRef = useRef(1);

  const [ollamaConfig, setOllamaConfig] = useState<OllamaConfig>(() => loadOllamaConfig());
  const [brainMode, setBrainMode] = useState<BrainMode>(() => loadBrainMode());
  const [aiInFlight, setAiInFlight] = useState(false);

  const [activeTool, setActiveTool] = useState<ObserverTool>('select');
  const activeToolRef = useRef<ObserverTool>('select');
  activeToolRef.current = activeTool;

  const [wormholeFirstId, setWormholeFirstId] = useState<string | null>(null);
  const wormholeFirstIdRef = useRef<string | null>(null);
  wormholeFirstIdRef.current = wormholeFirstId;

  const [selected, setSelected] = useState<SelectedObject | null>(null);
  const [sociologyTarget, setSociologyTarget] = useState<{
    systemId: string;
    systemName: string;
    civName: string;
    civColor: string;
  } | null>(null);

  const [prefs, updatePrefs] = usePreferences();
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const [dialog, setDialog] = useState<DialogName | null>(prefs.welcomeSeen ? null : 'welcome');
  const [tourOpen, setTourOpen] = useState(false);
  const [panelCollapsed, setPanelCollapsed] = useState(isSmallScreen);
  const [layers, setLayers] = useState<MapLayers>({
    labels: true,
    vessels: true,
    territories: true,
    signals: true,
    nebulae: true,
    exotics: true,
    grid: true,
  });
  const [civFilter, setCivFilter] = useState<CivId | 'all'>('all');

  const [trackedTarget, setTrackedTarget] = useState<TrackedCameraTarget | null>(null);
  const [bioModalTarget, setBioModalTarget] = useState<{ systemId: string; planetId: string } | null>(null);
  const [vesselModalId, setVesselModalId] = useState<string | null>(null);
  const [photoMode, setPhotoMode] = useState(false);
  const [book, setBook] = useState<SimulationSnapshot | null>(null);
  const autoCinematic = prefs.autoScenes;
  const autoCinematicRef = useRef(false);
  autoCinematicRef.current = autoCinematic;
  const [activeCinematic, setActiveCinematic] = useState<{
    title: string;
    detail: string;
    year: number;
  } | null>(null);
  const [sceneCinematic, setSceneCinematic] = useState<ActiveCinematicData | null>(null);

  const [cursorCoords, setCursorCoords] = useState({ xLy: 0, yLy: 0, zoom: 0.56 });
  const [fps, setFps] = useState(0);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Speed the person chose, so it can be offered back after an automatic slowdown. */
  const chosenSpeedRef = useRef<TimeWarpSpeed>(50);
  const criticalCountRef = useRef(0);
  /** Saving waits until the last game is open, or a brand new universe would replace it. */
  const canSaveRef = useRef(false);
  const saveFailedRef = useRef(false);
  const exportRef = useRef<() => void>(() => {});
  const applyToolRef = useRef<(tool: ObserverTool, star: StarSystem | null) => void>(() => {});

  const [liveNegotiation, setLiveNegotiation] = useState<LiveNegotiationStatus | null>(null);
  const audioEnabled = prefs.readAloud;
  const audioEnabledRef = useRef(false);
  audioEnabledRef.current = audioEnabled;

  // Throttled HUD snapshot synchronized at ~8 Hz
  const [hudState, setShownState] = useState<SimulationSnapshot | null>(null);
  /** The simulation keeps the original names; what is shown has the ones the person gave. */
  const setHudState = useCallback(
    (next: SimulationSnapshot | ((prev: SimulationSnapshot | null) => SimulationSnapshot | null)) =>
      setShownState(typeof next === 'function' ? next : localizeState(next)),
    []
  );
  const [newFeats, setNewFeats] = useState<FeatDef[]>([]);
  /** Guardian game: what has just happened, until the person has read it. */
  const [turn, setTurn] = useState<Turn | null>(null);
  const [newRecord, setNewRecord] = useState(false);
  const [minigame, setMinigame] = useState<(MinigameRequest & { optionId: string; id: number; why?: 'sala' | 'cadena' | 'reto' | 'decision' }) | null>(null);
  const [arcadeLevel, setArcadeLevel] = useState<ArcadeLevel>('normal');
  const [runEnded, setRunEnded] = useState<{ n: number; record: boolean } | undefined>();
  const runRef = useRef<GameKind[]>([]);
  const [battle, setBattle] = useState<{ fleets: FleetLook[]; ratio: number; pulses: number } | null>(null);
  /** The call on screen. It stays until it has been told, even if there have been others since. */
  const [callShown, setCallShown] = useState<{ call: Council; big: boolean } | null>(null);
  const [bigPlace, setBigPlace] = useState<HTMLElement | null>(null);
  const [smallPlace, setSmallPlace] = useState<HTMLElement | null>(null);
  const staging = minigame !== null || battle !== null || callShown?.big === true;
  const guardian = hudState?.guardian;
  const waiting = Boolean(guardian && (guardian.card || turn || guardian.phase !== 'jugando'));
  /** A decision of the free game is on screen. A call waits its turn: both at once do not fit. */
  const deciding = Boolean(hudState?.dilemma && !tourOpen && dialog === null && !minigame);
  /** In the free game nothing else happens while there is something to decide, to watch or to read. */
  const choosing = Boolean(hudState?.challenge && (activeTool !== 'select' || sociologyTarget || dialog === 'places'));
  const eventOn = Boolean(!guardian && !photoMode && (hudState?.dilemma || choosing || minigame || callShown || sceneCinematic || activeCinematic || toast?.event));
  const heldRef = useRef(false);
  /** When the last of them ended: small things do not interrupt again so soon. */
  const lastEventRef = useRef(-1e9);
  useEffect(() => {
    if (!eventOn) return;
    return () => {
      lastEventRef.current = performance.now();
    };
  }, [eventOn]);
  useLayoutEffect(() => {
    // The engine stops by itself before the screen knows why
    heldRef.current = eventOn || Boolean(!photoMode && engineRef.current && !engineRef.current.state.guardian && engineRef.current.state.dilemma);
  });

  const stayRef = useRef(false);
  const showToast = useCallback((text: string, extra: Partial<Omit<Toast, 'text'>> = {}) => {
    const next: Toast = { tone: 'info', ...extra, text: localize(text), detail: extra.detail && localize(extra.detail) };
    setToast(next);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    stayRef.current = Boolean(next.stays);
    if (next.stays) return;
    toastTimerRef.current = setTimeout(() => setToast(null), next.event ? 7000 : next.actions?.length ? 15000 : 6000);
  }, []);

  // Notices stay while the pointer or the keyboard focus is on them
  const holdToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);
  const releaseToast = useCallback(() => {
    if (stayRef.current) return;
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const selectObject = useCallback((obj: SelectedObject | null) => {
    setSelected(obj?.kind === 'station' ? { ...obj, name: localize(obj.name) } : obj);
    rendererRef.current?.setSelected(obj);
  }, []);

  /** On phones the panel covers the map, so it steps aside when something on the map is shown. */
  const uncoverMap = useCallback(() => {
    if (isSmallScreen()) setPanelCollapsed(true);
  }, []);

  const handleSpeedChange = useCallback((speed: TimeWarpSpeed) => {
    const eng = engineRef.current;
    if (!eng) return;
    if (speed !== 0) chosenSpeedRef.current = speed;
    eng.setSpeed(speed);
    setHudState((prev) => (prev ? { ...prev, speed } : prev));
  }, []);

  const handleSelectTool = useCallback((tool: ObserverTool) => {
    if (tool !== 'select' && engineRef.current?.state.challenge?.moves === 0) {
      showToast('En este reto ya no puedes intervenir más.');
      return;
    }
    setActiveTool(tool);
    setWormholeFirstId(null);
    rendererRef.current?.setWormholeStart(null);
    rendererRef.current?.setTool(tool);
    if (tool !== 'select') {
      selectObject(null);
      uncoverMap();
    }
  }, [selectObject, uncoverMap]);

  /** How fast time was going before somebody asked to see a scene again. */
  const replayRef = useRef<TimeWarpSpeed | null>(null);
  const startEventCinematic = useCallback(
    (entry: {
      /** Asked for by the person: time waits while it is seen. */
      again?: boolean;
      kind?: CinematicKind;
      category?: ChronicleCategory;
      title: string;
      detail: string;
      year: number;
      civId?: CivId;
      focusX?: number;
      focusY?: number;
      systemId?: string | null;
    }) => {
      const renderer = rendererRef.current;
      const eng = engineRef.current;
      const civ = entry.civId && eng ? eng.state.civilizations[entry.civId] : undefined;
      const own = entry.kind || !eng ? null : sceneOf(entry.title, eng.state);
      const moment = entry.kind || own ? undefined : eventMoment(entry);
      let kind = entry.kind ?? own?.kind ?? (moment ? 'moment' : classifyCinematicKind(entry.title, entry.detail, entry.category));
      let { focusX, focusY, systemId } = entry;
      if (kind === 'cosmic' && (focusX === undefined || focusY === undefined)) {
        // It was not written down where it happened: at the home of whoever it happened to
        const home = civ && eng?.state.stars.find((s) => s.id === civ.homeSystemId);
        if (home) [focusX, focusY, systemId] = [home.x, home.y, home.id];
        else if (civ) kind = 'speech';
      }

      if (kind !== 'cosmic') {
        const speechLine =
          kind === 'speech' && civ && eng
            ? localize(nameContacts(civ.lastPublicMessage || civ.lastThought || entry.detail, civ, eng.state.civilizations))
            : undefined;
        setToast(null);
        renderer?.stopCinematic();
        setActiveCinematic(null);
        if (entry.again && eng) {
          replayRef.current ??= eng.state.speed;
          eng.setSpeed(0);
        }
        // Whoever it happened to goes first, and then those who are mentioned
        const told = `${entry.title} ${entry.detail}`;
        const cast = eng && moment ? Object.values(eng.state.civilizations).sort((a, b) => Number(b.id === entry.civId) - Number(a.id === entry.civId) || Number(told.includes(b.shortName)) - Number(told.includes(a.shortName))) : undefined;
        setSceneCinematic({
          ...own,
          ...(moment && { moment, seconds: EVENT_SECONDS, fleets: cast?.map(fleetOf) }),
          kind,
          title: localize(plainTitle(entry.title)),
          detail: localize(entry.detail),
          speechLine,
          speaker: civ?.leader && `${civ.leader.name}, ${LEADER_TITLE[civ.id]}`,
          year: entry.year,
          civId: entry.civId,
          civName: civ && localize(civ.name),
          civColorHex: civ?.colorHex,
          civColorCss: civ?.color,
        });
        return;
      }

      if (!renderer || focusX === undefined || focusY === undefined) return;
      if (systemId) {
        setSelected({ kind: 'star', id: systemId });
        renderer.setSelected({ kind: 'star', id: systemId });
      }
      setToast(null);
      setSceneCinematic(null);
      setActiveCinematic({
        title: localize(plainTitle(entry.title)),
        detail: localize(entry.detail),
        year: entry.year,
      });
      renderer.startCinematic(focusX, focusY, systemId ?? null, 8.5, () => {
        setActiveCinematic(null);
      });
    },
    []
  );

  /** Saves the game in progress and speaks up the first time it cannot. */
  const autosave = useCallback(async () => {
    const eng = engineRef.current;
    if (!eng || !canSaveRef.current) return;
    try {
      await saveGame(CURRENT_GAME, 'Partida en curso', eng.state);
      if (saveFailedRef.current) showToast('La partida vuelve a guardarse sola.');
      saveFailedRef.current = false;
    } catch (error) {
      console.warn('No se ha podido guardar la partida:', error);
      if (saveFailedRef.current) return;
      saveFailedRef.current = true;
      showToast('La partida no se está guardando', {
        tone: 'critical',
        detail: 'El navegador no deja escribir más. Guarda una copia en un archivo para no perderla.',
        actions: [{ label: 'Guardar una copia', onClick: () => exportRef.current() }],
      });
    }
  }, [showToast]);

  // Initialize SimulationEngine + Three.js 3D WebGL Renderer once
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const initialConfig = loadOllamaConfig();
    const initialMode = loadBrainMode();
    const engine = new SimulationEngine(initialConfig, {
      onCriticalEvent: (entry: ChronicleEntry) => {
        // Wars, first contacts and what the person does are always told; the rest, with some air in between
        const grave = entry.category === 'crisis' || entry.category === 'intervencion' || entry.title.includes('PRIMER CONTACTO');
        if (performance.now() - lastEventRef.current < (grave ? 4000 : 20000)) {
          // It is written down in the history all the same
          engine.held = false;
          return;
        }
        const kind = eventMoment(entry) ? 'moment' : classifyCinematicKind(entry.title, entry.detail, entry.category);
        const hasCoords = entry.focusX !== undefined && entry.focusY !== undefined;
        const canPlayCinematic = hasCoords || kind !== 'cosmic';

        if (canPlayCinematic && autoCinematicRef.current) {
          startEventCinematic(entry);
          return;
        }
        const actions: NonNullable<Toast['actions']> = [];
        if (canPlayCinematic) {
          actions.push({ label: 'Ver escena', onClick: () => startEventCinematic(entry) });
        }
        if (hasCoords) {
          actions.push({
            label: 'Ver en el mapa',
            onClick: () => {
              if (entry.systemId) selectObject({ kind: 'star', id: entry.systemId });
              rendererRef.current?.focusOn(entry.focusX!, entry.focusY!, 2.2);
            },
          });
        }
        actions.push({ label: 'Seguir', onClick: () => setToast(null) });
        criticalCountRef.current++;
        showToast(plainTitle(entry.title), {
          tone: 'critical',
          event: true,
          overline: `Año ${formatYear(entry.year)}`,
          detail: 'El tiempo espera mientras lo lees.',
          actions,
        });
      },
      onChallengeEnd: (c, won, stars) => challengeEndRef.current(c, won, stars),
      onAIStatusChange: (inFlight: boolean) => {
        setAiInFlight(inFlight);
      },
      onLiveNegotiationChange: (status: LiveNegotiationStatus | null) => {
        setLiveNegotiation(status);
      },
      onCouncilChange: () => {
        const eng = engineRef.current;
        if (eng) setHudState({ ...eng.state });
      },
      onTransmissionRecorded: (tx: TransmissionRecord) => {
        const eng = engineRef.current;
        if (eng) {
          setHudState({
            ...eng.state,
            civilizations: { ...eng.state.civilizations },
            chronicle: eng.state.chronicle.slice(),
            thoughts: eng.state.thoughts.slice(0, 80),
            transmissions: (eng.state.transmissions ?? []).slice(0, 80),
            interrogations: (eng.state.interrogations ?? []).slice(0, 40),
          });
        }
        // What is said in a call is heard in the call
        const from = eng?.state.civilizations[tx.fromCivId];
        if (audioEnabledRef.current && from && !tx.council && !callRef.current) {
          speakLatest({ id: tx.id, people: from.doctrine, text: localize(tx.message) });
        }
      },
    });

    engine.setBrainMode(initialMode);

    engineRef.current = engine;
    canSaveRef.current = false;

    const renderer = new GalaxyRenderer3D(host, {
      onSelect: (obj) => {
        selectObject(obj);
        if (obj) updatePrefs({ mapHintSeen: true });
      },
      onTrackingChange: (target) => {
        setTrackedTarget(target);
      },
      onFpsUpdate: (nextFps) => {
        setFps(nextFps);
      },
      onCursorMove: (pos, zoom) => {
        setCursorCoords({
          xLy: Math.round(pos.x * LY_PER_UNIT),
          yLy: Math.round(pos.y * LY_PER_UNIT),
          zoom,
        });
      },
      onToolClick: (tool, star) => applyToolRef.current(tool, star),
    });

    applyToolRef.current = (tool, star) => {
      if (!star) {
        showToast('Ahí no hay ninguna estrella. Acércate un poco o elígela de la lista.');
        return;
      }
      const criticalBefore = criticalCountRef.current;
      // A critical event already explains what happened, with its own buttons
      const confirm = (text: string) => {
        if (criticalCountRef.current === criticalBefore) showToast(text);
      };

      if (tool === 'asteroid') {
        if (engine.triggerAsteroid(star.id)) {
          handleSelectTool('select');
          selectObject({ kind: 'star', id: star.id });
          toolDoneRef.current(TOOL_MOMENT.asteroid, `El asteroide va hacia ${star.catalogName}`, [star.ownerId]);
        }
      } else if (tool === 'derelict') {
        if (engine.placeDerelict(star.id)) {
          handleSelectTool('select');
          selectObject({ kind: 'star', id: star.id });
          toolDoneRef.current(TOOL_MOMENT.derelict, `Has dejado una sonda antigua en ${star.catalogName}`, [star.ownerId]);
        }
      } else if (tool === 'wormhole') {
        const first = wormholeFirstIdRef.current;
        if (!first) {
          setWormholeFirstId(star.id);
          renderer.setWormholeStart(star.id);
        } else if (first === star.id) {
          showToast('Es la misma estrella. Elige otra para el segundo extremo.');
        } else {
          const start = engine.state.stars.find((s) => s.id === first);
          const from = start?.catalogName ?? 'la primera estrella';
          if (engine.createWormhole(first, star.id)) {
            handleSelectTool('select');
            const ends = [...new Set([start?.ownerId, star.ownerId])];
            toolDoneRef.current(ends.filter(Boolean).length === 2 ? TOOL_MOMENT.wormhole : undefined, `Agujero de gusano abierto entre ${from} y ${star.catalogName}`, ends);
          } else {
            showToast('Esas dos estrellas ya están unidas. Elige otra.');
          }
        }
      } else if (tool === 'supernova') {
        if (engine.triggerSupernova(star.id)) {
          handleSelectTool('select');
          engine.spendMove();
          confirm(`${star.catalogName} ha explotado.`);
        } else {
          showToast('Esa estrella ya explotó. Elige otra.');
        }
      } else if (tool === 'sociology') {
        if (!star.ownerId) {
          showToast(`En ${star.catalogName} no vive nadie. Elige un mundo habitado.`);
          return;
        }
        const civ = engine.state.civilizations[star.ownerId];
        handleSelectTool('select');
        setSociologyTarget({
          systemId: star.id,
          systemName: localize(star.catalogName),
          civName: localize(civ.name),
          civColor: civ.color,
        });
      }
    };

    rendererRef.current = renderer;
    let rafId = 0;
    let lastTime = performance.now();
    let frameCount = 0;
    let lastHudSync = 0;
    let lastHudSig = '';
    let cancelled = false;

    const restore = async () => {
      const { game, damaged } = await restoreGame();
      if (cancelled) return;
      const opened = game !== null && engine.loadSnapshot(game);
      if (opened) {
        if (engine.state.speed > 1) chosenSpeedRef.current = engine.state.speed;
        if (engine.state.guardian) chosenSpeedRef.current = PACE;
        if (prefs.welcomeSeen) showToast(`Seguimos donde lo dejaste: año ${formatYear(engine.state.year)}.`);
      }
      if (damaged) {
        showToast(opened ? 'La última partida estaba dañada, así que abrimos una anterior.' : 'La última partida estaba dañada, así que empieza un universo nuevo.', {
          detail: 'La hemos apartado en «Partidas guardadas» por si se pudiera recuperar.',
        });
      }
      canSaveRef.current = true;
      setHudState({ ...engine.state });
      await renderer.init(engine.state);
      lastTime = performance.now();
    };

    restore().then(() => {
      if (cancelled) return;
      const loop = (now: number) => {
        if (cancelled) return;
        const dt = (now - lastTime) / 1000;
        lastTime = now;

        engine.held = heldRef.current;
        engine.tick(dt);
        if (engine.held) heldRef.current = true;
        // Behind a close-up the map barely shows, so it leaves the graphics card to the model
        frameCount++;
        if (frameCount % mapRestRef.current === 0) renderer.render(engine.state);

        if (now - lastHudSync > 125) {
          lastHudSync = now;
          const s = engine.state;
          const sig = `${s.seed}|${Math.floor(s.year * 10)}|${s.speed}|${engine.getIsAIInFlight() ? 1 : 0}|${s.stars.length}|${s.vessels.length}|${s.wormholes.length}|${s.chronicle[0]?.id ?? ''}|${s.thoughts[0]?.id ?? ''}|${s.transmissions?.[0]?.id ?? ''}|${s.interrogations?.[0]?.id ?? ''}|${s.dilemma?.id ?? ''}|${s.guardian ? `${s.guardian.card?.id}|${s.guardian.phase}|${Math.floor(s.guardian.energy * 5)}|${s.guardian.news?.title}` : ''}`;
          if (sig !== lastHudSig) {
            lastHudSig = sig;
            setHudState({
              ...s,
              civilizations: { ...s.civilizations },
              chronicle: s.chronicle.slice(),
              thoughts: s.thoughts.slice(0, 80),
              transmissions: (s.transmissions ?? []).slice(0, 80),
              interrogations: (s.interrogations ?? []).slice(0, 40),
            });
          }
        }
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    });

    /** Every so often, a point of the past to be able to return to. */
    const keepPast = async () => {
      const { state } = engine;
      const gap = Math.max(100, state.year * 0.06);
      if (!canSaveRef.current || state.guardian || state.year < 50 || state.year - (state.lastMomentYear ?? -Infinity) < gap) return;
      await keepMoment(state).catch((error) => console.warn('No se ha podido guardar este momento:', error));
    };
    const saveInterval = setInterval(() => void autosave().then(keepPast), AUTOSAVE_INTERVAL_MS);
    // Leaving the tab is often the last chance to save
    const onHide = () => {
      if (document.visibilityState === 'hidden') void autosave();
    };
    document.addEventListener('visibilitychange', onHide);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      clearInterval(saveInterval);
      document.removeEventListener('visibilitychange', onHide);
      canSaveRef.current = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      stopSpeech();
      renderer.destroy();
      rendererRef.current = null;
      engineRef.current = null;
    };
    // The engine is created once: preferences read here are only the initial ones
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showToast, autosave, startEventCinematic, handleSpeedChange, handleSelectTool, selectObject, updatePrefs]);

  // Time waits while the welcome or the guide are on screen
  const holdTime = dialog === 'welcome' || dialog === 'challenges' || dialog === 'arcade' || tourOpen;
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || !holdTime) return;
    const before = eng.state.speed;
    eng.setSpeed(0);
    return () => {
      if (eng.state.speed === 0) eng.setSpeed(before);
    };
  }, [holdTime]);

  const waitingRef = useRef(false);
  waitingRef.current = waiting;
  const handleTogglePause = useCallback(() => {
    const eng = engineRef.current;
    // With a decision on the table, time only goes on once it is taken
    if (!eng || waitingRef.current || heldRef.current) return;
    if (eng.state.speed === 0) {
      handleSpeedChange(chosenSpeedRef.current);
    } else {
      chosenSpeedRef.current = eng.state.speed;
      handleSpeedChange(0);
    }
  }, [handleSpeedChange]);

  const startTour = useCallback(() => {
    // The guide walks through controls that a guardian game does not have
    if (engineRef.current?.state.guardian) {
      setDialog('play');
      return;
    }
    updatePrefs({ welcomeSeen: true });
    setDialog(null);
    setToast(null);
    handleSelectTool('select');
    selectObject(null);
    setPanelCollapsed(isSmallScreen());
    rendererRef.current?.fitGalaxy();
    setTourOpen(true);
  }, [handleSelectTool, selectObject, updatePrefs]);

  // Keyboard: Escape steps back one level at a time; the rest are optional shortcuts
  const onKeyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  onKeyRef.current = (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (tourOpen || document.querySelector('dialog[open]')) return;

    if (e.key === 'Escape') {
      if (photoMode) {
        setPhotoMode(false);
      } else if (callShown?.big) {
        handleCallClose();
      } else if (staging) {
        // Nothing to step back from: a minigame is played or left to chance
      } else if (sceneCinematic) {
        endScene();
      } else if (activeCinematic) {
        rendererRef.current?.stopCinematic();
        setActiveCinematic(null);
      } else if (activeTool !== 'select') {
        handleSelectTool('select');
      } else if (toast) {
        setToast(null);
      } else if (selected) {
        selectObject(null);
      }
      return;
    }

    if (sceneCinematic || activeCinematic || staging || callShown?.big) return;
    if (guardian && ['1', '2', '3', '4'].includes(e.key)) {
      // The options of the card are numbered
      const option = !turn && guardian.card?.options[Number(e.key) - 1];
      if (option && option.cost <= Math.floor(guardian.energy + 1e-6)) handleChooseOption(option.id);
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('input, select, textarea')) return;
    const onMap = target === document.body || Boolean(canvasHostRef.current?.contains(target));
    const renderer = rendererRef.current;

    // Arrows belong to the focused map, so they never fight with scrolling
    const pan: Record<string, [number, number]> = {
      ArrowLeft: [-0.08, 0],
      ArrowRight: [0.08, 0],
      ArrowUp: [0, 0.08],
      ArrowDown: [0, -0.08],
    };
    if (onMap && pan[e.key]) {
      e.preventDefault();
      renderer?.panBy(...pan[e.key]);
      return;
    }

    if (!prefs.shortcuts) return;
    if (e.key === ' ' && onMap) {
      e.preventDefault();
      if (!e.repeat) handleTogglePause();
    } else if (e.key === '+' || e.key === '=') {
      renderer?.zoomBy(1.35);
    } else if (e.key === '-') {
      renderer?.zoomBy(1 / 1.35);
    } else if (e.key === '0') {
      renderer?.fitGalaxy();
    } else if (e.key === '1' || e.key === '2' || e.key === '3') {
      const civ = engineRef.current?.state.civilizations[CIV_IDS[Number(e.key) - 1]];
      if (civ) handleFocusSystem(civ.homeSystemId);
    } else if (e.key === 'b' || e.key === 'B') {
      e.preventDefault();
      setDialog('places');
    } else if ((e.key === 'r' || e.key === 'R') && !guardian && !hudState?.challenge) {
      e.preventDefault();
      setDialog('challenges');
    } else if (e.key === 'f' || e.key === 'F') {
      if (photoMode) setPhotoMode(false);
      else enterPhotoMode();
    } else if (e.key === 'm' || e.key === 'M') {
      updatePrefs({ sound: !prefs.sound });
    } else if (e.key === '?') {
      setDialog('help');
    }
  };
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    rendererRef.current?.setLabelScale(TEXT_SCALE[prefs.textSize]);
    rendererRef.current?.setReducedMotion(prefs.reduceMotion);
  }, [prefs.textSize, prefs.reduceMotion]);

  useEffect(() => {
    engineRef.current?.setDilemmas(prefs.dilemmas);
    if (engineRef.current) engineRef.current.allowWhispers = prefs.dilemmas;
  }, [prefs.dilemmas]);
  useEffect(() => {
    rendererRef.current?.setBloomEnabled(prefs.hdr);
  }, [prefs.hdr]);

  // Browsers keep quiet until the person touches the page, so the sound waits for that
  useEffect(() => {
    sound.setVolume(prefs.volume);
    if (!prefs.sound) {
      sound.setEnabled(false);
      return;
    }
    const wake = () => sound.setEnabled(true);
    if (navigator.userActivation?.hasBeenActive) wake();
    window.addEventListener('pointerdown', wake, { once: true });
    window.addEventListener('keydown', wake, { once: true });
    return () => {
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [prefs.sound, prefs.volume]);

  // What just happened, heard once; opening a game makes no noise
  const heardRef = useRef<{ seed: number; strike?: string; dilemma?: string; message?: string; event?: string } | null>(null);
  useEffect(() => {
    if (!hudState) return;
    sound.setMood(musicMood(hudState));
    const now = {
      seed: hudState.seed,
      strike: hudState.strikes?.[0]?.id,
      dilemma: hudState.dilemma?.id,
      message: hudState.transmissions?.[0]?.id,
      event: hudState.chronicle[0]?.id,
    };
    const before = heardRef.current;
    heardRef.current = now;
    if (!before || before.seed !== now.seed) return;
    if (now.strike && now.strike !== before.strike) sound.play(hudState.strikes![0].kind === 'defensa' ? 'escudo' : 'impacto', 0.6);
    if (now.dilemma && now.dilemma !== before.dilemma) sound.play('dilema');
    if (now.message !== before.message && hudState.speed <= 50) sound.play('mensaje');
    if (now.event !== before.event && hudState.chronicle[0].title.includes('nueva etapa')) sound.play('etapa');
  }, [hudState]);

  const enterPhotoMode = useCallback(() => {
    setToast(null);
    setPhotoMode(true);
  }, []);

  const handleShoot = useCallback(async () => {
    const photo = rendererRef.current?.capture();
    const year = Math.floor(engineRef.current?.state.year ?? 0);
    const saved = photo ? await saveImage(photo, `Observatorio año ${year}`) : false;
    if (!saved) {
      showToast('No se ha podido hacer la foto. Prueba con la ventana más pequeña.');
      return;
    }
    const eng = engineRef.current;
    if (eng) {
      eng.grantFeat('foto');
      setHudState({ ...eng.state });
    }
  }, [showToast]);

  // ---------------------------------------------------------------- Guardian game

  const showTurn = useCallback((outcome: GuardianOutcome, extra: Partial<Turn> & { overline: string; color: string }) => {
    setTurn({
      changes: outcome.changes.map((c): GuardianChange => ({ ...c, text: localize(c.text) })),
      title: localize(outcome.title),
      detail: localize(outcome.detail),
      ...extra,
      text: extra.text && localize(extra.text),
    });
  }, []);

  const calmScenes = prefs.reduceMotion;
  /** A scene of the guardian game; time waits until it is over. */
  const playScene = useCallback(
    (data: Omit<ActiveCinematicData, 'year'>) => {
      const eng = engineRef.current;
      if (!eng || calmScenes) return;
      eng.setSpeed(0);
      setToast(null);
      setSceneCinematic({ ...data, title: localize(data.title), detail: localize(data.detail), year: eng.state.year });
    },
    [calmScenes]
  );
  /** A notice that had to wait until a scene was over. */
  const tellRef = useRef<({ title: string; detail: string } & Partial<Omit<Toast, 'text'>>) | null>(null);
  const endScene = useCallback(() => {
    setSceneCinematic(null);
    if (tellRef.current) {
      const { title, ...rest } = tellRef.current;
      showToast(title, rest);
    }
    tellRef.current = null;
    const before = replayRef.current;
    replayRef.current = null;
    if (before !== null) {
      engineRef.current?.setSpeed(before);
      return;
    }
    const g = engineRef.current?.state.guardian;
    if (g?.phase === 'jugando' && !g.card && !waitingRef.current) handleSpeedChange(chosenSpeedRef.current === FAST ? FAST : PACE);
  }, [handleSpeedChange, showToast]);

  /** What a decision looks like. In the free game time goes on afterwards as it was. */
  const playMoment = useCallback(
    (moment: MomentKind | undefined, title: string, ids: CivId[]) => {
      const eng = engineRef.current;
      if (!eng || !moment || !prefsRef.current.moments || calmScenes) return;
      const { civilizations, guardian: g } = eng.state;
      const a = civilizations[ids[0]];
      const rest = [...ids.slice(1), ...CIV_IDS].filter((id, i, all) => id !== ids[0] && all.indexOf(id) === i);
      if (!g) {
        replayRef.current ??= eng.state.speed;
        eng.setSpeed(0);
      }
      playScene({
        kind: 'moment',
        moment,
        title,
        detail: '',
        civId: a.id,
        civColorHex: a.colorHex,
        civColorCss: a.color,
        threat: g?.threat,
        fleets: [a, ...rest.map((id) => civilizations[id])].map(fleetOf),
      });
    },
    [calmScenes, playScene]
  );

  /** Something the person has done with a tool: first it is seen, and then told. */
  const toolDone = (moment: MomentKind | undefined, title: string, ids: Array<CivId | null | undefined>, detail = '') => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.spendMove();
    const who = ids.filter((id): id is CivId => Boolean(id));
    if (moment && who.length > 0 && prefsRef.current.moments && !calmScenes) {
      playMoment(moment, title, who);
      tellRef.current = { title, detail };
    } else showToast(title, { detail });
    setHudState({ ...eng.state });
  };
  const toolDoneRef = useRef(toolDone);
  toolDoneRef.current = toolDone;

  const challengeEndRef = useRef<(c: Challenge, won: boolean, stars: number) => void>(() => {});
  challengeEndRef.current = (c, won, stars) => {
    const title = won ? 'Reto conseguido' : 'Reto perdido';
    const detail = `${c.title}. ${won ? `Ganas ${stars} ${stars === 1 ? 'estrella' : 'estrellas'}.` : 'Esta vez no ha podido ser.'}`;
    const notice = { title, detail, tone: 'critical' as const, event: true, stays: true, actions: [{ label: 'Otro reto', onClick: () => { setToast(null); setDialog('challenges'); } }, { label: 'Seguir', onClick: () => setToast(null) }] };
    sound.play(won ? 'logro' : 'fallo', 1);
    if (prefsRef.current.moments && !calmScenes) {
      playMoment(won ? CHALLENGE_MOMENT[c.kind] : 'apagon', won ? 'Lo has conseguido' : 'No ha podido ser', c.b ? [c.a, c.b] : [c.a]);
      tellRef.current = notice;
    } else {
      const { title: text, ...rest } = notice;
      showToast(text, rest);
    }
    void autosave();
  };

  const showAlliance = useCallback(
    (pair: [CivId, CivId] | undefined) => {
      const eng = engineRef.current;
      if (!eng || !pair) return;
      const [a, b] = pair.map((id) => eng.state.civilizations[id]);
      playScene({
        kind: 'alliance',
        title: `${a.shortName} y ${b.shortName}, aliadas`,
        detail: 'Por primera vez vuelan hacia el mismo sitio.',
        fleets: [fleetOf(a), fleetOf(b)],
      });
    },
    [playScene]
  );

  const handleAnswerCard = useCallback(
    (optionId: string, played?: GameResult) => {
      const eng = engineRef.current;
      const card = eng?.state.guardian?.card;
      const outcome = eng?.answerCard(optionId, played);
      if (!eng || !card || !outcome) return;
      // What has just been played has already been seen
      if (outcome.allied) showAlliance(outcome.allied);
      else if (!played || played.luck)
        playMoment(
          optionId === 'seguir' ? CARD_MOMENT[card.kind] : ANSWER_MOMENT[`${card.kind}/${optionId}`],
          optionId === 'seguir' || optionId === 'jugar' ? card.title : card.options.find((o) => o.id === optionId)?.label ?? card.title,
          [card.civId, card.otherId, card.thirdId]
        );
      const color = eng.state.civilizations[card.civId].color;
      // What comes back has nothing to choose: cause and effect are read together
      const back = optionId === 'seguir';
      showTurn(outcome, {
        skill: prefsRef.current.minigames ? outcome.skill : undefined,
        overline: back && card.because ? `Año ${formatYear(card.year)}. Porque ${card.because}` : back || optionId === 'jugar' ? `Año ${formatYear(card.year)}` : card.title,
        color,
        text: back ? card.text : undefined,
      });
      setHudState({ ...eng.state });
      void autosave();
    },
    [autosave, playMoment, setHudState, showAlliance, showTurn]
  );

  /** Some answers have to be earned first. */
  const handleChooseOption = useCallback(
    (optionId: string) => {
      const eng = engineRef.current;
      const g = eng?.state.guardian;
      const option = g?.card?.options.find((o) => o.id === optionId);
      if (!eng || !g?.card || !option || option.cost > Math.floor(g.energy + 1e-6)) return;
      if (!option.game || !prefsRef.current.minigames) {
        handleAnswerCard(optionId);
        return;
      }
      const a = eng.state.civilizations[g.card.civId];
      const b = eng.state.civilizations[g.card.otherId];
      setToast(null);
      setMinigame({
        optionId,
        id: performance.now(),
        kind: option.game,
        title: localize(g.card.title),
        level: gameLevel(eng.state),
        // The light of the person is always the same; the rest belongs to whoever is in trouble
        color: a.color === '#FFD60A' ? '#E6ECF2' : '#FFE08A',
        other: option.game === 'sintonia' && b !== a ? b.color : a.color,
        danger: THREATS[g.threat].color,
        style: a.doctrine,
        reduceMotion: prefsRef.current.reduceMotion,
      });
    },
    [handleAnswerCard]
  );

  /** A minigame that no card has asked for. Each time it is somebody else's turn to lend their ships. */
  const playFor = useCallback((why: 'sala' | 'cadena' | 'reto' | 'decision', kind: GameKind, level: number, title: string, optionId = '', whose?: CivId) => {
    const eng = engineRef.current;
    if (!eng) return;
    const civs = CIV_IDS.map((id) => eng.state.civilizations[id]);
    const a = civs.find((c) => c.id === whose) ?? civs[Math.floor(Math.random() * 3)];
    const b = civs.find((c) => c !== a)!;
    setDialog(null);
    setToast(null);
    setMinigame({
      optionId,
      id: performance.now(),
      why,
      kind,
      title,
      level,
      color: a.color === '#FFD60A' ? '#E6ECF2' : '#FFE08A',
      other: kind === 'sintonia' ? b.color : a.color,
      danger: '#FF4D5E',
      style: a.doctrine,
      reduceMotion: prefsRef.current.reduceMotion,
      free: why === 'sala' || why === 'cadena',
      run: why === 'cadena' ? runRef.current.length : undefined,
    });
  }, []);

  const playForRef = useRef(playFor);
  playForRef.current = playFor;

  const playRun = useCallback(() => {
    const kind = nextInRun(runRef.current);
    playFor('cadena', kind, runLevel(runRef.current.length), GAMES[kind].name);
  }, [playFor]);

  const handleMinigameDone = (result: GameResult) => {
    const played = minigame;
    setMinigame(null);
    if (!played) return;
    if (!played.why) {
      handleAnswerCard(played.optionId, result);
      return;
    }
    if (played.why === 'decision') {
      handleAnswerDilemma(played.optionId, result);
      return;
    }
    if (played.why === 'reto') {
      const won = result.skill !== 'mal';
      engineRef.current?.earnMove(won);
      if (engineRef.current) setHudState({ ...engineRef.current.state });
      showToast(won ? 'Te has ganado una intervención más.' : 'No ha salido. Tendrás que apañarte con lo que hay.');
    } else if (played.why === 'sala') {
      if (!result.luck) keepMark(played.kind, arcadeLevel, result);
      setRunEnded(undefined);
      setDialog('arcade');
    } else if (result.skill !== 'mal') {
      runRef.current = [...runRef.current, played.kind];
      playRun();
    } else {
      const n = runRef.current.length;
      const record = n > readArcade().run;
      keepRun(n);
      runRef.current = [];
      setRunEnded({ n, record });
      setDialog('arcade');
    }
  };

  const cardId = guardian?.card?.id;
  useEffect(() => {
    const eng = engineRef.current;
    const card = eng?.state.guardian?.card;
    if (!eng || !card || !cardId) return;
    sound.play('dilema');
    setToast(null);
    const home = eng.state.stars.find((s) => s.id === eng.state.civilizations[card.civId].homeSystemId);
    if (home) rendererRef.current?.focusOn(home.x, home.y, 0.42);
    const civ = eng.state.civilizations[card.civId];
    const { threat } = eng.state.guardian!;
    if (card.kind === 'avanzadilla') {
      playScene({ kind: 'raid', title: card.title, detail: 'El cielo se cierra en mitad del día.', civId: civ.id, civColorHex: civ.colorHex, threat });
    } else if (card.kind === 'trato') {
      playScene({ kind: 'voice', title: `«Dame a ${civ.shortName}»`, detail: 'No es un sonido. Es algo que de pronto sabes.', threat });
    } else if (card.kind === 'descubierto') {
      const friendly = (eng.state.observer?.trust[civ.id] ?? 0) >= 0;
      playScene({
        kind: 'found',
        title: `${civ.shortName} mira hacia ti`,
        detail: friendly ? 'Todas sus luces, a la vez. Parece un saludo.' : 'Todos sus focos, a la vez. No parece un saludo.',
        civId: civ.id,
        civColorHex: civ.colorHex,
        friendly,
      });
    }
    if (card.options.length === 1 && card.options[0].id === 'seguir') handleAnswerCard('seguir');
  }, [cardId, handleAnswerCard, playScene]);

  const handleContinue = useCallback(() => {
    setTurn(null);
    const eng = engineRef.current;
    if (!eng?.state.guardian) return;
    rendererRef.current?.fitGalaxy();
    if (eng.state.guardian.phase === 'jugando' && !eng.state.guardian.card) {
      handleSpeedChange(chosenSpeedRef.current === FAST ? FAST : PACE);
    }
  }, [handleSpeedChange]);

  const handleUsePower = useCallback(
    (power: PowerId, a: CivId, b?: CivId) => {
      const eng = engineRef.current;
      const outcome = eng?.usePower(power, a, b);
      if (!eng || !outcome) return;
      sound.play(power === 'castigo' ? 'impacto' : 'escudo', 0.7);
      setHudState({ ...eng.state });
      const detail = `${outcome.detail}${outcome.changes.length ? ` ${outcome.changes.map((c) => c.text).join('. ')}.` : ''}`;
      showToast(outcome.title, { detail });
      if (!eng.state.guardian?.card) handleSpeedChange(chosenSpeedRef.current === FAST ? FAST : PACE);
      if (outcome.allied) showAlliance(outcome.allied);
      else playMoment(POWER_MOMENT[power], outcome.title, b ? [a, b] : [a]);
      // The scene takes the notice away, and what it says is still to be read
      tellRef.current = { title: outcome.title, detail };
    },
    [handleSpeedChange, playMoment, setHudState, showAlliance, showToast]
  );

  const handleChoosing = useCallback(
    (choosing: boolean) => {
      const eng = engineRef.current;
      if (!eng || waitingRef.current) return;
      if (choosing) eng.setSpeed(0);
      else handleSpeedChange(chosenSpeedRef.current === FAST ? FAST : PACE);
    },
    [handleSpeedChange]
  );

  // What happens without asking is told in passing
  const news = guardian?.news?.title;
  useEffect(() => {
    const g = engineRef.current?.state.guardian;
    if (!news || !g?.news || turn || sceneCinematic) return;
    // The first world that falls in a war between them is seen from close up
    const blow = engineRef.current!.state.strikes?.find((k) => k.attackerId);
    if (blow?.kind === 'impacto' && blow.defenderId && !g.seen.includes('guerra_vista') && !calmScenes) {
      g.seen = [...g.seen, 'guerra_vista'];
      const victim = engineRef.current!.state.civilizations[blow.defenderId];
      playScene({ kind: 'impact', title: g.news.title, detail: g.news.detail, civId: victim.id, civName: localize(victim.name), civColorHex: victim.colorHex, civColorCss: victim.color });
      g.news = undefined;
      return;
    }
    showToast(g.news.title, { tone: 'critical', overline: `Año ${formatYear(engineRef.current!.state.year)}`, detail: g.news.detail });
    // Your shield did its work
    const saved = g.news.title.startsWith('Tu escudo') && blow === undefined ? undefined : g.news.title.startsWith('Tu escudo');
    const who = saved && CIV_IDS.find((id) => g.news!.title.includes(engineRef.current!.state.civilizations[id].shortName));
    if (who) {
      tellRef.current = { title: g.news.title, detail: g.news.detail };
      playMoment('escudo', g.news.title, [who]);
    }
    g.news = undefined;
  }, [news, turn, sceneCinematic, calmScenes, playMoment, playScene, showToast]);

  // ---------------------------------------------------------------- Calls between civilizations
  const callSpeedRef = useRef<TimeWarpSpeed | null>(null);
  const lastCallRef = useRef({ id: '', at: -1e9 });
  /** Time waits while a call fills the screen, and goes on as it was. */
  const openCall = useCallback((call: Council, big: boolean) => {
    const eng = engineRef.current;
    if (!eng) return;
    lastCallRef.current = { id: call.id, at: performance.now() };
    if (big) {
      callSpeedRef.current ??= eng.state.speed;
      eng.setSpeed(0);
      setToast(null);
    }
    // Two voices at the same time are not understood
    stopSpeech();
    setCallShown({ call, big });
  }, []);
  const resumeAfterCall = useCallback(() => {
    const before = callSpeedRef.current;
    callSpeedRef.current = null;
    const eng = engineRef.current;
    if (before === null || !eng) return;
    const g = eng.state.guardian;
    if (g && (g.card || g.phase !== 'jugando' || waitingRef.current)) return;
    if (before !== 0) handleSpeedChange(before);
  }, [handleSpeedChange]);
  const callRef = useRef(callShown);
  callRef.current = callShown;
  const handleCallClose = useCallback(() => {
    const shown = callRef.current;
    setCallShown(null);
    // Whoever hangs up has nothing to whisper
    engineRef.current?.whisper(null);
    lastCallRef.current.at = performance.now();
    if (shown?.big) resumeAfterCall();
    if (shown?.call.allied && shown.call.done) showAlliance(shown.call.allied);
  }, [resumeAfterCall, showAlliance]);
  const handleCallSize = useCallback(
    (big: boolean) => {
      const shown = callRef.current;
      if (!shown) return;
      if (engineRef.current?.state.guardian) updatePrefs({ bigCalls: big });
      if (big) openCall(shown.call, true);
      else {
        setCallShown({ ...shown, big: false });
        resumeAfterCall();
      }
    },
    [openCall, resumeAfterCall, updatePrefs]
  );

  const handleWhisper = useCallback((kind: WhisperKind | null) => {
    if (kind) sound.play('lanzar', 0.3);
    engineRef.current?.whisper(kind);
  }, []);

  const liveCall = hudState?.call;
  useEffect(() => {
    const eng = engineRef.current;
    if (!liveCall || !eng) return;
    const shown = callRef.current;
    // The last night does not wait for anybody to hang up
    if (shown && !(liveCall.eve && shown.call.id !== liveCall.id)) {
      if (shown.call.id === liveCall.id) setCallShown({ ...shown, call: liveCall });
      else if (liveCall.open) eng.whisper(null);
      return;
    }
    // Nobody is listening to this one, so nobody can whisper in it either
    const ignore = () => {
      if (liveCall.open) eng.whisper(null);
    };
    if (lastCallRef.current.id === liveCall.id) return ignore();
    const playing = eng.state.guardian?.phase === 'jugando';
    // One from long ago, or from a game that has just been opened
    if (liveCall.done && eng.state.year - liveCall.year > 60) return;
    // In the free game they never stop calling each other: now and then is enough
    if (!playing && !liveCall.asked && (eng.state.speed > 500 || performance.now() - lastCallRef.current.at < 120000)) {
      lastCallRef.current.id = liveCall.id;
      return ignore();
    }
    if (eng.state.guardian && !playing) return ignore();
    openCall(liveCall, liveCall.asked || (playing && (prefsRef.current.bigCalls || Boolean(liveCall.eve)) && !calmScenes));
  }, [liveCall, calmScenes, openCall]);

  const handleFight = useCallback(() => {
    const eng = engineRef.current;
    const g = eng?.state.guardian;
    if (!eng || !g || g.phase !== 'final') return;
    setToast(null);
    setBattle({
      fleets: CIV_IDS.map((id) => eng.state.civilizations[id]).filter((c) => !c.defeated).map(fleetOf),
      ratio: assess(eng.state).defence / g.need,
      pulses: Math.floor(g.energy + 1e-6),
    });
  }, []);

  // The worlds of the scenes are painted in the background, one at a time and once the map is up
  const homes = hudState && CIV_IDS.map((id) => `${hudState.civilizations[id].doctrine}|${hudState.civilizations[id].colorHex}`).join();
  useEffect(() => {
    if (!homes) return;
    let gone = false;
    const timer = setTimeout(async () => {
      for (const home of homes.split(',')) {
        if (gone) return;
        const [style, color] = home.split('|');
        await prepareHome(style as FleetLook['style'], Number(color));
      }
    }, 2500);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [homes]);

  const endingRef = useRef<ActiveCinematicData | null>(null);
  /** The end, once more. In a game opened again it is put back together from what was written down. */
  const handleSeeEnding = useCallback(() => {
    if (endingRef.current?.year === engineRef.current?.state.year && endingRef.current) {
      setSceneCinematic(endingRef.current);
      return;
    }
    const s = engineRef.current?.state;
    const last = s?.chronicle.find((e) => ['victory', 'defeat'].includes(sceneOf(e.title, s)?.kind ?? ''));
    if (last) startEventCinematic({ ...last, again: true });
  }, [startEventCinematic]);

  const handleLastStand = useCallback(
    (chosen: LastStand, fought?: BattleResult) => {
      const eng = engineRef.current;
      const g = eng?.state.guardian;
      if (!eng || !g || g.phase !== 'final') return;
      const fleets = CIV_IDS.map((id) => eng.state.civilizations[id]).filter((c) => !c.defeated).map(fleetOf);
      const result = eng.endGuardian(chosen, fought);
      const { how } = result;
      setBattle(null);
      const { record, allBeaten } = keepGuardianGame(eng.state);
      if (allBeaten) eng.grantFeat('amenazas');
      setNewRecord(record);
      setToast(null);
      const threat = THREATS[g.threat];
      const ending: ActiveCinematicData = {
        kind: result.won ? 'victory' : 'defeat',
        title: result.won ? `${threat.name} se deshace` : 'Las luces se apagan',
        detail: result.won
          ? how === 'sacrificio'
            ? 'Entre las flotas y la oscuridad se pone alguien a quien nadie había visto nunca del todo.'
            : 'Por primera vez, disparan en la misma dirección.'
          : 'Disparan hasta el final. No es suficiente.',
        year: eng.state.year,
        threat: g.threat,
        fleets,
      };
      endingRef.current = ending;
      setSceneCinematic(ending);
      setHudState({ ...eng.state });
      void autosave();
    },
    [autosave, setHudState]
  );

  // Achievements join those of other universes, and the new ones wait for a quiet moment to be told
  const featsKey = hudState && `${hudState.seed}|${hudState.branch}|${Object.keys(hudState.feats?.got ?? {}).length}`;
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || !featsKey || !canSaveRef.current) return;
    const fresh = collect(eng.state);
    if (fresh.length > 0) setNewFeats((waiting) => [...waiting, ...fresh]);
  }, [featsKey]);
  const calm = !turn && !guardian?.card && guardian?.phase !== 'fin' && !toast && !dialog && !book && !tourOpen && !photoMode && !activeCinematic && !sceneCinematic && !staging;
  useEffect(() => {
    if (newFeats.length === 0 || !calm) return;
    const one = newFeats.length === 1;
    showToast(one ? newFeats[0].name : `${newFeats.length} logros nuevos`, {
      overline: one ? 'Logro conseguido' : undefined,
      detail: one ? newFeats[0].how : `${newFeats.slice(0, 4).map((f) => f.name).join(', ')}${newFeats.length > 4 ? ' y más' : ''}.`,
      actions: [{ label: 'Ver los logros', onClick: () => (setToast(null), setDialog('feats')) }],
    });
    setNewFeats([]);
  }, [newFeats, calm, showToast]);

  const openFeats = useCallback(() => {
    // The marks may have gone up since the last achievement
    if (engineRef.current) collect(engineRef.current.state);
    setDialog('feats');
  }, []);

  const handleSaveIdentity = useCallback(
    (identities: Identities | undefined) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.setIdentities(identities);
      setHudState({ ...eng.state });
      setDialog(null);
      showToast(identities ? 'Nombres y colores cambiados.' : 'Han vuelto los nombres y colores originales.');
      void autosave();
    },
    [autosave, setHudState, showToast]
  );

  const handleAnswerDilemma = useCallback(
    (optionId: string, played?: GameResult) => {
      const eng = engineRef.current;
      const dilemma = eng?.state.dilemma;
      const game = dilemma?.options.find((o) => o.id === optionId)?.game;
      if (dilemma && game && !played && prefsRef.current.minigames) {
        // Somewhere between an easy and a hard one, and a little more with each decision
        playForRef.current('decision', game, Math.min(0.8, 0.35 + (eng?.state.observer?.decisions ?? 0) * 0.015), localize(dilemma.title), optionId, dilemma.civId);
        return;
      }
      const chosen = dilemma?.options.find((o) => o.id === optionId)?.label;
      // Kept with the question still open, so it can be answered again some day
      if (eng && dilemma && chosen && canSaveRef.current) {
        keepMoment(eng.state, { question: dilemma.title, chosen }).catch((error) =>
          console.warn('No se ha podido guardar este momento:', error)
        );
      }
      const outcome = eng?.answerDilemma(optionId, played);
      if (!eng || !outcome) return;
      setHudState({ ...eng.state });
      if (optionId !== 'nada') {
        showToast(outcome.title, { detail: outcome.detail });
        tellRef.current = { title: outcome.title, detail: outcome.detail };
      }
      if (dilemma) playMoment(DILEMMA_MOMENT[dilemma.kind].answers[played?.skill === 'mal' ? `${optionId}_mal` : optionId], outcome.title, [dilemma.civId, ...(dilemma.otherId ? [dilemma.otherId] : [])]);
    },
    [playMoment, showToast]
  );

  // Sync visibility flags to renderer
  useEffect(() => {
    rendererRef.current?.setVisibility({ ...layers, civFilter });
  }, [layers, civFilter]);

  const handleToggleAutoBrake = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    const next = !eng.state.autoBrake;
    eng.setAutoBrake(next);
    setHudState((prev) => (prev ? { ...prev, autoBrake: next } : prev));
  }, []);

  const handleSaveOllama = useCallback(
    (config: OllamaConfig, mode: BrainMode) => {
      setOllamaConfig(config);
      setBrainMode(mode);
      engineRef.current?.setOllamaConfig(config);
      engineRef.current?.setBrainMode(mode);
      try {
        localStorage.setItem(OLLAMA_CONFIG_KEY, JSON.stringify(config));
        localStorage.setItem(BRAIN_MODE_KEY, mode);
      } catch {
        // Ignore storage quota errors
      }
      showToast(
        mode === 'ollama'
          ? 'Ahora piensan las tres IA. La primera respuesta puede tardar un minuto.'
          : 'Ahora decide el cálculo automático.'
      );
    },
    [showToast]
  );

  const handleAskAI = useCallback(async (civId: CivId, question: string) => {
    const eng = engineRef.current;
    if (!eng) return;
    await eng.askCivilization(civId, toOriginal(question));
    setHudState({
      ...eng.state,
      civilizations: { ...eng.state.civilizations },
      chronicle: eng.state.chronicle.slice(),
      thoughts: eng.state.thoughts.slice(0, 80),
      transmissions: (eng.state.transmissions ?? []).slice(0, 80),
      interrogations: (eng.state.interrogations ?? []).slice(0, 40),
    });
  }, []);

  const handleToggleAudio = useCallback(() => {
    if (audioEnabledRef.current) stopSpeech();
    updatePrefs({ readAloud: !audioEnabledRef.current });
  }, [updatePrefs]);

  const handleTriggerNegotiation = useCallback(
    async (civA?: CivId, civB?: CivId, topic?: string) => {
      const eng = engineRef.current;
      if (!eng) return;
      if (eng.state.guardian?.phase === 'jugando' && civA && civB) {
        if (!eng.askForCouncil(civA, civB)) showToast('Ahora no pueden hablar', { detail: 'Te falta energía, o ya hay una conversación en marcha.' });
        setHudState({ ...eng.state });
        return;
      }
      if (eng.state.challenge?.moves === 0) {
        showToast('En este reto ya no puedes intervenir más.');
        return;
      }
      // It counts when they pick up, not when they hang up
      const talk = eng.startLiveNegotiation(civA, civB, topic, true);
      if (eng.state.call && !eng.state.call.done) eng.spendMove();
      const counted = Boolean(eng.state.call && !eng.state.call.done);
      if ((await talk) && !counted) eng.spendMove();
      setHudState({
        ...eng.state,
        civilizations: { ...eng.state.civilizations },
        chronicle: eng.state.chronicle.slice(),
        thoughts: eng.state.thoughts.slice(0, 80),
        transmissions: (eng.state.transmissions ?? []).slice(0, 80),
        interrogations: (eng.state.interrogations ?? []).slice(0, 40),
      });
    },
    []
  );

  const handleExport = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    const data = JSON.stringify(eng.serialize(), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `observatorio-anio-${Math.floor(eng.state.year)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Copia guardada en tu carpeta de descargas.');
  }, [showToast]);

  exportRef.current = handleExport;

  /** Leaves the screen as if the game had just been opened. */
  const showFreshGame = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    stopSpeech();
    eng.whisper(null);
    setLiveNegotiation(null);
    setTurn(null);
    setMinigame(null);
    setBattle(null);
    setSelected(null);
    setTrackedTarget(null);
    setBioModalTarget(null);
    setVesselModalId(null);
    setActiveCinematic(null);
    setSceneCinematic(null);
    setCallShown(null);
    callSpeedRef.current = null;
    handleSelectTool('select');
    rendererRef.current?.setSelected(null);
    rendererRef.current?.fitGalaxy();
    setHudState({ ...eng.state });
    setDialog(null);
    void autosave();
  }, [autosave, handleSelectTool]);

  /** Puts the game in progress aside, so opening or starting another one never loses it. */
  const keepCurrentGame = useCallback(async () => {
    const eng = engineRef.current;
    if (eng) await keepCopy(`Universo del año ${formatYear(eng.state.year)}`, eng.state);
  }, []);

  const handleSaveNamed = useCallback(
    async (name: string) => {
      const eng = engineRef.current;
      if (eng) await keepCopy(name, eng.state);
      showToast(`Guardada: ${name}.`);
    },
    [showToast]
  );

  const handleOpenSave = useCallback(
    async (save: SaveInfo) => {
      const game = await loadGame(save.id);
      if (!game) throw new Error('No existe');
      await keepCurrentGame();
      if (!engineRef.current?.loadSnapshot(game)) throw new Error('Dañada');
      showFreshGame();
      showToast(`Partida abierta: ${save.name}.`);
    },
    [keepCurrentGame, showFreshGame, showToast]
  );

  const handleRewind = useCallback(
    async (moment: SaveInfo) => {
      const eng = engineRef.current;
      const game = await loadGame(moment.id);
      if (!eng || !game || !moment.moment) throw new Error('No existe');
      const left = eng.state;
      await keepCopy(`Año ${formatYear(left.year)}, antes de volver al ${formatYear(moment.year)}`, left);
      const opened = eng.loadSnapshot({
        ...game,
        branch: newBranch(),
        lineage: [...(game.lineage ?? []), { branch: moment.moment.branch, until: moment.year }],
        identities: left.identities,
        otherFuture: (left.records ?? []).filter((r) => r.year >= moment.year - 1),
      });
      if (!opened) throw new Error('Dañada');
      if (eng.state.speed > 1) chosenSpeedRef.current = eng.state.speed;
      showFreshGame();
      showToast(`Has vuelto al año ${formatYear(moment.year)}.`, {
        detail: game.dilemma ? 'Puedes decidir otra vez.' : 'Desde aquí, la historia puede ir por otro camino.',
      });
    },
    [showFreshGame, showToast]
  );

  const handleImportClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || !engineRef.current) return;
      void (async () => {
        try {
          const parsed = JSON.parse(await file.text()) as SimulationSnapshot;
          if (Array.isArray(parsed?.stars) && parsed.civilizations) {
            await keepCurrentGame().catch(() => {});
            engineRef.current?.loadSnapshot(parsed);
            showFreshGame();
            showToast(`Copia abierta: año ${formatYear(parsed.year)}.`);
          } else {
            setDialog(null);
            showToast('Ese archivo no es una copia de un universo. Prueba con otro.');
          }
        } catch {
          setDialog(null);
          showToast('No se ha podido abrir ese archivo. Puede que esté dañado.');
        }
      })();
    },
    [keepCurrentGame, showFreshGame, showToast]
  );

  const handleNewUniverse = useCallback(async (recipe: UniverseRecipe) => {
    const eng = engineRef.current;
    if (!eng) return;
    const kept = await keepCurrentGame().then(
      () => true,
      () => false
    );
    eng.resetUniverse(recipe.seed, recipe.tempers);
    chosenSpeedRef.current = 50;
    showFreshGame();
    showToast('Universo nuevo en marcha. Las tres civilizaciones empiezan de cero.', {
      detail: kept ? 'El anterior está en Ajustes, en «Partidas guardadas».' : undefined,
    });
  }, [keepCurrentGame, showFreshGame, showToast]);

  const handleStartGuardian = useCallback(
    async (difficulty: Difficulty) => {
      const eng = engineRef.current;
      if (!eng) return;
      // A finished game is not worth keeping; anything else is
      if (eng.state.guardian?.phase !== 'fin') await keepCurrentGame().catch(() => {});
      updatePrefs({ welcomeSeen: true, mapHintSeen: true });
      eng.startGuardian({ difficulty }, 1 + Math.floor(Math.random() * 999_999));
      chosenSpeedRef.current = PACE;
      showFreshGame();
      setToast(null);
      const g = eng.state.guardian!;
      const threat = THREATS[g.threat];
      setTurn({
        overline: `Año ${formatYear(eng.state.year)}`,
        title: 'Algo se ha despertado',
        text: `En la galaxia donde no vive nadie ha empezado a moverse ${threat.the}. ${threat.what}`,
        detail: `Llegará en el año ${formatYear(g.arrival)}. ${threat.tip}`,
        changes: [],
        color: threat.color,
        button: 'Empezar',
      });
      playScene({ kind: 'awaken', title: 'Algo se ha despertado', detail: 'En la galaxia donde no vive nadie, las estrellas empiezan a apagarse.', threat: g.threat });
    },
    [keepCurrentGame, playScene, showFreshGame, updatePrefs]
  );

  const handleLeaveGuardian = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.leaveGuardian();
    chosenSpeedRef.current = 50;
    setTurn(null);
    setDialog(null);
    setHudState({ ...eng.state });
    showToast('Has pasado al modo libre. Este universo es tuyo.');
    void autosave();
  }, [autosave, setHudState, showToast]);

  const handleFocusSystem = useCallback((systemId: string) => {
    const eng = engineRef.current;
    if (!eng) return;
    const star = eng.state.stars.find((s) => s.id === systemId);
    if (!star) return;
    selectObject({ kind: 'star', id: star.id });
    uncoverMap();
    rendererRef.current?.focusOn(star.x, star.y, 1.85);
  }, [selectObject, uncoverMap]);

  const handlePickPlace = useCallback(
    (place: Place) => {
      setDialog(null);
      const tool = activeToolRef.current;
      if (tool !== 'select') {
        const star = engineRef.current?.state.stars.find((s) => s.id === place.object.id) ?? null;
        applyToolRef.current(tool, star);
        return;
      }
      selectObject(place.object);
      updatePrefs({ mapHintSeen: true });
      uncoverMap();
      rendererRef.current?.focusOn(place.x, place.y, place.zoom);
    },
    [selectObject, uncoverMap, updatePrefs]
  );

  const handleApplySociology = useCallback(
    (action: SociologyAction) => {
      if (!sociologyTarget || !engineRef.current) return;
      const star = engineRef.current.state.stars.find((s) => s.id === sociologyTarget.systemId);
      const owner = star?.ownerId;
      if (engineRef.current.applySociology(sociologyTarget.systemId, action)) {
        const civName = owner ? engineRef.current.state.civilizations[owner].shortName : sociologyTarget.civName;
        const said = { treaty: `Un aire de paz recorre ${civName}`, science: `${civName} tiene una gran idea`, caution: `${civName} empieza a desconfiar` }[action];
        toolDoneRef.current(TOOL_MOMENT[action], said, [owner], 'Nadie sabe de dónde ha salido. Tú sí.');
      }
      setSociologyTarget(null);
    },
    [sociologyTarget, showToast]
  );

  const handleToggleTrackPlanet = useCallback(
    (systemId: string, planetId: string) => {
      if (
        trackedTarget?.kind === 'planet' &&
        trackedTarget.systemId === systemId &&
        trackedTarget.planetId === planetId
      ) {
        rendererRef.current?.unlockTracking();
        setTrackedTarget(null);
      } else {
        const obj: SelectedObject = { kind: 'planet', id: planetId, systemId };
        setSelected(obj);
        rendererRef.current?.setSelected(obj);
        rendererRef.current?.focusOnPlanet(systemId, planetId, 30);
        setTrackedTarget({ kind: 'planet', systemId, planetId });
      }
    },
    [trackedTarget]
  );

  const handleToggleTrackVessel = useCallback(
    (vesselId: string) => {
      if (trackedTarget?.kind === 'vessel' && trackedTarget.vesselId === vesselId) {
        rendererRef.current?.unlockTracking();
        setTrackedTarget(null);
      } else {
        const obj: SelectedObject = { kind: 'vessel', id: vesselId };
        setSelected(obj);
        rendererRef.current?.setSelected(obj);
        rendererRef.current?.focusOnVessel(vesselId, 36);
        setTrackedTarget({ kind: 'vessel', vesselId });
      }
    },
    [trackedTarget]
  );

  const trackedPlanetInfo =
    trackedTarget?.kind === 'planet' && hudState
      ? (() => {
          const star = hudState.stars.find((s) => s.id === trackedTarget.systemId);
          const planet = star?.planets.find((p) => p.id === trackedTarget.planetId);
          return star && planet ? { star, planet } : null;
        })()
      : null;

  const trackedVesselInfo =
    trackedTarget?.kind === 'vessel' && hudState
      ? hudState.vessels.find((v) => v.id === trackedTarget.vesselId && !v.arrived && !v.destroyed) ?? null
      : null;

  const bioModalData =
    bioModalTarget && hudState
      ? (() => {
          const star = hudState.stars.find((s) => s.id === bioModalTarget.systemId);
          const planet = star?.planets.find((p) => p.id === bioModalTarget.planetId);
          if (!star || !planet) return null;
          const owner = star.ownerId ? hudState.civilizations[star.ownerId] : null;
          return { star, planet, owner };
        })()
      : null;

  const vesselModalData =
    vesselModalId && hudState
      ? (() => {
          const vessel = hudState.vessels.find((v) => v.id === vesselModalId);
          if (!vessel) return null;
          const owner = vessel.civId ? hudState.civilizations[vessel.civId] : null;
          const origin = vessel.fromSystemId ? hudState.stars.find((s) => s.id === vessel.fromSystemId) ?? null : null;
          const destination = hudState.stars.find((s) => s.id === vessel.toSystemId) ?? null;
          return { vessel, owner, origin, destination };
        })()
      : null;

  const inScene = Boolean(activeCinematic || sceneCinematic || photoMode || staging);
  mapRestRef.current = staging ? 90 : sceneCinematic ? 30 : bioModalData || vesselModalData ? 6 : 1;
  const hudReady = hudState !== null;

  // The map runs under the panels, so its centre moves to the part that stays visible
  useEffect(() => {
    const apply = () => {
      const panel = document.querySelector('[data-panel]')?.getBoundingClientRect();
      const covered = panel && !inScene ? panel : null;
      const small = isSmallScreen();
      rendererRef.current?.setViewInset(
        covered && !small ? window.innerWidth - covered.left : 0,
        covered && small ? window.innerHeight - covered.top : 0
      );
    };
    apply();
    window.addEventListener('resize', apply);
    return () => window.removeEventListener('resize', apply);
  }, [panelCollapsed, hudReady, inScene, prefs.textSize]);

  // Opening shot: the camera travels in from afar
  useEffect(() => {
    if (hudReady) rendererRef.current?.fitGalaxy();
  }, [hudReady]);

  const wormholePendingName =
    wormholeFirstId && hudState
      ? hudState.stars.find((s: StarSystem) => s.id === wormholeFirstId)?.catalogName ?? null
      : null;

  return (
    <div className="relative h-dvh w-full bg-[#05070B] text-[#E6ECF2] overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        aria-label="Abrir una copia guardada"
        onChange={handleFileChange}
      />

      <main className="absolute inset-0">
        <div
          ref={canvasHostRef}
          role="group"
          tabIndex={0}
          aria-label="Mapa del universo. Muévete con las flechas y acércate con más y menos. Para ir a un sitio concreto, usa el botón Buscar un lugar."
          onPointerDown={() => canvasHostRef.current?.focus({ preventScroll: true })}
          className="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00E5FF]"
        />
        {/* Darkens the edges so the controls stay readable over bright galaxies */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none bg-[linear-gradient(to_bottom,rgba(0,0,0,0.75),transparent_9rem,transparent_calc(100%-8rem),rgba(0,0,0,0.6))]"
        />

        {/* Everything that floats over the map; it steps back while a scene plays */}
        <div
          inert={inScene}
          className={`absolute inset-0 flex flex-col pointer-events-none transition-opacity duration-500 ${inScene ? 'opacity-0' : ''}`}
        >
      <TopBar
        year={hudState?.year ?? 0}
        speed={hudState?.speed ?? 50}
        brainMode={brainMode}
        aiInFlight={aiInFlight}
        soundOn={prefs.sound}
        onToggleSound={() => updatePrefs({ sound: !prefs.sound })}
        onPhotoMode={enterPhotoMode}
        onSpeedChange={handleSpeedChange}
        guardian={Boolean(guardian && guardian.phase !== 'fin')}
        waiting={waiting}
        held={eventOn}
        challenged={Boolean(hudState?.challenge)}
        onPlay={() => setDialog('play')}
        onTogglePause={handleTogglePause}
        onOpenBrain={() => setDialog('brain')}
        onOpenHelp={() => setDialog('help')}
        onOpenSettings={() => setDialog('settings')}
      />

      <div className="flex-1 flex min-h-0 relative">
        <div data-tour="mapa" className="@container flex-1 relative min-w-0 h-full">
          {/* What is drawn on the map */}
          <div className="absolute top-3 left-3 z-25 flex flex-col items-start gap-2 pointer-events-none">
            <MapViewMenu
              layers={layers}
              onLayersChange={(patch) => setLayers((prev) => ({ ...prev, ...patch }))}
              civFilter={civFilter}
              onCivFilterChange={setCivFilter}
              onCameraPreset={(preset) => rendererRef.current?.setCameraPreset(preset)}
            />
            {prefs.technicalData && (
              <div className="rounded-lg bg-[#080C14]/85 border border-white/10 px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#B8C6D8]">
                {fps > 0 ? fps : '--'} FPS · {cursorCoords.xLy}, {cursorCoords.yLy} al · ×{cursorCoords.zoom.toFixed(2)}
              </div>
            )}
          </div>

          {/* Notices and camera tracking */}
          <div
            className={`absolute top-14 @4xl:top-3 bottom-3 left-3 right-3 z-30 flex${selected ? ' @4xl:left-[21.5rem]' : ''} flex-col items-center gap-2 pointer-events-none`}
          >
            {guardian && hudState && guardian.phase !== 'fin' && <ThreatStrip state={hudState} />}
            {!guardian && hudState?.challenge && !activeCinematic && (
              <ChallengeStrip
                state={hudState}
                onEarn={() => {
                  const kind = nextInRun([]);
                  playFor('reto', kind, [0.35, 0.6, 0.85][(engineRef.current?.state.challenge?.stars ?? 1) - 1], 'Por una intervención más');
                }}
                onLeave={() => {
                  engineRef.current?.leaveChallenge();
                  if (engineRef.current) setHudState({ ...engineRef.current.state });
                }}
              />
            )}
            <div ref={setSmallPlace} className={`w-full max-w-xl empty:hidden ${waiting ? 'hidden @3xl:block self-end max-w-[calc(100%-26.5rem)]!' : deciding ? 'hidden' : ''}`} />
            <div role="status" className="max-w-full">
              {toast && !activeCinematic && (
                <div
                  onMouseEnter={holdToast}
                  onMouseLeave={releaseToast}
                  onFocus={holdToast}
                  onBlur={releaseToast}
                  key={toast.text}
                  className={`${glass} aparece pointer-events-auto rounded-2xl pl-5 pr-2 text-sm flex items-start gap-2 ${
                    toast.tone === 'critical' ? 'max-w-lg py-3 border-l-4 border-l-[#F59E0B]' : 'max-w-md py-2'
                  }`}
                >
                  <div className="flex-1 min-w-0 py-1">
                    {toast.overline && <p className="text-[#FDE68A] tabular-nums">{toast.overline}</p>}
                    <p className={toast.tone === 'critical' ? 'text-xl font-semibold tracking-tight leading-snug' : undefined}>
                      {toast.text}
                    </p>
                    {toast.detail && <p className="mt-1 text-[#C3CFDD]">{toast.detail}</p>}
                    {toast.actions && toast.actions.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {toast.actions.map((act) => (
                          <button key={act.label} type="button" onClick={act.onClick} className={btnSecondary}>
                            {act.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setToast(null)}
                    aria-label="Cerrar aviso"
                    className="w-8 h-8 shrink-0 flex items-center justify-center rounded hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {deciding && hudState?.dilemma && (
              <DilemmaCard
                key={hudState.dilemma.id}
                dilemma={hudState.dilemma}
            picture={
              prefs.moments && !calmScenes ? (
                <MomentPicture
                  key={hudState.dilemma.id}
                  kind={DILEMMA_MOMENT[hudState.dilemma.kind].card}
                  cast={[hudState.dilemma.civId, hudState.dilemma.otherId ?? hudState.dilemma.civId].map((id) => fleetOf(hudState.civilizations[id]))}
                />
              ) : undefined
            }
                color={hudState.civilizations[hudState.dilemma.civId].color}
                onChoose={(optionId) => handleAnswerDilemma(optionId)}
              />
            )}

            {(trackedPlanetInfo || trackedVesselInfo) && !activeCinematic && (
              <div className={`${glass} aparece pointer-events-auto rounded-xl pl-4 pr-1.5 py-1.5 text-sm flex items-center gap-3`}>
                <span>
                  La cámara sigue a{' '}
                  <strong className="text-[#7DE9FF] font-semibold">
                    {trackedPlanetInfo ? trackedPlanetInfo.planet.name : trackedVesselInfo?.name || 'una nave'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    rendererRef.current?.unlockTracking();
                    setTrackedTarget(null);
                  }}
                  className={btnSecondary}
                >
                  Soltar
                </button>
              </div>
            )}
          </div>

          {/* Guardian game: what has to be decided, or what has come of it */}
          {guardian && hudState && !tourOpen && dialog === null && waiting && !sceneCinematic && !staging && guardian.phase !== 'fin' && (
            <div className="absolute z-30 pointer-events-none flex max-md:inset-x-3 max-md:bottom-3 max-md:top-32 max-md:items-end md:left-3 md:top-16 md:bottom-3 md:items-center">
              {turn ? (
                <TurnSheet turn={turn} onContinue={handleContinue} />
              ) : guardian.phase === 'final' ? (
                <LastStandSheet state={hudState} games={prefs.minigames} onFight={handleFight} onChoose={(how) => handleLastStand(how)} />
              ) : (
                guardian.card && (
                  <CardSheet
                    card={guardian.card}
                    picture={
                      prefs.moments && !calmScenes ? (
                        <MomentPicture
                          key={guardian.card.id}
                          kind={CARD_MOMENT[guardian.card.kind]}
                          cast={[guardian.card.civId, guardian.card.otherId, guardian.card.thirdId].map((id) => fleetOf(hudState.civilizations[id]))}
                          threat={guardian.threat}
                        />
                      ) : undefined
                    }
                    energy={guardian.energy}
                    color={hudState.civilizations[guardian.card.civId].color}
                    games={prefs.minigames}
                    onChoose={handleChooseOption}
                  />
                )
              )}
            </div>
          )}

          {/* Card of the selected object */}
          {hudState && selected && !waiting && !activeCinematic && !sceneCinematic && (
            <div className="absolute z-20 pointer-events-none flex max-md:inset-x-3 max-md:bottom-32 max-md:max-h-[45%] md:left-3 md:top-16 md:max-h-[calc(100%-10rem)]">
              <SystemInspector
                selected={selected}
                state={hudState}
                trackedPlanetId={trackedTarget?.kind === 'planet' ? trackedTarget.planetId : null}
                trackedVesselId={trackedTarget?.kind === 'vessel' ? trackedTarget.vesselId : null}
                onClose={() => selectObject(null)}
                onZoomSystem={(x, y, z) => rendererRef.current?.focusOn(x, y, z)}
                onZoomPlanet={(systemId, planetId, z = 30) => {
                  selectObject({ kind: 'planet', id: planetId, systemId });
                  rendererRef.current?.focusOnPlanet(systemId, planetId, z);
                  setTrackedTarget({ kind: 'planet', systemId, planetId });
                }}
                onToggleTrackPlanet={handleToggleTrackPlanet}
                onToggleTrackVessel={handleToggleTrackVessel}
                onOpenPlanetBio={(systemId, planetId) => setBioModalTarget({ systemId, planetId })}
                onOpenVesselDetail={setVesselModalId}
                onSelectStar={(starId) => selectObject({ kind: 'star', id: starId })}
              />
            </div>
          )}

          <div className="absolute bottom-3 inset-x-0 flex justify-center pointer-events-none z-20">
            {guardian && hudState && guardian.phase !== 'fin' ? (
              <div className={waiting ? 'hidden md:contents' : 'contents'}>
                <PowerBar
                  state={hudState}
                  blocked={waiting}
                  onChoosing={handleChoosing}
                  onUse={handleUsePower}
                  onFit={() => rendererRef.current?.fitGalaxy()}
                />
              </div>
            ) : (
            <BottomToolBar
              activeTool={activeTool}
              wormholePendingName={wormholePendingName}
              showHint={!prefs.mapHintSeen && !selected && !tourOpen && dialog === null}
              onDismissHint={() => updatePrefs({ mapHintSeen: true })}
              challenged={Boolean(hudState?.challenge)}
              onOpenChallenges={() => setDialog('challenges')}
              onSelectTool={handleSelectTool}
              onOpenPlaces={() => setDialog('places')}
              onZoomIn={() => rendererRef.current?.zoomBy(1.35)}
              onZoomOut={() => rendererRef.current?.zoomBy(1 / 1.35)}
              onFitGalaxy={() => rendererRef.current?.fitGalaxy()}
            />
            )}
          </div>
        </div>

        {hudState && (
          <RightTelemetryPanel
            year={hudState.year}
            trust={hudState.observer?.trust ?? {}}
            records={hudState.records ?? []}
            onOpenBook={() => setBook(hudState)}
            onOpenRewind={guardian ? undefined : () => setDialog('rewind')}
            guardian={guardian && guardian.phase !== 'fin' ? <GuardianPanel state={hudState} /> : undefined}
            talk={guardian?.phase === 'jugando' ? { cost: 1, able: guardian.energy >= 1 && (hudState.call?.done ?? true) && !callShown } : undefined}
            onOpenFeats={openFeats}
            onOpenIdentity={() => setDialog('identity')}
            otherFuture={hudState.otherFuture}
            civilizations={hudState.civilizations}
            chronicle={hudState.chronicle}
            thoughts={hudState.thoughts}
            transmissions={hudState.transmissions ?? []}
            interrogations={hudState.interrogations ?? []}
            liveNegotiation={liveNegotiation}
            onTriggerNegotiation={handleTriggerNegotiation}
            onSeeCall={(call) => openCall(call, true)}
            collapsed={panelCollapsed}
            onToggleCollapse={() => setPanelCollapsed((v) => !v)}
            onFocusSystem={handleFocusSystem}
            onFocusCoords={(x, y) => {
              uncoverMap();
              rendererRef.current?.focusOn(x, y);
            }}
            onAskAI={handleAskAI}
            onPlayCinematic={(params) => {
              uncoverMap();
              startEventCinematic({ ...params, again: true });
            }}
          />
        )}
      </div>
        </div>

        {photoMode && !sceneCinematic && !activeCinematic && (
          <PhotoMode
            paused={hudState?.speed === 0}
            labels={layers.labels}
            onTogglePause={handleTogglePause}
            onLabelsChange={(labels) => setLayers((prev) => ({ ...prev, labels }))}
            onShoot={handleShoot}
            onExit={() => setPhotoMode(false)}
          />
        )}

        {/* Camera sweep around an event */}
        {activeCinematic && (
          <div className="absolute inset-0 z-40 pointer-events-none flex flex-col justify-between">
            <div className="bg-gradient-to-b from-black/85 to-transparent flex items-start justify-between gap-3 px-5 pt-4 pb-10">
              <p className="text-base text-[#FBBF24] tabular-nums">Año {formatYear(activeCinematic.year)}</p>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  rendererRef.current?.stopCinematic();
                  setActiveCinematic(null);
                }}
                className={`${btnSecondary} pointer-events-auto`}
              >
                Saltar escena
              </button>
            </div>
            <div
              role="status"
              className="aparece bg-gradient-to-t from-black via-black/80 to-transparent px-6 pt-20 pb-10 text-center space-y-3"
            >
              <p className="text-3xl md:text-4xl font-semibold tracking-tight text-balance">{activeCinematic.title}</p>
              <p className="text-base text-[#C3CFDD] max-w-2xl mx-auto">{activeCinematic.detail}</p>
            </div>
          </div>
        )}

        {sceneCinematic && (
          <CinematicSceneOverlay cinematic={sceneCinematic} voices={(prefs.sound || prefs.readAloud) && prefs.callVoice === 'habla'} onSkip={endScene} />
        )}

        <div ref={setBigPlace} className="contents" />
        {callShown && hudState && (
          <CallWindow
            key={callShown.call.id}
            call={callShown.call}
            state={hudState}
            big={callShown.big}
            bigPlace={bigPlace}
            smallPlace={smallPlace}
            hurry={Boolean(guardian) && hudState.speed >= FAST}
            hidden={Boolean(sceneCinematic || activeCinematic || minigame || battle) || dialog !== null || book !== null || tourOpen || photoMode}
            still={calmScenes}
            soundOn={prefs.sound || prefs.readAloud}
            voiceKind={prefs.callVoice}
            onToggleSound={() => updatePrefs(prefs.sound || prefs.readAloud ? { sound: false, readAloud: false } : { sound: true })}
            onSize={handleCallSize}
            onWhisper={handleWhisper}
            onClose={handleCallClose}
          />
        )}

        {minigame && !sceneCinematic && (
          <MinigameOverlay
            key={minigame.id}
            request={minigame}
            onDone={handleMinigameDone}
          />
        )}

        {battle && guardian && (
          <BattleOverlay
            threat={guardian.threat}
            name={THREATS[guardian.threat].name}
            color={THREATS[guardian.threat].color}
            fleets={battle.fleets}
            ratio={battle.ratio}
            pulses={battle.pulses}
            edge={{ tranquila: -1, normal: 0, dificil: 1 }[guardian.difficulty]}
            reduceMotion={prefs.reduceMotion}
            onEnd={(result) => handleLastStand('resistir', result)}
          />
        )}
      </main>

      {dialog === 'welcome' && (
        <WelcomeDialog
          onStartTour={startTour}
          onPlay={() => setDialog('play')}
          onExplore={() => {
            updatePrefs({ welcomeSeen: true });
            setDialog(null);
          }}
        />
      )}

      {dialog === 'arcade' && (
        <ArcadeDialog
          ended={runEnded}
          level={arcadeLevel}
          onLevel={setArcadeLevel}
          onPlay={(kind) => playFor('sala', kind, ARCADE_LEVELS.find((l) => l.id === arcadeLevel)!.level, GAMES[kind].name)}
          onRun={() => {
            runRef.current = [];
            playRun();
          }}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog === 'challenges' && hudState && (
        <ChallengesDialog
          state={engineRef.current?.state ?? hudState}
          onClose={() => setDialog(null)}
          onTake={(c) => {
            const eng = engineRef.current;
            if (!eng) return;
            eng.takeChallenge(c);
            setDialog(null);
            setToast(null);
            // Neither over before it begins nor an hour of waiting
            handleSpeedChange(5);
            setHudState({ ...eng.state });
          }}
        />
      )}

      {tourOpen && <GuidedTour onFinish={() => setTourOpen(false)} />}

      {dialog === 'help' && (
        <HelpDialog shortcutsEnabled={prefs.shortcuts} onStartTour={startTour} onClose={() => setDialog(null)} />
      )}

      {dialog === 'settings' && (
        <SettingsDialog
          prefs={prefs}
          onPrefsChange={updatePrefs}
          autoBrake={hudState?.autoBrake ?? true}
          onToggleAutoBrake={handleToggleAutoBrake}
          autoCinematic={autoCinematic}
          onAutoCinematicChange={(on) => updatePrefs({ autoScenes: on })}
          audioSupported={isSpeechSupported()}
          audioEnabled={audioEnabled}
          onToggleAudio={handleToggleAudio}
          bloomOn={prefs.hdr}
          onBloomChange={(on) => updatePrefs({ hdr: on })}
          brainMode={brainMode}
          onOpenBrain={() => setDialog('brain')}
          onExport={handleExport}
          onImport={handleImportClick}
          onNewUniverse={() => setDialog('new')}
          onOpenIdentity={() => setDialog('identity')}
          onOpenSaves={() => setDialog('saves')}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog === 'brain' && (
        <OllamaModal
          config={ollamaConfig}
          brainMode={brainMode}
          onSave={handleSaveOllama}
          onClose={() => setDialog(null)}
        />
      )}

      {book && <BookDialog state={book} onClose={() => setBook(null)} />}

      {dialog === 'play' && (
        <PlayDialog
          playing={Boolean(guardian && guardian.phase !== 'fin')}
          best={readCollection().guardian?.best}
          onStart={(difficulty) => void handleStartGuardian(difficulty)}
          onLeave={handleLeaveGuardian}
          onArcade={() => {
            setRunEnded(undefined);
            setDialog('arcade');
          }}
          onClose={() => {
            updatePrefs({ welcomeSeen: true });
            setDialog(null);
          }}
        />
      )}

      {guardian?.phase === 'fin' && guardian.result && hudState && !sceneCinematic && dialog === null && !book && (
        <EndDialog
          state={hudState}
          best={readCollection().guardian?.best}
          record={newRecord}
          onAgain={() => setDialog('play')}
          onBook={() => setBook(hudState)}
          onSeeEnding={handleSeeEnding}
          onStay={handleLeaveGuardian}
        />
      )}

      {dialog === 'feats' && <FeatsDialog onClose={() => setDialog(null)} />}

      {dialog === 'identity' && <IdentityDialog onSave={handleSaveIdentity} onClose={() => setDialog(null)} />}

      {dialog === 'new' && hudState && (
        <NewUniverseDialog currentCode={codeOf(hudState)} onCreate={handleNewUniverse} onClose={() => setDialog(null)} />
      )}

      {dialog === 'rewind' && hudState && (
        <RewindDialog state={engineRef.current?.state ?? hudState} onRewind={handleRewind} onClose={() => setDialog(null)} />
      )}

      {dialog === 'saves' && hudState && (
        <SavesDialog
          year={hudState.year}
          civilizations={hudState.civilizations}
          onSave={handleSaveNamed}
          onOpen={handleOpenSave}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog === 'places' && hudState && (
        <PlacesDialog
          state={hudState}
          starsOnly={activeTool !== 'select'}
          title={activeTool === 'select' ? 'Buscar un lugar' : 'Elegir una estrella'}
          onPick={handlePickPlace}
          onClose={() => setDialog(null)}
        />
      )}

      {sociologyTarget && (
        <SociologyModal
          systemName={sociologyTarget.systemName}
          civName={sociologyTarget.civName}
          civColor={sociologyTarget.civColor}
          onApply={handleApplySociology}
          onClose={() => setSociologyTarget(null)}
        />
      )}

      {bioModalData && (
        <PlanetBioViewerModal
          planet={bioModalData.planet}
          star={bioModalData.star}
          owner={bioModalData.owner}
          year={hudState?.year ?? 0}
          onClose={() => setBioModalTarget(null)}
        />
      )}

      {vesselModalData && (
        <VesselViewerModal
          vessel={vesselModalData.vessel}
          owner={vesselModalData.owner}
          origin={vesselModalData.origin}
          destination={vesselModalData.destination}
          onTrackInGalaxy={() => {
            const vid = vesselModalData.vessel.id;
            setVesselModalId(null);
            selectObject({ kind: 'vessel', id: vid });
            rendererRef.current?.focusOnVessel(vid, 36);
            setTrackedTarget({ kind: 'vessel', vesselId: vid });
          }}
          onClose={() => setVesselModalId(null)}
        />
      )}
    </div>
  );
}
