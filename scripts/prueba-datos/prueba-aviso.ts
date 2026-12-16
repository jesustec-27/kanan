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
const RENGLON_SDS = /SE OTORGA PLAZO PARA CONSULTA/i;

/** Ediciones con aviso de la SDS confirmado, y lo que debe salir de ellas. */
const ESPERADO: Record<string, { municipio: string; expediente: string }> = {
  '2026-06-01': { municipio: 'Mérida', expediente: '007/2026' },
  '2026-08-19': { municipio: 'Mérida', expediente: 'MIA-169/2025' },
};

const textract = new TextractClient({ region: REGION });
const bedrock = new BedrockRuntimeClient({ region: REGION });

const urlEdicion = (fecha: string, n: number) =>
  `https://www.yucatan.gob.mx/docs/diario_oficial/diarios/${fecha.slice(0, 4)}/${fecha}_${n}.pdf`;

/** Prueba _1.pdf, _2.pdf… hasta que una exista. Guarda en disco para no volver a bajarla. */
async function descargaEdicion(fecha: string) {
  for (let n = 1; n <= 5; n++) {
    const url = urlEdicion(fecha, n);
    const archivo = `${SALIDA}${fecha}_${n}.pdf`;
    if (existsSync(archivo)) {
      return { url, n, bytes: new Uint8Array(await readFile(archivo)) };
    }
    const r = await fetch(url);
    if (!r.ok) continue;
    const bytes = new Uint8Array(await r.arrayBuffer());
    await writeFile(archivo, bytes);
    return { url, n, bytes };
  }
  throw new Error(`No existe ninguna edición del ${fecha} (se probó _1 a _5)`);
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

Devuelve ÚNICAMENTE un objeto JSON, sin explicaciones y sin bloques de código, así:

{
  "tipoProyecto": "categoría corta en minúsculas: fraccionamiento, plaza comercial, granja porcícola, banco de material, hotel, gasolinera, otro",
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

Reglas estrictas:
- Si un dato no aparece en el texto, pon null. NUNCA lo inventes ni lo deduzcas.
- Copia el expediente exactamente como está escrito: el formato varía ("007/2026", "MIA-169/2025"), no lo normalices.
- El OCR puede traer errores de números; no los corrijas, cópialos tal cual.
- Si hay muchas coordenadas, incluye solo las primeras tres.`;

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
  return JSON.parse(json) as Record<string, unknown>;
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

  const { url, bytes } = await descargaEdicion(fecha);
  console.log(`PDF      ${url}`);

  const paginas = await paginasDelAviso(bytes);
  if (!paginas) {
    console.log('Sumario  sin aviso de la SDS en esta edición');
    return null;
  }
  console.log(
    `Sumario  aviso de la SDS en ${paginas.inicio === paginas.fin ? `la página ${paginas.inicio}` : `las páginas ${paginas.inicio}-${paginas.fin}`}`,
  );

  const textos: string[] = [];
  for (let p = paginas.inicio; p <= paginas.fin; p++) {
    textos.push(await ocr(bytes, p));
  }
  const texto = textos.join('\n');
  await writeFile(`${SALIDA}${fecha}-ocr.txt`, texto);
  console.log(
    `Textract ${texto.length} caracteres de ${textos.length} página(s)`,
  );

  const aviso = {
    ...(await extraeConBedrock(texto)),
    fechaPublicacion: fecha,
    fechaLimite: fechaLimite(fecha),
    pdfUrl: url,
    pagina: paginas.inicio,
  };
  await writeFile(
    `${SALIDA}${fecha}-aviso.json`,
    JSON.stringify(aviso, null, 2),
  );
  console.log(`Bedrock  ${MODELO}\n`);
  console.log(JSON.stringify(aviso, null, 2));
  return aviso;
}

const fechas = process.argv.slice(2).length
  ? process.argv.slice(2)
  : Object.keys(ESPERADO);
await mkdir(SALIDA, { recursive: true });

let fallas = 0;
let verificados = 0;
for (const fecha of fechas) {
  let aviso;
  try {
    aviso = await procesa(fecha);
  } catch (e) {
    fallas++;
    console.log(`Error    ${e instanceof Error ? e.message : String(e)}`);
    continue;
  }

  const esperado = ESPERADO[fecha];
  if (!aviso || !esperado) continue;

  for (const [campo, valor] of Object.entries(esperado)) {
    const obtenido = String(aviso[campo as keyof typeof aviso] ?? '');
    const bien = obtenido.toLowerCase() === valor.toLowerCase();
    if (!bien) fallas++;
    verificados++;
    console.log(
      `\n${bien ? '✓' : '✗'} ${campo}: "${obtenido}"${bien ? '' : ` (esperado "${valor}")`}`,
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
