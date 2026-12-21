/**
 * Qué tan grave podría ser un proyecto, y qué preguntar en la MIA.
 *
 * Dos partes, a propósito separadas:
 *  - `nivelDeImpacto`: reglas fijas y a la vista (tipo de proyecto, tamaño y
 *    árboles medidos). Nada de IA: el mismo aviso siempre da el mismo nivel y
 *    cada punto tiene su razón escrita. La usan la ficha y la función diaria.
 *  - `explicaImpacto`: Bedrock traduce eso a palabras sencillas y propone
 *    preguntas para la MIA. Se le dan los hechos (FICHAS, escritas y revisadas
 *    a mano) para que adapte, no para que invente.
 */
import type { Cenotes } from './cenotes';
import type { Entorno, Terreno } from './terreno';

type Ficha = {
  /** El tipo en inglés, para la interfaz. */
  en: string;
  /** Cuánto pesa el tipo de proyecto por sí solo: 0, 1 o 2 puntos. */
  peso: 0 | 1 | 2;
  /** La razón del peso, para la ficha (en inglés, como la interfaz). */
  porque: string;
  /** Impactos conocidos de este tipo de proyecto en Yucatán, para la IA. */
  hechos: string[];
};

// En Yucatán no hay ríos: el agua de lluvia y la que se tira se filtra por la
// roca caliza al acuífero, el mismo del que sale el agua de los pozos y los
// cenotes. Casi todo impacto termina en el agua de abajo.
const ACUIFERO =
  'El suelo de Yucatán es roca caliza con grietas y cenotes: lo que se tira al suelo llega rápido al agua del subsuelo, de donde sale el agua de los pozos.';

