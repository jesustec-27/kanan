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

/**
 * Menos de media hectárea (unos 7 cuadros) en un periodo no se cuenta: un
 * cuadro suelto suele ser una nube, una sombra o un árbol caído.
 */
export const MIN_HA = 0.5;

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
  // «latest» redirige a la versión del día y en la redirección se pierde la
  // llave: se pide primero cuál es la versión (no necesita llave).
  const v = await fetch(`${API}/dataset/${DATASET}/latest`, {
    signal: AbortSignal.timeout(60_000),
  });
  if (!v.ok) throw new Error(`GFW ${v.status} al pedir la versión`);
  const { version } = ((await v.json()) as { data: { version: string } }).data;
  const r = await fetch(`${API}/dataset/${DATASET}/${version}/query/json`, {
    method: 'POST',
    signal: AbortSignal.timeout(60_000),
    headers: { 'Content-Type': 'application/json', 'x-api-key': llave },
    body: JSON.stringify({
      sql:
        // area__ha y filtrar por confianza en el WHERE hacen fallar la
        // consulta en este dataset: se piden aparte y se filtran aquí.
        `SELECT latitude, longitude, ${DATASET}__date AS fecha, ` +
        `${DATASET}__confidence AS confianza ` +
        `FROM results WHERE ${DATASET}__date >= '${desde}'`,
      geometry: { type: 'Polygon', coordinates: [anillo] },
    }),
  });
  if (!r.ok) throw new Error(`GFW ${r.status}: ${await r.text()}`);
  const filas = (
    (await r.json()) as { data: (Omit<Fila, 'ha'> & { confianza: string })[] }
  ).data
    // Solo alta confianza: las de baja suelen ser nubes o cosechas.
    .filter((f) => f.confianza === 'high')
    .map((f) => ({ ...f, ha: haDeCuadro(f.latitude) }));
  return resumeAlertas(filas, fechaPublicacion, desde, hoy);
}

/**
 * Área de un cuadro del dataset: 1/4000 de grado por lado (los mosaicos de
 * 10° traen 40,000 cuadros), unos 26 × 28 m en Yucatán.
 */
const LADO = 10 / 40_000;
export const haDeCuadro = (lat: number) =>
  (LADO * 111_320 * Math.cos((lat * Math.PI) / 180) * LADO * 110_574) / 10_000;

export function resumeAlertas(
  filas: Fila[],
  fechaPublicacion: string,
  desde: string,
  hoy: string,
): Alertas {
  const periodo = (xs: Fila[]): Periodo | null => {
    if (xs.reduce((s, x) => s + Number(x.ha), 0) < MIN_HA) return null;
    const fechas = xs.map((x) => x.fecha).sort();
    return {
      hectareas:
        Math.round(xs.reduce((s, x) => s + Number(x.ha), 0) * 100) / 100,
      primera: fechas[0],
      ultima: fechas.at(-1)!,
    };
  };
  const antes = periodo(filas.filter((f) => f.fecha < fechaPublicacion));
  const despues = periodo(filas.filter((f) => f.fecha >= fechaPublicacion));
  // En el mapa, solo los cuadros de los periodos que cuentan.
  const cuenta = (f: Fila) =>
    f.fecha < fechaPublicacion ? Boolean(antes) : Boolean(despues);
  return {
    fuente: FUENTE_ALERTAS,
    consultado: hoy,
    desde,
    antes,
    despues,
    // ponytail: hasta 2,000 cuadros (180 ha); un terreno de Kanan tiene menos.
    puntos: filas
      .filter(cuenta)
      .slice(0, 2000)
      .map((f) => [
        Math.round(f.longitude * 1e5) / 1e5,
        Math.round(f.latitude * 1e5) / 1e5,
        f.fecha,
      ]),
  };
}
