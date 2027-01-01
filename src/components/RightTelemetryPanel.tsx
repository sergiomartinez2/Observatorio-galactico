import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, MapPin, PanelRightOpen, Phone, Send, Sparkles, Square, Volume2 } from 'lucide-react';
import { CivOverview } from './CivOverview';
import { Timeline } from './Timeline';
import { CIV_IDS } from '../sim/constants';
import { computeRelationLabel, getActionLabel, getRelationLabelText } from '../sim/decisionEngine';
import { isSpeechSupported, speakNow, stopSpeech, subscribeSpeakingState } from '../sim/speechAudio';
import { btnPrimary, btnSecondary, btnToggle, Fact, glass, SwitchRow } from '../ui/controls';
import { describeCiv, formatYear, goalText, nameContacts, sourceText } from '../ui/glossary';
import { MOOD } from './CallWindow';
import type {
  ChronicleEntry,
  CinematicKind,
  CivId,
  Civilization,
  Council,
  CouncilView,
  InterrogationRecord,
  LiveNegotiationStatus,
  NegotiationOfferKind,
  ThoughtRecord,
  TransmissionRecord,
  UniverseRecord,
} from '../types/simulation';

interface RightTelemetryPanelProps {
  civilizations: Record<CivId, Civilization>;
  chronicle: ChronicleEntry[];
  thoughts: ThoughtRecord[];
  transmissions: TransmissionRecord[];
  interrogations: InterrogationRecord[];
  liveNegotiation: LiveNegotiationStatus | null;
  onTriggerNegotiation: (civA?: CivId, civB?: CivId, topic?: string) => Promise<void>;
  collapsed: boolean;
  onToggleCollapse: () => void;
  year: number;
  trust: Partial<Record<CivId, number>>;
  records: UniverseRecord[];
  onOpenBook: () => void;
  onOpenRewind?: () => void;
  /** In a guardian game, what it is about goes first. */
  guardian?: ReactNode;
  onOpenFeats: () => void;
  onOpenIdentity: () => void;
  otherFuture?: UniverseRecord[];
  onFocusSystem: (systemId: string) => void;
  onFocusCoords: (x: number, y: number) => void;
  onAskAI: (civId: CivId, question: string) => Promise<void>;
  onSeeCall: (call: Council) => void;
  /** In a guardian game making them talk costs energy, and they talk about what is coming. */
  talk?: { cost: number; able: boolean };
  onPlayCinematic: (params: {
    category?: ChronicleEntry['category'];
    kind?: CinematicKind;
    title: string;
    detail: string;
    year: number;
    civId?: CivId;
    systemId?: string;
    focusX?: number;
    focusY?: number;
  }) => void;
}

type TabKey = 'civs' | 'transmissions' | 'chronicle' | 'minds';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'civs', label: 'Resumen' },
  { key: 'transmissions', label: 'Mensajes' },
  { key: 'chronicle', label: 'Historia' },
  { key: 'minds', label: 'Pensamientos' },
];

const TONE_META: Record<TransmissionRecord['tone'], { label: string; color: string }> = {
  amistoso: { label: 'Amistoso', color: '#34D399' },
  cooperacion: { label: 'Quiere cooperar', color: '#2DD4BF' },
  negociacion: { label: 'Negocia', color: '#38BDF8' },
  rechazo: { label: 'Rechaza', color: '#FCA5A5' },
  arrogante: { label: 'Arrogante', color: '#7DD3FC' },
  amenaza: { label: 'Amenaza', color: '#FDBA74' },
  desprecio: { label: 'Desprecio', color: '#CBD5E1' },
  ultimatum: { label: 'Ultimátum', color: '#F59E0B' },
  guerra: { label: 'Guerra', color: '#FDA4AF' },
  tregua: { label: 'Pide tregua', color: '#6EE7B7' },
  traicion: { label: 'Traición', color: '#FB7185' },
  burla: { label: 'Se burla', color: '#C4B5FD' },
  panico: { label: 'Pánico', color: '#FCD34D' },
  orgullo: { label: 'Orgullo', color: '#93C5FD' },
};

