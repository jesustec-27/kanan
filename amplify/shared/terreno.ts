/**
 * Qué hay hoy dentro del terreno de un proyecto, según el satélite.
 *
 * Fuente: ESA WorldCover 2021 (v200), cobertura del suelo con píxeles de 10 m,
 * libre (CC-BY 4.0) en AWS Open Data. Los mosaicos son GeoTIFF optimizados para
 * la nube: se piden por HTTP solo los bytes de la ventana del terreno (unos
 * cientos de KB), nunca el archivo entero.
 *
 * Solo se mide un polígono que pasó la comprobación de área de
 * `poligonoEnLatLng`: medir un terreno mal leído daría números falsos.
 */
import { fromUrl } from 'geotiff';
import { dentro, poligonoEnLatLng, type Vertice } from './coordenadas';

export const FUENTE_TERRENO = {
  nombre: 'ESA WorldCover',
  anio: 2021,
  resolucionM: 10,
  url: 'https://esa-worldcover.org',
};

// Clases de WorldCover, con nombres que entiende cualquiera.
const CLASES: Record<number, string> = {
  10: 'arboles',
  20: 'matorral',
  30: 'pastizal',
  40: 'cultivo',
  50: 'construido',
  60: 'suelo_desnudo',
  80: 'agua',
  90: 'humedal',
  95: 'manglar',
};

/**
 * Dónde están los árboles, para dibujarlos en 3D: cuadros de 10 m agrupados en
 * corridas por fila. `corridas` es plano, de tres en tres: fila (hacia el sur
 * desde `lat0`), columna (hacia el este desde `lng0`) y largo en cuadros.
 */
export type CeldasArboles = {
  lng0: number;
  lat0: number;
  paso: number;
  corridas: number[];
  /** Igual, para los árboles de la franja de alrededor (ver BORDE_M). */
  borde?: number[];
};

type Cobertura = {
  hectareasMedidas: number;
  // Hectáreas por clase, solo las que aparecen, de mayor a menor.
  clases: { clase: string; hectareas: number }[];
};

export type Terreno = Cobertura & {
  fuente: typeof FUENTE_TERRENO;
  /**
   * La franja de BORDE_M metros alrededor del terreno, fuera de él. No es
   * una predicción: es lo que hay hoy en la distancia a la que el monte que
   * queda junto a un desmonte suele resentirlo (efecto de borde).
   */
  alrededor?: Cobertura & { distanciaM: number };
};

/**
 * Ancho de la franja de alrededor. En selvas tropicales, el monte que queda
 * junto a un claro recibe más luz, viento, calor y sequedad, y pierde árboles
 * grandes, hasta unos 100 m hacia adentro (Laurance et al. 2002, Conservation
 * Biology 16: 605-618, el estudio más largo sobre fragmentos de selva). Se usa
 * el valor de 100 m, el más citado, sin pretender que sea exacto para Yucatán.
 */
export const BORDE_M = 100;

// Los mosaicos miden 3° × 3° y se nombran por su esquina suroeste.
const PASO = 3;
const PIXEL = 1 / 12_000; // grados: 10 m en el ecuador

function urlMosaico(latSur: number, lngOeste: number) {
  const ns = `${latSur >= 0 ? 'N' : 'S'}${String(Math.abs(latSur)).padStart(2, '0')}`;
  const eo = `${lngOeste >= 0 ? 'E' : 'W'}${String(Math.abs(lngOeste)).padStart(3, '0')}`;
  return `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_${ns}${eo}_Map.tif`;
}

/**
 * Hectáreas de cada tipo de cobertura dentro del terreno y en la franja de
 * BORDE_M metros alrededor, más dónde están los árboles de cada parte. Devuelve
 * null si el polígono no es confiable. Lanza si WorldCover no responde: quien
 * llama decide qué hacer.
 */
export async function coberturaDelTerreno(
  vertices: Vertice[] | null | undefined,
  superficieM2: number | null | undefined,
) {
  const pol = poligonoEnLatLng(vertices, superficieM2);
  return pol ? coberturaDePoligono(pol) : null;
}

