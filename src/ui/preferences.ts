import { useCallback, useEffect, useState } from 'react';

const PREFS_KEY = 'observatorio_galactico_preferencias_v1';

/** In the calls: in Spanish, in their own language, or only letters. */
export type CallVoice = 'habla' | 'murmullo' | 'nada';

export type TextSize = 'normal' | 'grande' | 'muy_grande';

export const TEXT_SCALE: Record<TextSize, number> = {
  normal: 1,
  grande: 1.2,
  muy_grande: 1.4,
};

export interface Preferences {
  welcomeSeen: boolean;
  mapHintSeen: boolean;
  textSize: TextSize;
  reduceMotion: boolean;
  shortcuts: boolean;
  technicalData: boolean;
  dilemmas: boolean;
  /** In the guardian game. Without them, chance decides. */
  minigames: boolean;
  /** Calls between civilizations on the whole screen in the guardian game, or small over the map. */
  bigCalls: boolean;
  /** A short scene with every decision. */
  moments: boolean;
  /** Glow of very bright lights on the map. */
  hdr: boolean;
  autoScenes: boolean;
  readAloud: boolean;
  callVoice: CallVoice;
  sound: boolean;
  /** From 0 to 1. */
  volume: number;
}

function systemPrefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export function loadPreferences(): Preferences {
  const defaults: Preferences = {
    welcomeSeen: false,
    mapHintSeen: false,
    textSize: 'normal',
    reduceMotion: systemPrefersReducedMotion(),
    shortcuts: true,
    technicalData: false,
    dilemmas: true,
    minigames: true,
    moments: true,
    bigCalls: true,
    hdr: true,
    autoScenes: false,
    readAloud: false,
    callVoice: 'habla',
    sound: false,
    volume: 0.6,
  };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const saved = { ...defaults, ...(JSON.parse(raw) as Partial<Preferences>) };
    if (!(saved.textSize in TEXT_SCALE)) saved.textSize = 'normal';
    if (!['habla', 'murmullo', 'nada'].includes(saved.callVoice)) saved.callVoice = 'habla';
    return saved;
  } catch {
    return defaults;
  }
}

export function usePreferences(): [Preferences, (patch: Partial<Preferences>) => void] {
  const [prefs, setPrefs] = useState<Preferences>(loadPreferences);

  const update = useCallback((patch: Partial<Preferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Without storage the preferences simply last for this visit
    }
  }, [prefs]);

  // Every size in the interface uses rem, so scaling the root scales text and buttons together
  useEffect(() => {
    document.documentElement.style.fontSize = `${TEXT_SCALE[prefs.textSize] * 100}%`;
    document.documentElement.classList.toggle('reduce-motion', prefs.reduceMotion);
  }, [prefs.textSize, prefs.reduceMotion]);

  return [prefs, update];
}
