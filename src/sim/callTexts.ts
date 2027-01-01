import type { CallMood, Civilization, CouncilView } from '../types/simulation';

/*
 * What they say in a call when there is no model to say it: how each people greets, makes small talk,
 * does business and says goodbye, depending on how they get on. Every line comes with what is being
 * thought at that moment. {x} is the other one, {y} who is speaking and {z} the third.
 */

export type Warmth = 'bien' | 'normal' | 'mal';
export type Said = [text: string, mood: CallMood, thought: string];
type Style = Civilization['doctrine'];

export const GREETINGS: Record<Style, Record<Warmth, Said[]>> = {
  cientifica: {
    bien: [
      ['¡{x}! Qué alegría veros. Hemos puesto hasta música.', 'contento', 'Ojalá les guste la canción. Hemos ensayado.'],
      ['{x}, qué puntuales. Os habíamos guardado el mejor canal.', 'contento', 'El mejor canal es el único que funciona.'],
      ['Buenas noches, {x}. ¿O allí es de día? Lo hemos calculado, pero por educación preguntamos.', 'contento', 'Son las cuatro de la tarde. Lo sé perfectamente.'],
    ],
    normal: [
      ['Saludos, {x}. Os habla {y}. Se os ve y se os oye, que ya es un logro nuestro.', 'orgulloso', 'Diez años afinando esta antena, y ni un «qué bien se oye».'],
      ['{x}, buenas. Vamos a grabar la llamada con fines educativos.', 'orgulloso', 'Los alumnos se ríen mucho con ellos.'],
      ['Hola, {x}. Hemos mejorado la señal. De nada.', 'orgulloso', 'No lo van a agradecer. Nunca lo agradecen.'],
    ],
    mal: [
      ['{x}. Seremos breves, por el bien de los dos.', 'enfadado', 'No pienso darles ni un minuto más de la cuenta.'],
      ['{x}. Hemos hecho una lista de quejas. Está ordenada por colores.', 'enfadado', 'El rojo se nos acabó en la página dos.'],
      ['Ah, {x}. Pensábamos que esta vez no os atreveríais a contestar.', 'burlon', 'He perdido una apuesta: dije que no lo cogerían.'],
    ],
  },
  industrial: {
    bien: [
      ['¡{x}, viejos amigos! Esperad, que paramos las máquinas para oíros.', 'contento', 'Por ellos sí se paran. Por nadie más.'],
      ['¡{x}! Justo hablábamos de vosotros. Bien, hablábamos bien.', 'contento', 'Casi todo bien. Lo del barco, no.'],
      ['¡Hombre, {x}! Pasad, pasad. No toquéis nada, que quema.', 'contento', 'Qué ganas tenía de ver una cara amiga.'],
    ],
    normal: [
      ['{x}. Aquí {y}. Hablad alto, que esto es una fábrica.', 'tranquilo', 'A ver qué quieren ahora. Espero que sea corto.'],
      ['Os vemos, {x}. Esperad, que alguien baje esa grúa.', 'tranquilo', 'Que no se vea la grúa rota, por favor.'],
      ['Buenas. Tenemos un horno encendido, así que al grano.', 'tranquilo', 'Si esto dura más de diez minutos, se nos pasa el acero.'],
    ],
    mal: [
      ['Qué queréis.', 'enfadado', 'Solo llaman para fastidiar.'],
      ['Otra vez vosotros. Hoy no es buen día. Mañana tampoco.', 'enfadado', 'El mes que viene tampoco me viene bien.'],
      ['{x}. Decid lo que tengáis que decir y dejad libre la línea.', 'enfadado', 'Todavía me acuerdo de la última vez.'],
    ],
  },
  cautelosa: {
    bien: [
      ['{x}. Nos alegra que seáis vosotros. Lo hemos comprobado tres veces.', 'contento', 'Las tres veces han sido ellos. Menos mal.'],
      ['Buenas noches, {x}. Podéis hablar tranquilos: hemos barrido la sala de micrófonos.', 'contento', 'Los nuestros no cuentan.'],
      ['Os vemos bien, {x}. Mejor de lo que creéis.', 'tranquilo', 'Han cambiado las cortinas desde el martes.'],
    ],
    normal: [
      ['Os escuchamos, {x}.', 'tranquilo', 'Siempre los escuchamos. Hoy, además, lo saben.'],
      ['Sabíamos que ibais a llamar, {x}. Lo sabíamos ayer.', 'tranquilo', 'Lo supimos hace un minuto. Pero así suena mejor.'],
      ['{x}. Esta llamada no se está grabando. Casi seguro.', 'desconfiado', 'Se está grabando. Por los dos lados, me temo.'],
    ],
    mal: [
      ['Sabemos quiénes sois. Hablad despacio y con las manos donde las veamos.', 'desconfiado', 'Hay alguien más en esa sala. Lo noto.'],
      ['Mostrad las manos, {x}. Y el armario del fondo también.', 'desconfiado', 'Ese armario se ha movido.'],
      ['{x}. Habéis tardado más de lo previsto en llamar. Lo hemos apuntado.', 'desconfiado', 'Algo estaban preparando mientras tanto.'],
    ],
  },
};

/** The very first words between two peoples who had never talked to anybody else. */
export const FIRST_WORDS: Record<Style, Said[]> = {
  cientifica: [
    ['¿Hola? Os habla {y}. Llevamos mil años ensayando esta frase y se nos ha olvidado.', 'asustado', 'Había un discurso. Había un discurso precioso.'],
    ['Si entendéis esto, levantad una mano. O lo que tengáis.', 'asustado', 'Que tengan manos. O que no. Ya me da igual.'],
  ],
  industrial: [
    ['¿Quién anda ahí? Aquí {y}. Y no estamos solos, por lo que se ve.', 'desconfiado', 'Mi abuelo tenía razón. Le debo una disculpa.'],
    ['¡Parad las máquinas! ¡Todas! Que se callen, que nos están hablando.', 'asustado', 'Nunca habíamos parado las máquinas. Qué silencio.'],
  ],
  cautelosa: [
    ['Os vemos. Ya es tarde para hacer como que no.', 'asustado', 'Diez mil años escondidos, y se acabó en un segundo.'],
    ['Hay alguien. Repito: hay alguien. Perdón, creía que esto estaba apagado.', 'asustado', 'Lo he dicho en voz alta. Delante de ellos.'],
  ],
};

/** And how they part, when it has gone well. */
export const FIRST_BYES: Record<Style, Said[]> = {
  cientifica: [
    ['Mañana a la misma hora. Y pasado mañana. Y todos los días.', 'contento', 'No pienso dormir hasta mañana.'],
  ],
  industrial: [
    ['Pues ya sabéis dónde vivimos. La puerta está abierta.', 'contento', 'Hay que pintar la fachada. Hoy mismo.'],
  ],
  cautelosa: [
    ['Seguiremos aquí. Ahora ya podéis mirar hacia este lado.', 'contento', 'Que no cuelguen todavía. Un poco más.'],
  ],
};