export const FICHAS: Record<string, Ficha> = {
  'granja porcícola': {
    en: 'pig farm',
    peso: 2,
    porque: 'Pig farms produce large amounts of manure and dirty water.',
    hechos: [
      'Miles de cerdos producen excremento y orina todos los días; se lava con agua y esa agua sucia se guarda en lagunas o biodigestores.',
      ACUIFERO,
      'Si una laguna se filtra o se desborda con la lluvia, contamina pozos y cenotes cercanos.',
      'Olores, moscas y uso de mucha agua del acuífero.',
    ],
  },
  'granja avícola': {
    en: 'poultry farm',
    peso: 1,
    porque: 'Poultry farms produce manure, smells and flies.',
    hechos: [
      'Decenas de miles de aves producen gallinaza; si se amontona o se tira sin control, contamina el suelo y el agua.',
      ACUIFERO,
      'Olores, moscas y aves muertas que hay que desechar.',
    ],
  },
  'banco de material': {
    en: 'quarry',
    peso: 2,
    porque: 'A quarry removes the forest and the rock for good.',
    hechos: [
      'Se quita toda la vegetación y el suelo, y se excava la roca: el terreno no vuelve a ser monte.',
      'Excavar acerca la superficie al agua del subsuelo y la deja más expuesta a la contaminación.',
      ACUIFERO,
      'Polvo, ruido, explosiones y paso de camiones pesados.',
    ],
  },
  'planta industrial': {
    en: 'industrial plant',
    peso: 2,
    porque: 'An industrial plant can produce waste and polluted water.',
    hechos: [
      'Según lo que produzca, puede generar aguas residuales, residuos peligrosos, humo o ruido.',
      ACUIFERO,
    ],
  },
  fraccionamiento: {
    en: 'housing development',
    peso: 1,
    porque:
      'A housing development clears the land and covers it with houses and streets.',
    hechos: [
      'Se desmonta el terreno para lotes, casas y calles.',
      'En muchas zonas de Yucatán no hay drenaje: las aguas negras de cada casa van a fosas o biodigestores que, mal hechos, filtran al subsuelo.',
      ACUIFERO,
      'Más gente significa más pozos sacando agua y más basura.',
    ],
  },
  'plaza comercial': {
    en: 'shopping center',
    peso: 1,
    porque: 'A shopping center paves over the land and produces wastewater.',
    hechos: [
      'Se desmonta y se pavimenta: la lluvia ya no se filtra donde caía y se junta en otros lados.',
      'Aguas residuales de locales y sanitarios, y basura.',
      ACUIFERO,
      'Más tráfico de autos.',
    ],
  },
  'tienda de autoservicio': {
    en: 'supermarket',
    peso: 0,
    porque: 'A store takes up little land compared with other projects.',
    hechos: [
      'Se desmonta y se pavimenta el terreno del edificio y el estacionamiento.',
      'Aguas residuales, basura y tráfico.',
      ACUIFERO,
    ],
  },
  hotel: {
    en: 'hotel',
    peso: 1,
    porque: 'A hotel uses a lot of water and produces wastewater.',
    hechos: [
      'Usa mucha agua y genera aguas residuales que hay que tratar.',
      'En la costa puede afectar dunas, manglares y playas donde anidan tortugas.',
      ACUIFERO,
    ],
  },
  gasolinera: {
    en: 'gas station',
    peso: 1,
    porque: 'A gas station stores fuel underground.',
    hechos: [
      'Los tanques de combustible van enterrados: una fuga contamina el agua del subsuelo por años.',
      ACUIFERO,
    ],
  },
  'parque solar': {
    en: 'solar farm',
    peso: 1,
    porque: 'A solar farm clears very large areas.',
    hechos: [
      'Para instalar los paneles se quita la vegetación de todo el terreno, muchas veces cientos de hectáreas de monte.',
      'Sin vegetación, la lluvia arrastra el suelo y la fauna pierde su refugio y sus pasos.',
      ACUIFERO,
    ],
  },
  infraestructura: {
    en: 'infrastructure',
    peso: 1,
    porque: 'Infrastructure works open up land and cover it with concrete.',
    hechos: [
      'Carreteras, vías, puertos y urbanizaciones desmontan una franja o un terreno completo y cambian por dónde corre el agua de lluvia.',
      'Las vías largas parten el monte en pedazos: la fauna ya no puede cruzar de un lado al otro.',
      ACUIFERO,
    ],
  },
  'desarrollo costero': {
    en: 'coastal development',
    peso: 1,
    porque: 'Building on the coast harms the dunes, mangroves and beach.',
    hechos: [
      'La duna costera y su vegetación frenan la erosión y protegen a los pueblos de las marejadas y los huracanes; construir sobre ella la debilita.',
      'Detrás de la costa de Yucatán hay ciénagas y manglares, protegidos por ley.',
      'En las playas de Yucatán anidan tortugas marinas; las luces y las construcciones las ahuyentan.',
      ACUIFERO,
    ],
  },
  otro: {
    en: 'project',
    peso: 1,
    porque: "It isn't clear what type of project this is.",
    hechos: [ACUIFERO],
  },
};

export const fichaDe = (tipo?: string | null) =>
  FICHAS[tipo?.trim().toLowerCase() ?? ''] ?? FICHAS.otro;

/** El tipo de proyecto en inglés; uno que no está en FICHAS, tal cual. */
export const tipoEnIngles = (tipo?: string | null) =>
  FICHAS[tipo?.trim().toLowerCase() ?? '']?.en ?? tipo ?? 'project';

export const NIVELES = ['bajo', 'medio', 'alto', 'muy alto'] as const;
export type Nivel = (typeof NIVELES)[number];

const haTxt = (n: number) =>
  n.toLocaleString('es-MX', { maximumFractionDigits: 1 });
const arboles = (c?: { clases: { clase: string; hectareas: number }[] }) =>
  c?.clases.find((x) => x.clase === 'arboles')?.hectareas ?? 0;

/**
 * Puntos: tipo (0-2) + tamaño (0-2) + árboles en juego (0-2) + manglar o
 * humedal (2) + cenotes (2 si hay uno dentro, 1 si hay uno a menos de 1 km).
 * 0-1 bajo, 2-3 medio, 4-5 alto, 6 o más muy alto.
 *
 * ponytail: umbrales elegidos por Kanan, no una norma oficial; la ficha lo
 * dice. Si un especialista los revisa, se cambian aquí y nada más.
 */
