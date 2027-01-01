import { useEffect, useMemo, useRef, useState } from 'react';
import { CIV_IDS } from '../sim/constants';
import { btnToggle } from '../ui/controls';
import { formatYear } from '../ui/glossary';
import type { Civilization, CivId, UniverseRecord } from '../types/simulation';

interface EvolutionProps {
  records: UniverseRecord[];
  /** What had happened before going back in time. */
  otherFuture?: UniverseRecord[];
  civilizations: Record<CivId, Civilization>;
}

type MetricKey = 'worlds' | 'tech' | 'army';

const METRICS: Array<{ key: MetricKey; label: string; format: (n: number) => string }> = [
  { key: 'worlds', label: 'Mundos', format: (n) => String(Math.round(n)) },
  { key: 'tech', label: 'Tecnología', format: (n) => n.toFixed(2).replace('.', ',') },
  { key: 'army', label: 'Ejército', format: (n) => Math.round(n).toLocaleString('es-ES') },
];

const HEIGHT = 168;
const PAD = { top: 10, right: 10, bottom: 22, left: 40 };

/** Three round numbers that cover the data. */
function ticksFor(max: number): number[] {
  const rough = Math.max(max, 1e-6) / 2;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  return [0, step, step * 2];
}

const compact = (n: number) => (n >= 10000 ? `${(n / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} mil` : n.toLocaleString('es-ES'));

