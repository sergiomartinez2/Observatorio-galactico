import { findTerms } from './glossary';

/** Optional plain-language help for the difficult words of a text written by the simulation. */
export function Explained({ text }: { text: string }) {
  const terms = findTerms(text);
  if (terms.length === 0) return null;
  return (
    <details className="text-sm">
      <summary className="min-h-7 inline-flex items-center text-[#7DE9FF] underline underline-offset-4 cursor-pointer">
        ¿Qué significa esto?
      </summary>
      <dl className="mt-1 space-y-2 border-l-2 border-white/20 pl-3">
        {terms.map((t) => (
          <div key={t.id}>
            <dt className="font-medium">{t.term}</dt>
            <dd className="text-[#C3CFDD]">{t.text}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
