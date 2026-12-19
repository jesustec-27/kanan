/**
 * Cenotes conocidos dentro y alrededor de un terreno.
 *
 * Fuente: Cenote Atlas (María Benavente, 2026, Zenodo
 * 10.5281/zenodo.19715058), licencia ODbL 1.0. 1,369 cenotes de Yucatán. La
 * SDS registra unos 3,050 y se estiman entre 7,000 y 8,000: que no aparezca
 * ninguno NO quiere decir que no haya. `cenotes.json` sale de
 * scripts/prueba-datos/cenotes-zenodo.ts.
 */
import atlas from './cenotes.json';
import { dentro } from './coordenadas';

export const FUENTE_CENOTES = {
  nombre: 'Cenote Atlas',
  anio: 2026,
  url: 'https://doi.org/10.5281/zenodo.19715058',
  licencia: 'ODbL 1.0',
};

/** Hasta dónde se buscan cenotes fuera del terreno. */
export const RADIO_CENOTES_M = 1000;

export type CenoteCerca = {
  nombre: string;
  lng: number;
  lat: number;
  /** 0 si está dentro del terreno; si no, metros a la orilla. */
  distanciaM: number;
};

export type Cenotes = {
  dentro: number;
  cerca: number;
  radioM: number;
  lista: CenoteCerca[];
  /** El más cercano aunque pase del radio, para no dejar solo un «0». */
  masCercano: CenoteCerca | null;
  /** Sin polígono válido se mide desde el punto aproximado del aviso. */
  desdePunto: boolean;
  fuente: typeof FUENTE_CENOTES;
};

/** Metros del punto a la orilla más cercana del polígono (plano local). */
function aLaOrilla(lng: number, lat: number, pol: [number, number][]) {
  const mLng = 111_320 * Math.cos((lat * Math.PI) / 180);
  const mLat = 110_574;
  let min = Infinity;
  for (let i = 0; i < pol.length; i++) {
    const [ax, ay] = pol[i];
    const [bx, by] = pol[(i + 1) % pol.length];
    const x1 = (ax - lng) * mLng;
    const y1 = (ay - lat) * mLat;
    const dx = (bx - ax) * mLng;
    const dy = (by - ay) * mLat;
    const u = Math.max(
      0,
      Math.min(1, -(x1 * dx + y1 * dy) / (dx * dx + dy * dy || 1)),
    );
    min = Math.min(min, Math.hypot(x1 + u * dx, y1 + u * dy));
  }
  return min;
}

/**
 * Cenotes del atlas dentro del polígono o a menos de RADIO_CENOTES_M de su
 * orilla. Con un solo punto (aviso sin polígono válido), distancia al punto.
 * ponytail: recorre los 1,369 cenotes por aviso; sobra para unos cuantos
 * avisos al día.
 */
export function cenotesCerca(
  pol: [number, number][],
  radioM = RADIO_CENOTES_M,
): Cenotes {
  const lista: CenoteCerca[] = [];
  let masCercano: CenoteCerca | null = null;
  for (const [lng, lat, nombre] of atlas as [number, number, string][]) {
    const distanciaM =
      pol.length >= 3 && dentro(lng, lat, pol)
        ? 0
        : Math.round(aLaOrilla(lng, lat, pol));
    const c = { nombre, lng, lat, distanciaM };
    if (distanciaM <= radioM) lista.push(c);
    if (!masCercano || distanciaM < masCercano.distanciaM) masCercano = c;
  }
  lista.sort((a, b) => a.distanciaM - b.distanciaM);
  return {
    dentro: lista.filter((c) => c.distanciaM === 0).length,
    cerca: lista.filter((c) => c.distanciaM > 0).length,
    radioM,
    lista,
    masCercano,
    desdePunto: pol.length < 3,
    fuente: FUENTE_CENOTES,
  };
}
