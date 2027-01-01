import type { Said } from './callTexts';
import { hostilityBetween, type GuardianWorld } from './guardianCards';
import { shiftTechnology } from './history';
import type { Civilization, Council, CouncilAbout, CouncilLine, SimulationSnapshot, WhisperKind } from '../types/simulation';

/*
 * The person can slip a thought into a call before they hang up. If nobody notices, they believe it
 * was their own idea; if somebody does, it is worse than having said nothing.
 */

export interface WhisperOption {
  kind: WhisperKind;
  label: string;
  hint: string;
}

const OPTIONS: Record<WhisperKind, Omit<WhisperOption, 'kind'>> = {
  calma: { label: '«Os necesitáis»', hint: 'Se llevarán mejor.' },
  duda: { label: '«No os fiéis»', hint: 'Se llevarán peor.' },
  idea: { label: '«Mirad más lejos»', hint: 'Las dos aprenderán algo.' },
  valor: { label: '«Viene de verdad»', hint: 'Se prepararán más.' },
  amigo: { label: '«No os haré daño»', hint: 'Confiarán más en ti, pero sabrán que existes.' },
  nadie: { label: '«Ahí arriba no hay nadie»', hint: 'Sospecharán menos.' },
};
const FOR: Record<CouncilAbout, WhisperKind[]> = {
  amenaza: ['valor', 'calma'],
  guardian: ['amigo', 'nadie'],
  libre: ['calma', 'idea', 'duda'],
};
export const whispersFor = (call: Council): WhisperOption[] => FOR[call.about].map((kind) => ({ kind, ...OPTIONS[kind] }));

/** They believe it has just occurred to them. */
const HEARD: Record<WhisperKind, Array<[Said, Said]>> = {
  calma: [
    [
      ['Se me acaba de ocurrir una cosa rara, {x}. ¿Y si nos hacéis falta?', 'tranquilo', '¿De dónde ha salido eso? Da igual. Es verdad.'],
      ['Qué curioso. Yo estaba pensando lo mismo ahora mismo.', 'contento', 'Exactamente lo mismo. Con las mismas palabras.'],
    ],
    [
      ['Antes de colgar... Si un día os pasa algo, llamad. A cualquier hora.', 'tranquilo', 'No sé por qué lo he dicho. Pero no lo retiro.'],
      ['Vosotros también. Aunque sea para nada.', 'contento', 'Nadie nos había dicho eso nunca.'],
    ],
    [
      ['No sé qué haríamos aquí sin nadie al otro lado, {x}.', 'triste', 'Me ha venido de golpe. Como si me lo soplaran.'],
      ['Pues aburrirnos. Y hablar solos, que ya lo hacíamos.', 'burlon', 'Hablábamos solos todas las noches.'],
    ],
  ],
  duda: [
    [
      ['Un momento. ¿Por qué nos contáis todo esto, {x}?', 'desconfiado', 'Algo no encaja. Me lo dice una voz por dentro.'],
      ['Por hablar. Aunque, ahora que lo decís, vosotros no habéis contado nada.', 'desconfiado', 'Nada de nada. Y yo, hablando como una radio.'],
    ],
    [
      ['Oíd, ¿quién más está escuchando esta llamada en vuestro lado?', 'desconfiado', 'De pronto he sentido un frío en la nuca.'],
      ['Nadie. ¿Y en el vuestro? Porque esa pregunta es muy rara.', 'enfadado', 'Quien pregunta eso es que tiene a alguien escuchando.'],
    ],
    [
      ['Mejor dejamos los detalles para otro día.', 'desconfiado', 'No sé qué me ha entrado. Pero me hago caso.'],
      ['Como queráis. Nosotros también nos guardamos los nuestros.', 'desconfiado', 'Hace un minuto les iba a dar los planos.'],
    ],
  ],
  idea: [
    [
      ['¿Y si apuntamos los dos telescopios al mismo sitio, a la vez?', 'contento', 'Ha aparecido en mi cabeza ya hecha. Entera.'],
      ['Sería como tener uno del tamaño de la distancia que nos separa. ¡Claro!', 'contento', 'Un telescopio de años luz. Que alguien apunte esto.'],
    ],
    [
      ['Esperad, que se me ha encendido algo. ¿Y si el mapa está del revés?', 'asustado', 'Del revés. Todo este tiempo. Del revés.'],
      ['Dadme un segundo, que le doy la vuelta. Ay, madre. Encaja todo.', 'contento', 'Cuarenta tesis a la basura. Qué maravilla.'],
    ],
    [
      ['¿Alguna vez habéis mirado el hueco que hay entre las estrellas, {x}?', 'tranquilo', 'Nunca se me había ocurrido mirar ahí.'],
      ['No, porque es un hueco. Aunque esta noche vamos a mirarlo.', 'tranquilo', 'Ya no voy a poder pensar en otra cosa.'],
    ],
  ],
  valor: [
    [
      ['Lo acabo de ver clarísimo, {x}. Viene. Y no nos va a pillar sentados.', 'orgulloso', 'Hace un minuto tenía dudas. Ya no me queda ninguna.'],
      ['Pues entonces sobra hablar. Esta misma noche empezamos.', 'orgulloso', 'Por fin alguien lo dice en voz alta.'],
    ],
    [
      ['No sé explicarlo, pero estoy seguro. Es verdad. Todo.', 'asustado', 'Como si alguien que lo ha visto me lo contara al oído.'],
      ['Os creo. Se os ha cambiado hasta la cara.', 'asustado', 'Y a mí se me ha quitado el sueño para siempre.'],
    ],
    [
      ['¿Y si esta vez no esperamos a que sea tarde?', 'tranquilo', 'Esperar se nos da muy bien. Demasiado.'],
      ['Por una vez en la historia, decís. Venga. Estamos.', 'tranquilo', 'Nuestros nietos van a contar esta llamada.'],
    ],
  ],
  amigo: [
    [
      ['¿Lo habéis notado? Es como si alguien me hubiera puesto una mano en el hombro.', 'tranquilo', 'Y no me ha dado miedo. Eso es lo más raro.'],
      ['Aquí también. Y se ha callado hasta el perro.', 'tranquilo', 'El perro mira al techo y mueve la cola.'],
    ],
    [
      ['Creo que nos está oyendo. Y creo que no es malo.', 'tranquilo', 'No tengo ni una prueba. Ni me hace falta.'],
      ['Si nos oye, que sepa que le dejamos la luz encendida.', 'contento', 'Hola. Seas quien seas. Hola.'],
    ],
  ],
  nadie: [
    [
      ['¿Sabéis qué? Igual nos lo hemos inventado todo.', 'tranquilo', 'Qué descanso. De pronto me parece una tontería.'],
      ['Ojalá. Llevo un siglo saludando al techo por educación.', 'burlon', 'Hoy no voy a saludar. Bueno, hoy la última.'],
    ],
    [
      ['Habrá sido el viento solar. Siempre es el viento solar.', 'tranquilo', 'No sé cómo no lo he pensado antes.'],
      ['Siempre. Voy a mandar quitar las cámaras, que gastan mucho.', 'tranquilo', 'Trescientas cámaras para vigilar una corriente de aire.'],
    ],
  ],
};

