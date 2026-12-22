/**
 * Proyectos federales en Yucatán, de la Gaceta Ecológica de Semarnat.
 *
 * Semarnat publica cada semana la lista de proyectos que entran a evaluación
 * de impacto ambiental federal (Tren Maya, parques solares, la costa,
 * desmontes de selva). Desde esa publicación, cualquier persona de la
 * comunidad tiene 10 días para pedir por escrito una consulta pública
 * (Reglamento de la LGEEPA en materia de impacto ambiental, art. 40). Si nadie
 * la pide, no hay consulta.
 *
 * Lo que este código sabe de la gaceta, visto en las 62 de 2026:
 *  - es PDF con texto (sin OCR) y su número sigue un orden: 0001-26, 0002-26…;
 *    una que aún no sale responde 404;
 *  - trae secciones numeradas: proyectos «INGRESADOS» (en la DGIRA, en las
 *    oficinas de representación y trámites unificados de cambio de uso de
 *    suelo) y «RESOLUTIVOS». Solo las de ingresados abren el plazo;
 *  - cada renglón empieza con su número y la entidad («41 YUCATÁN PROGRESO
 *    31YU2026TD115 …») y sigue con una descripción larga en mayúsculas;
 *  - no trae coordenadas: solo el municipio y, a veces en la descripción, la
 *    localidad («localidad de Chablekal») y cuánto monte se desmontará.
 */
