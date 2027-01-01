import { ChevronDown } from 'lucide-react';
import { localize } from '../sim/identity';
import { GLOSSARY } from '../ui/glossary';
import { btnPrimary, btnSecondary, Dialog } from '../ui/controls';

interface HelpDialogProps {
  shortcutsEnabled: boolean;
  onStartTour: () => void;
  onClose: () => void;
}

const MOVES: Array<[string, string]> = [
  ['Girar la vista', 'Arrastra con el ratón o con un dedo'],
  ['Desplazarte', 'Arrastra con el botón derecho o con dos dedos'],
  ['Acercarte o alejarte', 'Rueda del ratón, pellizco o los botones + y −'],
  ['Saber qué es algo', 'Púlsalo una vez'],
  ['Ir hasta una estrella', 'Haz doble clic en ella'],
  ['Encontrar un lugar', 'Pulsa «Buscar un lugar»'],
];

const KEYS: Array<[string, string]> = [
  ['Espacio', 'Pausar o reanudar el tiempo'],
  ['Flechas', 'Moverte por el mapa'],
  ['+  −', 'Acercar o alejar'],
  ['0', 'Ver el universo entero'],
  ['1  2  3', 'Visitar Aethel, Kryll o Vesper'],
  ['B', 'Buscar un lugar'],
  ['R', 'Retos del modo libre'],
  ['F', 'Modo foto'],
  ['M', 'Poner o quitar el sonido'],
  ['?', 'Abrir esta ayuda'],
  ['Esc', 'Cancelar o cerrar'],
];

function Heading({ children }: { children: string }) {
  return (
    <summary className="min-h-11 flex items-center justify-between gap-3 text-base font-medium cursor-pointer rounded px-1 list-none [&::-webkit-details-marker]:hidden hover:text-[#6BF0FF]">
      {children}
      <ChevronDown className="w-5 h-5 shrink-0 text-[#A9B8CB] group-open:rotate-180" aria-hidden="true" />
    </summary>
  );
}

export function HelpDialog({ shortcutsEnabled, onStartTour, onClose }: HelpDialogProps) {
  return (
    <Dialog
      title="Ayuda"
      onClose={onClose}
      className="max-w-2xl"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondary}>
            Cerrar
          </button>
          <button type="button" onClick={onStartTour} className={btnPrimary}>
            Repetir la guía
          </button>
        </>
      }
    >
      <div className="divide-y divide-[#1C2536]">
        <details open className="group py-2">
          <Heading>Cómo moverte</Heading>
          <dl className="pb-2 px-1 text-sm">
            {MOVES.map(([what, how]) => (
              <div key={what} className="grid sm:grid-cols-[12rem_1fr] gap-x-4 py-1.5">
                <dt className="text-[#E6ECF2]">{what}</dt>
                <dd className="text-[#B8C6D8]">{how}</dd>
              </div>
            ))}
          </dl>
        </details>

        <details className="group py-2">
          <Heading>Qué puedes hacer</Heading>
          <ul className="pb-2 px-1 text-sm space-y-2 text-[#B8C6D8] list-disc list-inside">
            <li>Acelera el tiempo hasta que dos civilizaciones se descubran.</li>
            <li>Pregunta a cada una qué sabe del universo y compara sus respuestas.</li>
            <li>Abre un agujero de gusano entre dos civilizaciones y mira cómo reaccionan.</li>
            <li>Acepta un reto: consigue algo antes de una fecha, interviniendo solo unas pocas veces. Pulsa «Retos».</li>
            <li>Entra en la sala de juegos desde «Jugar» y practica cualquier minijuego, o encadénalos hasta fallar.</li>
            <li>Haz que dos civilizaciones se llamen, en «Mensajes», y mira lo que piensan y no dicen.</li>
            <li>Susúrrales algo antes de que cuelguen. Si no te oyen, creerán que ha sido idea suya.</li>
            <li>Oye sus voces: actívalas con el altavoz de la llamada, y elige cómo hablan en «Ajustes».</li>
            <li>Lee en «Mensajes» si dicen la verdad o mienten.</li>
            <li>Entra en un planeta y descubre quién vive allí.</li>
            <li>Responde a los dilemas: tus decisiones cambian lo que piensan de ti.</li>
            <li>Ponle a cada civilización el nombre y el color que quieras, en «Resumen» o en «Ajustes».</li>
            <li>Mira tus logros y tus récords, en la pestaña «Historia».</li>
            <li>Vuelve a un momento del pasado y decide otra cosa, en la pestaña «Historia».</li>
            <li>Crea un universo a tu gusto, con civilizaciones más pacíficas o más guerreras, en «Ajustes».</li>
            <li>Lee la historia de tu universo como un libro y guárdala, en la pestaña «Historia».</li>
            <li>Haz una foto del mapa, o de una nave con trazado de rayos.</li>
          </ul>
        </details>

        <details className="group py-2">
          <Heading>Qué significan las palabras raras</Heading>
          <dl className="pb-2 px-1 text-sm space-y-3">
            {GLOSSARY.map((g) => (
              <div key={g.id}>
                <dt className="font-medium text-[#E6ECF2]">{g.term}</dt>
                <dd className="text-[#B8C6D8]">{g.text}</dd>
              </div>
            ))}
          </dl>
        </details>

        <details className="group py-2">
          <Heading>Atajos de teclado</Heading>
          {!shortcutsEnabled && (
            <p className="px-1 pb-1 text-sm text-[#FDE68A]">
              Los tienes desactivados. Puedes activarlos en Ajustes.
            </p>
          )}
          <dl className="pb-2 px-1 text-sm">
            {KEYS.map(([key, what]) => (
              <div key={key} className="grid grid-cols-[6rem_1fr] gap-x-4 py-1.5">
                <dt>
                  <kbd className="font-mono text-[#E6ECF2]">{key}</kbd>
                </dt>
                <dd className="text-[#B8C6D8]">{localize(what)}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </Dialog>
  );
}