/** The night before it arrives. */
export const EVE_WORDS: Record<Style, Said[]> = {
  cientifica: [['Somos nosotros. No podíamos dormir.', 'triste', 'He mirado por el telescopio. No tenía que haber mirado.'], ['{x}. Se os oye muy bien esta noche. Demasiado bien.', 'asustado', 'Ya no queda nadie más en el aire. Solo ellos.']],
  industrial: [['{x}. Hemos parado las máquinas. Ya está todo hecho.', 'tranquilo', 'O eso le he dicho a la gente.'], ['Aquí {y}. Seguimos en pie. ¿Y vosotros?', 'tranquilo', 'Que contesten. Que contesten.']],
  cautelosa: [['Esta vez no hace falta hablar bajito, {x}.', 'triste', 'Todas las luces encendidas. Da igual ya.'], ['Estamos aquí, {x}. Todos. A la vista.', 'asustado', 'Es la primera vez que no me escondo.']],
};
export const EVE_BYES: Record<Style, Said[]> = {
  cientifica: [['Hasta mañana, {x}.', 'triste', 'Qué palabra tan grande, mañana.'], ['Dejad la línea abierta, {x}. No hace falta decir nada.', 'triste', 'Solo quiero oír que respiran.']],
  industrial: [['Hasta mañana. Y no lleguéis tarde.', 'tranquilo', 'Por favor, que lleguen.'], ['Dormid algo. Mañana hay faena.', 'tranquilo', 'No va a dormir nadie.']],
  cautelosa: [['Hasta mañana, {x}. Os vemos. Os vemos bien.', 'tranquilo', 'Y por una vez me alegro de que me vean.'], ['Apagamos la radio, pero no la luz.', 'triste', 'Si mañana está encendida, es que seguimos aquí.']],
};

/** A question and its answer, so small talk is a conversation too. */
export const SMALL_TALK: Record<Warmth, Array<[Said, Said]>> = {
  bien: [
    [
      ['¿Habéis adelgazado? Se os ve estupendos.', 'contento', 'Es la cámara nueva, pero les hará ilusión.'],
      ['Es la gravedad nueva. La hemos bajado un poquito.', 'orgulloso', 'Nadie lo había notado hasta hoy. Qué majos.'],
    ],
    [
      ['Vuestra canción lleva tres años sonando en todas nuestras radios.', 'contento', 'Me la sé entera. Con coreografía.'],
      ['¿Cuál? ¿La triste o la de las trompetas?', 'contento', 'Que sea la de las trompetas. La compuse yo.'],
    ],
    [
      ['Hemos puesto vuestro nombre a una calle. Corta, pero céntrica.', 'orgulloso', 'Da a un vertedero. Ya lo arreglaremos.'],
      ['Nosotros, a un cráter. Es un cráter precioso.', 'contento', 'Tengo que encontrar un cráter antes de que vengan.'],
    ],
    [
      ['¿Cómo fue la fiesta del milenio? Desde aquí se veían las luces.', 'contento', 'Nos moríamos de envidia, pero eso no se dice.'],
      ['Larguísima. Todavía hay gente que no ha vuelto a casa.', 'contento', 'Mi ministro de Hacienda, por ejemplo.'],
    ],
    [
      ['Probamos la receta que nos mandasteis. El cocinero quiere conoceros.', 'contento', 'Mejor no les cuento lo del techo.'],
      ['¿Le pusisteis sal? No le pongáis sal. Explota.', 'burlon', 'Por la cara que tienen, le pusieron sal.'],
    ],
    [
      ['¿Qué tal los niños?', 'contento', 'Siempre hay que preguntar por los niños.'],
      ['Once mil millones, y todos quieren ser astronautas.', 'orgulloso', 'A este paso nos faltan naves.'],
    ],
    [
      ['Os echábamos de menos. El universo está muy callado últimamente.', 'triste', 'No sabía lo solos que estábamos hasta que los he oído.'],
      ['Nosotros también. Pero no se lo digáis a nadie.', 'contento', 'Qué bonito que lo digan ellos primero.'],
    ],
  ],
  normal: [
    [
      ['¿Ese cuadro de atrás somos nosotros?', 'tranquilo', 'Nos han pintado con cuernos.'],
      ['Es un paisaje. Lo habéis mirado del revés.', 'burlon', 'Hay que quitar ese cuadro antes de la próxima.'],
    ],
    [
      ['Feliz aniversario. ¿O era el mes pasado?', 'tranquilo', 'Alguien me ha apuntado mal la fecha.'],
      ['Fue hace cuarenta años. Pero se agradece.', 'tranquilo', 'Son los únicos que se han acordado.'],
    ],
    [
      ['¿Sois los mismos de la última vez?', 'desconfiado', 'Juraría que aquel tenía otra voz.'],
      ['Los mismos. Un poco más viejos, como todo.', 'triste', 'El de la última vez se jubiló. Lo echo de menos.'],
    ],
    [
      ['¿Qué tiempo hace por ahí?', 'tranquilo', 'No se me ocurre otra cosa. Qué nervios.'],
      ['Ácido, pero ya escampa.', 'tranquilo', 'Hablar del tiempo. Con lo que cuesta cada minuto de llamada.'],
    ],
    [
      ['Habéis cambiado la decoración.', 'tranquilo', 'Antes se veía una ventana ahí detrás.'],
      ['Es el mismo despacho. Lo que ha cambiado es la luz: se nos apagó un sol.', 'triste', 'Era mi sol favorito.'],
    ],
    [
      ['¿Se os oye con eco o es cosa nuestra?', 'tranquilo', 'Como sea la antena nueva, ruedan cabezas.'],
      ['Es el espacio. Está muy vacío.', 'triste', 'Cada año, un poco más.'],
    ],
    [
      ['Nuestro embajador os manda recuerdos.', 'tranquilo', 'Y una lista de quejas, pero eso luego.'],
      ['¿Cuál? ¿El que se comió las plantas del vestíbulo?', 'burlon', 'Eran las plantas de mi madre.'],
    ],
    [
      ['Hemos visto vuestra última película. El malo se nos parecía mucho.', 'desconfiado', 'Hasta hablaba como yo.'],
      ['Pura casualidad. También la del año pasado.', 'burlon', 'El guionista va a pedir aumento de sueldo.'],
    ],
  ],
  mal: [
    [
      ['Hemos tenido que buscar vuestro nombre en la lista de morosos.', 'burlon', 'Estaba el primero. Con mayúsculas.'],
      ['Qué curioso. A vosotros os tenemos en la de chistes.', 'burlon', 'Página uno. Con dibujo.'],
    ],
    [
      ['Os oímos mal. Será la mentira, que hace ruido.', 'enfadado', 'Eso me lo ha escrito mi hijo. Es bueno.'],
      ['Será vuestra antena. La vimos hecha pedazos ayer.', 'desconfiado', 'No tenía que haber dicho que la vimos.'],
    ],
    [
      ['¿Quién ha descolgado? Queremos hablar con alguien que mande.', 'enfadado', 'Seguro que han puesto a un becario.'],
      ['Manda quien tenéis delante. Bajad el tono.', 'enfadado', 'Llevo dos días en el cargo. Que no se note.'],
    ],
    [
      ['Vemos que seguís vivos.', 'burlon', 'Con lo bien que estaríamos sin ellos.'],
      ['Y vosotros, que seguís preguntando por nosotros. Qué atentos.', 'burlon', 'Tocado. Se le ha torcido la sonrisa.'],
    ],
    [
      ['¿Qué es ese ruido de fondo? ¿Estáis moviendo tropas?', 'desconfiado', 'Eso son motores. De los grandes.'],
      ['Es la cafetera.', 'burlon', 'Que alguien apague los motores, por favor.'],
    ],
    [
      ['Una de vuestras naves ha vuelto a perderse en nuestra frontera.', 'enfadado', 'Tercera vez este siglo. No se pierden: miran.'],
      ['Se perderá menos cuando la frontera esté donde tiene que estar.', 'enfadado', 'Nos la quitaron en un mapa, y en un mapa volverá.'],
    ],
    [
      ['La última vez nos dejasteis con la palabra en la boca.', 'enfadado', 'Llevo años ensayando esta frase.'],
      ['Era una palabra muy fea.', 'orgulloso', 'Y se la tenían bien merecida.'],
    ],
  ],
};