import { extractText, getDocumentProxy } from 'unpdf';
import { ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { bedrock, esPdf, MODELO_IMPACTO, reintenta } from './diario-oficial';
import { fechaLimiteHabil } from './dias-inhabiles';
import municipios from './municipios.json';
import localidades from './localidades.json';

export const urlGaceta = (anio: number, n: number) =>
  `https://sinat.semarnat.gob.mx:8443/Gacetas/archivos${anio}/gaceta_${String(n).padStart(4, '0')}-${String(anio).slice(2)}.pdf`;

/** Días para pedir la consulta pública federal (art. 40 del Reglamento). */
export const DIAS_CONSULTA_FEDERAL = 10;

const CLAVE = /\b31YU\d{4}[A-Z]{1,3}\d{3,4}\b/;
const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export type FilaGaceta = { pagina: number; clave: string; texto: string };

/** Fecha de la gaceta: «Ciudad de México[, a] 10 de diciembre de 2026». */
export function fechaDeGaceta(texto: string) {
  const m = texto.match(
    /Ciudad de México,?\s*(?:a\s+)?(\d{1,2}) de ([a-zé]+) de (\d{4})/i,
  );
  const mes = m ? MESES.indexOf(m[2].toLowerCase()) + 1 : 0;
  if (!m || !mes) return null;
  return `${m[3]}-${String(mes).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/**
 * Los renglones de Yucatán en secciones de proyectos ingresados. Un renglón
 * termina donde empieza el siguiente número (n + 1), una sección nueva o el
 * fin de la gaceta; si cruza de página, se queda con todo el texto.
 */
export function filasDeYucatan(paginas: string[]): FilaGaceta[] {
  const marcado = paginas
    .map((t, i) => `\n@@PAGINA ${i + 1}@@\n${t}`)
    .join('\n');
  const filas: FilaGaceta[] = [];
  const secciones = marcado.split(
    /\n(?=\d\)\s*(?:PROYECTOS|RESOLUTIVOS|TR[ÁA]MITES))/,
  );
  let pagina = 1;
  for (const seccion of secciones) {
    const marcas = [...seccion.matchAll(/@@PAGINA (\d+)@@/g)];
    const paginaDe = (pos: number) => {
      let p = pagina;
      for (const m of marcas) if (m.index! <= pos) p = Number(m[1]);
      return p;
    };
    if (/^\d\)\s*[^\n]*INGRESAD/.test(seccion)) {
      for (const m of seccion.matchAll(/\n(\d+) YUCAT[ÁA]N /g)) {
        const n = Number(m[1]);
        const resto = seccion.slice(m.index! + 1);
        const fin = resto.search(new RegExp(`\\n${n + 1} [A-ZÁÉÍÓÚÑ]`));
        let texto = (fin > 0 ? resto.slice(0, fin) : resto)
          .replace(/@@PAGINA \d+@@/g, '')
          .trim();
        // El último renglón de una página no debe llevarse el pie ni lo que
        // sigue (una fe de erratas de otro estado, por ejemplo).
        const pie = texto.search(
          /Ciudad de México,?\s*(?:a\s+)?\d{1,2} de [a-zé]+ de \d{4}|Avenida Ejército Nacional/i,
        );
        if (pie > 0) texto = texto.slice(0, pie).trim();
        const clave = texto.match(CLAVE)?.[0];
        if (clave) filas.push({ pagina: paginaDe(m.index!), clave, texto });
      }
    }
    if (marcas.length) pagina = Number(marcas.at(-1)![1]);
  }
  return filas;
}

const quitaAcentos = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Nombre del municipio como lo escribe INEGI, y su cabecera [lng, lat]. */
export function municipioDe(nombre?: string | null) {
  const buscado = quitaAcentos(nombre ?? '');
  const hallado = Object.entries(municipios as Record<string, number[]>).find(
    ([n]) => quitaAcentos(n) === buscado,
  );
  return hallado
    ? { nombre: hallado[0], centro: hallado[1] as [number, number] }
    : null;
}

const LOCALIDADES = localidades as unknown as Record<
  string,
  Record<string, [number, number]>
>;

/**
 * El punto más cercano que se puede dar: el centro de la localidad que dice
 * la descripción o, si no, la cabecera del municipio. Si la localidad no está
 * en el municipio del renglón pero el texto nombra otro municipio donde sí
 * está (la gaceta a veces se equivoca de columna), se usa ese.
 */
export function ubicacionDe(
  municipio: { nombre: string; centro: [number, number] },
  localidad: string | null | undefined,
  texto: string,
) {
  const buscada = quitaAcentos(
    (localidad ?? '').replace(
      /^(localidad|comisar[íi]a|colonia|ejido|puerto|poblado|pueblo)( de)?\s+/i,
      '',
    ),
  );
  if (buscada) {
    const en = (mun: string) =>
      Object.entries(LOCALIDADES[mun] ?? {}).find(
        ([n]) => quitaAcentos(n) === buscada,
      );
    const propia = en(municipio.nombre);
    if (propia)
      return {
        municipio: municipio.nombre,
        localidad: propia[0],
        centro: propia[1],
        sobre: 'localidad' as const,
      };
    const textoSin = quitaAcentos(texto);
    for (const mun of Object.keys(LOCALIDADES)) {
      const otra = en(mun);
      if (otra && textoSin.includes(`municipio de ${quitaAcentos(mun)}`))
        return {
          municipio: mun,
          localidad: otra[0],
          centro: otra[1],
          sobre: 'localidad' as const,
        };
    }
  }
  return {
    municipio: municipio.nombre,
    localidad: null,
    centro: municipio.centro,
    sobre: 'municipio' as const,
  };
}

/**
 * Lo que el renglón declara que se desmontará: «cambio de uso del suelo de
 * áreas forestales, en una superficie de 51.30 ha, con vegetación de tipo
 * selva baja caducifolia». Sin esa frase con su cifra, nada.
 */
export function desmonteDelTexto(texto: string) {
  const t = texto.replace(/\s+/g, ' ');
  const m = t.match(
    /CAMBIO DE USO DEL? SUELO[^.]{0,160}?SUPERFICIE (?:TOTAL )?(?:DE )?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(HA\b|HECT[ÁA]REAS|M2|M²)/i,
  );
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  const ha = /^H/i.test(m[2]) ? n : n / 10_000;
  const v = t
    .slice(m.index! + m[0].length, m.index! + m[0].length + 200)
    .match(
      /VEGETACI[ÓO]N (?:DE TIPO )?([A-ZÁÉÍÓÚÑ ]+?)(?=[,.;]| PARA | EN | CON )/i,
    );
  return {
    hectareas: Math.round(ha * 100) / 100,
    vegetacion: v ? v[1].trim().toLowerCase() : null,
  };
}

export const INSTRUCCIONES_GACETA = `Recibes un renglón de la Gaceta Ecológica de Semarnat: un proyecto de Yucatán que entró a evaluación de impacto ambiental federal.

El renglón trae, en este orden: número, entidad (YUCATÁN), municipio, clave (31YU…), PROMOVENTE (quien solicita: una persona, empresa, fideicomiso o dependencia), NOMBRE DEL PROYECTO, modalidad (MIA PARTICULAR, MIA REGIONAL, TRÁMITE UNIFICADO…), fecha de ingreso y, al final, una descripción larga. El promovente y el nombre del proyecto son cosas distintas: no los confundas.

Devuelve ÚNICAMENTE un objeto JSON, sin explicaciones y sin bloques de código:

{
  "municipio": "municipio de Yucatán, con mayúsculas y acentos normales (por ejemplo Progreso, Ucú, Tizimín)",
  "promovente": "quien solicita, copiado como viene",
  "nombreProyecto": "el nombre del proyecto (lo que va después del promovente y antes de la modalidad), copiado como viene",
  "localidad": "la localidad, comisaría, colonia o ejido donde está el proyecto, si la descripción lo dice (por ejemplo Chablekal, Chelem, Sisal); solo el nombre, sin «localidad de»; null si no lo dice",
  "modalidad": "MIA particular, MIA regional, trámite unificado u otra, como venga",
  "tipoProyecto": "EXACTAMENTE una de estas categorías (solo el nombre, sin lo que va entre paréntesis), en minúsculas: fraccionamiento (vivienda, lotes), plaza comercial, tienda de autoservicio, granja porcícola, granja avícola, banco de material, hotel, gasolinera, planta industrial, parque solar, infraestructura (carreteras, vías de tren, puertos, líneas eléctricas, urbanización), desarrollo costero (casas, edificios o cabañas en la costa), otro",
  "descripcion": "una frase sencilla, en español normal (no en mayúsculas), con lo que se pretende hacer"
}

Reglas estrictas:
- Si un dato no aparece, pon null. NUNCA lo inventes.
`;

export type ProyectoGaceta = {
  clave: string;
  municipio: string | null;
  localidad?: string | null;
  promovente: string | null;
  nombreProyecto: string | null;
  modalidad: string | null;
  tipoProyecto: string | null;
  descripcion: string | null;
  superficieM2?: number | null;
};

/** Un renglón a la vez: si el modelo falla con uno, los demás se guardan. */
async function extraeProyecto(fila: FilaGaceta): Promise<ProyectoGaceta> {
  const r = await bedrock.send(
    new ConverseCommand({
      // Lite: Micro inventaba categorías fuera de la lista.
      modelId: MODELO_IMPACTO,
      system: [{ text: INSTRUCCIONES_GACETA }],
      messages: [{ role: 'user', content: [{ text: fila.texto }] }],
      inferenceConfig: { maxTokens: 800, temperature: 0 },
    }),
  );
  const crudo = r.output?.message?.content?.[0]?.text ?? '';
  const json = crudo.slice(crudo.indexOf('{'), crudo.lastIndexOf('}') + 1);
  if (!json) throw new Error(`Bedrock no devolvió JSON:\n${crudo}`);
  const p = JSON.parse(json) as ProyectoGaceta;
  // La clave sale del renglón, nunca del modelo.
  return limpiaProyecto({ ...p, clave: fila.clave }, fila.texto);
}

/**
 * Superficies que el renglón dice de verdad, en m²: «51.30 HA» → 513,000;
 * «887.85 M2» → 887.85. La gaceta usa coma de miles y punto decimal.
 */
export function superficiesDelTexto(texto: string) {
  const r: number[] = [];
  for (const m of texto.matchAll(
    /(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(HA\b|HECT[ÁA]REAS|M2|M²|METROS CUADRADOS)/gi,
  )) {
    // Solo cifras que hablan del terreno, no «8 departamentos de 185 m2».
    const antes = texto.slice(Math.max(0, m.index! - 80), m.index);
    if (!/SUPERI?FICIE|PREDIO|POL[ÍI]GONO|TERRENO/i.test(antes)) continue;
    const n = Number(m[1].replace(/,/g, ''));
    r.push(/^H/i.test(m[2]) ? n * 10_000 : n);
  }
  return r;
}

const CATEGORIAS = [
  'fraccionamiento',
  'plaza comercial',
  'tienda de autoservicio',
  'granja porcícola',
  'granja avícola',
  'banco de material',
  'hotel',
  'gasolinera',
  'planta industrial',
  'parque solar',
  'infraestructura',
  'desarrollo costero',
  'otro',
];

const mayuscula = (s: string | null) =>
  s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

/** Lo que el modelo devolvió, limpio y comprobado contra el renglón. */
export function limpiaProyecto(
  p: ProyectoGaceta,
  texto: string,
): ProyectoGaceta {
  // El modelo a veces copia la explicación de la categoría: «infraestructura (carreteras…)».
  const crudo = quitaAcentos(p.tipoProyecto?.split('(')[0] ?? '');
  // Y a veces quita acentos («granja avicola»): se lleva a la categoría tal
  // como la conoce impacto.ts, o a «otro».
  const tipo = crudo
    ? (CATEGORIAS.find((c) => quitaAcentos(c) === crudo) ?? 'otro')
    : null;
  // La superficie no se le pide al modelo: confundía la coma de miles y
  // tomaba la huella de construcción. Se toma la mayor que el renglón dice,
  // que es la del predio (o la del cambio de uso de suelo).
  const sup = Math.max(0, ...superficiesDelTexto(texto)) || null;
  return {
    ...p,
    tipoProyecto: tipo,
    nombreProyecto: mayuscula(p.nombreProyecto),
    descripcion: mayuscula(p.descripcion),
    superficieM2: sup,
  };
}

export type AvisoFederal = ProyectoGaceta & {
  municipio: string;
  localidad: string | null;
  sobre: 'localidad' | 'municipio';
  desmonte: ReturnType<typeof desmonteDelTexto>;
  lat: number;
  lng: number;
  fechaPublicacion: string;
  fechaLimite: string;
  pdfUrl: string;
  pagina: number;
  textoOriginal: string;
};

/**
 * Una gaceta completa: null si aún no se publica (404 o no es PDF); [] si no
 * trae proyectos de Yucatán.
 */
export async function avisosDeGaceta(
  anio: number,
  n: number,
  registra: (mensaje: string) => void = () => {},
): Promise<AvisoFederal[] | null> {
  const url = urlGaceta(anio, n);
  const r = await reintenta(`gaceta ${n}-${anio}`, 3, () =>
    fetch(url, { signal: AbortSignal.timeout(60_000) }),
  );
  if (!r.ok) return null;
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (!esPdf(bytes)) return null;

  const { text } = await extractText(await getDocumentProxy(bytes), {
    mergePages: false,
  });
  const fecha = fechaDeGaceta(text[0] ?? '') ?? fechaDeGaceta(text.join('\n'));
  if (!fecha) throw new Error(`No encontré la fecha de ${url}`);
  const filas = filasDeYucatan(text);
  registra(
    `Gaceta ${n}-${anio} (${fecha}): ${filas.length} proyecto(s) de Yucatán`,
  );
  if (!filas.length) return [];

  const { fecha: fechaLimite } = fechaLimiteHabil(fecha, DIAS_CONSULTA_FEDERAL);
  const avisos: AvisoFederal[] = [];
  for (const fila of filas) {
    let p: ProyectoGaceta;
    try {
      p = await reintenta(
        `renglón ${fila.clave}`,
        2,
        () => extraeProyecto(fila),
        registra,
      );
    } catch (e) {
      registra(
        `  ${fila.clave}: no se pudo leer, se omite (${e instanceof Error ? e.message : e})`,
      );
      continue;
    }
    // El municipio sale del renglón; si el modelo lo escribió raro, del texto.
    const m =
      municipioDe(p.municipio) ??
      municipioDe(fila.texto.match(/YUCAT[ÁA]N\s+(.+?)\s+31YU/)?.[1]);
    if (!m) {
      registra(
        `  ${p.clave}: municipio «${p.municipio}» no está en el catálogo`,
      );
      continue;
    }
    const u = ubicacionDe(m, p.localidad, fila.texto);
    avisos.push({
      ...p,
      municipio: u.municipio,
      localidad: u.localidad,
      sobre: u.sobre,
      desmonte: desmonteDelTexto(fila.texto),
      lng: u.centro[0],
      lat: u.centro[1],
      fechaPublicacion: fecha,
      fechaLimite,
      pdfUrl: url,
      pagina: fila.pagina,
      textoOriginal: fila.texto,
    });
  }
  return avisos;
}