/**
 * Alrededores de un proyecto cuya ubicación exacta no se publica (Semarnat):
 * qué hay en un círculo de `radioM` alrededor de su punto aproximado.
 */
export type Entorno = Cobertura & {
  fuente: typeof FUENTE_TERRENO;
  radioM: number;
  /** El centro del círculo: el de la localidad o el del municipio. */
  sobre: 'localidad' | 'municipio';
  lugar: string;
  /** Lo que la gaceta dice que se desmontará (cambio de uso de suelo). */
  desmonteDeclaradoHa?: number | null;
  vegetacion?: string | null;
  /**
   * Superficie del predio × parte arbolada de lo no construido en la zona.
   * Una suposición: si el predio se parece a su alrededor.
   */
  arbolesEstimadosHa?: number | null;
};

export async function coberturaDeZona(
  lng: number,
  lat: number,
  radioM: number,
) {
  const mLng = 111_320 * Math.cos((lat * Math.PI) / 180);
  const circulo = Array.from({ length: 32 }, (_, i) => {
    const a = (i / 32) * 2 * Math.PI;
    return [
      lng + (radioM * Math.cos(a)) / mLng,
      lat + (radioM * Math.sin(a)) / 110_574,
    ] as [number, number];
  });
  return (await coberturaDePoligono(circulo))?.terreno ?? null;
}

/**
 * Parte arbolada (árboles y manglar, que también es selva) de lo que no está
 * construido ni es agua, de 0 a 1.
 */
export function parteArbolada(c: Cobertura) {
  const ha = (clase: string) =>
    c.clases.find((x) => x.clase === clase)?.hectareas ?? 0;
  const libre = c.hectareasMedidas - ha('construido') - ha('agua');
  return libre > 0 ? (ha('arboles') + ha('manglar')) / libre : 0;
}

