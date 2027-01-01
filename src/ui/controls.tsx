import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

const BASE =
  'inline-flex items-center justify-center gap-2 min-h-9 text-sm rounded-lg border transition-colors duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const BTN = `${BASE} px-3 py-1.5`;
const NEUTRAL = 'border-white/15 bg-[#141B29]/85 text-[#E6ECF2] hover:bg-[#26324A] hover:border-white/30';

/** Translucent surface that floats over the map. Dark enough to read on top of a bright galaxy. */
export const glass = 'bg-[#080C14]/80 backdrop-blur-xl border border-white/10 shadow-2xl shadow-black/50';

export const btnPrimary = `${BTN} border-[#00E5FF] bg-[#00E5FF] text-[#041016] font-medium hover:bg-[#6BF0FF]`;
export const btnSecondary = `${BTN} ${NEUTRAL}`;
/** Square button for an icon alone: always give it an aria-label. */
export const btnIcon = `${BASE} w-9 shrink-0 ${NEUTRAL}`;
export const btnDanger = `${BTN} border-[#FB7185] bg-[#3A101B] text-[#FFE4E8] hover:bg-[#541827]`;

/** Toggle or choice button: pair it with aria-pressed. */
export function btnToggle(on: boolean): string {
  return `${BTN} ${
    on
      ? 'border-[#00E5FF] bg-[#0D2A38] text-[#E6FBFF]'
      : 'border-white/15 bg-[#0B101A]/80 text-[#C3CFDD] hover:text-white hover:bg-[#26324A]'
  }`;
}

interface DialogProps {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Extra controls placed next to the close button. */
  actions?: ReactNode;
  /** Tailwind width/height classes. */
  className?: string;
  bodyClassName?: string;
}

/** Modal built on the native <dialog>, which traps focus, restores it and closes with Escape. */
export function Dialog({
  title,
  subtitle,
  onClose,
  children,
  footer,
  actions,
  className = 'max-w-lg',
  bodyClassName = 'p-5 overflow-y-auto',
}: DialogProps) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const leaving = useRef(false);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    // React's autoFocus runs before the dialog opens, so the first control is chosen here
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    leaving.current = false;
    return () => {
      // Taken away by the app, not closed by the person: nobody has to be told
      leaving.current = true;
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (!leaving.current && !ref.current?.open) onClose();
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`m-auto w-[calc(100%-1.5rem)] max-h-[92dvh] p-0 border border-white/15 rounded-2xl bg-[#0A0F19]/95 shadow-2xl text-[#E6ECF2] select-text backdrop:bg-black/60 backdrop:backdrop-blur-sm aparece open:flex flex-col overflow-hidden ${className}`}
    >
      <header className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-48 flex-1">
          <h2 id={titleId} className="text-2xl font-semibold tracking-tight leading-tight">
            {title}
          </h2>
          {subtitle && <p className="text-sm text-[#A9B8CB]">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {actions}
          <button type="button" onClick={onClose} aria-label="Cerrar" title="Cerrar" className={btnIcon}>
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className={`flex-1 min-h-0 ${bodyClassName}`}>{children}</div>
      {footer && (
        <footer className="px-5 py-3 border-t border-white/10 flex flex-wrap justify-end gap-2 shrink-0">
          {footer}
        </footer>
      )}
    </dialog>
  );
}

interface SwitchRowProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function SwitchRow({ label, hint, checked, onChange, disabled }: SwitchRowProps) {
  const hintId = useId();
  return (
    <label className={`flex items-start gap-3 py-2 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-describedby={hint ? hintId : undefined}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 w-5 h-5 shrink-0 accent-[#00E5FF] cursor-pointer"
      />
      <span className="text-sm">
        <span className="block text-[#E6ECF2]">{label}</span>
        {hint && (
          <span id={hintId} className="block text-[#A9B8CB]">
            {hint}
          </span>
        )}
      </span>
    </label>
  );
}

/** Label/value pair for data lists. Use inside <dl>. */
export function Fact({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-1">
      <dt className="text-[#A9B8CB]">{label}</dt>
      <dd className="text-right text-[#E6ECF2] tabular-nums">{children}</dd>
      {hint && <dd className="w-full text-xs text-[#93A3B8]">{hint}</dd>}
    </div>
  );
}
