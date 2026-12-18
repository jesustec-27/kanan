/**
 * Prueba del nivel de impacto (reglas fijas) y de la explicación con Bedrock,
 * con los avisos que hay en la base.
 *
 *   npx tsx scripts/prueba-datos/prueba-impacto.ts
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../amplify/data/resource';
import { nivelDeImpacto } from '../../amplify/shared/impacto';
import { explicaImpacto } from '../../amplify/shared/diario-oficial';
import type { Terreno } from '../../amplify/shared/terreno';

// Reglas: casos fijos.
const fuente = { nombre: 'x', anio: 2021, resolucionM: 10, url: '' };
const terreno = (
  arb: number,
  extra: { clase: string; hectareas: number }[] = [],
): Terreno => ({
  fuente,
  hectareasMedidas: arb,
  clases: [{ clase: 'arboles', hectareas: arb }, ...extra],
});
assert.equal(
  nivelDeImpacto({
    tipoProyecto: 'tienda de autoservicio',
    superficieM2: 15_000,
    terreno: terreno(1),
  }).nivel,
  'bajo',
);
assert.equal(
  nivelDeImpacto({
    tipoProyecto: 'granja porcícola',
    superficieM2: 600_000,
    terreno: terreno(40),
  }).nivel,
  'muy alto',
);
assert.equal(
  nivelDeImpacto({
    tipoProyecto: 'Fraccionamiento',
    superficieM2: 200_000,
    terreno: terreno(10),
  }).nivel,
  'medio',
);
assert.equal(
  nivelDeImpacto({
    tipoProyecto: 'hotel',
    superficieM2: 5_000,
    terreno: terreno(0, [{ clase: 'manglar', hectareas: 0.3 }]),
  }).nivel,
  'medio',
);
const sinMedir = nivelDeImpacto({
  tipoProyecto: 'algo raro',
  superficieM2: null,
  terreno: null,
});
assert.equal(sinMedir.nivel, 'bajo');
assert.match(sinMedir.razones.at(-1)!, /No se pudo medir/);
console.log('Reglas del nivel: bien\n');

// Bedrock con los avisos reales.
Amplify.configure(JSON.parse(await readFile('amplify_outputs.json', 'utf8')));
const client = generateClient<Schema>();
const { data } = await client.models.Aviso.list({ authMode: 'identityPool' });
const leer = <T>(v: unknown) =>
  typeof v === 'string' ? (JSON.parse(v) as T) : (v as T);

for (const a of data.filter(
  (x) =>
    !process.env.SOLO || process.env.SOLO.split(',').includes(x.expediente),
)) {
  const t = leer<Terreno | null>(a.terreno);
  const { nivel, razones } = nivelDeImpacto({ ...a, terreno: t });
  const imp = await explicaImpacto({ ...a, terreno: t }, console.log);
  console.log(`== ${a.expediente} · ${a.tipoProyecto} · nivel ${nivel}`);
  for (const r of razones) console.log(`   · ${r}`);
  console.log(`   ${imp.explicacion}`);
  for (const p of imp.preguntas)
    console.log(`   ? ${p.pregunta}  [${p.dondeBuscar}]`);
  console.log();
}
