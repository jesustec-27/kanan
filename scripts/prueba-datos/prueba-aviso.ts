/**
 * Prueba de regresión de la extracción: corre el mismo código que la función
 * diaria (amplify/shared/diario-oficial.ts) sobre ediciones reales y compara
 * contra los avisos verificados a mano.
 *
 *   npx tsx scripts/prueba-datos/prueba-aviso.ts              # las 9 ediciones conocidas
 *   npx tsx scripts/prueba-datos/prueba-aviso.ts 2026-07-03   # una fecha cualquiera
 *
 * Córrelo cada vez que cambie el prompt o la limpieza de coordenadas. Gasta
 * unos centavos de Textract y Bedrock. No escribe nada en la base de datos.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import {
  avisosDelDia,
  MODELO_BEDROCK,
} from '../../amplify/shared/diario-oficial';

const SALIDA = new URL('./salida/', import.meta.url).pathname;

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
  // Estas dos tuvieron prensa sobre proyectos, pero la SDS no aparece en el
  // sumario de ninguna de sus ediciones: no debe salir ningún aviso.
  '2026-07-03': [],
  '2026-12-02': [],
};

const fechas = process.argv.slice(2).length
  ? process.argv.slice(2)
  : Object.keys(ESPERADO);
await mkdir(SALIDA, { recursive: true });
console.log(`Modelo: ${MODELO_BEDROCK}`);

let fallas = 0;
let verificados = 0;

for (const fecha of fechas) {
  console.log(`\n${'═'.repeat(70)}\n  ${fecha}\n${'═'.repeat(70)}`);

  let avisos;
  try {
    avisos = await avisosDelDia(fecha, (mensaje) => console.log(mensaje));
  } catch (e) {
    fallas++;
    console.log(`Error: ${e instanceof Error ? e.message : String(e)}`);
    continue;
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
          `\n    vence ${a.fechaLimite} · ` +
          (a.lat && a.lng
            ? `${a.lat.toFixed(5)}, ${a.lng.toFixed(5)}`
            : 'SIN ubicación'),
      );
    }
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
        : `✗ ${esperado.expediente} · ${esperado.municipio} → ${
            encontrado ? `municipio "${encontrado.municipio}"` : 'no se extrajo'
          }`,
    );
  }

  // Un aviso de más es tan grave como uno de menos: significa que el modelo
  // partió uno en dos o se inventó un expediente.
  if (avisos.length !== esperados.length) {
    fallas++;
    console.log(
      `✗ se esperaban ${esperados.length} aviso(s) y salieron ${avisos.length}`,
    );
  } else if (esperados.length === 0) {
    verificados++;
    console.log('✓ sin avisos de la SDS, como se esperaba');
  }
}

console.log(
  fallas
    ? `\n${fallas} problema(s) en ${verificados} comprobación(es).`
    : `\nLas ${verificados} comprobaciones pasan.`,
);
process.exit(fallas ? 1 : 0);
