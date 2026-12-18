/**
 * Coordenadas de los avisos: de los vértices UTM que trae el aviso (muchas
 * veces mal leídos por el OCR) a latitud y longitud. Sin dependencias de
 * servidor: la usan la función diaria y la app web.
 */
import proj4 from 'proj4';

// Yucatán cae en la zona UTM 16 norte.
const UTM16N = '+proj=utm +zone=16 +datum=WGS84 +units=m +no_defs';

export type Vertice = { x: number; y: number };

/**
 * Rango de la zona UTM 16N dentro de Yucatán. Las dos franjas no se traslapan,
 * así que sirven para saber si un número es coordenada este o norte, y para
 * reconocer cuándo el OCR movió el punto decimal.
 */
const ESTE_MIN = 150_000;
const ESTE_MAX = 500_000;
const NORTE_MIN = 2_150_000;
const NORTE_MAX = 2_460_000;

const esEste = (v: number) => v >= ESTE_MIN && v <= ESTE_MAX;
const esNorte = (v: number) => v >= NORTE_MIN && v <= NORTE_MAX;

/**
 * Pares de escalas a probar, del ajuste más pequeño al más grande: primero sin
 * tocar nada, y solo después moviendo el punto decimal.
 */
const PARES: [number, number][] = (() => {
  const escalas = [1, 10, 100, 1000, 0.1, 0.01, 0.001];
  const distorsion = (f: number) => Math.abs(Math.log10(f));
  return escalas
    .flatMap((fa) => escalas.map((fb) => [fa, fb] as [number, number]))
    .sort(
      (a, b) =>
        distorsion(a[0]) +
        distorsion(a[1]) -
        (distorsion(b[0]) + distorsion(b[1])),
    );
})();

/**
 * Acomoda un par de números a coordenadas creíbles.
 *
 * Los avisos escriben las coordenadas con coma de miles ("221,993.18") y el OCR
 * las devuelve de cuatro maneras distintas, todas vistas en avisos reales:
 *  - bien: 221993.18;
 *  - la coma se vuelve punto decimal: 221.99318;
 *  - el punto decimal desaparece: 23885268 por 238852.68;
 *  - las columnas vienen al revés, con la coordenada norte en X.
 *
 * El orden en que se prueba importa. Un mismo par admite a veces dos lecturas
 * válidas, una de ellas con las columnas invertidas: 23885268 dividido entre 10
 * parece coordenada norte, y entonces el par entero se lee al revés y el punto
 * sale 56 km más al norte. Por eso primero se agota el orden normal de las
 * columnas, con el ajuste de escala más pequeño, y solo si ninguno cuadra se
 * considera que vienen invertidas.
 */
function acomodaVertice(a: number, b: number): Vertice | null {
  for (const [fa, fb] of PARES) {
    const x = a * fa;
    const y = b * fb;
    if (esEste(x) && esNorte(y)) return { x, y };
  }
  for (const [fa, fb] of PARES) {
    const x = a * fa;
    const y = b * fb;
    if (esEste(y) && esNorte(x)) return { x: y, y: x };
  }
  return null;
}

const mediana = (valores: number[]) => {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2
    ? orden[medio]
    : (orden[medio - 1] + orden[medio]) / 2;
};

/**
 * Centro del proyecto en latitud y longitud, a partir de los vértices UTM.
 *
 * Se usa la mediana y no el promedio porque un solo vértice con un dígito de
 * más (2205434 por 225434, visto en un aviso real) arrastra el promedio
 * kilómetros. Devuelve null si no queda ningún vértice utilizable: sin
 * ubicación, el aviso se marca para revisión a mano en vez de inventar un punto.
 */
