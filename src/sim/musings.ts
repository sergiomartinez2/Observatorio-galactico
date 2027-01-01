import type { Civilization, DiplomaticAction, EmpirePriority } from '../types/simulation';

/*
 * What a government thinks to itself. A thought is always two things: what has just happened, as
 * that people would feel it, and what has been decided about it. The decision may come from a local
 * model or from the offline maths; the words always match it. {w} is the neighbour it has in mind.
 */

type People = Civilization['doctrine'];
type Voices = Record<People, string[]>;

/** What has happened, by what the event says. The first that matches wins. */
const EVENTS: Array<[RegExp, Voices]> = [
  [/mintieron/i, {
    cientifica: ['Repasamos aquel acuerdo línea por línea. Todo mentira.', 'Nos engañaron, y eso que presumíamos de listos.'],
    industrial: ['Nos la jugaron. A nosotros. Con un apretón de manos.', 'Aquel trato era humo. Ya decía yo que pesaba poco.'],
    cautelosa: ['Lo sabíamos. No teníamos pruebas, pero lo sabíamos.', 'Otra mentira para el archivo. Ya no queda sitio en la estantería.'],
  }],
  [/Estalla la guerra civil|Crisis interna: Guerra Civil/i, {
    cientifica: ['La mitad de la academia ha cogido un fusil. Qué vergüenza.', 'Podemos medir el universo y no sabemos hablar entre nosotros.'],
    industrial: ['Los hermanos se disparan con las armas que hicieron juntos.', 'Las fábricas del norte ya no contestan. Son del otro bando.'],
    cautelosa: ['Tanto vigilar el cielo, y el enemigo estaba en el pasillo.', 'Hoy he quemado mi agenda. No sé quién sigue de mi lado.'],
  }],
  [/Fin de la guerra civil/i, {
    cientifica: ['Ha terminado. Ahora hay que mirarse a la cara en los laboratorios.', 'La guerra ha acabado, y nadie se acuerda de quién tenía razón.'],
    industrial: ['Silencio en las calles. Mañana, todo el mundo a reconstruir.', 'Ya no se oyen tiros. Se oyen martillos, que es mejor.'],
    cautelosa: ['Ha terminado. Dormimos con un solo ojo abierto, en vez de dos.', 'Paz en casa. Aún contamos las sillas vacías.'],
  }],
  [/Guerra nuclear en el mundo natal/i, {
    cientifica: ['Lo inventamos nosotros. No podemos echarle la culpa a nadie.', 'Donde estaba la biblioteca ya no hay ni calle.'],
    industrial: ['Un tercio de los nuestros. Un tercio. No hay acero que arregle eso.', 'Hoy no suena ninguna sirena de fábrica. No queda quien la toque.'],
    cautelosa: ['Siempre temimos que viniera de fuera. Fuimos nosotros.', 'Cae ceniza sobre las antenas. Hoy no escucha nadie.'],
  }],
  [/Crisis Nuclear/i, {
    cientifica: ['Hay misiles apuntándonos desde nuestro propio planeta.', 'Un botón. Todo lo que sabemos depende de que nadie toque un botón.'],
    industrial: ['Dos países y un solo gatillo. Mala cuenta.', 'Los refugios están llenos y las tiendas, vacías.'],
    cautelosa: ['Alguien va a hacer una tontería antes del amanecer.', 'Nadie duerme. Todos miramos el mismo teléfono.'],
  }],
  [/Crisis Clim/i, {
    cientifica: ['Llevamos un siglo avisando del clima. Con gráficos y todo.', 'El mar ha entrado en la universidad. Por la puerta principal.'],
    industrial: ['Las chimeneas nos hicieron grandes, y ahora no se puede respirar.', 'Ha llovido ácido sobre los hornos. Hasta los hornos se quejan.'],
    cautelosa: ['El enemigo era el cielo. El nuestro.', 'Nos escondíamos de todo menos del calor.'],
  }],
  [/Guerra Fr/i, {
    cientifica: ['Medio planeta espía al otro medio. Qué desperdicio de telescopios.', 'Se han roto los congresos. Ya no nos mandamos ni los descubrimientos.'],
    industrial: ['Fabricamos cañones por si acaso, y ellos también por si acaso.', 'Nadie dispara y nadie duerme. Salen caras las dos cosas.'],
    cautelosa: ['Por fin todo el mundo desconfía tanto como nosotros.', 'Hay micrófonos en los micrófonos.'],
  }],
  [/Edad de oro|Edad de Oro/, {
    cientifica: ['Tres descubrimientos esta semana, y ni una sola pelea.', 'Nunca hemos sabido tanto ni hemos discutido tan poco.'],
    industrial: ['Hay trabajo, hay pan y hay música. No toquéis nada.', 'Las fábricas van solas y la gente canta. Esto no es normal.'],
    cautelosa: ['Todo va bien. Alguien tiene que averiguar por qué.', 'Hoy he dejado la puerta sin cerrar. Por primera vez.'],
  }],
  [/Agotamiento mineral|Escasez cr|agotan los minerales/i, {
    cientifica: ['Las minas se vacían más deprisa que nuestras excusas.', 'Podemos explicar por qué se acaba el hierro. Fabricarlo, no.'],
    industrial: ['Otra mina muerta. Hoy hemos apagado el horno de mi padre.', 'Sin metal no somos nadie. Nos queda para un invierno.'],
    cautelosa: ['Quedan pocas reservas. Que no se entere nadie de cuántas.', 'Hemos contado el metal tres veces. Cada vez sale menos.'],
  }],
  [/sonda interestelar inerte|artefacto inerte|señal extraña/i, {
    cientifica: ['Ha aparecido una máquina que no es nuestra. Nadie quiere irse a dormir.', 'Está apagada y es más antigua que nosotros. Me tiemblan las manos.'],
    industrial: ['Un trasto en órbita que no ha hecho nadie. Y qué bien hecho está.', 'No sé qué es, pero los tornillos son mejores que los nuestros.'],
    cautelosa: ['Algo lleva siglos flotando ahí, mirándonos. Y no lo habíamos visto.', 'Nadie deja una máquina así por casualidad.'],
  }],
  [/era espacial/i, {
    cientifica: ['Hemos puesto gente ahí arriba. Nuestro mundo se ve pequeño y redondo.', 'Hoy ha vuelto el primer cohete. Con todos dentro.'],
    industrial: ['La primera mina en órbita. Mi abuela picaba piedra con las manos.', 'Ya tenemos fábricas donde no pesa nada. Los obreros se ríen mucho.'],
    cautelosa: ['Desde arriba se ve todo. También nos ven a nosotros.', 'Ya hay un ojo nuestro ahí fuera. Falta que haya mil.'],
  }],
  [/Unificación global/i, {
    cientifica: ['Un solo planeta, un solo telescopio. Ha costado, pero ahí está.', 'Hoy hemos quitado las fronteras de los mapas. Caben más estrellas.'],
    industrial: ['Todas las fábricas, una sola bandera. A ver quién nos para.', 'Nos hemos puesto de acuerdo. Aún no me lo creo.'],
    cautelosa: ['Ya no nos vigilamos unos a otros. Ahora vigilamos todos juntos.', 'Un solo gobierno. Un solo secreto que guardar.'],
  }],
  [/Nueva etapa/i, {
    cientifica: ['Mis alumnos darán por hecho lo que hoy nos parece un milagro.', 'Hemos pasado de página, y la siguiente está en blanco.'],
    industrial: ['Lo que antes era imposible, desde hoy se hace en cadena.', 'Hemos crecido tanto que no cabemos en la foto.'],
    cautelosa: ['Somos más fuertes. Y también más fáciles de ver.', 'Otro peldaño. Desde aquí, la caída es más larga.'],
  }],
  [/impacto relativista/i, {
    cientifica: ['Había una escuela de astronomía en ese mundo. Había un mundo.', 'Llegó casi a la velocidad de la luz. No dio tiempo ni a mirar.'],
    industrial: ['Han borrado un mundo entero. Gente nuestra. Con nombre.', 'Hoy se para todo. Mañana, también.'],
    cautelosa: ['Un destello, y luego nada. Sabíamos que pasaría. No sirvió de nada.', 'Aún recibimos su radio. Salió antes que el golpe.'],
  }],
  [/supernova/i, {
    cientifica: ['Una estrella ha reventado. Bellísima. Y nos ha quemado el aire.', 'Tenemos los mejores datos de una supernova, y la mitad de los cultivos.'],
    industrial: ['Se ha fundido hasta lo que no se funde.', 'Ha estallado una estrella, y aquí pagamos los cristales rotos.'],
    cautelosa: ['Ni escondidos bajo tierra se libra uno del cielo.', 'El cielo se puso blanco. Después, los gritos.'],
  }],
  [/asteroide/i, {
    cientifica: ['La roca venía directa a casa. Demasiado directa.', 'Calculamos la órbita siete veces. Alguien la empujó.'],
    industrial: ['Casi nos cae una montaña encima. La paramos a cañonazos.', 'La roca ya es grava. Y la grava, al almacén.'],
    cautelosa: ['Hemos encendido todos los radares. Ahora nos ha oído media galaxia.', 'Paramos la roca, y a cambio hicimos ruido. Mal negocio.'],
  }],
  [/agujero de gusano/i, {
    cientifica: ['Hay una puerta en el salón, y al otro lado está {w}.', 'Todo lo que sabíamos de distancias, a la basura.'],
    industrial: ['{w} está a un paso. Literalmente. He metido la mano.', 'Hay un agujero, y por él se ve la cocina de {w}.'],
    cautelosa: ['Una puerta sin cerradura, y {w} al otro lado.', 'Podemos verlos. Así que ellos a nosotros, también.'],
  }],
  [/Mensaje láser|PRIMER CONTACTO|Detección por|exceso infrarrojo/i, {
    cientifica: ['{w} ha dicho algo. Lo hemos escuchado cien veces.', 'Hay una voz ahí fuera que no es la nuestra. Es la de {w}.'],
    industrial: ['{w} habla. Habrá que ver qué quiere vender.', 'Nos llega una señal de {w}. Alta y clara, y un poco chula.'],
    cautelosa: ['{w} ha hecho ruido. Ya sabemos dónde mirar.', 'Una señal de {w}. O una trampa de {w}.'],
  }],
  [/favorable a la cooperaci/i, {
    cientifica: ['De pronto todos quieren escucharse. No sé qué les ha dado.', 'Hoy el consejo ha votado unánime. Hemos comprobado que no era un sueño.'],
    industrial: ['La gente está amable. Da un poco de miedo.', 'Nadie ha gritado en la reunión. Nadie. Ni yo.'],
    cautelosa: ['Hay un aire de paz. No sabemos quién lo ha traído.', 'Han bajado las persianas menos que ayer. Es un avance.'],
  }],
  [/Bosque Oscuro|cautela estrat/i, {
    cientifica: ['Una duda nos ronda: ¿y si los telescopios no lo cuentan todo?', 'De repente, tanto silencio ahí fuera nos parece sospechoso.'],
    industrial: ['Se ha corrido la voz de que alguien nos mira.', 'Los obreros miran al cielo antes de entrar al turno.'],
    cautelosa: ['Alguien más empieza a pensar como nosotros: todo el mundo.', 'Hay un escalofrío en el aire. Lo reconocemos. Es nuestro.'],
  }],
  [/investigaci[oó]n cient[ií]fica/i, {
    cientifica: ['A una becaria se le ha ocurrido algo enorme. En la ducha.', 'Una idea nos ha caído del cielo. No preguntamos de qué cielo.'],
    industrial: ['Alguien ha dejado unos planos en la mesa. Y funcionan.', 'La máquina nueva hace el doble con la mitad. Brujería, pero de la buena.'],
    cautelosa: ['Hemos entendido algo que ayer no entendíamos. Nadie sabe cómo.', 'Una gran idea, y nadie firma. Curioso.'],
  }],
  [/Penrose/i, {
    cientifica: ['Ordeñamos un agujero negro. Mi madre no se lo cree.', 'Sacamos luz del sitio más oscuro que existe.'],
    industrial: ['Hemos enchufado la fábrica a un agujero negro.', 'Un agujero negro trabajando para nosotros. Y sin sindicato.'],
    cautelosa: ['Ese poder se ve desde muy lejos. Demasiado lejos.', 'Le robamos energía al monstruo. Que no despierte.'],
  }],
];

