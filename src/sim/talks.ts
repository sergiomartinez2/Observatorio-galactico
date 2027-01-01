import type { CouncilView } from '../types/simulation';

/*
 * What is said, and thought, about the threat and about whoever moves the strings. Every answer is
 * written for what has just been heard, and every thought for its own line: «said | thought».
 * {x} is the other one, {T} the threat and {D} something the person did.
 */

type Lines = Partial<Record<CouncilView, string[]>>;

/** To bring the matter up. */
export const OPENERS: Lines = {
  prepararse: [
    '{x}, este siglo no habrá fiestas: el dinero se va en naves. Deberíais hacer lo mismo. | Me han abucheado por quitar las fiestas. Ojalá tenga razón.',
    'Cada noche falta una estrella más en el borde. Nosotros ya hemos empezado a contar soldados. | Anoche faltaban dos. No se lo he dicho a nadie.',
    'Lo que viene no negocia, {x}. Estamos llenando los almacenes. | Los almacenes van por la mitad. Que no pregunten.',
    'Nuestros niños dibujan {T} en el colegio. Hemos decidido que no sea lo último que dibujen. | Mi hija lo dibuja sonriendo. Eso es lo peor.',
  ],
  unirse: [
    'Solas no podemos con {T}, {x}. Y vosotros tampoco, aunque os duela oírlo. | Me ha dolido más a mí decirlo.',
    'Os guardamos un sitio a nuestro lado para cuando llegue {T}. | Si no vienen, ese hueco nos mata.',
    'Propongo dejar nuestras peleas para después del fin del mundo. Si queda después. | Ya ni me acuerdo de por qué nos peleamos.',
  ],
  negar: [
    '¿Vosotros también habláis ya de {T}? Nuestros abuelos oían ese cuento para dormirse. | A mí ese cuento nunca me dejó dormir.',
    'Nuestros astrónomos dicen que es polvo. Muchísimo polvo, pero polvo. | Al astrónomo que dijo otra cosa lo hemos cambiado de despacho.',
    'Aquí la gente pregunta por {T} y les decimos que miren a otro lado. Funciona. | Funciona de día. Por la noche todos miran.',
  ],
  esconderse: [
    'Hemos bajado las luces de todas las ciudades. Si no hacemos ruido, {T} quizá pase de largo. | Y aun así llamo por radio. Qué tontería.',
    'Cuando llegue {T}, no pensamos plantarle cara. Pensamos no estar en casa. | No sé adónde iríamos. Nadie lo sabe.',
    'Si {T} pregunta por nosotros, {x}, no nos habéis visto. | Nos venderían por una luna. Yo también los vendería.',
  ],
  confiar: [
    '{x}, cuando algo va a salir muy mal, aquí sale bien. Hemos dejado de llamarlo suerte. | Si les parece una locura, diré que era una broma.',
    'Hay alguien ahí fuera que nos quiere bien. Le dejamos una luz encendida. | La enciendo yo. Todas las noches.',
    '«{D}», ¿os acordáis? Alguien estaba mirando, y no miró hacia otro lado. | Nunca le dimos las gracias por aquello.',
  ],
  desconfiar: [
    'Alguien nos ayuda sin decir su nombre, {x}. Y nadie ayuda gratis. ¿A vosotros también? | Si dicen que sí, es peor de lo que pensaba.',
    'Nos pasan demasiadas cosas buenas que nadie explica. Eso siempre se paga. | Estoy esperando la factura desde hace un siglo.',
    '«{D}». Nadie supo explicar cómo acabó aquello. A nosotros eso no nos tranquiliza. | Leí el informe siete veces. Falta una página.',
  ],
  temer: [
    'Alguien mueve el cielo como quien mueve los muebles. Y nosotros vivimos debajo. | Ahora mismo podría estar moviendo algo.',
    'Si alguien puede apartar una roca del cielo, {x}, también puede soltarla. | Duermo debajo de la mesa. Que no se sepa.',
    'Hay alguien ahí arriba, {x}. Hemos dejado de rezar, por si contesta. | La última vez que recé, parpadeó una estrella.',
  ],
  buscar: [
    'Alguien mueve los hilos, {x}. Hemos apuntado todas las casualidades y os enseñamos la lista si nos enseñáis la vuestra. | Con su lista y la nuestra, ya sería un mapa.',
    'Estamos construyendo un telescopio que no mira estrellas. Mira a quien nos mira. | Si funciona, lo primero que verá será un ojo.',
    '«{D}». Quien hizo aquello dejó un rastro. Pequeño, pero es un rastro. | Lo tengo en un frasco, encima de la mesa.',
  ],
};

