import { defineFunction } from '@aws-amplify/backend';

/**
 * Lee el Diario Oficial del día y guarda los avisos de consulta pública.
 *
 * Horario: 13:00 UTC = 7:00 en Mérida. Yucatán no cambia de horario, así que
 * la hora local no se mueve en todo el año.
 *
 * El tiempo de espera es generoso porque el trabajo es casi todo de red: bajar
 * hasta cinco PDFs, OCR de dos a cinco páginas y una llamada a Bedrock.
 */
export const ingestaDiaria = defineFunction({
  name: 'ingesta-diaria',
  entry: './handler.ts',
  schedule: '0 13 * * ? *',
  timeoutSeconds: 600,
  memoryMB: 1024,
  runtime: 22,
  resourceGroupName: 'data',
});
