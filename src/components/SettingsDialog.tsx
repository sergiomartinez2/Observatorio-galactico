import { BrainCircuit, Download, FolderOpen, Palette, Sparkles, Upload } from 'lucide-react';
import { btnSecondary, btnToggle, Dialog, SwitchRow } from '../ui/controls';
import type { CallVoice, Preferences, TextSize } from '../ui/preferences';
import type { BrainMode } from '../types/simulation';

interface SettingsDialogProps {
  prefs: Preferences;
  onPrefsChange: (patch: Partial<Preferences>) => void;
  autoBrake: boolean;
  onToggleAutoBrake: () => void;
  autoCinematic: boolean;
  onAutoCinematicChange: (on: boolean) => void;
  audioSupported: boolean;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  bloomOn: boolean;
  onBloomChange: (on: boolean) => void;
  brainMode: BrainMode;
  onOpenBrain: () => void;
  onExport: () => void;
  onImport: () => void;
  onNewUniverse: () => void;
  onOpenIdentity: () => void;
  onOpenSaves: () => void;
  onClose: () => void;
}

const SIZES: Array<{ id: TextSize; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'grande', label: 'Grande' },
  { id: 'muy_grande', label: 'Muy grande' },
];

const CALL_VOICES: Array<{ id: CallVoice; label: string }> = [
  { id: 'habla', label: 'Hablan' },
  { id: 'murmullo', label: 'Murmuran' },
  { id: 'nada', label: 'Solo texto' },
];

