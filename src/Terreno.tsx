import { useState } from 'react';
import type { Schema } from '../amplify/data/resource';
import { poligonoEnLatLng, type Vertice } from '../amplify/shared/coordenadas';

type Llave = { region: string; llave: string };

/**
 * El terreno del proyecto, dibujado con las coordenadas del aviso sobre una
 * imagen de satélite. Es una sola imagen fija (Amazon Location, GetStaticMap):
 * pesa poco y no necesita un segundo mapa interactivo en teléfonos sencillos.
 *
 * Si las coordenadas no pasan la comprobación de área, no se dibuja la orilla:
 * se muestra la zona alrededor del punto aproximado y se dice así.
 */
export default function Terreno({
  aviso,
  mapa,
  descripcionLugar,
}: {
  aviso: Schema['Aviso']['type'];
  mapa: Llave;
  descripcionLugar: string;
}) {
  const [fallo, setFallo] = useState(false);
  const anillo = poligonoEnLatLng(
    leeVertices(aviso.coordenadasUtm),
    aviso.superficieM2,
  );
  const orilla = anillo && conOrilla(anillo);
  const parametros =
    orilla ??
    (aviso.lat != null && aviso.lng != null
      ? alrededor(aviso.lat, aviso.lng)
      : null);
  if (!parametros) return null;
  if (fallo)
    return (
      <p className="terreno-aviso">
        No se pudo cargar la imagen de satélite del terreno.
      </p>
    );
  const url = (archivo: 'map' | 'map@2x') =>
    `https://maps.geo.${mapa.region}.amazonaws.com/v2/static/${archivo}?${new URLSearchParams(
      {
        style: 'Satellite',
        width: String(ANCHO),
        height: String(ALTO),
        'scale-unit': 'Kilometers',
        ...parametros,
        key: mapa.llave,
      },
    )}`;
  return (
    <figure className="terreno">
      <img
        src={url('map')}
        srcSet={`${url('map')} 1x, ${url('map@2x')} 2x`}
        width={ANCHO}
        height={ALTO}
        alt={
          orilla
            ? `Imagen de satélite del terreno del proyecto en ${descripcionLugar}, marcado con una línea amarilla.`
            : `Imagen de satélite de la zona aproximada del proyecto en ${descripcionLugar}.`
        }
        onError={() => setFallo(true)}
      />
      <figcaption>
        {orilla
          ? 'En amarillo, el terreno según las coordenadas del aviso.'
          : 'Zona aproximada: las coordenadas del aviso no se leyeron bien y el terreno no se dibuja. El punto amarillo es el centro estimado.'}{' '}
        La imagen de satélite puede tener meses o años.
      </figcaption>
    </figure>
  );
}

const ANCHO = 640;
const ALTO = 400;
// Límite de Amazon Location para geojson-overlay.
const MAX_OVERLAY = 4200;
const AMARILLO = {
  color: '#ffd23f',
  'outline-color': '#1d3529',
  'outline-width': '1px',
};

function leeVertices(crudo: unknown): Vertice[] | null {
  try {
    return typeof crudo === 'string' ? JSON.parse(crudo) : (crudo as Vertice[]);
  } catch {
    return null;
  }
}

const redondea = ([x, y]: [number, number]) => [
  Number(x.toFixed(5)),
  Number(y.toFixed(5)),
];

// Solo la orilla, sin relleno: el terreno se ve tal como está. Si el aviso trae
// tantos vértices que no caben en la URL, se toma uno de cada n.
function conOrilla(anillo: [number, number][]) {
  for (let paso = 1; anillo.length / paso >= 3; paso++) {
    const puntos = anillo.filter((_, i) => i % paso === 0);
    const overlay = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [...puntos, puntos[0]].map(redondea),
          },
          properties: { ...AMARILLO, width: '3px' },
        },
      ],
    });
    if (overlay.length <= MAX_OVERLAY)
      return { padding: '60', 'geojson-overlay': overlay };
  }
  return null;
}

function alrededor(lat: number, lng: number) {
  const [x, y] = redondea([lng, lat]);
  return {
    center: `${x},${y}`,
    radius: '700',
    'geojson-overlay': JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [x, y] },
          properties: AMARILLO,
        },
      ],
    }),
  };
}