type Situation = 'sola1' | 'sola2' | 'sola3' | 'sola4' | 'pobre' | 'oscuras' | 'enemigo' | 'desconocido' | 'vecino' | 'amigo' | 'amenaza' | 'guerra' | 'oro';

/** What there is to think about on a day like any other. */
const DAYS: Record<Situation, Voices> = {
  sola1: {
    cientifica: ['El cielo está lleno de luces y ninguna contesta.', 'Cada país tiene su telescopio y su manera de no entenderse.'],
    industrial: ['Cada país cava su propio agujero. Así no llegamos a ninguna parte.', 'Hay humo en todas las ciudades. Huele a futuro. Y a azufre.'],
    cautelosa: ['Nadie ahí fuera, que sepamos. Ese «que sepamos» no me gusta.', 'Nos vigilamos entre vecinos por no vigilar las estrellas.'],
  },
  sola2: {
    cientifica: ['Ya vivimos un poco ahí arriba, y seguimos sin oír a nadie.', 'Las estaciones escuchan día y noche. Solo se oye nuestra estrella.'],
    industrial: ['Los cargueros van y vienen. El espacio ya huele a taller.', 'Ya hay quien ha nacido en órbita. No sabe lo que es una cuesta.'],
    cautelosa: ['Tenemos ojos en órbita. De momento, solo ven lo nuestro.', 'Mucho cielo, ninguna voz. Mejor así. Creo.'],
  },
  sola3: {
    cientifica: ['Otro mundo nuevo, otra playa sin huellas. Siempre sin huellas.', 'Hemos llegado a otra estrella. Nadie salió a saludar.'],
    industrial: ['Las estrellas vecinas están vacías y tienen mineral. Una alegría.', 'Colonia nueva. Faltan camas, sobran ganas.'],
    cautelosa: ['Cada colonia es otra ventana encendida en la noche.', 'Nos extendemos despacio, sin hacer crujir el suelo.'],
  },
  sola4: {
    cientifica: ['Tantos mundos, y nadie con quien compartir los apuntes.', 'Movemos estrellas enteras y seguimos sin oír a nadie. ¿Dónde están?'],
    industrial: ['Ya son tantos mundos que me confundo de himno.', 'Llegar era fácil. Lo difícil es que todos quieran quedarse.'],
    cautelosa: ['Un imperio así no se puede esconder. Lo hemos intentado.', 'Mandamos sobre medio cielo. Y el otro medio calla.'],
  },
  pobre: {
    cientifica: ['Se nos acaba el metal. Los telescopios no se hacen con buenas intenciones.', 'He firmado que se funda un observatorio. Uno viejo. Duele igual.'],
    industrial: ['Los almacenes hacen eco. Nunca habían hecho eco.', 'Hemos fundido la estatua de la plaza. Nadie ha protestado.'],
    cautelosa: ['Queda poco metal, y eso es justo lo que nadie debe saber.', 'Un pueblo sin hierro es un pueblo sin puertas.'],
  },
  oscuras: {
    cientifica: ['Trabajamos con velas. Romántico el primer día.', 'Hemos apagado la mitad de los laboratorios. La otra mitad llora.'],
    industrial: ['Media ciudad sin luz, y los hornos a medio gas.', 'Cuando se apagan las máquinas se oye a la gente. Está preocupada.'],
    cautelosa: ['Estamos casi a oscuras. Por una vez, sin querer.', 'Sin energía no hay escudos. Sin escudos no hay sueño.'],
  },
  enemigo: {
    cientifica: ['{w} nos odia, y además escribe fatal.', 'Cada vez que {w} calla, subo un punto la alarma.'],
    industrial: ['{w} nos tiene ganas. Pues que se ponga a la cola.', 'He soñado con {w}. He roto la almohada.'],
    cautelosa: ['{w} prepara algo. Siempre prepara algo.', 'Conozco los pasos de {w} mejor que los de mi familia.'],
  },
  desconocido: {
    cientifica: ['Un puntito en el cielo, y ahí vive gente. {w}. Me lo he escrito en la mano.', 'Sabemos que {w} existe, y ellos no saben que lo sabemos. Qué nervios.'],
    industrial: ['Resulta que {w} vive ahí al fondo. A ver si compran o venden.', '{w} no sabe que estamos aquí. Todavía.'],
    cautelosa: ['Vemos a {w}, y no nos ven. Así me gusta.', 'Llevo meses mirando a {w}. Riegan las plantas los martes.'],
  },
  vecino: {
    cientifica: ['{w} tiene algo que no entiendo, y eso no lo soporto.', 'Pasamos las tardes discutiendo cómo será una mesa en casa de {w}.'],
    industrial: ['Con {w} ni frío ni calor. De momento, negocio.', '{w} está ahí, a lo suyo. Mientras no toque lo nuestro…'],
    cautelosa: ['{w} sonríe mucho. Estoy contando los dientes.', 'Ni amigo ni enemigo. {w} es un expediente abierto.'],
  },
  amigo: {
    cientifica: ['{w} nos ha mandado un libro. Con dedicatoria.', 'Qué descanso da tener a {w} ahí al lado.'],
    industrial: ['Con {w} se puede contar. De muy pocos lo digo.', 'Hoy ha venido gente de {w} a comer. Han repetido.'],
    cautelosa: ['Confiamos en {w}. Lo escribo bajito, por si acaso.', 'He borrado el expediente de {w}. Bueno, lo he cerrado.'],
  },
  amenaza: {
    cientifica: ['Lo que se acerca no sale en ningún libro. Lo estamos escribiendo.', 'Cada noche falta una estrella, y cada mañana alguien dice que no es nada.'],
    industrial: ['Viene algo enorme. Pues habrá que hacerse enormes.', 'Los niños preguntan qué viene. Les digo que naves. No digo de quién.'],
    cautelosa: ['Ya no hay rincón donde esconderse de lo que viene.', 'Llevamos siglos teniendo miedo. Por fin sirve de algo.'],
  },
  guerra: {
    cientifica: ['Seguimos en guerra con nosotros mismos. Hoy ha ardido el archivo.', 'Cada bando tiene la mitad de la verdad y todos los cañones.'],
    industrial: ['Otro día de tiros en casa. Las máquinas, paradas.', 'Luchamos por una fábrica que ya no existe.'],
    cautelosa: ['Hermanos contra hermanos. Nadie contesta al teléfono.', 'Ya no sé de quién me escondo.'],
  },
  oro: {
    cientifica: ['Son buenos tiempos. Los niños discuten sobre galaxias en el recreo.', 'Hay más ideas que pizarras.'],
    industrial: ['Sobra de todo. Hasta sobra tiempo.', 'Esta mañana un obrero me ha dado las gracias. Sin motivo.'],
    cautelosa: ['Hace años que no suena una alarma. Las hemos probado: funcionan.', 'Qué tranquilidad. Me cuesta acostumbrarme.'],
  },
};