export function SettingsDialog(p: SettingsDialogProps) {
  return (
    <Dialog title="Ajustes" onClose={p.onClose} className="max-w-xl">
      <div className="space-y-6">
        <section aria-labelledby="aj-lectura">
          <h3 id="aj-lectura" className="text-base font-semibold">
            Lectura y movimiento
          </h3>
          <div role="group" aria-label="Tamaño del texto" className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-sm mr-1">Tamaño del texto</span>
            {SIZES.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={p.prefs.textSize === s.id}
                onClick={() => p.onPrefsChange({ textSize: s.id })}
                className={btnToggle(p.prefs.textSize === s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <SwitchRow
            label="Reducir el movimiento"
            hint="La vista salta directamente a cada lugar, sin vuelos de cámara."
            checked={p.prefs.reduceMotion}
            onChange={(on) => p.onPrefsChange({ reduceMotion: on })}
          />
          <SwitchRow
            label="Leer los mensajes en voz alta"
            hint={p.audioSupported ? 'Los que se mandan fuera de las llamadas.' : 'Tu navegador no permite leer en voz alta.'}
            checked={p.audioEnabled}
            disabled={!p.audioSupported}
            onChange={p.onToggleAudio}
          />
          <SwitchRow
            label="Música y sonido"
            hint="La música cambia según lo que pasa en el universo."
            checked={p.prefs.sound}
            onChange={(on) => p.onPrefsChange({ sound: on })}
          />
          <div role="group" aria-label="Voces de las llamadas" className="flex flex-wrap items-center gap-2 py-2">
            <span className="text-sm mr-1">En las llamadas</span>
            {CALL_VOICES.map((v) => (
              <button
                key={v.id}
                type="button"
                aria-pressed={p.prefs.callVoice === v.id}
                onClick={() => p.onPrefsChange({ callVoice: v.id })}
                className={btnToggle(p.prefs.callVoice === v.id)}
              >
                {v.label}
              </button>
            ))}
          </div>
          {(p.prefs.sound || p.audioEnabled) && (
            <label className="ml-8 flex items-center gap-3 pb-2 text-sm">
              Volumen
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={p.prefs.volume}
                aria-valuetext={`${Math.round(p.prefs.volume * 100)} por ciento`}
                onChange={(e) => p.onPrefsChange({ volume: Number(e.target.value) })}
                className="flex-1 max-w-60 h-6 accent-[#00E5FF] cursor-pointer"
              />
            </label>
          )}
          <SwitchRow
            label="Atajos de teclado"
            hint="Por ejemplo, la barra espaciadora para pausar."
            checked={p.prefs.shortcuts}
            onChange={(on) => p.onPrefsChange({ shortcuts: on })}
          />
        </section>

        <section aria-labelledby="aj-sim">
          <h3 id="aj-sim" className="text-base font-semibold">
            Qué pasa mientras miras
          </h3>
          <SwitchRow
            label="Parar el tiempo cuando ocurra algo importante"
            checked={p.autoBrake}
            onChange={p.onToggleAutoBrake}
          />
          <SwitchRow
            label="Proponerme decisiones"
            hint="De vez en cuando podrás intervenir en la historia. Siempre puedes elegir no hacer nada."
            checked={p.prefs.dilemmas}
            onChange={(on) => p.onPrefsChange({ dilemmas: on })}
          />
          <SwitchRow
            label="Minijuegos del modo guardián"
            hint="Si los quitas, todo saldrá normal: ni perfecto ni mal. La batalla final la decidirán los números."
            checked={p.prefs.minigames}
            onChange={(on) => p.onPrefsChange({ minigames: on })}
          />
          <SwitchRow
            label="Llamadas a pantalla completa"
            hint="En el modo guardián, cuando dos civilizaciones se llaman. Si lo quitas, las verás en pequeño sobre el mapa."
            checked={p.prefs.bigCalls}
            onChange={(on) => p.onPrefsChange({ bigCalls: on })}
          />
          <SwitchRow
            label="Una escena con cada decisión"
            hint="Unos segundos que enseñan lo que pasa. Se saltan con un clic."
            checked={p.prefs.moments}
            onChange={(on) => p.onPrefsChange({ moments: on })}
          />
          <SwitchRow
            label="Mostrar las escenas automáticamente"
            hint="Discursos, despegues y otros momentos clave, sin tener que pulsar nada."
            checked={p.autoCinematic}
            onChange={p.onAutoCinematicChange}
          />
          <SwitchRow
            label="Resplandor HDR"
            hint="Las luces más intensas brillan de verdad. Si el mapa va lento, quítalo."
            checked={p.bloomOn}
            onChange={p.onBloomChange}
          />
          <SwitchRow
            label="Mostrar datos técnicos"
            hint="Coordenadas, zoom y fluidez de la imagen sobre el mapa."
            checked={p.prefs.technicalData}
            onChange={(on) => p.onPrefsChange({ technicalData: on })}
          />
        </section>

        <section aria-labelledby="aj-ia">
          <h3 id="aj-ia" className="text-base font-semibold">
            Quién piensa por las civilizaciones
          </h3>
          <p className="mt-1 text-sm text-[#B8C6D8]">
            {p.brainMode === 'ollama'
              ? 'Ahora mismo, tres IA que funcionan en este ordenador.'
              : 'Ahora mismo, un cálculo automático que no necesita instalar nada.'}
          </p>
          <button type="button" onClick={p.onOpenBrain} className={`${btnSecondary} mt-2`}>
            <BrainCircuit className="w-4 h-4" aria-hidden="true" />
            Cambiar
          </button>
        </section>

        <section aria-labelledby="aj-univ">
          <h3 id="aj-univ" className="text-base font-semibold">
            Tu universo
          </h3>
          <p className="mt-1 text-sm text-[#B8C6D8]">
            Se guarda solo en este navegador cada 30 segundos. Para llevarlo a otro ordenador, guarda
            una copia en un archivo.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={p.onOpenSaves} className={btnSecondary}>
              <FolderOpen className="w-4 h-4" aria-hidden="true" />
              Partidas guardadas
            </button>
            <button type="button" onClick={p.onExport} className={btnSecondary}>
              <Download className="w-4 h-4" aria-hidden="true" />
              Guardar en un archivo
            </button>
            <button type="button" onClick={p.onImport} className={btnSecondary}>
              <Upload className="w-4 h-4" aria-hidden="true" />
              Abrir un archivo
            </button>
            <button type="button" onClick={p.onNewUniverse} className={btnSecondary}>
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              Crear un universo nuevo
            </button>
            <button type="button" onClick={p.onOpenIdentity} className={btnSecondary}>
              <Palette className="w-4 h-4" aria-hidden="true" />
              Nombres y colores
            </button>
          </div>
        </section>
      </div>
    </Dialog>
  );
}
