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
import { cenotesCerca } from '../../amplify/shared/cenotes';
import { poligonoEnLatLng } from '../../amplify/shared/coordenadas';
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
// Cenotes: un cuadrado de ~1.1 km alrededor de un cenote real del atlas
// (Cenote de Catzin, Chemax) lo tiene dentro; corrido 1.3 km al este, a ~200 m.
const [lng0, lat0] = [-87.8661307, 20.7172475];
const caja = (dx: number): [number, number][] => [
  [lng0 - 0.005 + dx, lat0 - 0.005],
  [lng0 + 0.005 + dx, lat0 - 0.005],
  [lng0 + 0.005 + dx, lat0 + 0.005],
  [lng0 - 0.005 + dx, lat0 + 0.005],
];
const adentro = cenotesCerca(caja(0));
assert.ok(
  adentro.lista.some(
    (c) => c.nombre === 'Cenote de Catzin' && c.distanciaM === 0,
  ),
);
const junto = cenotesCerca(caja(0.0068));
const catzin = junto.lista.find((c) => c.nombre === 'Cenote de Catzin');
assert.ok(
  catzin && catzin.distanciaM > 150 && catzin.distanciaM < 260,
  String(catzin?.distanciaM),
);
const lejos = cenotesCerca(caja(0.5));
assert.equal(lejos.lista.length, 0);
assert.ok(lejos.masCercano && lejos.masCercano.distanciaM > 1000);
const punto = cenotesCerca([[lng0 + 0.002, lat0]]);
assert.ok(punto.desdePunto && punto.lista[0]?.nombre === 'Cenote de Catzin');
const base = {
  tipoProyecto: 'tienda de autoservicio',
  superficieM2: 15_000,
  terreno: terreno(1),
};
assert.equal(nivelDeImpacto({ ...base, cenotes: adentro }).nivel, 'medio');
assert.equal(
  nivelDeImpacto({ ...base, cenotes: { ...junto, dentro: 0 } }).puntos,
  1,
);
console.log('Reglas del nivel y cenotes: bien\n');

// Bedrock con los avisos reales.
Amplify.configure(JSON.parse(await readFile('amplify_outputs.json', 'utf8')));
const client = generateClient<Schema>();
const { data } = await client.models.Aviso.list({ authMode: 'identityPool' });
const leer = <T>(v: unknown) =>
  typeof v === 'string' ? (JSON.parse(v) as T) : (v as T);

for (const a of data) {
  const pol =
    poligonoEnLatLng(leer(a.coordenadasUtm), a.superficieM2) ??
    (a.lat != null && a.lng != null
      ? [[a.lng, a.lat] as [number, number]]
      : null);
  const c = pol && cenotesCerca(pol);
  console.log(
    `${a.expediente.padEnd(13)} ${c ? `${c.dentro} dentro, ${c.cerca} a menos de 1 km${c.desdePunto ? ' (desde el punto)' : ''}; más cercano ${c.masCercano?.nombre} a ${c.masCercano?.distanciaM} m` : 'sin polígono'}`,
  );
}
console.log();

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