type Plan = 'atacar' | 'hablar' | 'callar' | 'explorar' | 'crecer' | 'investigar' | 'cavar' | 'esconder' | 'armar';

/** And what has been decided. */
const PLANS: Record<Plan, Voices> = {
  atacar: {
    cientifica: ['El proyectil hacia {w} ya va de camino. No me siento orgulloso.', 'Hemos disparado contra {w}. Lo calculamos todo menos esto que siento.'],
    industrial: ['Se acabó: el proyectil va hacia {w}.', 'Hemos disparado contra {w}. Ahora, a esperar la factura.'],
    cautelosa: ['Hemos disparado contra {w} antes de que dispararan ellos.', 'El golpe contra {w} ha salido. Nadie lo verá venir.'],
  },
  hablar: {
    cientifica: ['Vamos a escribir a {w}. Con preguntas, que es lo nuestro.', 'Hoy mismo llamamos a {w}.'],
    industrial: ['A {w} se le habla claro. Antena arriba.', 'Mandamos un mensaje a {w}. Corto y con sello.'],
    cautelosa: ['Diremos algo a {w}. Lo justo, y ni una palabra más.', 'Hablaremos con {w}. Y grabaremos la respuesta.'],
  },
  callar: {
    cientifica: ['De momento, ni una señal. A veces lo inteligente es callarse.', 'Apagamos la antena. Me cuesta un mundo.', 'Escucharemos sin decir nada. Como en la última fila de clase.', 'Nada de mensajes por ahora. Tengo quince borradores.'],
    industrial: ['Radios apagadas. Se trabaja igual, pero sin ruido.', 'Hoy, silencio. Que nadie dé un martillazo de más.', 'Ni una palabra por radio. Lo nuestro se queda en casa.', 'Callados y trabajando. Así no se equivoca uno.'],
    cautelosa: ['Silencio de radio. Nuestra canción favorita.', 'Todo apagado. Respirad bajito.', 'Ni una señal. Que crean que aquí solo hay piedras.', 'Cerramos la radio con llave. Y la llave, en otra habitación.'],
  },
  explorar: {
    cientifica: ['Mandamos una nave a mirar. Yo habría ido.', 'Sale una sonda esta noche. Que nos cuente cosas.', 'Una nave va a mirar más allá. Le hemos puesto muchas ventanas.'],
    industrial: ['Naves fuera. Lo que no se busca no se encuentra.', 'Mandamos una nave, y que vuelva con algo que pese.', 'Sale una nave de reconocimiento. Con bocadillos para un siglo.'],
    cautelosa: ['Enviamos una nave pequeña, sin luces y sin bandera.', 'Una sonda irá a mirar por nosotros. Mejor ella.', 'Mandamos a alguien a mirar. No diremos a quién.'],
  },
  crecer: {
    cientifica: ['Toca abrir más mundos: aquí ya no caben las preguntas.', 'Más colonias. Alguna tendrá mejores vistas.', 'Mandamos colonos. Y bibliotecarios, que siempre se olvidan.', 'Un mundo nuevo cada vez que no cabemos en este. O sea, hoy.'],
    industrial: ['Más mundos, más manos. No sé hacerlo de otra manera.', 'A crecer. El que se para, se oxida.', 'Salen los cargueros con colonos. Van cantando.', 'Otra bandera en otra roca. Nunca sobran rocas.'],
    cautelosa: ['Crecemos, pero hacia donde no mira nadie.', 'Más mundos. Más sitios donde esconderse.', 'Iremos a otro mundo de noche y sin avisar.', 'Una colonia más. En el mapa oficial no saldrá.'],
  },
  investigar: {
    cientifica: ['Todo a los laboratorios. La respuesta está ahí, lo huelo.', 'Seguimos estudiando. Es lo único que siempre ha funcionado.', 'Más becas. Más café. Menos dormir.', 'Hemos abierto otra línea de investigación. Ya son cuatro mil.'],
    industrial: ['A los ingenieros, lo que pidan. Hasta café del bueno.', 'Hay que aprender más. Con músculo solo no basta.', 'Turno de noche en la escuela. Yo también voy.', 'Probaremos la máquina nueva hasta que deje de explotar.'],
    cautelosa: ['Más estudio. Lo que se entiende da menos miedo.', 'Hay que saber más que los demás. Y que no lo sepan.', 'Más ojos en los telescopios y menos preguntas en la puerta.', 'Estudiaremos en silencio. El saber también se puede espiar.'],
  },
  cavar: {
    cientifica: ['Hay que buscar mineral. Con método, que para eso estamos.', 'Los geólogos al frente. Por fin les toca.', 'Buscaremos metal en los asteroides. Con pinzas, si hace falta.'],
    industrial: ['Picos y palas. A lo nuestro.', 'Se cava hasta dar con metal o con el otro lado.', 'Mineros a los asteroides. Yo bajo el primero.', 'Más túneles. Bajo tierra pensamos mejor.'],
    cautelosa: ['Cavaremos hondo. De paso, sirve de refugio.', 'Minas nuevas, lejos y sin letreros.', 'Sacaremos metal de noche. De día, aquí no hay nada.'],
  },
  esconder: {
    cientifica: ['Bajamos la voz y las luces. Solo por prudencia, o eso digo.', 'Cubriremos los telescopios por la noche. Se mira igual de día.'],
    industrial: ['Tapamos las chimeneas. Que nos busquen.', 'Cabeza baja y a seguir. Ya habrá tiempo de presumir.'],
    cautelosa: ['Persianas bajadas. Como siempre, pero más.', 'Nos hacemos pequeños. Se nos da muy bien.'],
  },
  armar: {
    cientifica: ['Más naves de guerra. Odio que sea una buena idea.', 'El presupuesto de ciencia se va en escudos. Lo he firmado yo.'],
    industrial: ['Los hornos, a hacer blindaje. Turno doble.', 'Patrullas en la frontera, y que se vean.'],
    cautelosa: ['Reforzamos la guardia. La de la puerta y la de detrás de la puerta.', 'Más defensas. Ojalá no tenga que explicar por qué.'],
  },
};

