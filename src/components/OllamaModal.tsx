import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { CIV_IDS } from '../sim/constants';
import { civLook } from '../sim/identity';
import { testAllThreeOllamaModels } from '../sim/decisionEngine';
import { btnPrimary, btnSecondary, Dialog } from '../ui/controls';
import type { BrainMode, CivId, OllamaConfig, OllamaModelTestResult } from '../types/simulation';

interface OllamaModalProps {
  config: OllamaConfig;
  brainMode: BrainMode;
  onSave: (config: OllamaConfig, mode: BrainMode) => void;
  onClose: () => void;
}

const CHOICES: Array<{ id: BrainMode; label: string; text: string }> = [
  {
    id: 'offline',
    label: 'Cálculo automático',
    text: 'Funciona siempre y no hay que instalar nada. Sus frases son más sencillas.',
  },
  {
    id: 'ollama',
    label: 'Tres IA en este ordenador',
    text: 'Cada civilización tiene su propia IA y responde con sus palabras. Necesita el programa gratuito Ollama.',
  },
];

function explainFailure(res: OllamaModelTestResult): string {
  if (res.error?.includes('404')) return `Falta descargarla. En una terminal, escribe: ollama pull ${res.model}`;
  if (res.error?.startsWith('Tiempo')) return 'Tarda demasiado. Espera un minuto y vuelve a probar.';
  if (res.error?.startsWith('Sin respuesta')) return 'Ollama no responde. Ábrelo en este ordenador y vuelve a probar.';
  return res.error ?? 'No ha funcionado.';
}

export function OllamaModal({ config, brainMode, onSave, onClose }: OllamaModalProps) {
  const [endpoint, setEndpoint] = useState(config.endpoint);
  const [models, setModels] = useState({ ...config.models });
  const [mode, setMode] = useState<BrainMode>(brainMode);
  const [testing, setTesting] = useState(false);
  const [results, setResults] = useState<Partial<Record<CivId, OllamaModelTestResult>>>({});

  const current = (): OllamaConfig => ({
    ...config,
    endpoint: endpoint.trim(),
    models: {
      aethel: models.aethel.trim(),
      kryll: models.kryll.trim(),
      vesper: models.vesper.trim(),
    },
  });

  const handleTest = async () => {
    setTesting(true);
    setResults({});
    setResults(await testAllThreeOllamaModels(current()));
    setTesting(false);
  };

  const inputClass = 'mt-1 w-full min-h-10 px-3 rounded border border-[#3B4F6E] bg-[#04070C] text-sm font-mono';

  return (
    <Dialog
      title="Quién piensa por las civilizaciones"
      onClose={onClose}
      className="max-w-xl"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondary}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(current(), mode);
              onClose();
            }}
            className={btnPrimary}
          >
            Guardar
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <fieldset className="space-y-2">
          <legend className="sr-only">Elige una opción</legend>
          {CHOICES.map((c) => (
            <label
              key={c.id}
              className={`flex items-start gap-3 p-4 rounded border cursor-pointer ${
                mode === c.id ? 'border-[#00E5FF] bg-[#0D2A38]' : 'border-[#2F405C] bg-[#06090F] hover:bg-[#162235]'
              }`}
            >
              <input
                type="radio"
                name="cerebro"
                value={c.id}
                checked={mode === c.id}
                onChange={() => setMode(c.id)}
                className="mt-1 w-4 h-4 shrink-0 accent-[#00E5FF]"
              />
              <span>
                <span className="block text-base font-medium">{c.label}</span>
                <span className="block text-sm text-[#B8C6D8]">{c.text}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {mode === 'ollama' && (
          <>
            <div className="space-y-3">
              <button type="button" onClick={handleTest} disabled={testing} className={btnSecondary}>
                <RefreshCw className={`w-4 h-4 ${testing ? 'animate-spin' : ''}`} aria-hidden="true" />
                {testing ? 'Probando…' : 'Probar las tres IA'}
              </button>
              <div role="status" className="text-sm space-y-1.5">
                {testing && <p className="text-[#B8C6D8]">La primera vez puede tardar un minuto.</p>}
                {CIV_IDS.map((id) => {
                  const res = results[id];
                  if (!res) return null;
                  return (
                    <p key={id} className={res.ok ? 'text-[#6EE7B7]' : 'text-[#FDA4AF]'}>
                      <strong className="font-medium">{civLook(id).name}:</strong>{' '}
                      {res.ok
                        ? `funciona (respondió en ${(res.latencyMs / 1000).toLocaleString('es-ES', {
                            maximumFractionDigits: 1,
                          })} s)`
                        : explainFailure(res)}
                    </p>
                  );
                })}
              </div>
              <p className="text-sm text-[#B8C6D8]">
                Si alguna IA falla mientras miras, el cálculo automático decide en su lugar.
              </p>
            </div>

            <details>
              <summary className="min-h-9 inline-flex items-center text-sm text-[#7DE9FF] underline underline-offset-4 cursor-pointer">
                Opciones avanzadas
              </summary>
              <div className="mt-2 space-y-3">
                {CIV_IDS.map((id) => (
                  <label key={id} className="block text-sm">
                    Modelo de {civLook(id).name}
                    <input
                      type="text"
                      value={models[id]}
                      spellCheck={false}
                      onChange={(e) => setModels((m) => ({ ...m, [id]: e.target.value }))}
                      className={inputClass}
                    />
                  </label>
                ))}
                <label className="block text-sm">
                  Dirección de Ollama
                  <input
                    type="text"
                    value={endpoint}
                    spellCheck={false}
                    onChange={(e) => setEndpoint(e.target.value)}
                    className={inputClass}
                  />
                </label>
              </div>
            </details>
          </>
        )}
      </div>
    </Dialog>
  );
}
