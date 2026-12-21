import { esInhabil } from '../compartido/dias-inhabiles';

/** Hoy en Mérida, como AAAA-MM-DD. Yucatán no cambia de horario. */
export const hoyEnMerida = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(
    new Date(),
  );

export type Urgencia = 'holgado' | 'pronto' | 'ultimo' | 'cerrado';

/**
 * Días hábiles que quedan para consultar, contando hoy si es hábil. El plazo
 * empieza el día hábil siguiente a la publicación (art. 58), así que el día
 * en que sale el aviso no cuenta.
 */
export function diasRestantes(
  fechaPublicacion: string,
  fechaLimite: string,
  hoy = hoyEnMerida(),
) {
  const inicio = hoy > fechaPublicacion ? hoy : siguiente(fechaPublicacion);
  let n = 0;
  for (let d = inicio; d <= fechaLimite; d = siguiente(d)) {
    if (!esInhabil(new Date(`${d}T00:00:00Z`))) n++;
  }
  return n;
}

export const urgencia = (dias: number): Urgencia =>
  dias === 0
    ? 'cerrado'
    : dias === 1
      ? 'ultimo'
      : dias === 2
        ? 'pronto'
        : 'holgado';

function siguiente(d: string) {
  const f = new Date(`${d}T00:00:00Z`);
  f.setUTCDate(f.getUTCDate() + 1);
  return f.toISOString().slice(0, 10);
}

/** "January 16, 2026" (los escritos usan su propia fecha, en español). */
export const fechaLarga = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