/** The same, when the neighbour has already been named. */
const THEN: Partial<Record<Plan, Voices>> = {
  atacar: {
    cientifica: ['Hemos disparado. No me siento orgulloso.'],
    industrial: ['Se acabó la paciencia: el proyectil ya ha salido.'],
    cautelosa: ['El golpe ya ha salido. No lo verán venir.'],
  },
  hablar: {
    cientifica: ['Hoy mismo les escribimos. Con preguntas, que es lo nuestro.', 'Les hemos mandado una carta larguísima.'],
    industrial: ['Se les contesta claro. Antena arriba.', 'Les mandamos un mensaje corto y con sello.'],
    cautelosa: ['Les diremos lo justo, y ni una palabra más.', 'Hablaremos con ellos. Y grabaremos la respuesta.'],
  },
};

/** Said not long ago, by anybody. */
const recent: string[] = [];
function fresh(list: string[]): string {
  const unsaid = list.filter((t) => !recent.includes(t));
  const text = unsaid.length > 0 ? unsaid[Math.floor(Math.random() * unsaid.length)] : [...list].sort((a, b) => recent.lastIndexOf(a) - recent.lastIndexOf(b))[0];
  recent.push(text);
  if (recent.length > 120) recent.shift();
  return text;
}

export interface MusingFacts {
  people: People;
  event: string;
  phase: number;
  state: Civilization['politicalState'];
  minerals: number;
  energy: number;
  looming: boolean;
  /** The neighbour that matters most now, and how much it is hated. */
  neighbour?: { name: string; hostility: number; met: boolean };
}

