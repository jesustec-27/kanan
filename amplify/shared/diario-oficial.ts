/**
 * Del Diario Oficial del Estado de Yucatán a avisos en JSON.
 *
 * Lo usan la función diaria (amplify/functions/ingesta-diaria) y la prueba de
 * regresión (scripts/prueba-datos/prueba-aviso.ts): una sola implementación,
 * para que el prompt que se prueba sea el que corre en producción.
 *
 * Lo que este código sabe del Diario Oficial, aprendido de 9 ediciones reales
 * (ver docs/arquitectura.md):
 *  - un día puede tener varias ediciones y el aviso no siempre va en la primera;
 *  - el sitio responde 200 con HTML cuando el PDF no existe;
 *  - el renglón del sumario viene en singular o en plural;
 *  - una edición puede traer varios avisos, de dos páginas cada uno;
 *  - solo las páginas del aviso están escaneadas: el sumario se lee sin OCR.
 */
import { PDFDocument } from 'pdf-lib';
import { extractText, getDocumentProxy } from 'unpdf';
import {
  DetectDocumentTextCommand,
  TextractClient,
} from '@aws-sdk/client-textract';
import {
  BedrockRuntimeClient,
  ConverseCommand,
} from '@aws-sdk/client-bedrock-runtime';
import proj4 from 'proj4';
import { fechaLimiteHabil } from './dias-inhabiles';

const REGION = process.env.AWS_REGION ?? 'us-east-1';
export const MODELO_BEDROCK =
  process.env.MODELO_BEDROCK ?? 'amazon.nova-micro-v1:0';

// Singular con un aviso, plural cuando la edición trae varios.
const RENGLON_SDS = /SE OTORGAN? PLAZOS? PARA CONSULTAS? P[ÚU]BLICAS?/i;

// Yucatán cae en la zona UTM 16 norte.
const UTM16N = '+proj=utm +zone=16 +datum=WGS84 +units=m +no_defs';

const textract = new TextractClient({ region: REGION });
const bedrock = new BedrockRuntimeClient({ region: REGION });

export type Vertice = { x: number; y: number };

export type AvisoExtraido = {
  paginaInicio?: number;
  tipoProyecto?: string | null;
  nombreProyecto?: string | null;
  descripcion?: string | null;
  promovente?: string | null;
  municipio?: string | null;
  localidad?: string | null;
  tablajes?: string[] | null;
  superficieM2?: number | null;
  coordenadasUtm?: Vertice[] | null;
  diasPlazo?: number | null;
  expediente?: string | null;
  confianza?: string | null;
};

export const urlEdicion = (fecha: string, n: number) =>
  `https://www.yucatan.gob.mx/docs/diario_oficial/diarios/${fecha.slice(0, 4)}/${fecha}_${n}.pdf`;

/**
 * Reintenta una operación de red o de modelo. Una falla pasajera no puede
 * costarle a nadie el plazo de su aviso: la corrida es una vez al día y nadie
 * está mirando cuando ocurre.
 */