export function nivelDeImpacto(a: {
  tipoProyecto?: string | null;
  superficieM2?: number | null;
  terreno?: Terreno | null;
  cenotes?: Cenotes | null;
  entorno?: Entorno | null;
}): { nivel: Nivel; puntos: number; razones: string[] } {
  const ficha = fichaDe(a.tipoProyecto);
  let puntos = ficha.peso;
  const razones = ficha.peso ? [ficha.porque] : [];

  const ha = (a.superficieM2 ?? 0) / 10_000;
  if (ha >= 50) {
    puntos += 2;
    razones.push(`It is a very large site: ${haTxt(ha)} hectares.`);
  } else if (ha >= 10) {
    puntos += 1;
    razones.push(`It is a large site: ${haTxt(ha)} hectares.`);
  }

  const t = a.terreno;
  if (t) {
    const enJuego = arboles(t) + arboles(t.alrededor);
    if (enJuego >= 30) {
      puntos += 2;
      razones.push(
        `A lot of forest is at stake: ${haTxt(enJuego)} ha of trees on and around the site.`,
      );
    } else if (enJuego >= 5) {
      puntos += 1;
      razones.push(
        `Forest is at stake: ${haTxt(enJuego)} ha of trees on and around the site.`,
      );
    }
    const sensibles = t.clases.filter(
      (c) => c.clase === 'manglar' || c.clase === 'humedal',
    );
    if (sensibles.length) {
      puntos += 2;
      razones.push(
        'The satellite sees mangrove or wetland on the site, areas protected by law.',
      );
    }
  } else if (a.entorno) {
    // Proyecto federal: solo cuenta lo que la gaceta declara y lo que hay
    // en la zona; el estimado de árboles es una suposición y no suma.
    const e = a.entorno;
    const d = e.desmonteDeclaradoHa ?? 0;
    if (d >= 5) {
      puntos += d >= 30 ? 2 : 1;
      razones.push(
        `The gazette says the request is to clear ${haTxt(d)} ha${e.vegetacion ? ` of ${e.vegetacion}` : ''}.`,
      );
    }
    // Al menos 2 % de la zona: unos cuantos cuadros sueltos son ruido.
    const sensible = e.clases
      .filter((c) => c.clase === 'manglar' || c.clase === 'humedal')
      .reduce((s, c) => s + c.hectareas, 0);
    if (sensible / e.hectareasMedidas >= 0.02) {
      puntos += 1;
      razones.push(
        `The satellite sees mangrove or wetland within ${e.radioM / 1000} km of the approximate location.`,
      );
    }
    razones.push(
      'The exact site is not published: the level uses the type, the size and what the gazette says.',
    );
  } else {
    razones.push(
      "The site couldn't be measured: the level only uses the type and the size.",
    );
  }

  // Cenotes de una zona amplia (más de 1 km, proyectos federales) se
  // muestran, pero no suben el nivel: el terreno puede estar lejos de ellos.
  const c = a.cenotes && a.cenotes.radioM <= 1000 ? a.cenotes : null;
  if (c?.dentro) {
    puntos += 2;
    razones.push(
      c.dentro === 1
        ? 'There is a known cenote on the site.'
        : `There are ${c.dentro} known cenotes on the site.`,
    );
  } else if (c?.cerca) {
    puntos += 1;
    razones.push(
      c.cerca === 1
        ? `There is a known cenote within ${c.radioM / 1000} km of the site.`
        : `There are ${c.cerca} known cenotes within ${c.radioM / 1000} km of the site.`,
    );
  }

  const nivel: Nivel =
    puntos >= 6
      ? 'muy alto'
      : puntos >= 4
        ? 'alto'
        : puntos >= 2
          ? 'medio'
          : 'bajo';
  return { nivel, puntos, razones };
}

/** Partes de una MIA donde buscar cada respuesta: la IA solo elige de aquí. */
export const PARTES_MIA = [
  'Descripción del proyecto',
  'Descripción del sitio y su entorno',
  'Impactos identificados',
  'Medidas de prevención y mitigación',
  'Programa de vigilancia ambiental',
] as const;

