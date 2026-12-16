/**
 * Comprueba que las coordenadas de un aviso caigan donde debe, con los tres
 * tipos de falla de OCR que aparecieron en avisos reales de 2026.
 *
 *   npx tsx scripts/prueba-datos/prueba-coordenadas.ts
 */
import {
  centroEnLatLng,
  type Vertice,
} from '../../amplify/shared/diario-oficial';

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

console.log(
  fallas ? `\n${fallas} caso(s) mal.` : '\nLos 8 casos salen donde deben.',
);
process.exit(fallas ? 1 : 0);