/** Somebody has noticed that the thought was not theirs. */
const NOTICED: Record<Civilization['doctrine'], Array<[Said, Said]>> = {
  cientifica: [
    [
      ['Que nadie toque nada. Esa frase no es mía: la he pensado, pero no es mía.', 'asustado', 'Lo tengo grabado. Hay una onda de más en la grabación.'],
      ['¿Qué frase? No habéis dicho nada. Aunque yo también la he oído.', 'asustado', 'La he oído. Dentro. Hacía frío.'],
    ],
    [
      ['Un momento. En esta llamada hay tres señales. Y nosotros somos dos.', 'asustado', 'He contado tres veces. Y las tres veces salen tres.'],
      ['Contad otra vez. Por favor. Contad otra vez.', 'asustado', 'Que salgan dos. Que salgan dos.'],
    ],
  ],
  industrial: [
    [
      ['¡Eh! ¿Quién se ha metido en la línea? ¡Que dé la cara!', 'enfadado', 'He mirado debajo de la mesa. Dos veces.'],
      ['Aquí no ha hablado nadie. Pero os juro que yo también lo he oído.', 'asustado', 'Eso no venía de su lado. Ni del nuestro.'],
    ],
    [
      ['¿Habéis dicho algo ahora mismo? ¿No? Pues entonces alguien se está riendo de nosotros.', 'enfadado', 'Lo tenía dentro del casco. Dentro. Del casco.'],
      ['Nosotros no hemos abierto la boca. Y se me han puesto los pelos de punta.', 'asustado', 'Y eso que no tengo pelos.'],
    ],
  ],
  cautelosa: [
    [
      ['Silencio. Hay alguien más en esta llamada.', 'desconfiado', 'Conozco todos los ruidos de esta línea. Ese no estaba.'],
      ['¿Alguien más? Somos dos. Siempre hemos sido dos.', 'asustado', 'Que lo repita. No, mejor que no lo repita.'],
    ],
    [
      ['Acaban de hablarme al oído, {x}. Y no habéis sido vosotros.', 'asustado', 'Conozco esa voz. No sé de qué. Pero la conozco.'],
      ['¿Qué os ha dicho? No, no me lo digáis. También me lo ha dicho a mí.', 'asustado', 'Palabra por palabra.'],
    ],
  ],
};