async function reintenta<T>(
  que: string,
  intentos: number,
  operacion: () => Promise<T>,
  registra: (mensaje: string) => void = () => {},
): Promise<T> {
  let ultima: unknown;
  for (let i = 1; i <= intentos; i++) {
    try {
      return await operacion();
    } catch (e) {
      ultima = e;
      registra(
        `  ${que}: intento ${i} de ${intentos} falló (${e instanceof Error ? e.message : e})`,
      );
      if (i < intentos) await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
  throw ultima;
}

/** El sitio responde 200 con una página HTML cuando el archivo no existe. */
const esPdf = (bytes: Uint8Array) =>
  new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-';

/** Todas las ediciones del día: _1, _2… El aviso no siempre está en la primera. */
export async function descargaEdiciones(fecha: string) {
  const ediciones: { url: string; n: number; bytes: Uint8Array }[] = [];
  for (let n = 1; n <= 5; n++) {
    const url = urlEdicion(fecha, n);
    const r = await reintenta(`descarga de ${fecha}_${n}`, 3, () => fetch(url));
    if (!r.ok) continue;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (!esPdf(bytes)) continue;
    ediciones.push({ url, n, bytes });
  }
  return ediciones;
}

/**
 * Páginas del aviso según el sumario: del renglón de la SDS hasta la página
 * anterior al siguiente renglón.
 */
export async function paginasDelAviso(bytes: Uint8Array) {
  // slice() copia: pdf.js se adueña del buffer que recibe y lo deja inservible.
  const pdf = await getDocumentProxy(bytes.slice());
  const { text } = await extractText(pdf, { mergePages: false });
  const sumario = text.slice(0, 6).join('\n');

  // Cada renglón del sumario termina en puntos suspensivos y su página.
  const renglones = [...sumario.matchAll(/\.{3,}\s*(\d+)/g)];
  const i = renglones.findIndex((m) =>
    RENGLON_SDS.test(sumario.slice(Math.max(0, m.index - 200), m.index)),
  );
  if (i === -1) return null;

  const inicio = Number(renglones[i][1]);
  const siguiente = renglones[i + 1] ? Number(renglones[i + 1][1]) : inicio + 2;
  return {
    inicio,
    fin: Math.min(Math.max(siguiente - 1, inicio), pdf.numPages),
  };
}

/** Textract sin S3: se recorta la página a un PDF de una hoja y se manda en bytes. */
export async function ocr(bytes: Uint8Array, pagina: number) {
  const origen = await PDFDocument.load(bytes);
  const hoja = await PDFDocument.create();
  const [p] = await hoja.copyPages(origen, [pagina - 1]);
  hoja.addPage(p);
  const r = await textract.send(
    new DetectDocumentTextCommand({ Document: { Bytes: await hoja.save() } }),
  );
  return (r.Blocks ?? [])
    .filter((b) => b.BlockType === 'LINE')
    .map((b) => b.Text)
    .join('\n');
}

export const INSTRUCCIONES = `Eres un asistente que convierte avisos oficiales en datos.
Recibes el texto, extraído por OCR, de un aviso de consulta pública de impacto
ambiental publicado por la Secretaría de Desarrollo Sustentable de Yucatán.

El texto puede contener VARIOS avisos: uno por cada número de expediente. Cada
página viene marcada con "===== PÁGINA n =====".

Devuelve ÚNICAMENTE un objeto JSON, sin explicaciones y sin bloques de código, con
un elemento en "avisos" por cada expediente distinto que encuentres:

{ "avisos": [
{
  "paginaInicio": número de página donde empieza ese aviso,
  "tipoProyecto": "una sola de estas categorías, en minúsculas: fraccionamiento (vivienda, lotes), plaza comercial (locales, bodegas, oficinas), tienda de autoservicio, granja porcícola, granja avícola, banco de material, hotel, gasolinera, planta industrial, otro",
  "descripcion": "una frase con lo que se pretende hacer",
  "nombreProyecto": "nombre del proyecto que el aviso pone entre comillas, copiado sin las comillas, o null",
  "promovente": "persona o empresa que solicita, o null",
  "municipio": "municipio de Yucatán",
  "localidad": "localidad, comisaría o colonia, o null",
  "tablajes": ["números de tablaje catastral tal como aparecen"],
  "expediente": "número de expediente",
  "diasPlazo": número de días hábiles del plazo,
  "coordenadasUtm": [{"x": número, "y": número}],
  "superficieM2": número de metros cuadrados de la superficie total, o null,
  "confianza": "alta | media | baja: qué tan legible venía el texto"
}
] }

Reglas estrictas:
- Si un dato no aparece en el texto, pon null. NUNCA lo inventes ni lo deduzcas.
- Copia el expediente exactamente como está escrito: el formato varía ("007/2026", "MIA-169/2025"), no lo normalices.
- El OCR puede traer errores de números; no los corrijas, cópialos tal cual.
- En "coordenadasUtm" van TODOS los vértices de la tabla de coordenadas, en orden.
  Con ellos se ubica el proyecto en el mapa, así que no omitas ninguno.
- Un aviso puede ocupar dos páginas: el nombre y la ubicación suelen estar en la
  primera y el expediente en la segunda. No los separes en dos avisos.
- La ubicación del proyecto es solo la que sigue a "pretendida ubicación".
- Dos direcciones del aviso NO son la ubicación del proyecto y hay que ignorarlas:
  el pie de página de la Secretaría ("Calle 64 núm. 437 ... Col. Centro ... Mérida")
  y el domicilio donde se consulta la Manifestación ("oficinas de esta Dependencia").
  Si el proyecto no trae localidad propia, "localidad" va en null.
- "localidad" lleva solo el nombre del lugar (localidad, comisaría o colonia). Si el
  aviso únicamente da una dirección de calles y números, pon null.
- "tipoProyecto" tiene que concordar con la descripción que tú mismo escribes: si son
  locales comerciales o bodegas no es un fraccionamiento, y si son lotes o viviendas
  no es una plaza comercial. Decide por lo que el aviso dice que se va a construir.`;

export async function extraeAvisos(texto: string): Promise<AvisoExtraido[]> {
  const r = await bedrock.send(
    new ConverseCommand({
      modelId: MODELO_BEDROCK,
      system: [{ text: INSTRUCCIONES }],
      messages: [{ role: 'user', content: [{ text: texto }] }],
      inferenceConfig: { maxTokens: 3000, temperature: 0 },
    }),
  );
  const crudo = r.output?.message?.content?.[0]?.text ?? '';
  const json = crudo.slice(crudo.indexOf('{'), crudo.lastIndexOf('}') + 1);
  if (!json) throw new Error(`Bedrock no devolvió JSON:\n${crudo}`);
  const { avisos } = JSON.parse(json) as { avisos?: AvisoExtraido[] };
  if (!avisos?.length)
    throw new Error(`Bedrock no encontró ningún aviso:\n${json}`);
  return avisos.map(limpia);
}

/**
 * El modelo a veces devuelve la palabra "null" como texto en vez de un nulo de
 * JSON, y eso terminaba guardado como la localidad del proyecto.
 */
const vacio = (v: unknown) =>
  typeof v === 'string' &&
  ['null', 'none', 'n/a', 'na', '-', ''].includes(v.trim().toLowerCase());

function limpia(aviso: AvisoExtraido): AvisoExtraido {
  const salida = { ...aviso };
  for (const [clave, valor] of Object.entries(salida)) {
    if (vacio(valor)) (salida as Record<string, unknown>)[clave] = null;
  }
  // El pie de página de la Secretaría dice "Col. Centro" y a veces se cuela
  // como localidad del proyecto, aunque el prompt lo prohíba. Se descarta: el
  // municipio, que es lo que importa para las alertas, sigue siendo correcto, y
  // vale más quedarse sin localidad que mostrar una falsa.
  if (
    typeof salida.localidad === 'string' &&
    /^(col\.?\s*)?centro$/i.test(salida.localidad.trim())
  ) {
    salida.localidad = null;
  }
  if (Array.isArray(salida.tablajes)) {
    const limpios = salida.tablajes.filter((v) => !vacio(v));
    salida.tablajes = limpios.length ? limpios : null;
  }
  return salida;
}

/**
 * Rango de la zona UTM 16N dentro de Yucatán. Las dos franjas no se traslapan,
 * así que sirven para saber si un número es coordenada este o norte, y para
 * reconocer cuándo el OCR movió el punto decimal.
 */
const ESTE_MIN = 150_000;
const ESTE_MAX = 500_000;
const NORTE_MIN = 2_150_000;
const NORTE_MAX = 2_460_000;

const esEste = (v: number) => v >= ESTE_MIN && v <= ESTE_MAX;
const esNorte = (v: number) => v >= NORTE_MIN && v <= NORTE_MAX;

/**
 * Pares de escalas a probar, del ajuste más pequeño al más grande: primero sin
 * tocar nada, y solo después moviendo el punto decimal.
 */
const PARES: [number, number][] = (() => {
  const escalas = [1, 10, 100, 1000, 0.1, 0.01, 0.001];
  const distorsion = (f: number) => Math.abs(Math.log10(f));
  return escalas
    .flatMap((fa) => escalas.map((fb) => [fa, fb] as [number, number]))
    .sort(
      (a, b) =>
        distorsion(a[0]) +
        distorsion(a[1]) -
        (distorsion(b[0]) + distorsion(b[1])),
    );
})();

/**
 * Acomoda un par de números a coordenadas creíbles.
 *
 * Los avisos escriben las coordenadas con coma de miles ("221,993.18") y el OCR
 * las devuelve de cuatro maneras distintas, todas vistas en avisos reales:
 *  - bien: 221993.18;
 *  - la coma se vuelve punto decimal: 221.99318;
 *  - el punto decimal desaparece: 23885268 por 238852.68;
 *  - las columnas vienen al revés, con la coordenada norte en X.
 *
 * El orden en que se prueba importa. Un mismo par admite a veces dos lecturas
 * válidas, una de ellas con las columnas invertidas: 23885268 dividido entre 10
 * parece coordenada norte, y entonces el par entero se lee al revés y el punto
 * sale 56 km más al norte. Por eso primero se agota el orden normal de las
 * columnas, con el ajuste de escala más pequeño, y solo si ninguno cuadra se
 * considera que vienen invertidas.
 */
function acomodaVertice(a: number, b: number): Vertice | null {
  for (const [fa, fb] of PARES) {
    const x = a * fa;
    const y = b * fb;
    if (esEste(x) && esNorte(y)) return { x, y };
  }
  for (const [fa, fb] of PARES) {
    const x = a * fa;
    const y = b * fb;
    if (esEste(y) && esNorte(x)) return { x: y, y: x };
  }
  return null;
}

const mediana = (valores: number[]) => {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2
    ? orden[medio]
    : (orden[medio - 1] + orden[medio]) / 2;
};

/**
 * Centro del proyecto en latitud y longitud, a partir de los vértices UTM.
 *
 * Se usa la mediana y no el promedio porque un solo vértice con un dígito de
 * más (2205434 por 225434, visto en un aviso real) arrastra el promedio
 * kilómetros. Devuelve null si no queda ningún vértice utilizable: sin
 * ubicación, el aviso se marca para revisión a mano en vez de inventar un punto.
 */
export function centroEnLatLng(vertices: Vertice[] | null | undefined) {
  const buenos: Vertice[] = [];
  for (const v of vertices ?? []) {
    if (!Number.isFinite(v?.x) || !Number.isFinite(v?.y)) continue;
    const acomodado = acomodaVertice(v.x, v.y);
    if (acomodado) buenos.push(acomodado);
  }
  if (!buenos.length) return null;

  const [lng, lat] = proj4(UTM16N, 'WGS84', [
    mediana(buenos.map((v) => v.x)),
    mediana(buenos.map((v) => v.y)),
  ]);

  // Caja de Yucatán con margen, por si algo se coló.
  const dentro = lat > 19.5 && lat < 22.0 && lng > -90.5 && lng < -87.4;
  return dentro
    ? {
        lat,
        lng,
        verticesUsados: buenos.length,
        verticesTotales: (vertices ?? []).length,
      }
    : null;
}

export type AvisoDelDia = AvisoExtraido & {
  fechaPublicacion: string;
  fechaLimite: string;
  fechaLimiteAproximada: boolean;
  pdfUrl: string;
  pagina: number;
  lat: number | null;
  lng: number | null;
  textoOriginal: string;
  confianza: string;
};

/**
 * Todo el proceso de un día: ediciones, sumario, OCR y extracción.
 * `registra` recibe el avance; en el Lambda va a CloudWatch.
 */
export async function avisosDelDia(
  fecha: string,
  registra: (mensaje: string) => void = () => {},
): Promise<AvisoDelDia[]> {
  const ediciones = await descargaEdiciones(fecha);
  if (!ediciones.length) {
    registra(`${fecha}: no existe ninguna edición (se probó _1 a _5)`);
    return [];
  }
  registra(`${fecha}: ediciones ${ediciones.map((e) => `_${e.n}`).join(' ')}`);

  const resultado: AvisoDelDia[] = [];
  for (const { url, n, bytes } of ediciones) {
    const paginas = await paginasDelAviso(bytes);
    if (!paginas) {
      registra(`  _${n}: sin aviso de la SDS en el sumario`);
      continue;
    }
    registra(
      `  _${n}: aviso(s) en las páginas ${paginas.inicio}-${paginas.fin}`,
    );

    const textos: string[] = [];
    for (let pag = paginas.inicio; pag <= paginas.fin; pag++) {
      const texto = await reintenta(
        `Textract de la página ${pag}`,
        3,
        () => ocr(bytes, pag),
        registra,
      );
      textos.push(`===== PÁGINA ${pag} =====\n${texto}`);
    }
    const texto = textos.join('\n');
    registra(`  _${n}: Textract devolvió ${texto.length} caracteres`);

    const extraidos = await reintenta(
      `extracción con ${MODELO_BEDROCK}`,
      3,
      () => extraeAvisos(texto),
      registra,
    );
    for (const aviso of extraidos) {
      const centro = centroEnLatLng(aviso.coordenadasUtm);
      const limite = fechaLimiteHabil(fecha, aviso.diasPlazo ?? 5);
      resultado.push({
        ...aviso,
        fechaPublicacion: fecha,
        fechaLimite: limite.fecha,
        fechaLimiteAproximada: limite.aproximada,
        pdfUrl: url,
        pagina: aviso.paginaInicio ?? paginas.inicio,
        lat: centro?.lat ?? null,
        lng: centro?.lng ?? null,
        textoOriginal: texto,
        // Sin coordenadas utilizables el aviso no se puede poner en el mapa:
        // baja la confianza para que se revise a mano.
        confianza: centro ? (aviso.confianza ?? 'media') : 'baja',
      });
    }
    registra(`  _${n}: ${resultado.length} aviso(s) extraído(s)`);
  }
  return resultado;
}