const VIEW_META: Record<CouncilView, { label: string; color: string }> = {
  prepararse: { label: 'Quiere prepararse', color: '#6EE7B7' },
  unirse: { label: 'Quiere unirse', color: '#2DD4BF' },
  negar: { label: 'No se lo cree', color: '#FDBA74' },
  esconderse: { label: 'Prefiere esconderse', color: '#CBD5E1' },
  confiar: { label: 'Confía en ti', color: '#6EE7B7' },
  desconfiar: { label: 'No se fía de ti', color: '#FDBA74' },
  temer: { label: 'Te teme', color: '#FDA4AF' },
  buscar: { label: 'Te busca', color: '#FDE68A' },
  charlar: { label: '', color: '#B8C6D8' },
  aliarse: { label: 'Propone una alianza', color: '#6EE7B7' },
  comerciar: { label: 'Quiere comerciar', color: '#38BDF8' },
  compartir: { label: 'Ofrece su ciencia', color: '#2DD4BF' },
  calmar: { label: 'Busca la paz', color: '#6EE7B7' },
  enganar: { label: 'Está mintiendo', color: '#FB7185' },
  burlarse: { label: 'Se burla', color: '#C4B5FD' },
  amenazar: { label: 'Amenaza', color: '#FDBA74' },
  romper: { label: 'Rompe relaciones', color: '#FCA5A5' },
  atacar: { label: 'Declara la guerra', color: '#FDA4AF' },
};

/** The messages of a call together, and the loose ones on their own, newest first. */
function byCall(list: TransmissionRecord[]): TransmissionRecord[][] {
  const groups: TransmissionRecord[][] = [];
  const calls = new Map<string, TransmissionRecord[]>();
  for (const tx of list) {
    const open = tx.council && tx.threadId ? calls.get(tx.threadId) : undefined;
    if (open) open.unshift(tx);
    else {
      const group = [tx];
      groups.push(group);
      if (tx.council && tx.threadId) calls.set(tx.threadId, group);
    }
  }
  return groups;
}

/** A call put back together from what was said, to see it again. */
function callOf(group: TransmissionRecord[]): Council {
  const [first] = group;
  return {
    id: `${first.threadId}-otra-vez-${group.length}`,
    year: first.year,
    about: first.council!.about,
    a: first.fromCivId,
    b: first.toCivId,
    lines: group.map((tx) => ({
      civId: tx.fromCivId,
      message: tx.message,
      thought: tx.privateThought,
      source: tx.source ?? 'matematico',
      modelUsed: tx.modelUsed,
      view: tx.council!.view,
      phase: tx.council!.phase ?? 'charla',
      mood: tx.council!.mood ?? 'tranquilo',
      hangs: tx.council!.hangs,
    })),
    done: true,
  };
}

const OFFER_LABELS: Record<NegotiationOfferKind, string> = {
  comercio_minerales: 'Ofrece minerales',
  comercio_energia: 'Ofrece energía',
  intercambio_ciencia: 'Propone compartir ciencia',
  tregua: 'Propone una tregua',
  alianza: 'Propone una alianza',
  ultimatum: 'Da un ultimátum',
  ruptura: 'Rompe relaciones',
  saludo: 'Se presenta',
};

const PACT_LABELS: Record<string, string> = {
  comercio: 'Comercian entre sí',
  investigacion: 'Comparten ciencia',
  no_agresion: 'Han pactado no atacarse',
  alianza: 'Son aliadas',
};

const QUESTIONS = ['¿Por qué hacéis eso?', '¿Quién os gobierna?', '¿Qué no olvidáis?', '¿Qué os preocupa?', '¿Qué sabéis del universo?'];

const cardClass = 'rounded-xl border border-white/5 bg-white/[0.04] p-4';

function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={`${cardClass} text-sm space-y-1`}>
      <p className="font-medium">{title}</p>
      <p className="text-[#B8C6D8]">{children}</p>
    </div>
  );
}

