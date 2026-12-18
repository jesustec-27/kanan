/**
 * Mide la cobertura del suelo en dos terrenos reales y la compara con la prueba
 * de concepto del 17 de diciembre (docs/investigacion-impacto.md). Usa la red.
 *
 *   npx tsx scripts/prueba-datos/prueba-terreno.ts
 */
import { coberturaDelTerreno } from '../../amplify/shared/terreno';
import type { Vertice } from '../../amplify/shared/coordenadas';

const v = (pares: number[][]): Vertice[] => pares.map(([x, y]) => ({ x, y }));

const CASOS = [
  {
    nombre: 'Tágora, Conkal (017/2026)',
    superficieM2: 500_000,
    vertices: v([
      [240589.376, 2335344.459],
      [240584.567, 2335222.919],
      [240735.723, 2335146.61],
      [240654.936, 2334996.589],
      [240528.208, 2335024.899],
      [240490.699, 2334930.471],
      [240656.45, 2334672.7],
      [240769.399, 2334497.234],
      [240871.392, 2334338.781],
      [240956.097, 2334207.158],
      [241129.06, 2333938.391],
      [241257.644, 2333738.579],
      [241306.441, 2333662.748],
      [241427.543, 2333729.98],
      [240711.767, 2335529.698],
    ]),
    arboles: 35.4,
  },
];

let fallas = 0;
for (const caso of CASOS) {
  const t = await coberturaDelTerreno(caso.vertices, caso.superficieM2);
  const arboles = t?.clases.find((c) => c.clase === 'arboles')?.hectareas ?? 0;
  const bien = Math.abs(arboles - caso.arboles) <= 1;
  if (!bien) fallas++;
  console.log(
    `${bien ? '✓' : '✗'} ${caso.nombre}: ${arboles} ha de árboles (esperado ${caso.arboles}); ` +
      `medidas ${t?.hectareasMedidas} ha · ${JSON.stringify(t?.clases)}`,
  );
}
const malo = await coberturaDelTerreno(CASOS[0].vertices, 1_000_000);
if (malo !== null) fallas++;
console.log(
  `${malo === null ? '✓' : '✗'} terreno que no cuadra con el aviso → no se mide`,
);

console.log(fallas ? `\n${fallas} caso(s) mal.` : '\nTodo bien.');
process.exit(fallas ? 1 : 0);