/** A piece of business from beginning to end: who calls, who answers, and so twice. */
export interface Script {
  /** What it takes: how they get on, from friends at 0 to enemies at 1. */
  from: number;
  to: number;
  /** Only when whoever calls is in this situation. */
  when?: 'vispera' | 'primera vez' | 'ataque' | 'mentira' | 'tregua' | 'el otro en guerra' | 'el otro sin minerales' | 'sin minerales' | 'con minerales' | 'sin energia' | 'guerra' | 'fuerte' | 'hay otra' | 'aliados' | 'no aliados';
  lines: Array<[...Said, CouncilView]>;
}

export const SCRIPTS: Script[] = [
  {
    from: 0, to: 0.36, when: 'no aliados',
    lines: [
      ['Os lo decimos sin rodeos: queremos una alianza. De las de verdad, con papeles.', 'orgulloso', 'He practicado esto delante del espejo.', 'aliarse'],
      ['¿Con papeles? ¿Qué ganamos nosotros, aparte de los papeles?', 'desconfiado', 'Me encanta la idea, pero que se lo trabajen un poco.', 'charlar'],
      ['Que nadie os ataque sin vérselas con nosotros. Y los jueves, cena.', 'contento', 'Lo de la cena lo he improvisado. Ha quedado bien.', 'aliarse'],
      ['Por los jueves, aceptamos. Traed el postre.', 'contento', 'Habría firmado sin la cena.', 'aliarse'],
    ],
  },
  {
    from: 0, to: 0.36, when: 'hay otra',
    lines: [
      ['¿Habéis visto cómo crece {z}? A nosotros nos quita el sueño.', 'asustado', 'Anoche conté sus naves. Me quedé sin dedos.', 'charlar'],
      ['Los vemos. Pensábamos que solo nos preocupaba a nosotros.', 'asustado', 'Menos mal. Creía que me estaba volviendo loco.', 'charlar'],
      ['Entonces hagámoslo juntos. Una alianza, y que cuenten dos flotas en vez de una.', 'tranquilo', 'Si dicen que no, no sé qué haremos.', 'aliarse'],
      ['Hecho. Mañana movemos las naves para que se vean bien.', 'orgulloso', 'Por primera vez en años, hoy dormiré.', 'aliarse'],
    ],
  },
  {
    from: 0, to: 0.6, when: 'sin minerales',
    lines: [
      ['Necesitamos minerales. Ya está, ya lo hemos dicho.', 'triste', 'Las minas están vacías y se me nota en la cara.', 'comerciar'],
      ['Algo nos sobra. ¿Qué nos dais a cambio?', 'tranquilo', 'Nunca los había visto pedir nada. Tiene que ser grave.', 'comerciar'],
      ['Energía, toda la que podáis cargar. Nos sale por las orejas.', 'contento', 'Han dicho que sí. Casi lloro.', 'comerciar'],
      ['Trato. El primer carguero sale esta noche.', 'contento', 'Un vecino que te debe un favor vale más que una mina.', 'comerciar'],
    ],
  },
  {
    from: 0, to: 0.6, when: 'con minerales',
    lines: [
      ['Tenemos hierro de sobra y vosotros, energía. Parece un chiste que no nos hayamos puesto de acuerdo.', 'tranquilo', 'El chiste es lo que nos costó a nosotros darnos cuenta.', 'comerciar'],
      ['Un chiste malo. ¿Cuánto hierro?', 'desconfiado', 'Demasiado fácil. ¿Dónde está la trampa?', 'comerciar'],
      ['Un carguero al mes. Y si os portáis bien, dos.', 'burlon', 'Serían tres, pero siempre hay que empezar bajo.', 'comerciar'],
      ['Que sean dos y nos portamos como queramos.', 'burlon', 'Con dos nos arreglamos hasta el siglo que viene.', 'comerciar'],
    ],
  },
  {
    from: 0, to: 0.45,
    lines: [
      ['Hemos encontrado algo raro en el cielo y no lo entendemos. Y no solemos decir eso.', 'asustado', 'Me ha costado más esta frase que el telescopio.', 'compartir'],
      ['Mandadnos los datos. Nosotros tenemos la otra mitad de ese misterio.', 'orgulloso', 'Así que era eso lo que nos faltaba. Increíble.', 'compartir'],
      ['¿La otra mitad? ¿Y no pensabais decir nada?', 'enfadado', 'Veinte años buscando, y estaba en su cajón.', 'charlar'],
      ['Os lo estamos diciendo. Abrimos los archivos si los abrís vosotros.', 'tranquilo', 'Tienen razón en enfadarse. Yo lo estaría.', 'compartir'],
    ],
  },
  {
    from: 0, to: 0.4,
    lines: [
      ['Nuestros estudiantes quieren ir a vuestras escuelas. Dicen que las vuestras tienen mejores ventanas.', 'contento', 'Y mejores profesores, pero eso me lo callo.', 'compartir'],
      ['Que vengan. Pero los nuestros querrán ver vuestros laboratorios.', 'tranquilo', 'Llevamos un siglo soñando con ver esos laboratorios.', 'compartir'],
      ['¿Todos los laboratorios?', 'desconfiado', 'El del sótano, no. El del sótano, jamás.', 'charlar'],
      ['Todos menos el que estáis pensando ahora mismo.', 'burlon', 'Sabemos lo del sótano. Lo sabe todo el mundo.', 'compartir'],
    ],
  },
  {
    from: 0.34, to: 0.7,
    lines: [
      ['Mirad, nos llevamos regular. Pero nadie quiere contar muertos.', 'triste', 'Ayer firmé otra carta de pésame. No quiero firmar más.', 'calmar'],
      ['¿Nos estáis pidiendo una tregua o nos estáis distrayendo?', 'desconfiado', 'Suena sincero. Eso es lo que más me preocupa.', 'charlar'],
      ['Una tregua. Sin trucos. Retiramos las patrullas si las retiráis vosotros.', 'tranquilo', 'Si me sale mal, no llego a final de año en el cargo.', 'calmar'],
      ['A la vez, y mirándonos. Pero sí. Ya está bien.', 'tranquilo', 'Mi gente lleva años esperando que alguien diga esto.', 'calmar'],
    ],
  },
  {
    from: 0.3, to: 0.6,
    lines: [
      ['Queremos que la frontera vuelva a tener una cafetería. Antes la tenía.', 'triste', 'Mis padres se conocieron en esa cafetería.', 'calmar'],
      ['La cerrasteis vosotros.', 'enfadado', 'Todavía me deben un café.', 'charlar'],
      ['La cerramos los dos. Y los dos podemos abrirla.', 'tranquilo', 'No era el momento de tener razón.', 'calmar'],
      ['De acuerdo. Pero el café lo ponemos nosotros, que el vuestro es pólvora.', 'burlon', 'Hacía mucho que no me apetecía tanto un café.', 'calmar'],
    ],
  },
  {
    from: 0.4, to: 0.78,
    lines: [
      ['Hemos visto vuestro desfile militar. ¿Las naves eran de verdad o de cartón?', 'burlon', 'Una perdió un ala delante de todo el mundo.', 'burlarse'],
      ['Acercaos a tocarlas, si queréis salir de dudas.', 'enfadado', 'Le dije al general que no sacara la del ala suelta.', 'burlarse'],
      ['No hace falta. Desde aquí se veía la cinta adhesiva.', 'burlon', 'Esto lo ponemos en las noticias.', 'burlarse'],
      ['Reíos mucho. La risa se oye muy bien en el vacío.', 'enfadado', 'Mañana quiero naves nuevas. Y otro general.', 'burlarse'],
    ],
  },
  {
    from: 0.4, to: 0.72,
    lines: [
      ['Os llamamos para felicitaros por vuestro nuevo cohete. Bonito dibujo.', 'burlon', 'Es nuestro cohete. Hasta han copiado la mancha de pintura.', 'burlarse'],
      ['¿Dibujo? Ese cohete vuela.', 'orgulloso', 'Como pregunten de dónde salieron los planos, cuelgo.', 'charlar'],
      ['Claro que vuela. Lo sabemos muy bien: lo inventamos nosotros.', 'enfadado', 'Que alguien busque al espía antes de la cena.', 'burlarse'],
      ['Pues el vuestro hacía más ruido.', 'burlon', 'Encima lo hemos mejorado. Qué a gusto me he quedado.', 'burlarse'],
    ],
  },
  {
    from: 0.56, to: 1,
    lines: [
      ['Habéis pasado la línea. Otra vez.', 'enfadado', 'Si vuelvo a callarme, mañana estarán en el jardín.', 'amenazar'],
      ['¿Qué línea? Aquí solo hay vacío. Como en vuestras amenazas.', 'burlon', 'Hemos pasado la línea. Tres kilómetros, nada más.', 'burlarse'],
      ['Muy bien. Pues ahora en ese vacío va a haber una flota.', 'enfadado', 'Ya la tengo despegando. No voy de farol.', 'amenazar'],
      ['Que no se pierda por el camino. La nuestra ya está allí.', 'enfadado', 'No lo está. Que salga todo lo que vuele, y ya.', 'romper'],
    ],
  },
  {
    from: 0.6, to: 1,
    lines: [
      ['Os devolvemos el tratado. Está en la bandeja de salida, en trocitos.', 'enfadado', 'Lo he roto yo mismo. Era un papel muy bueno.', 'romper'],
      ['Nos ahorráis el trabajo. El nuestro lo usamos para calzar una mesa.', 'burlon', 'No se esperaban que nos diera igual. Y no nos da igual.', 'romper'],
      ['Entonces no hay nada más que decir.', 'enfadado', 'Podría haber sido distinto. Ya no.', 'romper'],
      ['Por una vez, estamos de acuerdo.', 'triste', 'Qué lástima de mesa. Qué lástima de todo.', 'romper'],
    ],
  },
  {
    from: 0.38, to: 0.68,
    lines: [
      ['Queríamos proponeros una gran amistad. Enorme. Sin letra pequeña.', 'contento', 'Mientras firman, acabamos la base. Dos semanas.', 'enganar'],
      ['¿Sin letra pequeña? ¿Vosotros?', 'desconfiado', 'Aquí huele a letra pequeña.', 'charlar'],
      ['Palabra de honor. Podéis preguntar a quien queráis.', 'orgulloso', 'Que no pregunten a nadie, por lo que más quieran.', 'enganar'],
      ['Está bien. Os creemos. Por ahora.', 'desconfiado', 'Que no les quiten ojo ni de día ni de noche.', 'aliarse'],
    ],
  },
  {
    from: 0.76, to: 1, when: 'fuerte',
    lines: [
      ['Os llamamos para que no digáis que no avisamos.', 'enfadado', 'La orden ya está firmada. Solo falta decirlo.', 'amenazar'],
      ['¿Avisar de qué? ¿Otra rabieta?', 'burlon', 'Esa cara no es de rabieta. Que suban los escudos.', 'burlarse'],
      ['De esto. Mirad al cielo.', 'enfadado', 'Que Dios nos perdone, si queda alguno.', 'atacar'],
      ['Os vais a arrepentir mientras quede uno de nosotros.', 'asustado', 'Los refugios. Todo el mundo a los refugios.', 'amenazar'],
    ],
  },
  {
    from: 0, to: 0.4, when: 'vispera',
    lines: [
      ['Ya se ve desde el balcón. ¿Habéis mirado?', 'asustado', 'He corrido las cortinas. Los niños no paraban de preguntar.', 'calmar'],
      ['Toda la noche. Aquí no se ha acostado nadie.', 'asustado', 'Las calles están llenas de gente abrazada.', 'calmar'],
      ['Si mañana dejáis de contestar, iremos a buscaros igual.', 'triste', 'Lo digo en serio. Aunque solo quede una nave.', 'aliarse'],
      ['Y nosotros a vosotros. Quedamos en la puerta, como siempre.', 'tranquilo', 'No sé qué habría hecho estos siglos sin ellos.', 'aliarse'],
    ],
  },
  {
    from: 0, to: 0.4, when: 'vispera',
    lines: [
      ['¿Os acordáis de la primera vez que hablamos?', 'contento', 'Estábamos muertos de miedo. Qué tontos.', 'calmar'],
      ['No sabíamos ni saludar. Nos pasamos una hora diciendo «hola».', 'contento', 'Guardo la grabación. La he puesto esta noche.', 'calmar'],
      ['Pues si mañana sale mal, que sepáis que mereció la pena.', 'triste', 'No llores. Presidentes que lloran, no, por favor.', 'calmar'],
      ['Y si sale bien, no os vamos a dejar olvidar que habéis dicho eso.', 'burlon', 'Ya estoy llorando. Da igual.', 'calmar'],
    ],
  },
  {
    from: 0.3, to: 0.66, when: 'vispera',
    lines: [
      ['¿Tenéis miedo? Aquí decimos que no.', 'asustado', 'Lo decimos muy alto y muchas veces.', 'calmar'],
      ['Aquí también decimos que no. Se oye desde la calle.', 'asustado', 'Menos mal que no soy el único.', 'calmar'],
      ['Cuando acabe esto, tendríamos que conocernos mejor.', 'triste', 'Siglos de vecinos, y no sé ni qué desayunan.', 'calmar'],
      ['Cuando acabe. Me gusta cómo suena eso.', 'tranquilo', 'Cuando acabe. Cuando acabe. Cuando acabe.', 'calmar'],
    ],
  },
  {
    from: 0.55, to: 1, when: 'vispera',
    lines: [
      ['No llamamos para hacer las paces. Llamamos porque mañana igual no queda a quién odiar.', 'triste', 'Qué vacío sería el cielo sin ellos. Maldita sea.', 'calmar'],
      ['Se os echaría de menos. A vuestra manera insoportable.', 'burlon', 'Lo he dicho. Ya no puedo retirarlo.', 'calmar'],
      ['Mañana, si caéis, ocuparemos vuestro hueco en la fila.', 'orgulloso', 'Nadie los toca. Solo nosotros.', 'calmar'],
      ['Y nosotros el vuestro. Pero pasado mañana volvemos a discutir.', 'tranquilo', 'Ojalá haya un pasado mañana para discutir.', 'calmar'],
    ],
  },
  {
    from: 0, to: 1, when: 'primera vez',
    lines: [
      ['¿Vosotros también mirabais el cielo por las noches, por si acaso?', 'triste', 'Que digan que sí. Por favor, que digan que sí.', 'calmar'],
      ['Todas las noches. Ya casi lo habíamos dejado por imposible.', 'triste', 'Anoche íbamos a apagar el telescopio. Anoche.', 'calmar'],
      ['¿Y qué se hace ahora? Nadie nos ha explicado esta parte.', 'contento', 'Mi equipo se está abrazando fuera de cámara.', 'calmar'],
      ['Empezad por contarnos algo vuestro. Lo que sea. Tenemos todo el tiempo.', 'contento', 'Voy a recordar este día hasta que me muera.', 'compartir'],
    ],
  },
  {
    from: 0, to: 1, when: 'primera vez',
    lines: [
      ['Tenemos una pregunta muy importante. ¿Sois peligrosos?', 'asustado', 'Ellos dirán que no. Yo también diría que no.', 'charlar'],
      ['Depende. ¿Y vosotros?', 'desconfiado', 'Qué pregunta tan buena. Ojalá la hubiera hecho yo.', 'charlar'],
      ['Entre nosotros, bastante. Pero con visitas intentamos portarnos bien.', 'tranquilo', 'He sido demasiado sincero. O lo justo.', 'calmar'],
      ['Aquí igual. Entonces, de momento, nos quedamos cada uno en su casa. Y hablamos.', 'tranquilo', 'No han disparado. Es el mejor día de mi vida.', 'calmar'],
    ],
  },
  {
    from: 0, to: 1, when: 'primera vez',
    lines: [
      ['Os mandamos un dibujo de nosotros, para que no os asustéis.', 'contento', 'Lo ha hecho un niño de seis años. Salimos favorecidos.', 'compartir'],
      ['Lo hemos recibido. ¿Cuál es la cabeza?', 'asustado', 'Que no sea lo que creo que es.', 'charlar'],
      ['La de arriba. Bueno, la de la izquierda. Mandad el vuestro.', 'burlon', 'Ya se han reído. Con la risa empieza todo.', 'compartir'],
      ['Ahí va. Si da miedo, le hemos puesto un lazo.', 'contento', 'Mil años de soledad, y lo primero que mandamos es un lazo.', 'compartir'],
    ],
  },
  {
    from: 0.3, to: 1, when: 'primera vez',
    lines: [
      ['Antes de nada: estas estrellas son nuestras. Todas las que veis desde ahí.', 'orgulloso', 'No lo son. Pero había que decirlo antes que ellos.', 'amenazar'],
      ['Qué casualidad. Nosotros íbamos a decir exactamente lo mismo.', 'enfadado', 'Llevan un minuto en mi vida y ya me caen mal.', 'amenazar'],
      ['Pues empezamos bien. ¿Siempre sois así de simpáticos?', 'burlon', 'Mil años esperando vecinos, y nos tocan estos.', 'burlarse'],
      ['Solo con los desconocidos. Con los conocidos somos peores.', 'burlon', 'Mañana, doble vigilancia en la frontera.', 'burlarse'],
    ],
  },
  {
    from: 0, to: 1, when: 'ataque',
    lines: [
      ['{M}. Había gente viviendo allí. Queremos oíros decir algo.', 'triste', 'Tengo la lista de nombres en la mano. Es muy larga.', 'calmar'],
      ['No hay nada que podamos decir. Lo sentimos.', 'triste', 'Yo di la orden. Sueño con esa luz cada noche.', 'calmar'],
      ['Entonces jurad que no volverá a pasar. Aquí, delante de todos.', 'enfadado', 'Si dudan un solo segundo, cuelgo.', 'calmar'],
      ['Lo juramos. Y pagaremos la reconstrucción, piedra a piedra.', 'tranquilo', 'No lo arregla. Pero por algún sitio hay que empezar.', 'calmar'],
    ],
  },
  {
    from: 0.45, to: 1, when: 'ataque',
    lines: [
      ['{M}. ¿Habéis dormido bien desde entonces?', 'enfadado', 'Yo no. Yo todavía oigo la radio de aquel día.', 'amenazar'],
      ['Era la guerra. Vosotros habríais hecho lo mismo.', 'enfadado', 'No lo habrían hecho. Lo sé perfectamente.', 'charlar'],
      ['No. Y esa es la diferencia que os vamos a cobrar.', 'enfadado', 'He prometido justicia. O algo que se le parezca.', 'amenazar'],
      ['Aquí os esperamos. Traed a muchos.', 'asustado', 'Que no traigan a muchos. Que no traigan a nadie.', 'romper'],
    ],
  },
  {
    from: 0.2, to: 1, when: 'mentira',
    lines: [
      ['Hemos encontrado los papeles de aquel acuerdo. Nos mentisteis.', 'enfadado', 'Lo peor es que brindé con ellos.', 'amenazar'],
      ['Mentir es una palabra muy fea. Digamos que fuimos optimistas.', 'burlon', 'Han tardado décadas en darse cuenta. Décadas.', 'burlarse'],
      ['Pues nosotros vamos a ser muy pesimistas a partir de ahora.', 'enfadado', 'Ni un tornillo más. Ni una postal.', 'romper'],
      ['Lástima. Erais nuestros tontos favoritos.', 'burlon', 'Me he pasado. Eso nos va a costar caro.', 'burlarse'],
    ],
  },
  {
    from: 0, to: 0.62, when: 'mentira',
    lines: [
      ['Sabemos lo del acuerdo falso. Todo. Explicadlo, si podéis.', 'triste', 'Quiero que tengan una buena excusa. De verdad lo quiero.', 'calmar'],
      ['No tenemos excusa. Teníamos miedo de que dijerais que no.', 'triste', 'Por fin. Llevaba años con esto aquí dentro.', 'calmar'],
      ['Habríamos dicho que sí. Eso es lo más tonto de todo.', 'triste', 'Se me han pasado las ganas de gritar.', 'charlar'],
      ['Entonces empecemos otra vez. Esta, con los papeles de verdad.', 'tranquilo', 'No merecemos esta suerte.', 'calmar'],
    ],
  },
  {
    from: 0, to: 0.7, when: 'tregua',
    lines: [
      ['Desde la tregua, en la frontera crecen flores. Nadie sabe quién las plantó.', 'tranquilo', 'Sí lo sé. Fue un sargento de los nuestros.', 'calmar'],
      ['Serán las nuestras. Mandamos las semillas dentro de los obuses vacíos.', 'contento', 'Mi gobierno se opuso. Lo hice igualmente.', 'calmar'],
      ['Los soldados preguntan si pueden ir a verlas. Sin armas.', 'tranquilo', 'El general lloró al pedirme permiso.', 'calmar'],
      ['Que vayan los dos ejércitos. Y que alguien lleve una merienda.', 'contento', 'Mi padre murió en esa frontera. Ojalá viera esto.', 'calmar'],
    ],
  },
  {
    from: 0, to: 0.55, when: 'el otro en guerra',
    lines: [
      ['Nos han llegado las noticias de vuestra guerra. ¿Cómo estáis?', 'triste', 'Se les oye cansados. Muy cansados.', 'calmar'],
      ['Regular. Hoy he tenido que mandar callar a dos hermanos míos. Con soldados.', 'triste', 'No sé por qué les cuento esto. Me hacía falta.', 'charlar'],
      ['Podemos mandar médicos. Sin banderas, sin preguntas.', 'tranquilo', 'Y mantas. Que pongan también mantas.', 'compartir'],
      ['Mandadlos. Y gracias por no preguntar quién tiene razón.', 'triste', 'Ya ni yo lo sé.', 'calmar'],
    ],
  },
  {
    from: 0.55, to: 1, when: 'el otro en guerra',
    lines: [
      ['Nos cuentan que os estáis pegando entre vosotros. Seguid, seguid.', 'burlon', 'Así nos ahorran el trabajo.', 'burlarse'],
      ['Una broma más y dejamos de pegarnos para ir a por vosotros.', 'enfadado', 'Sería lo único que nos pondría de acuerdo.', 'amenazar'],
      ['Uy, qué miedo. ¿Y con cuál de los dos ejércitos?', 'burlon', 'Los dos siguen siendo más grandes que el nuestro.', 'burlarse'],
      ['Con los dos. Fijaos si nos caéis mal.', 'enfadado', 'Acabo de tener la mejor idea para acabar esta guerra.', 'romper'],
    ],
  },
  {
    from: 0, to: 0.55, when: 'el otro sin minerales',
    lines: [
      ['Hemos visto que vuestras minas están paradas. No queríamos preguntar.', 'tranquilo', 'Llevaba semanas pensando cómo decirlo sin ofender.', 'charlar'],
      ['No queríamos contarlo. Estamos fundiendo estatuas.', 'triste', 'Hoy le ha tocado a la de mi abuelo.', 'comerciar'],
      ['Dejad las estatuas en paz. Os mandamos hierro y ya echaremos cuentas.', 'contento', 'Me van a reñir en el consejo. Que me riñan.', 'comerciar'],
      ['Os lo devolveremos. Con intereses y con una estatua vuestra.', 'contento', 'De cuerpo entero. Y a caballo, si saben lo que es.', 'comerciar'],
    ],
  },
  {
    from: 0.5, to: 1, when: 'el otro sin minerales',
    lines: [
      ['Dicen que se os ha acabado el hierro. Qué pena tan pequeñita.', 'burlon', 'He esperado esta llamada toda mi carrera.', 'burlarse'],
      ['Nos queda para un cañón. Y sabemos hacia dónde apunta.', 'enfadado', 'No nos queda ni para el cañón.', 'amenazar'],
      ['Un cañón sin balas es una tubería. Os vendemos balas, si queréis.', 'burlon', 'Al triple. Y usadas.', 'burlarse'],
      ['Guardaos las balas y el chiste. Esto lo recordaremos.', 'enfadado', 'El día que tengamos hierro, esta llamada va la primera.', 'romper'],
    ],
  },
  {
    from: 0, to: 0.62, when: 'guerra',
    lines: [
      ['Habréis visto las noticias. Aquí nos estamos pegando entre nosotros.', 'triste', 'Nunca creí que tendría que contar esto a otro planeta.', 'calmar'],
      ['Las hemos visto. ¿Necesitáis algo o solo que alguien escuche?', 'tranquilo', 'Podría pasarnos a nosotros. Nos pasó, de hecho.', 'charlar'],
      ['Que nadie aproveche para cruzar la frontera. Con eso nos basta.', 'asustado', 'No me queda ni un soldado en la frontera. Ni uno.', 'calmar'],
      ['Nadie la cruzará. Arreglad vuestra casa con calma.', 'tranquilo', 'El general me ha mirado mal. Que mire como quiera.', 'calmar'],
    ],
  },
  {
    from: 0, to: 0.6, when: 'sin energia',
    lines: [
      ['Si se corta la imagen, no es mala educación. Es que nos estamos quedando sin luz.', 'triste', 'He apagado los ascensores para poder llamar.', 'comerciar'],
      ['¿Tan mal estáis? Nosotros podríamos mandaros algo.', 'tranquilo', 'Se les ve la cara a la luz de una vela. Qué horror.', 'comerciar'],
      ['Baterías. Las que sean. Os pagamos con lo que salga de las minas.', 'asustado', 'Esta noche hay hospitales a oscuras.', 'comerciar'],
      ['Van de camino. Lo de pagar ya lo hablaremos con la luz encendida.', 'contento', 'Un día nos tocará a nosotros, y se acordarán.', 'comerciar'],
    ],
  },
  {
    from: 0, to: 0.4, when: 'aliados',
    lines: [
      ['Se cumple un siglo más de nuestra alianza y nadie ha traído regalo.', 'burlon', 'Yo tampoco. A ver si no preguntan.', 'aliarse'],
      ['El regalo es seguir aquí. Con lo difíciles que sois.', 'burlon', 'Les tengo más cariño que a medio gobierno mío.', 'charlar'],
      ['Entonces, otro siglo más. Firmad donde siempre.', 'contento', 'Uf. Cada vez que firmamos, duermo mejor.', 'aliarse'],
      ['Firmado. Y con mejor letra que la última vez.', 'contento', 'La última vez me temblaba la mano de la emoción.', 'aliarse'],
    ],
  },
  {
    from: 0, to: 0.5,
    lines: [
      ['Queremos organizar unas olimpiadas. Con vosotros, claro. Solas nos ganamos siempre.', 'contento', 'Y nos perdemos siempre también. Es deprimente.', 'compartir'],
      ['¿Con qué gravedad? La última vez nuestros saltadores no bajaron.', 'burlon', 'Uno sigue en órbita. Manda postales.', 'charlar'],
      ['Con la vuestra los días pares y con la nuestra los impares.', 'tranquilo', 'Los impares toca natación. Y ellos no flotan.', 'compartir'],
      ['Aceptamos. Id abrillantando las medallas de plata.', 'orgulloso', 'Hace siglos que nadie me ilusionaba con algo así.', 'compartir'],
    ],
  },
  {
    from: 0, to: 0.48,
    lines: [
      ['Uno de nuestros exploradores se ha enamorado de una de vuestras capitanas.', 'contento', 'Ha desertado con una nave y dos gallinas.', 'calmar'],
      ['Lo sabemos. Lleva un mes cantando debajo de su ventana. Canta fatal.', 'burlon', 'Ella le tira flores. Con la maceta.', 'charlar'],
      ['¿Os parece mal si hacemos la boda en la frontera?', 'tranquilo', 'Mi discurso ya tiene catorce páginas.', 'calmar'],
      ['Nos parece perfecto. Que por una vez la frontera sirva para algo.', 'contento', 'Voy a llorar. Lo sé. Siempre lloro en las bodas.', 'calmar'],
    ],
  },
  {
    from: 0.05, to: 0.5,
    lines: [
      ['Hemos descifrado una canción que no es vuestra ni nuestra. Tiene millones de años.', 'asustado', 'La canción termina a la mitad.', 'compartir'],
      ['Ponedla. Aquí tenemos una que empieza a la mitad.', 'asustado', 'No puede ser la misma. No puede ser.', 'compartir'],
      ['Encajan. Alguien las escondió para que tuviéramos que juntarnos.', 'triste', 'Me tiemblan las manos y no es de miedo.', 'compartir'],
      ['Entonces escuchémosla juntos. Desde el principio.', 'tranquilo', 'Todo el mundo en la sala se ha quedado callado.', 'compartir'],
    ],
  },
  {
    from: 0.3, to: 0.66,
    lines: [
      ['Vuestros drones llevan un mes dando vueltas sobre nuestra luna.', 'desconfiado', 'Son cuarenta y siete. Los he contado yo.', 'charlar'],
      ['Son globos del tiempo. Nos interesa muchísimo vuestro tiempo.', 'burlon', 'Por qué les pintaríamos ojos a los globos.', 'burlarse'],
      ['En la luna no hay tiempo. Ni aire. Quitadlos.', 'enfadado', 'Ni siquiera se han esforzado con la mentira.', 'amenazar'],
      ['Los quitamos. Qué carácter. Con lo bien que salíais en las fotos.', 'burlon', 'Ya tenemos las fotos. Hala, a casa.', 'calmar'],
    ],
  },
  {
    from: 0.32, to: 0.6,
    lines: [
      ['Hay un planeta justo en medio de los dos. Alguien tendrá que quedárselo.', 'tranquilo', 'Ya hemos impreso los mapas con nuestro color.', 'charlar'],
      ['Nosotros lo vimos primero. Tenemos una foto.', 'orgulloso', 'La foto está borrosa. Podría ser un plato.', 'charlar'],
      ['Nosotros tenemos dos. ¿Y si lo dejamos sin dueño y lo usamos los dos?', 'tranquilo', 'El consejo me mata. Pero es lo más sensato.', 'compartir'],
      ['Un planeta de todos. Suena raro. Suena bien.', 'contento', 'Habrá que tirar los mapas. Qué lástima de tinta.', 'compartir'],
    ],
  },
  {
    from: 0.46, to: 0.85,
    lines: [
      ['Vuestro nuevo himno es nuestro himno al revés. Nos hemos dado cuenta.', 'enfadado', 'Lo puse al revés por error. Menuda sorpresa.', 'amenazar'],
      ['Al revés suena mejor. Os hemos hecho un favor.', 'burlon', 'El compositor ha salido por la ventana.', 'burlarse'],
      ['Cambiadlo antes del desfile o lo cantaremos nosotros. En vuestra plaza.', 'enfadado', 'Tengo un coro de cuarenta mil soldados.', 'amenazar'],
      ['Traed partituras, que nos sobran sillas.', 'burlon', 'Ojalá no vengan. Cantan de maravilla.', 'burlarse'],
    ],
  },
  {
    from: 0.62, to: 1,
    lines: [
      ['Llamamos para hablar de paz. Nos ha costado mucho marcar este número.', 'triste', 'Medio gobierno ha dimitido esta mañana por esta llamada.', 'calmar'],
      ['¿Paz? ¿Ahora? ¿Después de todo?', 'desconfiado', 'Yo también tenía el número apuntado. Nunca me atreví.', 'charlar'],
      ['Precisamente, después de todo. No nos queda nadie a quien mandar.', 'triste', 'Ayer vinieron a alistarse niños. Niños.', 'calmar'],
      ['Diez años sin disparos. Y luego, ya veremos si sabemos hacer más.', 'tranquilo', 'Que alguien abra las ventanas. Hace siglos que no se abren.', 'calmar'],
    ],
  },
  {
    from: 0, to: 0.5,
    lines: [
      ['Nuestros médicos han encontrado una cura para la gripe estelar. Os la pasamos.', 'orgulloso', 'Medio consejo quería venderla. Me he negado.', 'compartir'],
      ['¿Así, sin más? Aquí la tiene todo el mundo.', 'contento', 'Mi madre está en cama con eso. Casi grito.', 'compartir'],
      ['Sin más. Aunque si os sobra algún libro de medicina, no diremos que no.', 'tranquilo', 'Los suyos sobre el corazón son los mejores que hay.', 'compartir'],
      ['Os mandamos la biblioteca entera. Devolvedla sin manchas de café.', 'contento', 'La devolverán con manchas. Merece la pena.', 'compartir'],
    ],
  },
];

