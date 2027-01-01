import type { SociologyAction } from '../sim/simulationEngine';
import { Dialog } from '../ui/controls';

interface SociologyModalProps {
  systemName: string;
  civName: string;
  civColor: string;
  onApply: (action: SociologyAction) => void;
  onClose: () => void;
}

const OPTIONS: Array<{ id: SociologyAction; label: string; text: string }> = [
  {
    id: 'treaty',
    label: 'Impulsar la paz',
    text: 'Sus países se llevarán mejor, se calmarán las crisis y será más fácil que se unan.',
  },
  {
    id: 'science',
    label: 'Impulsar la ciencia',
    text: 'Investigará más, avanzará antes y verá más lejos en el espacio.',
  },
  {
    id: 'caution',
    label: 'Volverla desconfiada',
    text: 'Se esconderá, hablará menos y se preparará para defenderse.',
  },
];

export function SociologyModal({ systemName, civName, civColor, onApply, onClose }: SociologyModalProps) {
  return (
    <Dialog
      title={
        <>
          Influir en <span style={{ color: civColor }}>{civName}</span>
        </>
      }
      subtitle={`Desde ${systemName}`}
      onClose={onClose}
      className="max-w-md"
    >
      <div className="space-y-2">
        {OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => onApply(o.id)}
            className="w-full text-left p-4 rounded border border-[#2F405C] bg-[#06090F] hover:bg-[#162235] cursor-pointer"
          >
            <span className="block text-base font-medium">{o.label}</span>
            <span className="block mt-0.5 text-sm text-[#B8C6D8]">{o.text}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