export function centroEnLatLng(vertices: Vertice[] | null | undefined) {
  const buenos: Vertice[] = [];
  for (const v of vertices ?? []) {
    if (!Number.isFinite(v?.x) || !Number.isFinite(v?.y)) continue;
    const acomodado = acomodaVertice(v.x, v.y);
    if (acomodado) buenos.push(acomodado);
  }
  if (!buenos.length) return null;

  const [lng, lat] = proj4(UTM16N, 'WGS84', [
    mediana(buenos.map((v) => v.x)),
    mediana(buenos.map((v) => v.y)),
  ]);

  // Caja de Yucatán con margen, por si algo se coló.
  const dentro = lat > 19.5 && lat < 22.0 && lng > -90.5 && lng < -87.4;
  return dentro
    ? {
        lat,
        lng,
        verticesUsados: buenos.length,
        verticesTotales: (vertices ?? []).length,
      }
    : null;
}

/**
 * El terreno del proyecto como anillo [lng, lat] para dibujarlo o medirlo.
 *
 * Se descartan los vértices a más de 3 km de la mediana (dígitos de más del
 * OCR). Aun así, el OCR a veces revuelve el orden de la tabla y el polígono sale
 * cruzado: por eso solo se acepta si su área se parece a la superficie que
 * declara el propio aviso (entre 75 % y 133 %). En los 11 avisos de 2026 los
 * 8 polígonos buenos dan entre 0.99 y 1.03; los revueltos, 0.32 y 0.45, y el
 * de la tabla repetida (110/2026), 0.61 una vez quitada la repetición. Sin
 * superficie declarada no hay con qué comprobarlo y devuelve null: más vale no
 * dibujar un terreno que dibujar uno falso.
 */
export function poligonoEnLatLng(
  vertices: Vertice[] | null | undefined,
  superficieM2: number | null | undefined,
): [number, number][] | null {
  const acomodados: Vertice[] = [];
  for (const v of vertices ?? []) {
    if (!Number.isFinite(v?.x) || !Number.isFinite(v?.y)) continue;
    const a = acomodaVertice(v.x, v.y);
    // Un vértice repetido es la tabla leída dos veces por el OCR (visto en
    // 110/2026): el polígono daría dos vueltas sobre sí mismo.
    if (a && !acomodados.some((b) => b.x === a.x && b.y === a.y))
      acomodados.push(a);
  }
  const mx = mediana(acomodados.map((v) => v.x));
  const my = mediana(acomodados.map((v) => v.y));
  const buenos = acomodados.filter(
    (v) => Math.hypot(v.x - mx, v.y - my) < 3000,
  );
  if (buenos.length < 3 || !superficieM2) return null;
  // Un polígono con lados que se cruzan es una tabla mal leída aunque el área
  // cuadre por casualidad (MIA-169/2025 en producción: columnas intercaladas).
  if (seCruza(buenos)) return null;
  const razon = areaM2(buenos) / superficieM2;
  if (razon < 0.75 || razon > 1.33) return null;
  return buenos.map(
    (v) => proj4(UTM16N, 'WGS84', [v.x, v.y]) as [number, number],
  );
}

// Área en metros cuadrados (fórmula del agrimensor sobre coordenadas UTM).
function areaM2(p: Vertice[]) {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s / 2);
}

// ¿Algún par de lados no contiguos se cruza? ponytail: O(n²), sobra para las
// decenas de vértices de un aviso.
function seCruza(p: Vertice[]) {
  const n = p.length;
  const giro = (a: Vertice, b: Vertice, c: Vertice) =>
    Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // comparten el vértice 0
      const [a, b] = [p[i], p[(i + 1) % n]];
      const [c, d] = [p[j], p[(j + 1) % n]];
      if (
        giro(a, b, c) * giro(a, b, d) < 0 &&
        giro(c, d, a) * giro(c, d, b) < 0
      )
        return true;
    }
  }
  return false;
}

/** ¿El punto (lng, lat) cae dentro del polígono? Rayo hacia el este. */
export function dentro(lng: number, lat: number, pol: [number, number][]) {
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
