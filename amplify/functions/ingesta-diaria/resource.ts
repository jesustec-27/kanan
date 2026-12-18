import { defineFunction } from '@aws-amplify/backend';

/**
 * Lee el Diario Oficial del día y guarda los avisos de consulta pública.
 *
 * Horario: 13:00 UTC = 7:00 en Mérida. Yucatán no cambia de horario, así que
 * la hora local no se mueve en todo el año.
 *
 * Solo la rama desplegada por Amplify Hosting (que define AWS_BRANCH) lleva
 * horario. En la sandbox la función existe para probar, invocándola a mano con
 * una fecha, pero no corre sola: si no, la ingesta se pagaría dos veces al día.
 *
 * El tiempo de espera es generoso porque el trabajo es casi todo de red: bajar
 * hasta cinco PDFs, OCR de dos a cinco páginas y una llamada a Bedrock.
 */
export const ingestaDiaria = defineFunction({
  name: 'ingesta-diaria',
  entry: './handler.ts',
  schedule: process.env.AWS_BRANCH ? '0 13 * * ? *' : undefined,
  timeoutSeconds: 600,
  memoryMB: 1024,
  runtime: 22,
  resourceGroupName: 'data',
});
