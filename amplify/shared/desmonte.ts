/**
 * ¿Ya se está desmontando el terreno? Alertas de pérdida de vegetación de
 * Global Forest Watch (UMD GLAD DIST-ALERT: Landsat y Sentinel-2, cuadros de
 * 30 m, todo tipo de vegetación, actualizadas cada semana).
 *
 * Solo para terrenos con polígono: con un punto aproximado no se puede decir
 * que una alerta cae «en el terreno».
 *
 * Una alerta es una señal, no una prueba: nubes, quemas, cosechas o la
 * temporada de secas pueden dispararla, y llega días o semanas después. Por
 * eso la ficha dice «posible desmonte» y lleva a verificar en campo.
 */
const API = 'https://data-api.globalforestwatch.org';
const DATASET = 'umd_glad_dist_alerts';

export const FUENTE_ALERTAS = {
  nombre: 'Global Forest Watch (UMD GLAD DIST-ALERT)',
  resolucionM: 30,
  url: 'https://www.globalforestwatch.org',
};

/** Cuántos días antes de la publicación se busca (desmonte adelantado). */
export const DIAS_ANTES = 365;

type Periodo = { hectareas: number; primera: string; ultima: string };

export type Alertas = {
  fuente: typeof FUENTE_ALERTAS;
  /** Día en que se consultó (AAAA-MM-DD). */
  consultado: string;
  /** Desde cuándo se busca. */
  desde: string;
  /** Antes de que se publicara el aviso: el monte se tumbó antes de pedir permiso. */
  antes: Periodo | null;
  /** Después de publicado, mientras el permiso está en trámite. */
  despues: Periodo | null;
  /** Cuadros con alerta, para dibujarlos: [lng, lat, fecha]. */
  puntos: [number, number, string][];
};

type Fila = { latitude: number; longitude: number; fecha: string; ha: number };

/**
 * Alertas dentro del polígono desde `DIAS_ANTES` antes de la publicación.
 * Lanza si la API falla: quien llama decide.
 */
export async function alertasEn(
  pol: [number, number][],
  fechaPublicacion: string,
  hoy: string,
  llave: string,
): Promise<Alertas> {
  const d = new Date(`${fechaPublicacion}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - DIAS_ANTES);
  const desde = d.toISOString().slice(0, 10);
  const anillo = [...pol, pol[0]];
  const r = await fetch(`${API}/dataset/${DATASET}/latest/query/json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': llave },
    body: JSON.stringify({
      sql:
        `SELECT latitude, longitude, ${DATASET}__date AS fecha, area__ha AS ha ` +
        `FROM results WHERE ${DATASET}__date >= '${desde}' ` +
        `AND ${DATASET}__confidence = 'high'`,
      geometry: { type: 'Polygon', coordinates: [anillo] },
    }),
  });
  if (!r.ok) throw new Error(`GFW ${r.status}: ${await r.text()}`);
  const filas = ((await r.json()) as { data: Fila[] }).data;
  return resumeAlertas(filas, fechaPublicacion, desde, hoy);
}

export function resumeAlertas(
  filas: Fila[],
  fechaPublicacion: string,
  desde: string,
  hoy: string,
): Alertas {
  const periodo = (xs: Fila[]): Periodo | null => {
    if (!xs.length) return null;
    const fechas = xs.map((x) => x.fecha).sort();
    return {
      hectareas:
        Math.round(xs.reduce((s, x) => s + Number(x.ha), 0) * 100) / 100,
      primera: fechas[0],
      ultima: fechas.at(-1)!,
    };
  };
  return {
    fuente: FUENTE_ALERTAS,
    consultado: hoy,
    desde,
    antes: periodo(filas.filter((f) => f.fecha < fechaPublicacion)),
    despues: periodo(filas.filter((f) => f.fecha >= fechaPublicacion)),
    // ponytail: hasta 2,000 cuadros (180 ha); un terreno de Kanan tiene menos.
    puntos: filas
      .slice(0, 2000)
      .map((f) => [
        Math.round(f.longitude * 1e5) / 1e5,
        Math.round(f.latitude * 1e5) / 1e5,
        f.fecha,
      ]),
  };
}