/** What is answered: first what one defends, then what the other one has just defended. */
export const REPLIES: Partial<Record<CouncilView, Lines>> = {
  prepararse: {
    prepararse: [
      'Bien. Nuestros astilleros trabajarán también de noche. | Los obreros me van a odiar. Que me odien vivos.',
      'Tenéis razón, y llevamos un siglo de retraso. Empezamos hoy. | Un siglo. Lo perdimos discutiendo sobre impuestos.',
      'Menos hablar, entonces. Enseñadnos cuántas naves tenéis y os enseñamos las nuestras. | Tenemos menos de las que voy a enseñar.',
      'Nosotros pondremos escudos en las ciudades, no solo en los cuarteles. | Primero los colegios. Eso no lo discute nadie.',
      'Entonces estamos de acuerdo: cada mundo con su defensa, y que nadie se quede atrás. | Hay tres mundos a los que no llegaremos a tiempo.',
    ],
    unirse: [
      'Juntas, sí. Pero cada una con sus deberes hechos: nosotros vamos a fabricar más naves. | No quiero ser quien llegue a la batalla con las manos vacías.',
      'Antes de juntar las flotas habrá que tener flotas. Estamos en ello. | La nuestra cabe en una foto. Una foto pequeña.',
      'Me gusta la idea. Os avisamos cuando la nuestra esté lista para ir a vuestro lado. | Me alegra más de lo que parece. Nos faltaban amigos.',
    ],
    negar: [
      'Decid lo que queráis. Nosotros vamos a estar listos. | Que se rían. Prefiero que se rían a enterrarlos.',
      'Ojalá tengáis razón, {x}. Por si acaso, seguimos construyendo. | Ojalá la tengan. Lo digo de verdad.',
      'Eso mismo decían los que vivían en el borde. Ya no dicen nada. | Todavía guardo su último mensaje: «no será para tanto».',
    ],
    esconderse: [
      'Esconderse sirve hasta que miran debajo de la cama. Nosotros preferimos tener con qué defendernos. | Yo también pensé en escondernos. Una noche entera.',
      '¿Y cuando os encuentre, qué? Aquí al menos tendremos escudos. | Lo malo es que igual los encuentra antes a ellos.',
      'No todos caben en un sótano, {x}. Por eso fabricamos naves. | Hicimos las cuentas del sótano. Sobraba mucha gente.',
    ],
  },
  unirse: {
    prepararse: [
      'Si las dos nos armamos, hagámoslo juntas: una flota grande asusta más que dos pequeñas. | Si dicen que sí, tenemos una oportunidad. Una.',
      'Vuestras naves y las nuestras, en la misma fila. ¿Qué os parece? | Hace un siglo habría mandado esas naves contra ellos.',
      'Mandadnos a vuestros generales. Prometemos no reírnos de los uniformes. | El del sombrero con plumas va a ser difícil.',
    ],
    unirse: [
      'Entonces, que nos encuentre juntas. | Por primera vez en mucho tiempo, no tengo miedo.',
      'De acuerdo. Una sola flota, dos banderas y ninguna discusión sobre el color. | Habrá discusión sobre el color.',
      'Hecho. Si caéis vosotros, iremos a buscaros. Espero que al revés también. | Lo he dicho sin consultarlo con nadie. Y lo mantengo.',
      'Ponemos a nuestro mejor capitán a vuestras órdenes. Gruñe, pero es bueno. | Así descansamos de él. Dos pájaros de un tiro.',
      'Mañana mismo mandamos los planos de las defensas. Todos. También los secretos. | Si me equivoco con ellos, me equivoco del todo.',
    ],
    negar: [
      'Venid con nosotros aunque no os lo creáis. Si no pasa nada, lo celebramos juntas. | Aunque digan que no, iremos a ayudarlos igual.',
      'Cuando lo veáis con vuestros ojos, llamad. Aún os haremos sitio. | Espero que llamen a tiempo. Siempre llaman tarde.',
      'No os pedimos que tengáis miedo, {x}. Solo que estéis a nuestro lado. | El miedo ya lo pongo yo por los dos.',
    ],
    esconderse: [
      'Solos y a oscuras duraréis una tarde, {x}. Con nosotros, puede que dos. | Los echaría de menos, y no pienso decirlo.',
      'Salid de ahí. Si luchamos las dos, igual no hace falta que se esconda nadie. | Los necesito. Sin ellos las cuentas no salen.',
      'Traed a vuestra gente con la nuestra. Escondidos también, pero juntos. | No sé dónde los meteríamos. Ya veremos.',
    ],
  },
  negar: {
    prepararse: [
      'Qué dramáticos sois, {x}. Os sentaría bien dormir. | Yo tampoco duermo, pero eso no les importa.',
      '¿Y todo ese gasto por una mancha en el cielo? Cuando lo veamos desde la ventana, hablamos. | Ayer miré por la ventana. Hoy he corrido la cortina.',
      '¿Armaros hasta los dientes? ¿Seguro que es por eso, y no por nosotros? | Tantas naves no son para una mancha. Son para alguien.',
    ],
    unirse: [
      '¿Y si os lo habéis inventado para que os prestemos las naves? | Suena demasiado sincero. Eso me fastidia.',
      'Juntas, para cenar, cuando queráis. Para luchar contra el polvo, no. | Si resulta que es verdad, me lo van a recordar siempre.',
      'Sois muy amables, pero no necesitamos que nadie nos salve de nada. | Ojalá no me tiemble la voz.',
    ],
    negar: [
      'Por fin alguien sensato, {x}. | Si los dos decimos lo mismo, será verdad. ¿No?',
      'Lo mismo decimos nosotros. A dormir todo el mundo. | Yo me quedo despierto un rato. Por nada.',
      'Aquí ya vendemos camisetas con el dibujo. Son un éxito. | El que las dibujó se ha mudado al otro extremo de la galaxia.',
      'Si fuera tan grave, alguien habría hecho algo. | Alguien. Igual ese alguien éramos nosotros.',
      'El año que viene nadie se acordará de esto. | Espero que haya quien se pueda acordar.',
    ],
    esconderse: [
      '¿Os escondéis de un montón de polvo? Cuidado con los estornudos. | Ellos no se asustan por cualquier cosa. Eso me inquieta.',
      'Encended las luces, {x}, que parecéis un cementerio. | A oscuras se ve mejor lo que falta en el cielo.',
      'Con tanto miedo no se puede ni desayunar. | Hoy no he desayunado.',
    ],
  },
  esconderse: {
    prepararse: [
      'Haced mucho ruido con esas naves, {x}. Así mirará hacia vosotros. | Ha sonado fatal. Pero es exactamente el plan.',
      'Corred vosotros hacia el peligro. Alguien tendrá que contarlo después. | Mis abuelos se escondieron, y por eso existo.',
      'Los héroes salen en los libros. Los escondidos los escriben. | No estoy orgulloso de esto.',
    ],
    unirse: [
      'Os lo agradecemos, pero donde cabe una flota nos ve todo el mundo. Nos quedamos dentro. | Querían ayudarnos, y les he cerrado la puerta.',
      'Si vamos juntas, nos encontrará a las dos. Mejor que busque por separado. | Me lo repito para creérmelo.',
      'Luchad por nosotros y os haremos una estatua. Pequeña, que no se vea. | Me daría vergüenza mirar esa estatua.',
    ],
    negar: [
      'Negadlo todo lo que queráis, pero bajad la voz. | No sé qué me asusta más, si lo que viene o su calma.',
      'Pues si no es nada, no os importará que apaguemos las luces. | Ellos no lo han visto de cerca. Nosotros sí.',
      'Perfecto. Seguid con las luces encendidas: se fijará en vosotros. | Debería insistir más. No voy a insistir más.',
    ],
    esconderse: [
      'Buena idea. Apagad también las antenas. | En cuanto cuelgue, apago esta.',
      'Nosotros cerraremos la puerta por dentro. Lo sentimos mucho. | Si llaman a la puerta, no sé si seré capaz de no abrir.',
      '¿Cuánta gente os cabe ahí abajo? A nosotros, ni la mitad. | Ahora hay que elegir quién baja. Y elijo yo.',
      'Nada de radios, nada de fiestas, nada de cohetes. Como si no existiéramos. | Ya casi no recuerdo el ruido de la ciudad.',
      'Entonces quedamos en eso: nadie ha visto a nadie. | Alguien tiene que quedar. Ojalá sean ellos también.',
    ],
  },
  confiar: {
    confiar: [
      'Sea quien sea, esperamos que no se canse. | ¿Y si ya se ha cansado? No, no. Sigue ahí.',
      'A nosotros también nos salvó una vez. No hicimos preguntas. | Sí las hicimos. No contestó.',
      'Nuestros abuelos le ponían un plato en la mesa. Empezamos a entenderlos. | Hoy he puesto un plato de más.',
      'Me gusta pensar que nos está oyendo ahora mismo. | Si me oyes: gracias.',
      'Entonces no estamos solas. Ninguna de las dos. | Llevaba toda la vida queriendo decir esa frase.',
    ],
    desconfiar: [
      'Pues a nosotros nos ha salvado más de una vez, y nunca ha pasado la factura. | ¿Y si la factura llega hoy? No. Me fío.',
      'Si quisiera haceros daño, {x}, ya lo habría hecho. | Eso me lo digo yo también cuando no puedo dormir.',
      'No todo el mundo que se acerca viene a robar. | Lo digo por él. Y un poco por nosotros.',
    ],
    temer: [
      'El que puede romperlo todo y no lo rompe es un amigo. | O está esperando. No, es un amigo.',
      'No tengáis miedo. A nosotros nos habla con cuidado, como a un niño. | Nunca me ha hablado, pero sé que lo haría así.',
      'Mirad lo que hace, no lo que podría hacer. Hasta hoy, ha estado de nuestro lado. | Yo también le tuve miedo al principio.',
    ],
    buscar: [
      'Si está de nuestra parte, {x}, dejadle trabajar. | Que no lo espanten ahora, por favor.',
      '¿Para qué lo queréis encontrar? Ya sabe dónde estamos. | Si lo encuentran ellos antes, igual ya no vuelve.',
      'Cuando alguien te ayuda en secreto, lo educado es no mirar. | Yo miré una vez. No vi nada, y me alegré.',
    ],
  },
  desconfiar: {
    confiar: [
      'Muy bonito, {x}. ¿Y qué va a pedir a cambio? | Qué envidia, fiarse así de alguien.',
      'Si es tan bueno, ¿por qué no da la cara? | Hasta yo doy la cara. Y mira que me cuesta.',
      'También se cuida mucho al ganado, {x}. | Lo he pensado al verme engordar este año.',
    ],
    desconfiar: [
      'Hasta que no sepamos qué quiere, mejor no deberle nada. | Ya le debemos demasiado. Por eso lo digo.',
      'Lo mismo pensamos. Un amigo avisa antes de entrar. | Y este entra hasta en los sueños.',
      'Os ayuda a vosotros y luego nos toca pagar a nosotros. O al revés. | Igual nos está enfrentando. ¿Y si es eso?',
      'Apuntad todo lo que haga, también lo bueno. Sobre todo lo bueno. | Mi cuaderno ya va por el tomo cuatro.',
      'Por lo menos estamos de acuerdo en algo: que no nos pille de espaldas. | Nunca pensé que me fiaría antes de ellos que de él.',
    ],
    temer: [
      'Miedo no, {x}. Cuidado. El miedo es justo lo que le conviene. | Miedo sí. Mucho. Pero no delante de ellos.',
      'Si tanto poder tiene, ¿por qué se esconde? Algo no quiere que sepamos. | Quien se esconde tiene un punto débil.',
      'No hace falta temblar. Basta con no creerse ningún regalo. | El último regalo todavía lo tengo sin abrir.',
    ],
    buscar: [
      'Buscadlo, pero con las puertas cerradas. Igual es lo que él quiere. | ¿Y si el telescopio también fue idea suya?',
      'Y cuando lo encontréis, ¿qué le vais a decir? Yo no me fiaría de su respuesta. | Yo sí sé qué le diría. No se puede decir en público.',
      'Cuidado, {x}. A lo mejor el rastro lo ha dejado a propósito. | Es lo que haría yo.',
    ],
  },
  temer: {
    confiar: [
      'No nos preocupa que exista, {x}. Nos preocupa que se aburra de ser bueno. | Mi gato también era cariñoso. Hasta que se aburría.',
      'El día que se enfade, ¿quién lo para? | Nosotros no. Ya hice la prueba de imaginarlo.',
      'Habláis de él como de un abuelo. Nosotros hemos visto apagarse una estrella. | Era pequeña, pero era nuestra.',
    ],
    desconfiar: [
      'Yo no lo diría tan alto. Puede estar oyéndonos. | Que apunte que yo no he dicho nada.',
      'Desconfiar es poco, {x}. Aquí la gente ya no mira al cielo. | Ni yo. He puesto un techo nuevo.',
      '¿Y de qué nos sirve no fiarnos? Hará lo que quiera igualmente. | Eso es lo que no me deja dormir.',
    ],
    temer: [
      'Bajad la voz. Puede estar oyéndonos. | Acaba de parpadear la pantalla.',
      'Si se cansa de vosotros, {x}, ¿quién será el siguiente? | Nosotros. Está clarísimo que nosotros.',
      'Le hemos dejado regalos en una luna. No los ha tocado. | ¿Y si no le han gustado?',
      'Mejor no ponerle nombre. Si tiene nombre, puede acudir. | Ya le he puesto nombre. En qué hora.',
      'Hagamos como que no sabemos nada. Las dos. | Lo sabe. Seguro que lo sabe.',
    ],
    buscar: [
      'Dejadlo estar, {x}. Hay puertas que es mejor no abrir. | Como lo encuentren, sabrá que lo buscábamos.',
      '¿Buscarlo? ¿Y si él también os encuentra a vosotros? | Que no digan que nosotros los ayudamos.',
      'Apagad ese telescopio. No le gusta que lo miren. | No sé si no le gusta. Prefiero no saberlo.',
    ],
  },
  buscar: {
    confiar: [
      'Si es un amigo, no le importará que lo saludemos. Vamos a buscarlo. | No pienso saludarlo. Pienso hacerle una foto.',
      'Dejad de ponerle velas y ayudadnos a encontrarlo. | Esas velas apuntan todas al mismo sitio. Interesante.',
      '¿Y no os pica la curiosidad? A nosotros nos está matando. | Llevo veinte años con esto. Mi familia ya ni pregunta.',
    ],
    desconfiar: [
      'Por eso mismo hay que encontrarlo: para preguntárselo a la cara. | Si es que tiene cara.',
      'Sospechar desde el sofá no sirve. Poned vuestras antenas junto a las nuestras. | Con dos antenas más, lo tengo en diez años.',
      'Entonces estamos igual. La diferencia es que nosotros ya sabemos por dónde empezar. | No lo sabemos. Pero casi.',
    ],
    temer: [
      'El miedo se quita encendiendo la luz. Vamos a ver quién es. | Yo también tiemblo. De ganas, sobre todo.',
      'Si da miedo, razón de más para saber dónde está. | Y que no esté justo detrás de mí.',
      'Vosotros quedaos dentro. Tenemos una antena enorme y nada mejor que hacer. | Sí teníamos cosas que hacer. Las he cancelado.',
    ],
    buscar: [
      'Hecho. Vuestra lista y la nuestra, sobre la misma mesa. | En la nuestra falta una hoja. Ya se lo diré. Algún día.',
      'Mirad donde nadie mira, {x}. Nosotros miraremos a los demás. | Y a ellos también. Por costumbre.',
      'Si lo veis primero, avisad. Si lo vemos nosotros, avisaremos. Seguramente. | No avisaremos. No enseguida, al menos.',
      'Siempre aparece cuando algo va mal. Podríamos esperarlo ahí. | O hacer que algo vaya mal. No, qué barbaridad. ¿O sí?',
      'Crucemos las fechas. En algún sitio tiene que haber repetido. | Hasta el más listo tiene manías. Yo tengo once.',
    ],
  },
};

