import type { CeldasArboles } from '../amplify/shared/terreno';

type Coleccion = {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'Polygon'; coordinates: number[][][] };
    properties: Record<string, never>;
  }[];
};

const poligonos = (anillos: number[][][]): Coleccion => ({
  type: 'FeatureCollection',
  features: anillos.map((a) => ({
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [[...a, a[0]]] },
    properties: {},
  })),
});

export const VACIO = poligonos([]);

/**
 * Un cuadrito por cada cuadro de 10 m donde el satélite ve árboles, con un
 * hueco de 1 m alrededor para que se lean como árboles y no como un bloque.
 */
export function arboles(c: CeldasArboles | null): Coleccion {
  if (!c) return VACIO;
  const hueco = c.paso * 0.1;
  const cuadros: number[][][] = [];
  for (let i = 0; i < c.corridas.length; i += 3) {
    const [fila, col, largo] = c.corridas.slice(i, i + 3);
    const norte = c.lat0 - fila * c.paso - hueco;
    const sur = c.lat0 - (fila + 1) * c.paso + hueco;
    for (let k = 0; k < largo; k++) {
      const oeste = c.lng0 + (col + k) * c.paso + hueco;
      const este = c.lng0 + (col + k + 1) * c.paso - hueco;
      cuadros.push([
        [oeste, norte],
        [este, norte],
        [este, sur],
        [oeste, sur],
      ]);
    }
  }
  return poligonos(cuadros);
}

/**
 * La albarrada: un muro de 3 m de ancho sobre cada lado del terreno, para
 * levantarlo en 3D. Las esquinas quedan abiertas; a esta escala no se nota.
 */
export function albarrada(anillo: [number, number][] | null): Coleccion {
  if (!anillo) return VACIO;
  const lat = (anillo[0][1] * Math.PI) / 180;
  const medio = 1.5; // metros a cada lado de la orilla
  const tramos = anillo.map(([x1, y1], i) => {
    const [x2, y2] = anillo[(i + 1) % anillo.length];
    // Perpendicular al lado, en metros, y de vuelta a grados.
    const dx = (x2 - x1) * 111_320 * Math.cos(lat);
    const dy = (y2 - y1) * 110_574;
    const largo = Math.hypot(dx, dy) || 1;
    const nx = ((-dy / largo) * medio) / (111_320 * Math.cos(lat));
    const ny = ((dx / largo) * medio) / 110_574;
    return [
      [x1 + nx, y1 + ny],
      [x2 + nx, y2 + ny],
      [x2 - nx, y2 - ny],
      [x1 - nx, y1 - ny],
    ];
  });
  return poligonos(tramos);
}