export const FAREWELLS: Record<Style, Record<Warmth, Said[]>> = {
  cientifica: {
    bien: [
      ['Un abrazo, {x}. Os mandamos las fotos.', 'contento', 'Quiten la foto del embajador bailando.'],
      ['Ha sido un placer, {x}. Repetimos cuando queráis. Mañana, por ejemplo.', 'contento', 'Mañana a primera hora llamo yo.'],
      ['Cuidaos mucho. Y mirad al cielo de vez en cuando, que os saludamos.', 'contento', 'De verdad los saludamos. Cada noche.'],
    ],
    normal: [
      ['Ha sido instructivo. Hasta la próxima, {x}.', 'tranquilo', 'Más de lo que esperaba. Tengo tres páginas de notas.'],
      ['Os enviaremos un resumen de la llamada, con dibujos.', 'orgulloso', 'Los dibujos son para que lo entiendan.'],
      ['Volveremos a llamar cuando haya algo que merezca la pena explicaros.', 'orgulloso', 'Me he pasado un poco. Bueno, ya está dicho.'],
    ],
    mal: [
      ['Adiós, {x}. Ha sido tan útil como esperábamos.', 'burlon', 'O sea, nada.'],
      ['Buenas noches, {x}. Ojalá mañana os despertéis más listos.', 'burlon', 'Me la tenía preparada desde el saludo.'],
      ['Damos la conversación por terminada. Y por perdida.', 'enfadado', 'Una hora de mi vida que no vuelve.'],
    ],
  },
  industrial: {
    bien: [
      ['Venga, {x}. La próxima, en persona. Nosotros ponemos la cena.', 'contento', 'Que alguien aprenda a cocinar antes de la próxima.'],
      ['Cuidaos, {x}. Y comed algo, que os veo flojos.', 'contento', 'He sonado igual que mi madre.'],
      ['Os queremos, brutos. Colgad vosotros.', 'contento', 'No, colgad vosotros. No. Vosotros.'],
    ],
    normal: [
      ['Pues nada. A trabajar.', 'tranquilo', 'Ha ido mejor de lo que pensaba.'],
      ['Suficiente charla por este siglo. Salud, {x}.', 'tranquilo', 'No ha estado mal. Tampoco lo voy a decir.'],
      ['Hecho. Si falla algo, ya sabéis dónde estamos.', 'tranquilo', 'Que no falle nada, por favor.'],
    ],
    mal: [
      ['Se acabó. Tenemos hierro que fundir.', 'enfadado', 'Y ahora mismo fundiría otra cosa.'],
      ['Cuelgo antes de decir algo que me guste mucho decir.', 'enfadado', 'Lo tenía en la punta de la lengua.'],
      ['La próxima vez mandad una carta. Así la quemamos.', 'enfadado', 'Esa frase me la guardo para siempre.'],
    ],
  },
  cautelosa: {
    bien: [
      ['Id con cuidado, {x}. Estaremos vigilando que nadie os siga.', 'contento', 'Ya hay dos naves nuestras detrás. Por si acaso.'],
      ['Hasta pronto, {x}. Nosotros no hemos estado aquí.', 'contento', 'Esta vez casi me da pena desaparecer.'],
      ['Buenas noches, {x}. Dejad una luz encendida.', 'tranquilo', 'Me gusta verla desde aquí.'],
    ],
    normal: [
      ['Con eso nos basta. Por ahora.', 'desconfiado', 'No han contestado a lo más importante.'],
      ['Eso es todo, {x}. El resto ya lo averiguaremos.', 'tranquilo', 'El resto lo averiguamos la semana pasada.'],
      ['Borrad esta conversación. Nosotros ya lo hemos hecho.', 'tranquilo', 'Guardad tres copias.'],
    ],
    mal: [
      ['Os estaremos mirando, {x}.', 'desconfiado', 'Como siempre. Solo que ahora lo saben.'],
      ['Mirad bien quién cierra la puerta al salir, {x}.', 'desconfiado', 'No hay nadie. Pero esta noche no dormirán.'],
      ['Ya sabemos lo que queríamos saber.', 'desconfiado', 'No sabemos nada, pero que le den vueltas.'],
    ],
  },
};

