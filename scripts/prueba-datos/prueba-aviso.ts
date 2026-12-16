/**
 * Prueba de datos: Diario Oficial de Yucatán -> aviso de consulta pública en JSON.
 *
 *   npx tsx scripts/prueba-datos/prueba-aviso.ts              # las dos ediciones conocidas
 *   npx tsx scripts/prueba-datos/prueba-aviso.ts 2026-07-03   # una fecha cualquiera
 *
 * Qué hace, en orden: busca la edición del día, lee el sumario para saber en qué
 * páginas está el aviso de la SDS, pasa esas páginas por Textract (vienen
 * escaneadas) y manda el texto a Bedrock para que lo devuelva como JSON.
 * Necesita credenciales de AWS en us-east-1.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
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

const REGION = 'us-east-1';
const MODELO = 'amazon.nova-micro-v1:0';
const SALIDA = new URL('./salida/', import.meta.url).pathname;
// El sumario usa singular con un aviso y plural cuando la edición trae varios.
const RENGLON_SDS = /SE OTORGAN? PLAZOS? PARA CONSULTAS? P[ÚU]BLICAS?/i;

/** Avisos confirmados a mano contra el texto del OCR, para detectar regresiones. */
const ESPERADO: Record<string, { municipio: string; expediente: string }[]> = {
  '2026-01-09': [
    { municipio: 'Mérida', expediente: '230/2025' },
    { municipio: 'Conkal', expediente: '109/2025' },
  ],
  '2026-01-19': [{ municipio: 'Ucú', expediente: '245/2025' }],
  '2026-04-17': [
    { municipio: 'Mérida', expediente: '030/2026' },
    { municipio: 'Kanasín', expediente: '220/2025' },
  ],
  '2026-06-01': [{ municipio: 'Mérida', expediente: '007/2026' }],
  '2026-06-09': [
    { municipio: 'Conkal', expediente: '017/2026' },
    { municipio: 'Yaxkukul', expediente: '252/2025' },
  ],
  '2026-08-19': [{ municipio: 'Mérida', expediente: 'MIA-169/2025' }],
  '2026-08-28': [
    { municipio: 'Samahil', expediente: 'MIA-043/2026' },
    { municipio: 'Tekax', expediente: '110/2026' },
  ],
};

const textract = new TextractClient({ region: REGION });
const bedrock = new BedrockRuntimeClient({ region: REGION });

const urlEdicion = (fecha: string, n: number) =>
  `https://www.yucatan.gob.mx/docs/diario_oficial/diarios/${fecha.slice(0, 4)}/${fecha}_${n}.pdf`;

/** `%PDF-` al inicio. El sitio responde 200 con una página HTML cuando el archivo no existe. */
const esPdf = (bytes: Uint8Array) =>
  new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-';

/**
 * Todas las ediciones del día: un mismo día puede tener varias (_1, _2…) y el
 * aviso de la SDS no siempre está en la primera. Se guardan en disco.
 */
async function descargaEdiciones(fecha: string) {
  const ediciones: { url: string; n: number; bytes: Uint8Array }[] = [];
  for (let n = 1; n <= 5; n++) {
    const url = urlEdicion(fecha, n);
    const archivo = `${SALIDA}${fecha}_${n}.pdf`;
    if (existsSync(archivo)) {
      const bytes = new Uint8Array(await readFile(archivo));
      if (esPdf(bytes)) ediciones.push({ url, n, bytes });
      continue;
    }
    const r = await fetch(url);
    if (!r.ok) continue;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (!esPdf(bytes)) continue;
    await writeFile(archivo, bytes);
    ediciones.push({ url, n, bytes });
  }
  if (!ediciones.length) {
    throw new Error(
      `No existe ninguna edición del ${fecha} (se probó _1 a _5)`,
    );
  }
  return ediciones;
}

/**
 * Páginas del aviso según el sumario: desde el renglón de la SDS hasta la página
 * anterior al siguiente renglón. El aviso casi siempre ocupa dos páginas.
 */