export function RightTelemetryPanel({
  civilizations,
  chronicle,
  thoughts,
  transmissions,
  interrogations,
  liveNegotiation,
  onTriggerNegotiation,
  collapsed,
  onToggleCollapse,
  year,
  trust,
  records,
  onOpenBook,
  onOpenRewind,
  guardian,
  onOpenFeats,
  onOpenIdentity,
  otherFuture,
  onFocusSystem,
  onFocusCoords,
  onAskAI,
  onPlayCinematic,
  onSeeCall,
  talk,
}: RightTelemetryPanelProps) {
  const [tab, setTab] = useState<TabKey>('civs');
  const [mindFilter, setMindFilter] = useState<CivId | 'all'>('all');
  const [askCivId, setAskCivId] = useState<CivId>('aethel');
  const [askText, setAskText] = useState('');
  const [asking, setAsking] = useState(false);
  const [showHiddenIntents, setShowHiddenIntents] = useState(true);
  const [speakingTxId, setSpeakingTxId] = useState<string | null>(null);
  const [pairA, setPairA] = useState<CivId>('aethel');
  const [pairB, setPairB] = useState<CivId>('kryll');
  const tabRefs = useRef<Partial<Record<TabKey, HTMLButtonElement | null>>>({});
  const questionRef = useRef<HTMLInputElement | null>(null);
  const uid = useId();

  useEffect(() => subscribeSpeakingState(setSpeakingTxId), []);

  const handleSubmitQuestion = async (qOverride?: string) => {
    const q = (qOverride ?? askText).trim();
    if (!q || asking) return;
    setAsking(true);
    try {
      await onAskAI(askCivId, q);
      if (!qOverride) setAskText('');
    } finally {
      setAsking(false);
    }
  };

  const openQuestions = (civId: CivId) => {
    setAskCivId(civId);
    setMindFilter(civId);
    setTab('minds');
    requestAnimationFrame(() => questionRef.current?.focus());
  };

  if (collapsed) {
    return (
      <button
        type="button"
        data-tour="panel pestanas"
        onClick={onToggleCollapse}
        aria-expanded={false}
        className={`${btnSecondary} aparece pointer-events-auto absolute right-3 top-3 z-20`}
      >
        <PanelRightOpen className="w-4 h-4" aria-hidden="true" />
        Civilizaciones
      </button>
    );
  }

  const onTabKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.key === tab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setTab(TABS[next].key);
    tabRefs.current[TABS[next].key]?.focus();
  };

  const renderCivs = () => (
    <>
      {guardian}
      {guardian && <hr className="my-6 border-white/10" />}
    <CivOverview
      year={year}
      trust={trust}
      records={records}
      otherFuture={otherFuture}
      onOpenIdentity={onOpenIdentity}
      civilizations={civilizations}
      onVisit={onFocusSystem}
      onAsk={openQuestions}
      onPlay={(civ, kind) =>
        onPlayCinematic({
          kind,
          title: kind === 'speech' ? `${civ.name} habla a su pueblo` : `${civ.name} lanza sus cohetes`,
          detail: kind === 'speech' ? describeCiv(civ) : 'Despegue desde su mundo natal.',
          year: chronicle[0]?.year ?? 0,
          civId: civ.id,
          systemId: civ.homeSystemId,
        })
      }
    />
    </>
  );

  const renderRelations = () => {
    const pairs: Array<{ a: CivId; b: CivId; label: string; hostility: number; pact?: string }> = [];
    for (let i = 0; i < CIV_IDS.length; i++) {
      for (let j = i + 1; j < CIV_IDS.length; j++) {
        const ca = civilizations[CIV_IDS[i]];
        const cb = civilizations[CIV_IDS[j]];
        const cAB = ca.knownContacts[cb.id];
        const cBA = cb.knownContacts[ca.id];
        if (!cAB && !cBA) continue;
        const hostility = ((cAB?.hostility ?? 0.3) + (cBA?.hostility ?? 0.3)) / 2;
        const affinity = ((cAB?.affinity ?? 0) + (cBA?.affinity ?? 0)) / 2;
        const pact = [cAB?.activePact, cBA?.activePact].find((p) => p && p !== 'ninguno');
        pairs.push({
          a: ca.id,
          b: cb.id,
          label: getRelationLabelText(computeRelationLabel(affinity, hostility)),
          hostility,
          pact,
        });
      }
    }

    if (pairs.length === 0) {
      return (
        <section className={`${cardClass} space-y-3`}>
          <h3 className="text-base font-semibold">Todavía no se conocen</h3>
          <p className="text-sm text-[#B8C6D8]">
            Sus señales tardan siglos en llegar. Acelera el tiempo y espera a que se descubran, o
            preséntalas tú ahora mismo.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['Primera', pairA, setPairA, pairB, setPairB],
                ['Segunda', pairB, setPairB, pairA, setPairA],
              ] as Array<[string, CivId, (c: CivId) => void, CivId, (c: CivId) => void]>
            ).map(([label, value, setValue, other, setOther]) => (
              <label key={label} className="text-sm text-[#A9B8CB]">
                {label}
                <select
                  value={value}
                  onChange={(e) => {
                    const next = e.target.value as CivId;
                    if (next === other) setOther(value);
                    setValue(next);
                  }}
                  className="mt-1 block w-full min-h-9 px-2 rounded border border-white/20 bg-[#0B101A] text-[#E6ECF2]"
                >
                  {CIV_IDS.map((cid) => (
                    <option key={cid} value={cid}>
                      {civilizations[cid].shortName}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <button
            type="button"
            disabled={Boolean(liveNegotiation)}
            onClick={() =>
              void onTriggerNegotiation(
                pairA,
                pairB,
                'Primer contacto directo y asombro ante la existencia de otra especie'
              )
            }
            className={`${btnPrimary} w-full`}
          >
            Presentarlas ahora
          </button>
        </section>
      );
    }

    return (
      <section className={`${cardClass} space-y-3`}>
        <h3 className="text-base font-semibold">Cómo se llevan</h3>
        <ul className="space-y-3">
          {pairs.map((p) => {
            const ca = civilizations[p.a];
            const cb = civilizations[p.b];
            const friendly = p.label === 'Aliados' || p.label === 'Amistosa';
            return (
              <li key={`${p.a}-${p.b}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <div>
                    <span style={{ color: ca.color }}>{ca.shortName}</span> y{' '}
                    <span style={{ color: cb.color }}>{cb.shortName}</span>
                  </div>
                  <div className={p.hostility >= 0.62 ? 'text-[#FDA4AF]' : friendly ? 'text-[#6EE7B7]' : 'text-[#B8C6D8]'}>
                    {p.label}
                    {p.pact ? ` · ${PACT_LABELS[p.pact] ?? p.pact}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(liveNegotiation) || ca.defeated || cb.defeated || talk?.able === false}
                  onClick={() => void onTriggerNegotiation(p.a, p.b)}
                  aria-label={`Hacer que hablen ${ca.shortName} y ${cb.shortName}${talk ? `. Cuesta ${talk.cost} de energía` : ''}`}
                  className={btnSecondary}
                >
                  {talk && <Sparkles className="h-4 w-4 text-[#FDE68A]" aria-hidden="true" />}
                  {talk ? `Que hablen (${talk.cost})` : 'Que hablen'}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  };

  const renderTransmissions = () => (
    <div className="space-y-4">
      {renderRelations()}

      <div role="status">
        {liveNegotiation && (
          <div className="rounded-lg border border-[#00E5FF]/60 bg-[#071824] p-4 text-sm space-y-1">
            <p className="font-medium text-[#A5F3FF]">
              {civilizations[liveNegotiation.civA].shortName} y {civilizations[liveNegotiation.civB].shortName} están
              hablando
            </p>
            <p>
              {civilizations[liveNegotiation.speakingCivId].shortName} está pensando qué decir… (mensaje{' '}
              {liveNegotiation.turn} de {liveNegotiation.maxTurns})
            </p>
          </div>
        )}
      </div>

      {transmissions.length === 0 ? (
        <Empty title="Aún no hay mensajes">
          Cuando dos civilizaciones se descubran, su conversación aparecerá aquí.
        </Empty>
      ) : (
        <>
          <SwitchRow
            label="Mostrar lo que esconden"
            hint="Te chiva si quien habla dice la verdad o miente."
            checked={showHiddenIntents}
            onChange={setShowHiddenIntents}
          />
          {byCall(transmissions).map((group) => {
            const tx = group[0];
            if (tx.council) {
              const a = civilizations[tx.fromCivId];
              const b = civilizations[tx.toCivId];
              const models = [...new Set(group.map((m) => m.modelUsed).filter(Boolean))];
              return (
                <article key={tx.threadId} className={`${cardClass} space-y-3`}>
                  <header className="text-sm">
                    <h4 className="text-base font-semibold">
                      <span style={{ color: a.color }}>{a.shortName}</span> llama a <span style={{ color: b.color }}>{b.shortName}</span>
                    </h4>
                    <p className="text-[#A9B8CB]">
                      Año {formatYear(tx.year)} · {tx.council.about === 'amenaza' ? 'Sobre lo que viene' : tx.council.about === 'guardian' ? 'Sobre ti' : 'Sobre sus cosas'}
                    </p>
                  </header>
                  <button type="button" onClick={() => onSeeCall(callOf(group))} className={btnSecondary}>
                    <Phone className="h-4 w-4" aria-hidden="true" />
                    Ver la llamada
                  </button>
                  <details>
                    <summary className="min-h-9 cursor-pointer text-sm text-[#7DE9FF] underline underline-offset-4">Leer lo que se dijeron</summary>
                    <ol className="mt-2 space-y-3">
                      {group.map((m) => {
                        const who = civilizations[m.fromCivId];
                        const view = VIEW_META[m.council!.view];
                        const feels = MOOD[m.council!.mood ?? 'tranquilo'];
                        return (
                          <li key={m.id} className="border-l-2 pl-3" style={{ borderColor: who.color }}>
                            <p className="text-xs text-[#A9B8CB]">
                              <span style={{ color: who.color }}>{who.shortName}</span> · {feels.label.toLowerCase()}
                              {view?.label && (showHiddenIntents || m.council!.view !== 'enganar') && (
                                <>
                                  {' · '}
                                  <span style={{ color: view.color }}>{view.label}</span>
                                </>
                              )}
                            </p>
                            <p className="text-sm leading-relaxed">«{m.message}»</p>
                            {showHiddenIntents && m.privateThought && (
                              <p className="text-sm italic text-[#A9B8CB]">Piensa: {nameContacts(m.privateThought, who, civilizations)}</p>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </details>
                  <p className="text-xs text-[#A9B8CB]">{models.length > 0 ? `La IA ha decidido qué defiende cada una (${models.join(', ')}).` : 'Sin IA: decidida por el cálculo automático.'}</p>
                </article>
              );
            }
            const from = civilizations[tx.fromCivId];
            const to = civilizations[tx.toCivId];
            const tone = TONE_META[tx.tone] ?? TONE_META.arrogante;
            const playing = speakingTxId === tx.id;
            return (
              <article
                key={tx.id}
                className={`${cardClass} border-l-4 space-y-2`}
                style={{ borderLeftColor: from.color }}
              >
                <header className="text-sm">
                  <h4 className="font-medium">
                    <span style={{ color: from.color }}>{from.shortName}</span> a{' '}
                    <span style={{ color: to.color }}>{to.shortName}</span>
                  </h4>
                  <p className="text-[#A9B8CB]">
                    Año {formatYear(tx.year)} ·{' '}
                    <span style={{ color: tone.color }}>{tone.label}</span>
                    {tx.offerKind ? ` · ${OFFER_LABELS[tx.offerKind] ?? tx.offerKind}` : ''}
                  </p>
                </header>
                <p className="text-base leading-relaxed">«{tx.message}»</p>

                {showHiddenIntents && (tx.intent || tx.privateThought) && (
                  <div
                    className={`rounded border px-3 py-2 text-sm ${
                      tx.intent === 'mentira'
                        ? 'border-[#FB7185]/60 bg-[#220B12] text-[#FECDD3]'
                        : tx.intent === 'farol'
                        ? 'border-[#F59E0B]/60 bg-[#1F1406] text-[#FDE68A]'
                        : 'border-[#2F405C] bg-[#0B1018] text-[#B8C6D8]'
                    }`}
                  >
                    <p className="font-medium">
                      {tx.intent === 'mentira'
                        ? 'Está mintiendo'
                        : tx.intent === 'farol'
                        ? 'Va de farol'
                        : 'Es sincera'}
                    </p>
                    {tx.privateThought && <p>Piensa: {nameContacts(tx.privateThought, from, civilizations)}</p>}
                  </div>
                )}

                <p className="text-xs text-[#A9B8CB]">
                  {tx.channel === 'gusano'
                    ? 'Llegó al instante por un agujero de gusano'
                    : `Viajó ${tx.delayYears.toLocaleString('es-ES')} años luz`}
                  {tx.source ? `. ${sourceText(tx.source, tx.modelUsed)}` : ''}.
                </p>

                <div className="flex flex-wrap gap-2">
                  {isSpeechSupported() && (
                    <button
                      type="button"
                      onClick={() =>
                        playing
                          ? stopSpeech()
                          : speakNow({
                              id: tx.id,
                              people: from.doctrine,
                              text: tx.message,
                            })
                      }
                      className={btnSecondary}
                    >
                      {playing ? (
                        <Square className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-4 h-4" aria-hidden="true" />
                      )}
                      {playing ? 'Parar' : 'Escuchar'}
                    </button>
                  )}
                  {tx.focusX !== undefined && tx.focusY !== undefined && (
                    <button
                      type="button"
                      onClick={() => onFocusCoords(tx.focusX!, tx.focusY!)}
                      className={btnSecondary}
                    >
                      <MapPin className="w-4 h-4" aria-hidden="true" />
                      Ver en el mapa
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </>
      )}
    </div>
  );

  const renderChronicle = () => (
    <Timeline
      onOpenBook={onOpenBook}
      onOpenRewind={onOpenRewind}
      onOpenFeats={onOpenFeats}
      chronicle={chronicle}
      civilizations={civilizations}
      onShowOnMap={onFocusCoords}
      onPlayScene={(ev) =>
        onPlayCinematic({
          category: ev.category,
          title: ev.title,
          detail: ev.detail,
          year: ev.year,
          civId: ev.civId,
          systemId: ev.systemId,
          focusX: ev.focusX,
          focusY: ev.focusY,
        })
      }
    />
  );

  const renderMinds = () => {
    const answers = interrogations.filter((iq) => iq.civId === askCivId).slice(0, 4);
    const visible = mindFilter === 'all' ? thoughts : thoughts.filter((t) => t.civId === mindFilter);
    const askName = civilizations[askCivId].shortName;
    return (
      <div className="space-y-5">
        <section aria-labelledby={`${uid}-ask`} className={`${cardClass} space-y-3`}>
          <h3 id={`${uid}-ask`} className="text-base font-semibold">
            Habla con una civilización
          </h3>
          <div role="group" aria-label="Con quién quieres hablar" className="flex flex-wrap gap-2">
            {CIV_IDS.map((cid) => (
              <button
                key={cid}
                type="button"
                aria-pressed={askCivId === cid}
                onClick={() => setAskCivId(cid)}
                className={btnToggle(askCivId === cid)}
              >
                {civilizations[cid].shortName}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmitQuestion();
            }}
            className="space-y-2"
          >
            <label htmlFor={`${uid}-q`} className="block text-sm text-[#B8C6D8]">
              Tu pregunta para {askName}
            </label>
            <div className="flex gap-2">
              <input
                id={`${uid}-q`}
                ref={questionRef}
                type="text"
                value={askText}
                autoComplete="off"
                onChange={(e) => setAskText(e.target.value)}
                className="flex-1 min-w-0 min-h-10 px-3 rounded border border-white/20 bg-[#0B101A] text-base"
              />
              <button
                type="submit"
                disabled={asking || !askText.trim()}
                aria-label="Preguntar"
                title="Preguntar"
                className={btnPrimary}
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </form>
          <div className="flex flex-wrap gap-2">
            {QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={asking}
                onClick={() => void handleSubmitQuestion(q)}
                className={btnSecondary}
              >
                {q}
              </button>
            ))}
          </div>
          <div aria-live="polite" className="space-y-3">
            {asking && (
              <p className="text-sm text-[#A5F3FF]">
                {askName} está pensando… La primera respuesta puede tardar un minuto.
              </p>
            )}
            {answers.map((iq) => (
              <div key={iq.id} className="border-t border-white/10 pt-3 text-sm space-y-1">
                <p className="text-[#A9B8CB]">
                  Tú, en el año {formatYear(iq.year)}: {iq.question}
                </p>
                <p className="text-base leading-relaxed">
                  <span className="font-medium" style={{ color: civilizations[iq.civId].color }}>
                    {civilizations[iq.civId].shortName}:
                  </span>{' '}
                  {nameContacts(iq.answer, civilizations[iq.civId], civilizations)}
                </p>
                <p className="text-xs text-[#A9B8CB]">{sourceText(iq.source, iq.modelUsed)}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby={`${uid}-thoughts`} className="space-y-3">
          <h3 id={`${uid}-thoughts`} className="text-base font-semibold">
            Lo que piensan en secreto
          </h3>
          <p className="text-sm text-[#B8C6D8]">Solo tú puedes leerlo. Las demás no lo saben.</p>
          <div role="group" aria-label="De quién" className="flex flex-wrap gap-2">
            {(['all', ...CIV_IDS] as Array<CivId | 'all'>).map((cid) => (
              <button
                key={cid}
                type="button"
                aria-pressed={mindFilter === cid}
                onClick={() => setMindFilter(cid)}
                className={btnToggle(mindFilter === cid)}
              >
                {cid === 'all' ? 'Todas' : civilizations[cid].shortName}
              </button>
            ))}
          </div>
          {visible.length === 0 ? (
            <Empty title="Aún no han pensado nada">Deja correr el tiempo unos años.</Empty>
          ) : (
            visible.map((t) => {
              const civ = civilizations[t.civId];
              return (
                <article key={t.id} className={`${cardClass} space-y-2 text-sm`}>
                  <p className="text-[#A9B8CB]">
                    <span className="font-medium" style={{ color: civ.color }}>
                      {civ.shortName}
                    </span>
                    , año {formatYear(t.year)}
                  </p>
                  <p className="text-base leading-relaxed">«{nameContacts(t.pensamiento_privado, civ, civilizations)}»</p>
                  <dl>
                    <Fact label="Decide">{goalText(t.prioridad_imperio)}</Fact>
                    {t.accion_diplomatica && t.accion_diplomatica !== 'NINGUNA' && (
                      <Fact label="Y además">{getActionLabel(t.accion_diplomatica)}</Fact>
                    )}
                  </dl>
                  <details>
                    <summary className="min-h-7 inline-flex items-center text-[#7DE9FF] underline underline-offset-4 cursor-pointer">
                      Por qué lo piensa
                    </summary>
                    <p className="mt-1 text-[#B8C6D8]">{t.trigger}</p>
                    <p className="mt-1 text-xs text-[#A9B8CB]">{sourceText(t.source, t.modelUsed)}</p>
                  </details>
                </article>
              );
            })
          )}
        </section>
      </div>
    );
  };

  return (
    <aside
      data-tour="panel"
      data-panel
      aria-label="Civilizaciones"
      className={`${glass} aparece pointer-events-auto z-20 flex flex-col overflow-hidden select-text max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:h-[62%] max-md:rounded-t-2xl md:w-[24rem] md:max-w-[50vw] md:shrink-0 md:mr-3 md:mb-3 md:rounded-2xl`}
    >
      <div data-tour="pestanas" className="px-2 pt-2 border-b border-white/10 flex items-start gap-1 shrink-0">
        <div role="tablist" aria-label="Qué quieres ver" onKeyDown={onTabKey} className="select-none flex flex-wrap flex-1 min-w-0">
          {TABS.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                ref={(el) => {
                  tabRefs.current[item.key] = el;
                }}
                type="button"
                role="tab"
                id={`${uid}-tab-${item.key}`}
                aria-selected={active}
                aria-controls={`${uid}-tabpanel`}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(item.key)}
                className={`min-h-10 px-1 md:px-2 text-sm border-b-2 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-[#00E5FF] text-white font-medium'
                    : 'border-transparent text-[#B8C6D8] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Ocultar panel"
          aria-label="Ocultar panel"
          aria-expanded
          className="min-h-9 w-9 shrink-0 flex items-center justify-center rounded text-[#B8C6D8] hover:text-white hover:bg-[#1A273D] cursor-pointer"
        >
          <ChevronRight className="w-5 h-5 max-md:rotate-90" aria-hidden="true" />
        </button>
      </div>

      <div
        role="tabpanel"
        id={`${uid}-tabpanel`}
        aria-labelledby={`${uid}-tab-${tab}`}
        tabIndex={0}
        key={tab}
        className="aparece flex-1 overflow-y-auto p-4"
      >
        {tab === 'civs' && renderCivs()}
        {tab === 'transmissions' && renderTransmissions()}
        {tab === 'chronicle' && renderChronicle()}
        {tab === 'minds' && renderMinds()}
      </div>
    </aside>
  );
}