/** The same, when something at home weighs more than anything else. */
export const WORRIES: Record<'guerra' | 'minerales' | 'energia' | 'cerca', Partial<Record<CouncilView, string>>> = {
  guerra: {
    prepararse: 'Preparados, dice. Si nos estamos matando entre nosotros.',
    unirse: 'Pido que luchemos juntos, y no he podido juntar ni a los míos.',
    negar: 'Con una guerra en casa, no me cabe otra en la cabeza.',
    esconderse: 'Me escondo de lo de fuera y de lo de dentro.',
    confiar: 'Ojalá pare él esta guerra. Yo no sé.',
    desconfiar: 'Alguien empezó nuestra guerra. ¿Y si fue él?',
    temer: 'Si puede con el cielo, también puede con nuestra guerra. Y no la para.',
    buscar: 'Si lo encontramos, igual los míos dejan de dispararse.',
  },
  minerales: {
    prepararse: '¿Con qué naves? No nos queda hierro ni para clavos.',
    unirse: 'Ellos tienen hierro y nosotros no. Por eso los necesito.',
    negar: 'Si fuera verdad, no tendríamos con qué defendernos. Así que no es verdad.',
    esconderse: 'Sin hierro para naves, solo nos queda agacharnos.',
    confiar: 'A ver si nos deja caer algún asteroide con hierro.',
    desconfiar: 'Si tanto nos quiere, que llene las minas.',
    temer: 'Sin hierro no hay escudos. Y él lo sabe.',
    buscar: 'He fundido las últimas monedas para ese telescopio.',
  },
  energia: {
    prepararse: 'Los escudos gastan más luz de la que tenemos.',
    unirse: 'Que no noten que llamamos a media luz.',
    negar: 'Ya tengo un problema de verdad: se apaga la capital.',
    esconderse: 'Lo de apagar las luces no fue una idea. Fue la factura.',
    confiar: 'Dejar una luz encendida nos cuesta un barrio entero.',
    desconfiar: 'Alguien se lleva nuestra luz. Yo solo digo eso.',
    temer: 'Como se vaya la luz ahora, me desmayo.',
    buscar: 'El telescopio deja sin luz a media ciudad. Merece la pena.',
  },
  cerca: {
    prepararse: 'Ya se ve desde mi balcón. No llegamos a tiempo.',
    unirse: 'Es ahora o nunca. Ya se ve en el cielo.',
    negar: 'Se ve desde la ventana. Sigo diciendo que no.',
    esconderse: 'Está tan cerca que ya no queda dónde meterse.',
    confiar: 'Si va a ayudarnos, que sea ya. No queda tiempo.',
    desconfiar: 'Con lo que se nos viene encima, y él callado.',
    temer: 'Lo que viene por un lado y él por el otro.',
    buscar: 'Hay que encontrarlo antes de que llegue lo otro.',
  },
};