/** How the three civilizations have grown since the beginning. */
export function Evolution({ records, otherFuture, civilizations }: EvolutionProps) {
  const [metricKey, setMetricKey] = useState<MetricKey>('worlds');
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const [comparing, setComparing] = useState(true);
  const other = comparing && otherFuture && otherFuture.length > 1 ? otherFuture : null;
  const boxRef = useRef<HTMLDivElement | null>(null);
  const metric = METRICS.find((m) => m.key === metricKey)!;
  const enough = records.length >= 3;

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(box);
    return () => observer.disconnect();
  }, [enough]);

  const chart = useMemo(() => {
    if (!enough || width < 80) return null;
    const first = records[0].year;
    const last = Math.max(records[records.length - 1].year, other?.[other.length - 1].year ?? 0);
    const max = Math.max(...[...records, ...(other ?? [])].flatMap((r) => r[metricKey]));
    const ticks = ticksFor(max);
    const top = ticks[ticks.length - 1];
    const x = (year: number) => PAD.left + ((year - first) / Math.max(1, last - first)) * (width - PAD.left - PAD.right);
    const y = (value: number) => PAD.top + (1 - value / top) * (HEIGHT - PAD.top - PAD.bottom);
    const path = (list: UniverseRecord[], i: number) =>
      list.map((r, k) => `${k ? 'L' : 'M'}${x(r.year).toFixed(1)} ${y(r[metricKey][i]).toFixed(1)}`).join('');
    const lines = CIV_IDS.map((id, i) => ({ id, d: path(records, i), before: other && path(other, i) }));
    return { first, last, ticks, x, y, lines };
    // The simulation adds samples to the same list, so its last year tells when it changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enough, other, records, records.length, records[records.length - 1]?.year, metricKey, width]);

  if (!enough) {
    return (
      <section aria-labelledby="evolucion">
        <h3 id="evolucion" className="text-base font-semibold">
          Evolución
        </h3>
        <p className="mt-1 text-sm text-[#B8C6D8]">Deja correr el tiempo y aquí verás cómo crece cada una.</p>
      </section>
    );
  }

  const nearest = (px: number) => {
    if (!chart) return null;
    let best = 0;
    for (let i = 1; i < records.length; i++) {
      if (Math.abs(chart.x(records[i].year) - px) < Math.abs(chart.x(records[best].year) - px)) best = i;
    }
    return best;
  };
  const shown = at !== null && at < records.length ? at : null;
  const reading = records[shown ?? records.length - 1];
  const sampled = records.filter((_, i) => i % Math.ceil(records.length / 12) === 0 || i === records.length - 1);

  return (
    <section aria-labelledby="evolucion">
      <h3 id="evolucion" className="text-base font-semibold">
        Evolución
      </h3>
      <div role="group" aria-label="Qué comparar" className="mt-2 flex flex-wrap gap-1.5">
        {METRICS.map((m) => (
          <button key={m.key} type="button" aria-pressed={m.key === metricKey} onClick={() => setMetricKey(m.key)} className={btnToggle(m.key === metricKey)}>
            {m.label}
          </button>
        ))}
      </div>

      {/* Doubles as the legend: it shows the values under the pointer, or the current ones */}
      <div className="mt-3 text-sm tabular-nums">
        <p className="text-[#A9B8CB]">Año {formatYear(reading.year)}</p>
        <ul className="grid grid-cols-3 gap-2">
          {CIV_IDS.map((id, i) => (
            <li key={id}>
              <span className="block font-semibold">{metric.format(reading[metricKey][i])}</span>
              <span className="flex items-center gap-1.5 text-[#C3CFDD]">
                <span className="h-0.5 w-3.5 shrink-0 rounded-full" style={{ background: civilizations[id].color }} aria-hidden="true" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{civilizations[id].shortName}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div
        ref={boxRef}
        tabIndex={0}
        role="slider"
        aria-label={`${metric.label} a lo largo del tiempo`}
        aria-valuemin={0}
        aria-valuemax={records.length - 1}
        aria-valuenow={shown ?? records.length - 1}
        aria-valuetext={`Año ${formatYear(reading.year)}: ${CIV_IDS.map((id, i) => `${civilizations[id].shortName} ${metric.format(reading[metricKey][i])}`).join(', ')}`}
        onPointerMove={(e) => setAt(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left))}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const move = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key];
          if (move === undefined && e.key !== 'Home' && e.key !== 'End') return;
          e.preventDefault();
          e.stopPropagation();
          const from = shown ?? records.length - 1;
          setAt(e.key === 'Home' ? 0 : e.key === 'End' ? records.length - 1 : Math.max(0, Math.min(records.length - 1, from + move!)));
        }}
        className="mt-1 rounded-lg"
      >
        {chart ? (
          <svg width={width} height={HEIGHT} aria-hidden="true" className="block">
            {chart.ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={chart.y(t)} y2={chart.y(t)} stroke="rgba(255,255,255,0.1)" />
                <text x={PAD.left - 6} y={chart.y(t) + 4} textAnchor="end" fontSize={11} fill="#A9B8CB">
                  {compact(t)}
                </text>
              </g>
            ))}
            <text x={PAD.left} y={HEIGHT - 5} fontSize={11} fill="#A9B8CB">
              {formatYear(chart.first)}
            </text>
            <text x={width - PAD.right} y={HEIGHT - 5} textAnchor="end" fontSize={11} fill="#A9B8CB">
              {formatYear(chart.last)}
            </text>
            {shown !== null && (
              <line
                x1={chart.x(reading.year)}
                x2={chart.x(reading.year)}
                y1={PAD.top}
                y2={HEIGHT - PAD.bottom}
                stroke="rgba(255,255,255,0.4)"
              />
            )}
            {chart.lines.map(
              (l) =>
                l.before && (
                  <path key={l.id} d={l.before} fill="none" stroke={civilizations[l.id].color} strokeWidth={1.5} strokeDasharray="4 4" opacity={0.75} />
                )
            )}
            {chart.lines.map((l) => (
              <path key={l.id} d={l.d} fill="none" stroke={civilizations[l.id].color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {CIV_IDS.map((id, i) => (
              <circle
                key={id}
                cx={chart.x(reading.year)}
                cy={chart.y(reading[metricKey][i])}
                r={4}
                fill={civilizations[id].color}
                stroke="#0A0F19"
                strokeWidth={2}
              />
            ))}
          </svg>
        ) : (
          <div style={{ height: HEIGHT }} />
        )}
      </div>

      {otherFuture && otherFuture.length > 1 && (
        <div className="mt-1 mb-2 text-sm">
          <button type="button" aria-pressed={comparing} onClick={() => setComparing((on) => !on)} className={btnToggle(comparing)}>
            Comparar con la otra historia
          </button>
          {comparing && (
            <p className="mt-1.5 text-[#B8C6D8]">
              Con rayas, lo que había pasado antes de volver atrás. En el año {formatYear(otherFuture[otherFuture.length - 1].year)}:{' '}
              {CIV_IDS.map((id, i) => `${civilizations[id].shortName} ${metric.format(otherFuture[otherFuture.length - 1][metricKey][i])}`).join(', ')}.
            </p>
          )}
        </div>
      )}

      <details className="mt-1 text-sm">
        <summary className="cursor-pointer text-[#A9B8CB]">Ver los números</summary>
        <table className="mt-1 w-full tabular-nums">
          <thead>
            <tr className="text-left text-[#A9B8CB]">
              <th scope="col" className="font-normal">
                Año
              </th>
              {CIV_IDS.map((id) => (
                <th key={id} scope="col" className="font-normal">
                  {civilizations[id].shortName}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sampled.map((r) => (
              <tr key={r.year}>
                <th scope="row" className="text-left font-normal text-[#A9B8CB]">
                  {formatYear(r.year)}
                </th>
                {CIV_IDS.map((id, i) => (
                  <td key={id}>{metric.format(r[metricKey][i])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