/** And after something like that nobody says goodbye with a joke. */
const SCARED_BYES: Array<[Said, Said]> = [
  [
    ['Vamos a colgar. Ya. Y a revisar todos los cables.', 'asustado', 'No es un cable. Ojalá fuera un cable.'],
    ['Sí, mejor. Y la próxima vez, en clave.', 'desconfiado', 'Da igual la clave. Estaba aquí dentro.'],
  ],
  [
    ['Hablamos otro día. Por otra línea.', 'desconfiado', 'Si es que existe otra línea que no oiga.'],
    ['Por otra línea. No digáis cuál.', 'asustado', 'Voy a dormir con la luz encendida.'],
  ],
  [
    ['Cuelgo, {x}. Pero dejo la grabadora puesta.', 'desconfiado', 'Te voy a encontrar. Seas lo que seas.'],
    ['Nosotros también. Y si vuelve a hablar, os llamamos.', 'asustado', 'Que no vuelva a hablar. Que no vuelva.'],
  ],
];
/** However the call was going, this is how they are left. */
const BYES: Record<WhisperKind, Array<[Said, Said]>> = {
  calma: [
    [
      ['Buenas noches, {x}. Y perdonad, si hemos dicho algo.', 'tranquilo', 'Siempre digo algo.'],
      ['Perdonado. Y nosotros también, que seguro que también.', 'contento', 'Qué bien se duerme después de una llamada así.'],
    ],
    [
      ['Cuidaos, {x}. Esta vez va en serio.', 'tranquilo', 'Nunca había terminado una llamada diciendo la verdad.'],
      ['Y vosotros. También en serio.', 'contento', 'No cuelgo hasta que cuelguen ellos.'],
    ],
  ],
  idea: [
    [
      ['Os cuelgo, {x}, que hay que ponerse con esto ahora mismo.', 'contento', 'Que nadie se vaya a casa. Hoy no se va nadie a casa.'],
      ['Nosotros ya hemos empezado. Ni os estábamos escuchando.', 'contento', 'Me he quedado sin pizarra. Escribo en la pared.'],
    ],
    [
      ['Mañana comparamos resultados.', 'orgulloso', 'Mañana los nuestros serán mejores.'],
      ['Mañana. Si es que dormimos.', 'contento', 'No vamos a dormir.'],
    ],
  ],
  valor: [
    [
      ['A trabajar, {x}.', 'orgulloso', 'Hacía años que no me temblaban las piernas de ganas.'],
      ['A trabajar. Y la próxima llamada, con los escudos puestos.', 'orgulloso', 'Que despierten a todo el mundo. A todo el mundo.'],
    ],
    [
      ['Nos vemos al otro lado de esto, {x}.', 'tranquilo', 'He dicho «nos vemos». Ojalá.'],
      ['Nos vemos. Apuntado queda.', 'tranquilo', 'Lo he apuntado de verdad. Con fecha.'],
    ],
  ],
  amigo: [
    [
      ['Buenas noches, {x}. Y buenas noches a quien escuche.', 'contento', 'Por si acaso. La educación no cuesta nada.'],
      ['Buenas noches a los dos.', 'contento', 'A los tres, si me cuento yo.'],
    ],
  ],
  nadie: [
    [
      ['Pues nada, {x}. A dormir, que aquí no hay nadie.', 'tranquilo', 'Nadie. Qué palabra tan cómoda.'],
      ['Nadie de nadie. Hasta otra.', 'tranquilo', 'Aun así, dejo la radio puesta. Por costumbre.'],
    ],
  ],
  duda: [
    [
      ['Ya os llamaremos nosotros.', 'desconfiado', 'No vamos a llamar.'],
      ['Claro. Cuando queráis.', 'desconfiado', 'No van a llamar. Mejor.'],
    ],
    [
      ['Bueno, {x}. Se hace tarde.', 'desconfiado', 'Son las once de la mañana.'],
      ['Sí. Aquí también es tardísimo.', 'desconfiado', 'Acabo de desayunar.'],
    ],
    [
      ['Lo consultaremos. Todo. Con calma.', 'desconfiado', 'Y con abogados.'],
      ['Consultad lo que queráis. Nosotros haremos lo mismo.', 'orgulloso', 'Que alguien cambie las contraseñas esta noche.'],
    ],
  ],
};

