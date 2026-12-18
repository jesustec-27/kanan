/**
 * Comprueba que las coordenadas de un aviso caigan donde debe, con los tres
 * tipos de falla de OCR que aparecieron en avisos reales de 2026.
 *
 *   npx tsx scripts/prueba-datos/prueba-coordenadas.ts
 */
import {
  centroEnLatLng,
  poligonoEnLatLng,
  type Vertice,
} from '../../amplify/shared/coordenadas';

const v = (x: number, y: number): Vertice => ({ x, y });

/** Distancia aproximada en kilómetros, suficiente para esta comprobación. */
function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dLat = (a.lat - b.lat) * 111.32;
  const dLng = (a.lng - b.lng) * 111.32 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

const casos = [
  {
    nombre:
      'MIA-169/2025 · un vértice con un dígito de más (2205434 por 225434)',
    vertices: [
      v(225432.8469, 2331663.9794),
      v(225384.3946, 2331545.8856),
      v(225433.6449, 2331657.0673),
      v(2205434.0596, 2331638.5292),
      v(225377.4958, 2331541.3286),
      v(225368.4558, 2331536.3218),
      v(225426.0041, 2331598.7804),
    ],
    cerca: { lat: 21.0, lng: -89.66 },
    tolerancia: 10,
  },
  {
    nombre:
      '109/2025 · el OCR se comió el punto decimal (23885268 por 238852.68)',
    vertices: [
      v(23885268, 2331406.92),
      v(238864.77, 2331485.83),
      v(238773.64, 2331500.34),
      v(238693.92, 233152067),
      v(238511.65, 2331543.25),
      v(238569.01, 2331349.22),
      v(23871081, 2331245.78),
    ],
    cerca: { lat: 21.07, lng: -89.51 }, // Conkal
    tolerancia: 10,
  },
  {
    nombre: '110/2026 · columnas invertidas: X trae la coordenada norte',
    vertices: [
      v(2235960.843, 259800.623),
      v(2235918.799, 259869.975),
      v(2235855.98, 259831.891),
      v(2235881.664, 259790.567),
      v(2235903.23, 259755.748),
    ],
    cerca: { lat: 20.2, lng: -89.28 }, // Tekax
    tolerancia: 10,
  },
  {
    nombre: '030/2026 · la coma de miles se volvió punto decimal (221.99318)',
    vertices: [
      v(221.99318, 2311786.72),
      v(221.93697, 2311566.62),
      v(222.14683, 2311499.74),
      v(222.35677, 2311433.16),
      v(222.41301, 2311653.48),
      v(222.20306, 2311720.21),
    ],
    cerca: { lat: 20.9, lng: -89.68 }, // Santa Cruz Palomeque, al sur de Mérida
    tolerancia: 10,
  },
  {
    nombre: '220/2025 · coma de miles en el este y punto correcto en el norte',
    vertices: [
      v(235.827632, 2317464.83),
      v(235.890255, 2317442.96),
      v(235.865771, 2317273.96),
      v(235.70111, 2317332),
    ],
    cerca: { lat: 20.94, lng: -89.54 }, // Kanasín
    tolerancia: 10,
  },
  {
    nombre: '109/2025 · el punto decimal desapareció en las dos columnas',
    vertices: [
      v(23885268, 23314069.2),
      v(23886477, 2331485.83),
      v(23877364, 2331500.34),
      v(23877459, 2331511.01),
      v(23869392, 233152067),
      v(23851165, 2331543.25),
    ],
    cerca: { lat: 21.07, lng: -89.51 }, // Conkal
    tolerancia: 10,
  },
  {
    nombre: 'aviso sin coordenadas',
    vertices: [],
    cerca: null,
    tolerancia: 0,
  },
  {
    nombre: 'coordenadas de otro estado: se descartan',
    vertices: [v(500000, 2000000)],
    cerca: null,
    tolerancia: 0,
  },
];

let fallas = 0;
for (const caso of casos) {
  const centro = centroEnLatLng(caso.vertices);

  if (!caso.cerca) {
    const bien = centro === null;
    if (!bien) fallas++;
    console.log(
      `${bien ? '✓' : '✗'} ${caso.nombre} → ${bien ? 'null' : JSON.stringify(centro)}`,
    );
    continue;
  }

  if (!centro) {
    fallas++;
    console.log(`✗ ${caso.nombre} → devolvió null`);
    continue;
  }
  const distancia = km(centro, caso.cerca);
  const bien = distancia <= caso.tolerancia;
  if (!bien) fallas++;
  console.log(
    `${bien ? '✓' : '✗'} ${caso.nombre}\n    ${centro.lat.toFixed(5)}, ${centro.lng.toFixed(5)}` +
      ` · ${distancia.toFixed(1)} km del centro esperado · ${centro.verticesUsados} vértices usados`,
  );
}

