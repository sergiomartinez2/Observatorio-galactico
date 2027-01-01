import { useEffect, useRef, useState } from 'react';
import {
  Flag,
  Flame,
  GitBranch,
  Maximize2,
  Minus,
  Orbit,
  Plus,
  Radio,
  Scale,
  Search,
  WandSparkles,
} from 'lucide-react';
import { btnIcon, btnSecondary, glass } from '../ui/controls';
import type { ObserverTool } from '../types/simulation';

type ActionTool = Exclude<ObserverTool, 'select'>;

export const TOOLS: Record<
  ActionTool,
  { label: string; description: string; prompt: string; icon: typeof Orbit }
> = {
  sociology: {
    label: 'Influir en una civilización',
    description: 'Empújala hacia la paz, la ciencia o la desconfianza.',
    prompt: 'Elige un mundo habitado para influir en él.',
    icon: Scale,
  },
  derelict: {
    label: 'Dejar una sonda antigua',
    description: 'Un regalo misterioso: quien la encuentre avanzará más rápido.',
    prompt: 'Elige la estrella donde dejar la sonda.',
    icon: Radio,
  },
  wormhole: {
    label: 'Abrir un agujero de gusano',
    description: 'Un atajo que une dos estrellas al instante.',
    prompt: 'Elige la primera estrella del atajo.',
    icon: GitBranch,
  },
  asteroid: {
    label: 'Lanzar un asteroide',
    description: 'La civilización tendrá que defenderse y se delatará ante las demás.',
    prompt: 'Elige la estrella hacia la que irá el asteroide.',
    icon: Orbit,
  },
  supernova: {
    label: 'Hacer explotar una estrella',
    description: 'La destruye para siempre y daña a quien esté cerca.',
    prompt: 'Elige la estrella que va a explotar. No se puede deshacer.',
    icon: Flame,
  },
};

const ORDER: ActionTool[] = ['sociology', 'derelict', 'wormhole', 'asteroid', 'supernova'];

interface BottomToolBarProps {
  activeTool: ObserverTool;
  wormholePendingName: string | null;
  showHint: boolean;
  /** One is going on already. */
  challenged: boolean;
  onOpenChallenges: () => void;
  onDismissHint: () => void;
  onSelectTool: (tool: ObserverTool) => void;
  onOpenPlaces: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitGalaxy: () => void;
}

export function BottomToolBar({
  activeTool,
  wormholePendingName,
  showHint,
  challenged,
  onOpenChallenges,
  onDismissHint,
  onSelectTool,
  onOpenPlaces,
  onZoomIn,
  onZoomOut,
  onFitGalaxy,
}: BottomToolBarProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  // While an action waits for a target, the dock only talks about that action
  if (activeTool !== 'select') {
    const tool = TOOLS[activeTool];
    const Icon = tool.icon;
    return (
      <div className="pointer-events-auto mx-3 aparece rounded-2xl border-2 border-[#F59E0B] bg-[#171005]/90 backdrop-blur-xl px-4 py-3 flex flex-wrap items-center justify-center gap-3">
        <p role="status" className="flex items-center gap-2.5 text-sm text-[#FEF3C7]">
          <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
          {activeTool === 'wormhole' && wormholePendingName
            ? `Empieza en ${wormholePendingName}. Ahora elige la segunda estrella.`
            : tool.prompt}
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={onOpenPlaces} className={btnSecondary}>
            <Search className="w-4 h-4" aria-hidden="true" />
            Elegir de una lista
          </button>
          <button type="button" onClick={() => onSelectTool('select')} className={btnSecondary}>
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex flex-col items-center gap-2 px-3"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
          buttonRef.current?.focus();
        }
      }}
    >
      {showHint && !open && (
        <div className={`${glass} aparece pointer-events-auto rounded-xl pl-4 pr-2 py-1 flex items-center gap-2 text-sm`}>
          <span>Arrastra para girar, acércate con la rueda o dos dedos y pulsa una estrella.</span>
          <button
            type="button"
            onClick={onDismissHint}
            className="min-h-8 px-2 shrink-0 text-[#7DE9FF] underline underline-offset-4 cursor-pointer"
          >
            Entendido
          </button>
        </div>
      )}

      {open && (
        <div
          ref={menuRef}
          id="menu-cambiar"
          className={`${glass} aparece pointer-events-auto w-96 max-w-full max-h-[60dvh] overflow-y-auto rounded-2xl p-2`}
        >
          <ul>
            {ORDER.map((id) => {
              const tool = TOOLS[id];
              const Icon = tool.icon;
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onSelectTool(id);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl flex items-start gap-3 text-left hover:bg-white/10 cursor-pointer"
                  >
                    <Icon
                      className={`w-5 h-5 mt-0.5 shrink-0 ${id === 'supernova' ? 'text-[#FB7185]' : 'text-[#7DE9FF]'}`}
                      aria-hidden="true"
                    />
                    <span className="text-sm">
                      <span className="block font-medium text-[#E6ECF2]">{tool.label}</span>
                      <span className="block text-[#A9B8CB]">{tool.description}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className={`${glass} pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl p-2`}>
        <button
          ref={buttonRef}
          type="button"
          data-tour="cambiar"
          aria-expanded={open}
          aria-controls="menu-cambiar"
          onClick={() => setOpen((v) => !v)}
          className={btnSecondary}
        >
          <WandSparkles className="w-4 h-4 text-[#7DE9FF]" aria-hidden="true" />
          Cambiar la historia
        </button>
        {!challenged && (
          <button type="button" onClick={onOpenChallenges} className={btnSecondary}>
            <Flag className="w-4 h-4 text-[#FFD76B]" aria-hidden="true" />
            Retos
          </button>
        )}
        <button type="button" onClick={onOpenPlaces} className={btnSecondary}>
          <Search className="w-4 h-4" aria-hidden="true" />
          Buscar un lugar
        </button>
        <div role="group" aria-label="Zoom" className="flex gap-1">
          <button type="button" onClick={onZoomOut} aria-label="Alejar" title="Alejar" className={btnIcon}>
            <Minus className="w-4 h-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={onZoomIn} aria-label="Acercar" title="Acercar" className={btnIcon}>
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={onFitGalaxy} className={btnSecondary}>
            <Maximize2 className="w-4 h-4" aria-hidden="true" />
            Ver todo
          </button>
        </div>
      </div>
    </div>
  );
}
