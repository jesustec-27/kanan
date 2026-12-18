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
import { poligonoEnLatLng, type Vertice } from './coordenadas';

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

export type Terreno = {
  fuente: typeof FUENTE_TERRENO;
  hectareasMedidas: number;
  // Hectáreas por clase, solo las que aparecen, de mayor a menor.
  clases: { clase: string; hectareas: number }[];
};

// Los mosaicos miden 3° × 3° y se nombran por su esquina suroeste.
const PASO = 3;
const PIXEL = 1 / 12_000; // grados: 10 m en el ecuador

function urlMosaico(latSur: number, lngOeste: number) {
  const ns = `${latSur >= 0 ? 'N' : 'S'}${String(Math.abs(latSur)).padStart(2, '0')}`;
  const eo = `${lngOeste >= 0 ? 'E' : 'W'}${String(Math.abs(lngOeste)).padStart(3, '0')}`;
  return `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_${ns}${eo}_Map.tif`;
}

function dentro(lng: number, lat: number, pol: [number, number][]) {
  let d = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [xi, yi] = pol[i];
    const [xj, yj] = pol[j];
    if (
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    )
      d = !d;
  }
  return d;
}

/**
 * Hectáreas de cada tipo de cobertura dentro del terreno. Devuelve null si el
 * polígono no es confiable. Lanza si WorldCover no responde: quien llama decide
 * (la ingesta guarda el aviso de todos modos, sin este dato).
 */
export async function coberturaDelTerreno(
  vertices: Vertice[] | null | undefined,
  superficieM2: number | null | undefined,
): Promise<Terreno | null> {
  const pol = poligonoEnLatLng(vertices, superficieM2);
  if (!pol) return null;

  const lngs = pol.map((p) => p[0]);
  const lats = pol.map((p) => p[1]);
  const [oeste, este] = [Math.min(...lngs), Math.max(...lngs)];
  const [sur, norte] = [Math.min(...lats), Math.max(...lats)];
  const latMedia = (sur + norte) / 2;
  const m2PorPixel =
    PIXEL * 111_320 * Math.cos((latMedia * Math.PI) / 180) * PIXEL * 110_574;

  const m2 = new Map<number, number>();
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
          if (!dentro(x0 + (c + 0.5) * PIXEL, lat, pol)) continue;
          const v = banda[(f - f0) * ancho + (c - c0)];
          m2.set(v, (m2.get(v) ?? 0) + m2PorPixel);
        }
      }
    }
  }

  const redondea = (n: number) => Math.round(n * 10) / 10;
  const clases = [...m2]
    .filter(([v]) => CLASES[v])
    .map(([v, area]) => ({
      clase: CLASES[v],
      hectareas: redondea(area / 10_000),
    }))
    .filter((c) => c.hectareas > 0)
    .sort((a, b) => b.hectareas - a.hectareas);
  // Sin un solo píxel medido algo salió mal (fuera del mosaico, polígono
  // raro): mejor ningún dato que un terreno "vacío".
  if (!clases.length) return null;
  return {
    fuente: FUENTE_TERRENO,
    hectareasMedidas: redondea(
      [...m2.values()].reduce((s, a) => s + a, 0) / 10_000,
    ),
    clases,
  };
}