export type Impacto = {
  explicacion: string;
  preguntas: { pregunta: string; dondeBuscar: (typeof PARTES_MIA)[number] }[];
  modelo: string;
  /**
   * Lo mismo en inglés, para la interfaz; las preguntas en el mismo orden.
   * Los escritos usan siempre las de español. Falta si la traducción falló.
   */
  en?: { explicacion: string; preguntas: string[] };
};

export const INSTRUCCIONES_TRADUCCION = `Translate this JSON from Mexican Spanish to plain, simple English for people with no technical background.

Return ONLY a JSON object with exactly the same shape: {"explicacion": "...", "preguntas": ["...", ...]}, with the same number of questions in the same order. No explanations, no code blocks.

Keep proper names as they are (places, cenotes, companies, project names). Keep the acronym MIA (Environmental Impact Statement). Keep every number and unit exactly as written. Do not add or remove information.`;

/** Valida la traducción; lanza si no corresponde al original. */
export function validaTraduccion(
  crudo: string,
  original: Impacto,
): NonNullable<Impacto['en']> {
  const json = crudo.slice(crudo.indexOf('{'), crudo.lastIndexOf('}') + 1);
  const r = JSON.parse(json || 'null') as Partial<Impacto['en']> | null;
  if (
    typeof r?.explicacion !== 'string' ||
    !r.explicacion.trim() ||
    !Array.isArray(r.preguntas) ||
    r.preguntas.length !== original.preguntas.length ||
    r.preguntas.some((p) => typeof p !== 'string' || !p.trim())
  )
    throw new Error(`Traducción inválida:\n${crudo}`);
  return {
    explicacion: r.explicacion.trim(),
    preguntas: r.preguntas.map((p) => p.trim()),
  };
}

export const INSTRUCCIONES_IMPACTO = `Eres un asistente que ayuda a vecinos de Yucatán a entender un proyecto que entra a consulta pública de impacto ambiental.

Recibes los datos de un aviso oficial, lo que midió el satélite en el terreno y una lista de HECHOS sobre ese tipo de proyecto.

Devuelve ÚNICAMENTE un objeto JSON, sin explicaciones y sin bloques de código:

{
  "explicacion": "de 2 a 3 frases cortas, en palabras que entienda cualquier persona, sobre qué se va a construir y qué le puede pasar al ambiente de ese lugar",
  "preguntas": [
    { "pregunta": "una pregunta concreta que la persona puede hacer o buscar al revisar la Manifestación de Impacto Ambiental (MIA)", "dondeBuscar": "una de: ${PARTES_MIA.join(' | ')}" }
  ]
}

Reglas estrictas:
- Usa solo los datos y los HECHOS que recibes. No inventes cifras, distancias, cenotes, especies ni lugares que no estén en los datos.
- Habla de lo que PUEDE pasar ("puede", "podría"), nunca afirmes que el proyecto causará un daño: eso lo decide la revisión de la MIA.
- No digas que el proyecto ya tiene medidas, que es seguro o que el daño se puede evitar: no lo sabes, eso viene en la MIA.
- Solo menciona cenotes si vienen en los datos ("Cenotes conocidos…"), con su nombre y distancia tal como vienen. Si no vienen, no digas que hay ni que no hay cenotes. Nunca inventes pozos o poblados "cercanos".
- De 4 a 6 preguntas. Cada una debe ser específica de ESTE proyecto: usa sus números (hectáreas, árboles) y su tipo. Nada genérico como "¿es bueno el proyecto?".
- Si hay árboles medidos dentro del terreno, una pregunta debe decir esas hectáreas y pedir cuántas se van a desmontar y cuántas se conservan.
- Si el texto del aviso da cantidades (casas, lotes, animales, locales), úsalas tal como vienen.
- Las preguntas deben poder responderse leyendo la MIA: cuánto se desmonta, qué se hace con el agua sucia, de dónde sale el agua, qué medidas se proponen, qué se vigila.
- "dondeBuscar" tiene que ser exactamente uno de los valores de la lista.
- Español de México, sin tecnicismos; si usas uno (por ejemplo "acuífero"), explícalo en la misma frase.`;

