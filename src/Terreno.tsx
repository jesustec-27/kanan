import { useState } from 'react';
import type { Schema } from '../amplify/data/resource';
import type { Terreno as Medicion } from '../amplify/shared/terreno';
import { poligonoEnLatLng, type Vertice } from '../amplify/shared/coordenadas';
import { leeJson } from './leeJson';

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
  vista3d,
}: {
  aviso: Schema['Aviso']['type'];
  mapa: Llave;
  descripcionLugar: string;
  /**
   * En computadora el terreno ya se ve en 3D en el mapa grande: aquí van solo
   * las hectáreas y el escenario "si se desmonta", sin la imagen fija.
   */
  vista3d?: { desmonte: boolean; onDesmonte: (si: boolean) => void };
}) {
  const [fallo, setFallo] = useState(false);
  const anillo = poligonoEnLatLng(
    leeJson<Vertice[]>(aviso.coordenadasUtm),
    aviso.superficieM2,
  );
  if (vista3d)
    return anillo ? (
      <Cobertura crudo={aviso.terreno} vista3d={vista3d} />
    ) : (
      <p className="terreno-aviso">
        Las coordenadas del aviso no se leyeron bien: el mapa muestra la zona
        aproximada y no se puede medir el terreno.
      </p>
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
      {orilla && <Cobertura crudo={aviso.terreno} />}
    </figure>
  );
}

// Cómo se dice cada clase de WorldCover después de "X ha".
const NOMBRES: Record<string, string> = {
  arboles: 'de árboles',
  matorral: 'de matorral',
  pastizal: 'de pastizal',
  cultivo: 'de cultivo',
  construido: 'con construcciones',
  suelo_desnudo: 'de suelo sin vegetación',
  agua: 'de agua',
  humedal: 'de humedal',
  manglar: 'de manglar',
};

const ha = (n: number) =>
  n.toLocaleString('es-MX', { maximumFractionDigits: 1 });

/**
 * Lo que el satélite ve hoy dentro del terreno. El dato principal son los
 * árboles, porque es lo que se desmonta; si no hay, la cobertura más grande.
 */
function Cobertura({
  crudo,
  vista3d,
}: {
  crudo: unknown;
  vista3d?: { desmonte: boolean; onDesmonte: (si: boolean) => void };
}) {
  const t = leeJson<Medicion>(crudo);
  if (!t?.clases?.length) return null;
  const arboles = t.clases.find((c) => c.clase === 'arboles');
  const principal = arboles ?? t.clases[0];
  const resto = t.clases.filter((c) => c !== principal);
  const porcentaje = Math.round(
    (100 * principal.hectareas) / t.hectareasMedidas,
  );
  return (
    <div className="cobertura">
      <p className="cobertura-dato">
        <span className="cobertura-n">{ha(principal.hectareas)} ha</span>{' '}
        {NOMBRES[principal.clase]} en el terreno, el {porcentaje} %.
      </p>
      {!arboles && <p>El satélite no ve árboles en este terreno.</p>}
      {resto.length > 0 && (
        <p>
          Además:{' '}
          {resto
            .map((c) => `${ha(c.hectareas)} ha ${NOMBRES[c.clase]}`)
            .join(', ')}
          .
        </p>
      )}
      {vista3d && arboles && (
        <div className="escenario">
          <div className="conmutador" role="group" aria-label="Qué mostrar">
            <button
              type="button"
              aria-pressed={!vista3d.desmonte}
              onClick={() => vista3d.onDesmonte(false)}
            >
              Hoy
            </button>
            <button
              type="button"
              aria-pressed={vista3d.desmonte}
              onClick={() => vista3d.onDesmonte(true)}
            >
              Si se desmonta
            </button>
          </div>
          <p aria-live="polite">
            {vista3d.desmonte
              ? `Escenario, no una predicción: así quedaría el terreno sin sus ${ha(arboles.hectareas)} ha de árboles. El aviso no dice cuánto se desmontaría; eso viene en la Manifestación de Impacto Ambiental.`
              : 'En el mapa, cada cuadro verde es un cuadro de 10 m donde el satélite ve árboles. La altura está exagerada para que se vea.'}
          </p>
        </div>
      )}
      <p className="cobertura-fuente">
        Medido con imágenes de satélite ({t.fuente.nombre} {t.fuente.anio},
        cuadros de {t.fuente.resolucionM} m). «Árboles» incluye monte que volvió
        a crecer: no distingue selva madura de vegetación joven.
      </p>
    </div>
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