async function coberturaDePoligono(
  pol: [number, number][],
): Promise<{ terreno: Terreno; celdas: CeldasArboles } | null> {
  const lngs = pol.map((p) => p[0]);
  const lats = pol.map((p) => p[1]);
  const latMedia = (Math.min(...lats) + Math.max(...lats)) / 2;
  const mLng = 111_320 * Math.cos((latMedia * Math.PI) / 180); // m por grado
  const mLat = 110_574;
  const m2PorPixel = PIXEL * mLng * PIXEL * mLat;
  // La caja del terreno más la franja de alrededor.
  const margenLng = BORDE_M / mLng;
  const margenLat = BORDE_M / mLat;
  const oeste = Math.min(...lngs) - margenLng;
  const este = Math.max(...lngs) + margenLng;
  const sur = Math.min(...lats) - margenLat;
  const norte = Math.max(...lats) + margenLat;

  // Lados del terreno en metros, para medir qué tan lejos queda cada cuadro.
  const enM = ([x, y]: [number, number]) => [x * mLng, y * mLat];
  const lados = pol.map((p, i) => [
    ...enM(p),
    ...enM(pol[(i + 1) % pol.length]),
  ]);
  const cerca = (lng: number, lat: number) => {
    const [px, py] = enM([lng, lat]);
    return lados.some(([ax, ay, bx, by]) => {
      const dx = bx - ax;
      const dy = by - ay;
      const u = Math.max(
        0,
        Math.min(
          1,
          ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1),
        ),
      );
      return Math.hypot(ax + u * dx - px, ay + u * dy - py) <= BORDE_M;
    });
  };

  const adentro = new Map<number, number>(); // clase → m²
  const afuera = new Map<number, number>();
  // Celdas de árboles en una retícula común a todos los mosaicos (alineados
  // a múltiplos de 3°), con origen en la esquina noroeste de la caja.
  const lng0 = Math.floor(oeste / PIXEL) * PIXEL;
  const lat0 = Math.ceil(norte / PIXEL) * PIXEL;
  const arboles = new Map<number, number[]>(); // fila → columnas
  const arbolesBorde = new Map<number, number[]>();
  const suma = (m: Map<number, number>, v: number) =>
    m.set(v, (m.get(v) ?? 0) + m2PorPixel);
  const anota = (m: Map<number, number[]>, lng: number, lat: number) => {
    const fila = Math.round((lat0 - lat) / PIXEL - 0.5);
    const col = Math.round((lng - lng0) / PIXEL - 0.5);
    m.set(fila, [...(m.get(fila) ?? []), col]);
  };

  // Un terreno puede caer en la orilla de dos o cuatro mosaicos (Mérida está
  // justo en el paralelo 21): se lee la parte que toca en cada uno.
  for (
    let latSur = Math.floor(sur / PASO) * PASO;
    latSur <= norte;
    latSur += PASO
  ) {
    for (
      let lngOeste = Math.floor(oeste / PASO) * PASO;
      lngOeste <= este;
      lngOeste += PASO
    ) {
      const imagen = await (
        await fromUrl(urlMosaico(latSur, lngOeste))
      ).getImage();
      const [x0, y0] = imagen.getOrigin(); // esquina noroeste del mosaico
      const c0 = Math.max(0, Math.floor((oeste - x0) / PIXEL));
      const c1 = Math.min(imagen.getWidth(), Math.ceil((este - x0) / PIXEL));
      const f0 = Math.max(0, Math.floor((y0 - norte) / PIXEL));
      const f1 = Math.min(imagen.getHeight(), Math.ceil((y0 - sur) / PIXEL));
      if (c1 <= c0 || f1 <= f0) continue;
      const [banda] = (await imagen.readRasters({
        window: [c0, f0, c1, f1],
      })) as unknown as ArrayLike<number>[];
      const ancho = c1 - c0;
      for (let f = f0; f < f1; f++) {
        const lat = y0 - (f + 0.5) * PIXEL;
        for (let c = c0; c < c1; c++) {
          const lng = x0 + (c + 0.5) * PIXEL;
          const v = banda[(f - f0) * ancho + (c - c0)];
          if (dentro(lng, lat, pol)) {
            suma(adentro, v);
            if (CLASES[v] === 'arboles') anota(arboles, lng, lat);
          } else if (cerca(lng, lat)) {
            suma(afuera, v);
            if (CLASES[v] === 'arboles') anota(arbolesBorde, lng, lat);
          }
        }
      }
    }
  }

  const terreno = resumen(adentro);
  // Sin un solo píxel medido algo salió mal (fuera del mosaico, polígono
  // raro): mejor ningún dato que un terreno "vacío".
  if (!terreno) return null;
  const alrededor = resumen(afuera);
  return {
    terreno: {
      fuente: FUENTE_TERRENO,
      ...terreno,
      ...(alrededor && { alrededor: { distanciaM: BORDE_M, ...alrededor } }),
    },
    celdas: {
      lng0,
      lat0,
      paso: PIXEL,
      corridas: corridas(arboles),
      borde: corridas(arbolesBorde),
    },
  };
}

const redondea = (n: number) => Math.round(n * 10) / 10;

function resumen(m2: Map<number, number>): Cobertura | null {
  const clases = [...m2]
    .filter(([v]) => CLASES[v])
    .map(([v, area]) => ({
      clase: CLASES[v],
      hectareas: redondea(area / 10_000),
    }))
    .filter((c) => c.hectareas > 0)
    .sort((a, b) => b.hectareas - a.hectareas);
  if (!clases.length) return null;
  return {
    hectareasMedidas: redondea(
      [...m2.values()].reduce((s, a) => s + a, 0) / 10_000,
    ),
    clases,
  };
}

/** Columnas por fila → corridas planas [fila, columna, largo, …]. */
function corridas(filas: Map<number, number[]>) {
  const r: number[] = [];
  for (const [fila, cols] of [...filas].sort((a, b) => a[0] - b[0])) {
    cols.sort((a, b) => a - b);
    let inicio = cols[0];
    for (let i = 1; i <= cols.length; i++) {
      if (cols[i] === cols[i - 1] + 1) continue;
      r.push(fila, inicio, cols[i - 1] - inicio + 1);
      inicio = cols[i];
    }
  }
  return r;
}
