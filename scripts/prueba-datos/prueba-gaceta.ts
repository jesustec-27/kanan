/**
 * Prueba del lector de la Gaceta Ecológica con gacetas reales de 2026.
 *
 *   npx tsx scripts/prueba-datos/prueba-gaceta.ts           (solo el lector)
 *   BEDROCK=1 npx tsx scripts/prueba-datos/prueba-gaceta.ts (también la extracción)
 */
import assert from 'node:assert/strict';
import { extractText, getDocumentProxy } from 'unpdf';
import {
  avisosDeGaceta,
  fechaDeGaceta,
  filasDeYucatan,
  limpiaProyecto,
  superficiesDelTexto,
  municipioDe,
  urlGaceta,
} from '../../amplify/shared/gaceta-semarnat';

async function paginas(n: number) {
  const r = await fetch(urlGaceta(2026, n));
  assert.ok(r.ok, `gaceta ${n}: ${r.status}`);
  const pdf = await getDocumentProxy(new Uint8Array(await r.arrayBuffer()));
  return (await extractText(pdf, { mergePages: false })).text;
}

// 0062-26: un proyecto de Yucatán en la DGIRA y varios en la oficina de
// representación, todos ingresados.
const g62 = await paginas(62);
const fecha62 = fechaDeGaceta(g62.join('\n'));
assert.match(fecha62 ?? '', /^2026-12-1\d$/);
console.log(`0062-26 publicada el ${fecha62}`);
const f62 = filasDeYucatan(g62);
const claves62 = f62.map((f) => f.clave);
for (const c of [
  '31YU2026U0082',
  '31YU2026ID117',
  '31YU2026TD115',
  '31YU2026TD116',
  '31YU2026TD118',
])
  assert.ok(claves62.includes(c), `falta ${c}`);
assert.match(f62.find((f) => f.clave === '31YU2026U0082')!.texto, /51\.30 HA/);
console.log(`0062-26: ${f62.length} renglones de Yucatán`);

// 0060-26: los de Yucatán de la DGIRA son resolutivos, no ingresados.
const f60 = filasDeYucatan(await paginas(60));
assert.ok(
  !f60.some((f) => f.clave === '31YU2025V0049'),
  'se coló un resolutivo',
);
console.log(`0060-26: ${f60.length} renglones de Yucatán (sin resolutivos)`);

// 0001-26: trámites unificados de cambio de uso de suelo también cuentan.
const f1 = filasDeYucatan(await paginas(1));
assert.ok(f1.some((f) => f.clave === '31YU2025TD172'));
console.log(`0001-26: ${f1.length} renglones de Yucatán`);

assert.equal(municipioDe('UCU')?.nombre, 'Ucú');
assert.equal(municipioDe('tizimín')?.nombre, 'Tizimín');
assert.equal(municipioDe('Atlantis'), null);
assert.deepEqual(
  superficiesDelTexto(
    'UNA SUPERFICIE DE 51.30 HA, Y OTRA DE 1,877.087 M², Y 887.85 M2',
  ),
  [513_000, 1877.087, 887.85],
);
const limpio = limpiaProyecto(
  {
    clave: 'x',
    municipio: 'Tizimín',
    promovente: null,
    nombreProyecto: 'uma lux caribe',
    modalidad: null,
    tipoProyecto: 'infraestructura (carreteras, vías de tren)',
    descripcion: 'cabañas',
    superficieM2: 1_877_087,
  },
  'UN PREDIO QUE TIENE UNA SUPERFICIE DE 1,877.087 M², CON 75.02 M2 DE CASA',
);
assert.equal(limpio.superficieM2, 1877.087);
assert.equal(limpio.tipoProyecto, 'infraestructura');
assert.equal(limpio.nombreProyecto, 'Uma lux caribe');
console.log('Lector: bien\n');

if (process.env.BEDROCK) {
  for (const a of (await avisosDeGaceta(2026, 62, console.log)) ?? [])
    console.log(
      `${a.clave} · ${a.municipio} · ${a.tipoProyecto} · «${a.nombreProyecto}» de ${a.promovente} · ${a.superficieM2 ?? '—'} m² · pág ${a.pagina} · vence ${a.fechaLimite}\n   ${a.descripcion}`,
    );
}