function situation(f: MusingFacts): Situation {
  if (f.state === 'Guerra Civil') return 'guerra';
  if (f.minerals < 48) return 'pobre';
  if (f.energy < 40) return 'oscuras';
  if (f.looming && Math.random() < 0.6) return 'amenaza';
  if (f.state === 'Edad de Oro') return 'oro';
  if (f.neighbour) return f.neighbour.hostility > 0.55 ? 'enemigo' : !f.neighbour.met ? 'desconocido' : f.neighbour.hostility > 0.28 ? 'vecino' : 'amigo';
  return f.phase <= 1 ? 'sola1' : f.phase === 2 ? 'sola2' : f.phase === 3 ? 'sola3' : 'sola4';
}

function planOf(action: DiplomaticAction | undefined, priority: EmpirePriority | undefined): Plan {
  if (action === 'LANZAR_ATAQUE_RKV') return 'atacar';
  if (action === 'TRANSMISION_LASER') return 'hablar';
  if (action === 'SILENCIO_RADIO') return 'callar';
  if (priority === 'MILITARIZACION') return 'armar';
  if (action === 'ENVIAR_SONDA_EXPLORACION') return priority === 'EXPANSION_RAPIDA' ? 'crecer' : 'explorar';
  if (priority === 'EXPANSION_RAPIDA') return 'crecer';
  if (priority === 'MINERIA_RECURSOS') return 'cavar';
  return priority === 'SIGILO_DEFENSIVO' ? 'esconder' : 'investigar';
}