export function datosParaImpacto(a: {
  tipoProyecto?: string | null;
  nombreProyecto?: string | null;
  descripcion?: string | null;
  municipio?: string | null;
  localidad?: string | null;
  superficieM2?: number | null;
  terreno?: Terreno | null;
  cenotes?: Cenotes | null;
  entorno?: Entorno | null;
  textoOriginal?: string | null;
}) {
  const t = a.terreno;
  const c = a.cenotes;
  const e = a.entorno;
  const lineas = [
    `Tipo de proyecto: ${a.tipoProyecto ?? 'desconocido'}`,
    a.nombreProyecto && `Nombre: ${a.nombreProyecto}`,
    a.descripcion && `Descripción: ${a.descripcion}`,
    `Lugar: ${[a.localidad, a.municipio].filter(Boolean).join(', ')}, Yucatán`,
    a.superficieM2 != null &&
      `Superficie según el aviso: ${haTxt(a.superficieM2 / 10_000)} ha`,
    t && `Árboles medidos dentro del terreno: ${haTxt(arboles(t))} ha`,
    t
      ? `Satélite, dentro del terreno: ${t.clases.map((c) => `${c.clase} ${haTxt(c.hectareas)} ha`).join(', ')}`
      : e
        ? `El terreno exacto no se publica. Satélite, en ${e.radioM / 1000} km alrededor del centro de ${e.lugar} (zona, no el terreno): ${e.clases.map((c) => `${c.clase} ${Math.round((c.hectareas / e.hectareasMedidas) * 100)} %`).join(', ')}`
        : 'El terreno no se pudo medir con satélite.',
    e?.desmonteDeclaradoHa &&
      `La gaceta declara cambio de uso de suelo forestal en ${haTxt(e.desmonteDeclaradoHa)} ha${e.vegetacion ? ` de ${e.vegetacion}` : ''}`,
    t?.alrededor &&
      `Satélite, franja de ${t.alrededor.distanciaM} m alrededor: ${haTxt(arboles(t.alrededor))} ha de árboles`,
    c?.lista.length &&
      `Cenotes conocidos ${c.desdePunto ? `a menos de ${c.radioM} m del punto aproximado` : `dentro del terreno o a menos de ${c.radioM} m`}: ${c.lista
        .slice(0, 8)
        .map((x) =>
          x.distanciaM
            ? `${x.nombre} (a ${x.distanciaM} m)`
            : `${x.nombre} (dentro)`,
        )
        .join(', ')}`,
    `HECHOS sobre este tipo de proyecto:\n- ${fichaDe(a.tipoProyecto).hechos.join('\n- ')}`,
    a.textoOriginal &&
      `Texto del aviso (OCR):\n${a.textoOriginal.slice(0, 4000)}`,
  ];
  return lineas.filter(Boolean).join('\n');
}

/** Valida lo que devolvió el modelo; lanza si no sirve, para no guardar basura. */
export function validaImpacto(crudo: string, modelo: string): Impacto {
  const json = crudo.slice(crudo.indexOf('{'), crudo.lastIndexOf('}') + 1);
  if (!json) throw new Error(`El modelo no devolvió JSON:\n${crudo}`);
  const r = JSON.parse(json) as Partial<Impacto>;
  const preguntas = (r.preguntas ?? []).filter(
    (p) =>
      typeof p?.pregunta === 'string' &&
      p.pregunta.trim() &&
      (PARTES_MIA as readonly string[]).includes(p.dondeBuscar),
  );
  if (typeof r.explicacion !== 'string' || !r.explicacion.trim())
    throw new Error(`Sin explicación:\n${json}`);
  if (preguntas.length < 3) throw new Error(`Muy pocas preguntas:\n${json}`);
  return {
    explicacion: r.explicacion.trim(),
    preguntas: preguntas.slice(0, 6),
    modelo,
  };
}