// El polígono de Tágora (Conkal, 017/2026) mide 50 ha según el aviso. Se le
// agrega un vértice a 20 km, como los que deja el OCR, que debe descartarse.
const TAGORA = [
  [240589.376, 2335344.459],
  [240584.567, 2335222.919],
  [240735.723, 2335146.61],
  [240654.936, 2334996.589],
  [240528.208, 2335024.899],
  [240490.699, 2334930.471],
  [240656.45, 2334672.7],
  [240769.399, 2334497.234],
  [240871.392, 2334338.781],
  [240956.097, 2334207.158],
  [241129.06, 2333938.391],
  [241257.644, 2333738.579],
  [241306.441, 2333662.748],
  [241427.543, 2333729.98],
  [240711.767, 2335529.698],
].map(([x, y]) => v(x, y));
const anillo = poligonoEnLatLng([...TAGORA, v(260000, 2335000)], 500_000);
// Área aproximada en hectáreas a partir de lng/lat (suficiente a esta escala).
const hectareas = (a: [number, number][]) => {
  const lat0 = (a[0][1] * Math.PI) / 180;
  const p = a.map(([lng, lat]) => [
    lng * 111_320 * Math.cos(lat0),
    lat * 110_574,
  ]);
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s / 2) / 10_000;
};
const haTagora = anillo ? hectareas(anillo) : 0;
const poligonoBien = anillo?.length === 15 && Math.abs(haTagora - 50) < 1;
if (!poligonoBien) fallas++;
console.log(
  `${poligonoBien ? '✓' : '✗'} polígono de Tágora: ${anillo?.length ?? 0} vértices, ${haTagora.toFixed(1)} ha (el aviso dice 50)`,
);
const sinPoligono = poligonoEnLatLng(
  [v(240589, 2335344), v(240584, 2335222)],
  500_000,
);
if (sinPoligono !== null) fallas++;
console.log(
  `${sinPoligono === null ? '✓' : '✗'} con dos vértices no hay polígono → null`,
);

// La tabla leída dos veces por el OCR (110/2026): mismo polígono, sin repetir.
const doble = poligonoEnLatLng([...TAGORA, ...TAGORA], 500_000);
const dobleBien = doble?.length === 15;
if (!dobleBien) fallas++;
console.log(
  `${dobleBien ? '✓' : '✗'} tabla repetida → ${doble?.length ?? 0} vértices (15)`,
);

// MIA-169/2025 tal como quedó en producción: el OCR intercaló las dos columnas
// de la tabla y el polígono zigzaguea, aunque su área cae cerca de la declarada.
const ZIGZAG = [
  [225432.8469, 2331663.9794],
  [225384.3946, 2331545.8856],
  [225433.6449, 2331657.0673],
  [225377.4958, 2331541.3286],
  [225368.4558, 2331536.3218],
  [225362.8357, 2331533.6999],
  [225355.1449, 2331355.1449],
  [225347.2624, 2331528.1698],
  [225347.1974, 2331525.8279],
  [225329.023, 2331524.587],
  [225303.7665, 2331521.644],
  [225275.3098, 2331712.5087],
  [225295.548, 2331715.1315],
  [225295.186, 2331724.4775],
  [225361.2493, 2331724.0329],
  [225423.2002, 2331732.3403],
  [225432.8469, 2331663.9794],
].map(([x, y]) => v(x, y));
const zigzag = poligonoEnLatLng(ZIGZAG, 25_590.03);
if (zigzag !== null) fallas++;
console.log(`${zigzag === null ? '✓' : '✗'} lados que se cruzan → null`);

// Mismos vértices, pero el aviso declara el doble: algo se leyó mal.
const noCuadra = poligonoEnLatLng(TAGORA, 1_000_000);
if (noCuadra !== null) fallas++;
console.log(
  `${noCuadra === null ? '✓' : '✗'} área que no cuadra con la del aviso → null`,
);
const sinSuperficie = poligonoEnLatLng(TAGORA, null);
if (sinSuperficie !== null) fallas++;
console.log(
  `${sinSuperficie === null ? '✓' : '✗'} sin superficie declarada → null`,
);

console.log(
  fallas ? `\n${fallas} caso(s) mal.` : '\nLos 14 casos salen donde deben.',
);
process.exit(fallas ? 1 : 0);