async function paginasDelAviso(bytes: Uint8Array) {
  // slice() copia: pdf.js se adueña del buffer que recibe y lo deja inservible.
  const pdf = await getDocumentProxy(bytes.slice());
  const { text } = await extractText(pdf, { mergePages: false });
  const sumario = text.slice(0, 6).join('\n');

  // Cada renglón del sumario termina en puntos suspensivos y el número de página.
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
async function ocr(bytes: Uint8Array, pagina: number) {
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

const INSTRUCCIONES = `Eres un asistente que convierte avisos oficiales en datos.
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
  "expediente": "número de expediente, formato NNN/AAAA",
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
- Si hay muchas coordenadas, incluye solo las primeras tres.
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

async function extraeConBedrock(texto: string) {
  const r = await bedrock.send(
    new ConverseCommand({
      modelId: MODELO,
      system: [{ text: INSTRUCCIONES }],
      messages: [{ role: 'user', content: [{ text: texto }] }],
      inferenceConfig: { maxTokens: 1500, temperature: 0 },
    }),
  );
  const crudo = r.output?.message?.content?.[0]?.text ?? '';
  const json = crudo.slice(crudo.indexOf('{'), crudo.lastIndexOf('}') + 1);
  if (!json) throw new Error(`Bedrock no devolvió JSON:\n${crudo}`);
  const { avisos } = JSON.parse(json) as { avisos?: Record<string, unknown>[] };
  if (!avisos?.length)
    throw new Error(`Bedrock no encontró ningún aviso:\n${json}`);
  return avisos;
}

/**
 * Cinco días hábiles después de la publicación.
 * ponytail: solo salta sábados y domingos; faltan los días inhábiles oficiales
 * del calendario de la SDS. Hay que agregarlos antes de publicar fechas reales.
 */
function fechaLimite(publicacion: string, dias = 5) {
  const d = new Date(`${publicacion}T12:00:00Z`);
  let habiles = 0;
  while (habiles < dias) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) habiles++;
  }
  return d.toISOString().slice(0, 10);
}

async function procesa(fecha: string) {
  console.log(`\n${'═'.repeat(70)}\n  ${fecha}\n${'═'.repeat(70)}`);

  const ediciones = await descargaEdiciones(fecha);
  console.log(`Ediciones ${ediciones.map((e) => `_${e.n}`).join(' ')}`);

  const avisos: Record<string, unknown>[] = [];
  for (const { url, n, bytes } of ediciones) {
    const paginas = await paginasDelAviso(bytes);
    if (!paginas) {
      console.log(`  _${n}      sin aviso de la SDS en el sumario`);
      continue;
    }
    console.log(
      `  _${n}      aviso(s) de la SDS en ${paginas.inicio === paginas.fin ? `la página ${paginas.inicio}` : `las páginas ${paginas.inicio}-${paginas.fin}`}`,
    );

    // Se marca cada página para que el modelo pueda decir dónde empieza cada aviso.
    const textos: string[] = [];
    for (let pag = paginas.inicio; pag <= paginas.fin; pag++) {
      textos.push(`===== PÁGINA ${pag} =====\n${await ocr(bytes, pag)}`);
    }
    const texto = textos.join('\n');
    await writeFile(`${SALIDA}${fecha}_${n}-ocr.txt`, texto);
    console.log(
      `  _${n}      Textract: ${texto.length} caracteres de ${textos.length} página(s)`,
    );

    for (const aviso of await extraeConBedrock(texto)) {
      avisos.push({
        ...aviso,
        fechaPublicacion: fecha,
        fechaLimite: fechaLimite(fecha),
        pdfUrl: url,
        pagina: aviso.paginaInicio ?? paginas.inicio,
      });
    }
    console.log(`  _${n}      Bedrock: ${avisos.length} aviso(s)`);
  }

  if (avisos.length) {
    await writeFile(
      `${SALIDA}${fecha}-avisos.json`,
      JSON.stringify(avisos, null, 2),
    );
    for (const a of avisos) {
      console.log(
        `\n  · pág ${a.pagina} · ${a.expediente} · ${a.municipio}` +
          `${a.localidad ? `, ${a.localidad}` : ''} · ${a.tipoProyecto}` +
          `${a.nombreProyecto ? ` "${a.nombreProyecto}"` : ''}` +
          `${Array.isArray(a.coordenadasUtm) && a.coordenadasUtm.length ? ' · con coordenadas UTM' : ' · SIN coordenadas'}`,
      );
    }
  }
  return avisos;
}

const fechas = process.argv.slice(2).length
  ? process.argv.slice(2)
  : Object.keys(ESPERADO);
await mkdir(SALIDA, { recursive: true });

let fallas = 0;
let verificados = 0;
for (const fecha of fechas) {
  let avisos: Record<string, unknown>[] = [];
  try {
    avisos = await procesa(fecha);
  } catch (e) {
    fallas++;
    console.log(`Error     ${e instanceof Error ? e.message : String(e)}`);
    continue;
  }

  const esperados = ESPERADO[fecha];
  if (!esperados) continue;

  console.log('');
  for (const esperado of esperados) {
    const encontrado = avisos.find(
      (a) =>
        String(a.expediente).toLowerCase() ===
        esperado.expediente.toLowerCase(),
    );
    const bien =
      encontrado &&
      String(encontrado.municipio).toLowerCase() ===
        esperado.municipio.toLowerCase();
    if (!bien) fallas++;
    verificados++;
    console.log(
      bien
        ? `✓ ${esperado.expediente} · ${esperado.municipio}`
        : `✗ ${esperado.expediente} · ${esperado.municipio} (no se extrajo: ${encontrado ? `municipio "${encontrado.municipio}"` : 'expediente ausente'})`,
    );
  }
  if (avisos.length > esperados.length) {
    console.log(
      `  (se extrajeron ${avisos.length}, la tabla solo verifica ${esperados.length})`,
    );
  }
}

if (fallas) {
  console.log(`\n${fallas} problema(s).`);
  process.exit(1);
}
console.log(
  verificados
    ? `\nLos ${verificados} campos verificados coinciden.`
    : '\nSin fechas de referencia que verificar.',
);