/** How likely it is that they notice. Those who already suspect keep their ears open. */
export function riskOf(s: SimulationSnapshot, call: Council): number {
  const two = [s.civilizations[call.a], s.civilizations[call.b]];
  const wary = two.some((c) => c.doctrine === 'cautelosa') ? 0.06 : 0;
  const known = s.guardian ? Math.max(...two.map((c) => s.guardian!.exposure[c.id])) * 0.45 : 0;
  const trust = Math.max(...two.map((c) => s.observer?.trust[c.id] ?? 0));
  // It gets old: each time it works a little worse
  const often = Math.min(0.2, (s.whispers?.filter((y) => s.year - y < 800).length ?? 0) * 0.06);
  return Math.min(0.75, Math.max(0.06, 0.12 + wary + known + often - Math.max(0, trust) * 0.1));
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const last: string[] = [];
function choose(list: Array<[Said, Said]>): [Said, Said] {
  const fresh = list.filter(([q]) => !last.includes(q[0]));
  const from = fresh.length > 0 ? fresh : list;
  const one = from[Math.floor(Math.random() * from.length)];
  last.push(one[0][0]);
  if (last.length > 12) last.shift();
  return one;
}

/** What they say when it reaches them, and what changes. `first` is whose turn it is to talk. */
export function whisper(w: GuardianWorld, call: Council, kind: WhisperKind, first: Civilization, luck = Math.random()): { lines: CouncilLine[]; noticed: boolean; result: string } {
  const s = w.state;
  const second = s.civilizations[first.id === call.a ? call.b : call.a];
  const noticed = luck < riskOf(s, call);
  const g = s.guardian?.phase === 'jugando' ? s.guardian : undefined;
  const observer = (s.observer ??= { trust: {}, decisions: 0 });
  (s.whispers ??= []).push(Math.floor(s.year));
  if (s.whispers.length > 60) s.whispers.shift();

  const trust = (by: number) => {
    for (const c of [first, second]) observer.trust[c.id] = clamp((observer.trust[c.id] ?? 0) + by, -1, 1);
  };
  const expose = (by: number) => {
    if (g) for (const c of [first, second]) g.exposure[c.id] = clamp(g.exposure[c.id] + by, 0, 1);
  };
  const strain = (by: number) => {
    for (const [x, y] of [[first, second], [second, first]]) {
      const k = x.knownContacts[y.id];
      if (!k) continue;
      k.hostility = clamp(k.hostility + by, 0.04, 1);
      k.affinity = clamp((k.affinity ?? 0) - by * 0.9, -1, 1);
      if (by > 0 && k.hostility > 0.6 && k.activePact && k.activePact !== 'ninguno') k.activePact = 'ninguno';
    }
    w.syncRelations(first, second);
  };

  let result: string;
  if (!noticed) s.whispersHeard = (s.whispersHeard ?? 0) + 1;
  if (noticed) {
    trust(-0.07);
    expose(0.07);
    result = g ? 'Te han oído. Ahora sospechan más de ti.' : 'Te han oído. Ahora se fían menos de ti.';
  } else {
    // In these calls what has changed is listed below, once and for all
    const listed = g !== undefined && call.about !== 'libre';
    switch (kind) {
      case 'calma':
        strain(-0.11);
        result = listed ? 'Creen que ha sido idea suya.' : 'Creen que ha sido idea suya: se llevan mejor.';
        break;
      case 'duda':
        strain(0.13);
        result = `Creen que ha sido idea suya: ${hostilityBetween(first, second) > 0.6 ? 'ya no se pueden ni ver' : 'se llevan peor'}.`;
        break;
      case 'idea':
        for (const c of [first, second]) shiftTechnology(c, 0.07);
        result = 'Creen que ha sido idea suya: las dos avanzan un poco.';
        break;
      case 'valor':
        if (g) for (const c of [first, second]) g.will[c.id] = clamp(g.will[c.id] + 0.07 * (1.15 - g.will[c.id]), 0.02, 1);
        result = 'Creen que ha sido idea suya.';
        break;
      case 'amigo':
        trust(0.14);
        expose(0.04);
        result = 'Ahora saben que estás ahí, y no les importa.';
        break;
      case 'nadie':
        expose(-0.08);
        result = 'Se lo han creído.';
        break;
    }
  }

  const fill = (text: string, me: Civilization, other: Civilization) => text.replaceAll('{x}', other.shortName).replaceAll('{y}', me.shortName);
  const talk = [...choose(noticed ? NOTICED[first.doctrine] : HEARD[kind]), ...choose(noticed ? SCARED_BYES : BYES[kind])];
  const lines = talk.map(([text, mood, thought], i): CouncilLine => {
    const [me, other] = i % 2 === 0 ? [first, second] : [second, first];
    return { civId: me.id, phase: i < 2 ? 'charla' : 'despedida', view: 'charlar', mood, message: fill(text, me, other), thought: fill(thought, me, other), source: 'matematico' };
  });
  return { lines, noticed, result };
}