/** And when they do not even say goodbye. */
export const HANG_UPS: Said[] = [
  ['No tenemos nada más que hablar.', 'enfadado', 'Que se queden ahí, hablando solos.'],
  ['¡Hasta aquí hemos llegado!', 'enfadado', '¿Dónde está el botón? ¿Dónde está el maldito botón?'],
  ['Id a gritarle a otro.', 'enfadado', 'Me tiemblan las manos. Que no lo vean.'],
];

/** To go from one matter to another. */
export const SEGUES = ['Otra cosa, ya que estamos.', 'Antes de colgar, queda un asunto.', 'Y ahora, lo otro.', 'Hay algo más.'];

/** What they say about how the last call between them ended. */
export const RECALLS: Array<{ after: RegExp; talk: [Said, Said] }> = [
  {
    after: /a gritos/,
    talk: [
      ['La última vez acabamos a gritos.', 'triste', 'Estuve una semana pensando en lo que tenía que haber dicho.'],
      ['Gritabais vosotros. Nosotros hablábamos alto.', 'burlon', 'Gritaba yo. Me quedé sin voz dos días.'],
    ],
  },
  {
    after: /proyectil/,
    talk: [
      ['Después de lo de la última llamada, no sé ni cómo hemos contestado.', 'enfadado', 'Todavía estamos recogiendo trozos.'],
      ['Porque hablar sale más barato que otro proyectil.', 'desconfiado', 'Y porque no nos queda ninguno. Eso no lo digo.'],
    ],
  },
  {
    after: /pone el metal/,
    talk: [
      ['¿Llegó bien el último carguero?', 'tranquilo', 'El piloto juró que sí, pero venía muy contento.'],
      ['Llegó entero. Y con el doble de polizones.', 'burlon', 'Uno ya trabaja en mi cocina. Guisa de maravilla.'],
    ],
  },
  {
    after: /telescopios y enemigos|sigue como estaba/,
    talk: [
      ['¿Cómo están nuestros aliados favoritos?', 'contento', 'Son los únicos que tenemos, pero son los favoritos.'],
      ['Presumiendo de vosotros por toda la galaxia.', 'orgulloso', 'Es verdad. Ya nadie quiere sentarse a mi lado.'],
    ],
  },
  {
    after: /no dispararse/,
    talk: [
      ['Desde que prometimos no dispararnos, en la frontera se aburren.', 'tranquilo', 'Bendito aburrimiento.'],
      ['Los nuestros han montado un equipo de fútbol con los vuestros.', 'contento', 'Perdemos siempre. Me da exactamente igual.'],
    ],
  },
  {
    after: /buenas palabras/,
    talk: [
      ['La otra vez quedamos muy contentos. Demasiado.', 'desconfiado', 'Hay algo en aquel acuerdo que no me cuadra.'],
      ['Nosotros cumplimos siempre. Casi siempre.', 'tranquilo', 'Que no pregunten por la página nueve.'],
    ],
  },
];