/** What they think, given what has happened and what they are going to do about it. */
export function musing(f: MusingFacts, action: DiplomaticAction | undefined, priority: EmpirePriority | undefined): string {
  const known = (t: string) => f.neighbour !== undefined || !t.includes('{w}');
  const event = EVENTS.find(([test]) => test.test(f.event))?.[1][f.people].filter(known);
  const what = fresh(event && event.length > 0 ? event : DAYS[situation(f)][f.people]);
  const kind = planOf(action, priority);
  // Naming the neighbour twice in a row would sound like a machine
  const plan = fresh(((what.includes('{w}') && THEN[kind]) || PLANS[kind])[f.people].filter(known));
  return `${what} ${plan}`.replaceAll('{w}', f.neighbour?.name ?? 'alguien');
}

/** What is said aloud when there is only time for a sentence, by how they get on. It never denies the thought. */
const ALOUD: Record<People, Record<'primera' | 'amigo' | 'vecino' | 'enemigo' | 'guerra', string[]>> = {
  cientifica: {
    primera: ['¿Hola? Si nos oís, tenemos unas cuatro mil preguntas. Empezamos por la primera: hola.', 'Aquí hay alguien. Y por lo que vemos, ahí también. Qué alegría.'],
    amigo: ['Os mandamos los planos del telescopio nuevo. Y un chiste, al final.', 'Ha salido una aurora preciosa en vuestra dirección. Por si os asomáis.', 'Gracias por el último mensaje. Lo han puesto en los colegios.'],
    vecino: ['¿De qué color es vuestro cielo al atardecer? Hay una apuesta en marcha.', 'Una curiosidad: ¿vosotros también contáis con los dedos? ¿Cuántos tenéis?', 'Os escribimos sin ningún motivo. Nos parecía un buen motivo.'],
    enemigo: ['Os sugerimos bajar el tono. Lo medimos, y no os favorece.', 'Hemos leído vuestra amenaza. Tiene tres faltas.', 'Un paso más y dejamos de ser educados. Avisamos por educación.'],
    guerra: ['Os lo advertimos con gráficos. Ahora os lo decimos sin ellos.', 'Ya no quedan preguntas. Mirad arriba.'],
  },
  industrial: {
    primera: ['¡Eh! ¡Los de ahí! ¿Estáis vivos o sois una máquina?', 'Aquí hay gente trabajando. Si sois gente, decid algo.'],
    amigo: ['Ha sobrado comida de la fiesta. Os la mandamos en el próximo carguero.', 'Si se os rompe algo, llamad. Si no, llamad también.', 'Os hemos puesto de ejemplo en el discurso de hoy. No os acostumbréis.'],
    vecino: ['Tenemos tornillos de sobra. ¿Os faltan tornillos?', '¿Vais a usar esa luna? Es por saber.', 'Mucho ruido hacéis. ¿Obras?'],
    enemigo: ['Os hemos visto en la frontera. Que sea la última vez.', 'Aquí no regalamos nada. Ni perdones.', 'Seguid así y os mandamos la factura en persona.'],
    guerra: ['Se acabó lo de hablar. Ya va para allá.', 'Esto lo habéis pedido vosotros. Con acuse de recibo.'],
  },
  cautelosa: {
    primera: ['Sabemos que estáis ahí. Vosotros, ahora, también.', 'No os asustéis. Solo queríamos comprobar que esto funciona.'],
    amigo: ['Hay un meteorito camino de vuestra luna pequeña. De nada.', 'Dormid tranquilos. Esta noche vigilamos nosotros.', 'Os dejamos una luz encendida. Es la única que tenemos encendida.'],
    vecino: ['Habéis movido tres naves. No pasa nada. Solo lo comentamos.', 'Recibido. Lo estudiaremos. Todo lo estudiamos.', 'Bonita antena. ¿Es nueva? Sabemos que es nueva.'],
    enemigo: ['Os estamos contando. Y nos salen las cuentas.', 'Conocemos la puerta de atrás de vuestra casa. Cerradla mejor.', 'No hace falta que contestéis. Ya sabemos qué ibais a decir.'],
    guerra: ['Cuando oigáis esto, ya habrá llegado.', 'Os dijimos que mirabais poco hacia arriba.'],
  },
};

export function aloud(people: People, hostility: number, first: boolean, strikes: boolean): string {
  return fresh(ALOUD[people][strikes ? 'guerra' : first && hostility < 0.6 ? 'primera' : hostility > 0.55 ? 'enemigo' : hostility > 0.28 ? 'vecino' : 'amigo']);
}
