import { useEffect, useRef, useState } from 'react';
import {
  Map as MapaGL,
  LngLatBounds,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre arma la ruta de su worker en tiempo de ejecución y Vite no la ve:
// se importa como URL para que el build lo copie.
import urlWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { Urgencia } from './plazo';

export type Punto = {
  expediente: string;
  lat: number;
  lng: number;
  urgencia: Urgencia;
};

setWorkerUrl(urlWorker);

// Mismos colores que la leyenda y las fichas (index.css).
const COLOR: Record<Urgencia, string> = {
  holgado: '#0b6e78',
  pronto: '#8f5c00',
  ultimo: '#9c2d17',
  cerrado: '#69726c',
};

// Encuadre inicial: el estado de Yucatán.
const YUCATAN: [[number, number], [number, number]] = [
  [-90.45, 19.55],
  [-87.5, 21.65],
];

type Props = {
  region: string;
  llave: string;
  puntos: Punto[];
  onElegir: (expediente: string) => void;
};

export default function Mapa({ region, llave, puntos, onElegir }: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaGL | null>(null);
  // Si falla antes de dibujarse por primera vez (sin red, worker, llave), el
  // mapa quedaría como un rectángulo gris sin explicación: se dice qué pasó.
  const [fallo, setFallo] = useState(false);
  const elegir = useRef(onElegir);
  // Los puntos más recientes, para pintarlos cuando el mapa termine de cargar.
  const ultimos = useRef(puntos);
  useEffect(() => {
    elegir.current = onElegir;
    ultimos.current = puntos;
  });

  useEffect(() => {
    const m = new MapaGL({
      container: contenedor.current!,
      style: `https://maps.geo.${region}.amazonaws.com/v2/styles/Monochrome/descriptor?key=${llave}&color-scheme=Light`,
      bounds: YUCATAN,
      attributionControl: { compact: true },
    });
    let dibujado = false;
    m.once('idle', () => (dibujado = true));
    m.on('error', (e) => {
      console.error('Mapa:', e.error?.message ?? e);
      if (!dibujado) setFallo(true);
    });
    m.addControl(new NavigationControl({ showCompass: false }));
    m.on('load', () => {
      m.addSource('avisos', { type: 'geojson', data: geojson([]) });
      m.addLayer({
        id: 'avisos',
        type: 'circle',
        source: 'avisos',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 8, 13, 14],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.5,
        },
      });
      m.on('click', 'avisos', (e) => {
        const exp = e.features?.[0]?.properties?.expediente;
        if (exp) elegir.current(String(exp));
      });
      m.on(
        'mouseenter',
        'avisos',
        () => (m.getCanvas().style.cursor = 'pointer'),
      );
      m.on('mouseleave', 'avisos', () => (m.getCanvas().style.cursor = ''));
      mapa.current = m;
      pinta(m, ultimos.current, false);
    });
    return () => {
      m.remove();
      mapa.current = null;
    };
    // El mapa se crea una vez; los puntos se actualizan en el efecto de abajo.
  }, [region, llave]);

  useEffect(() => {
    if (mapa.current) pinta(mapa.current, puntos, true);
  }, [puntos]);

  return (
    <div className="mapa-marco">
      <div
        ref={contenedor}
        className="mapa"
        role="region"
        aria-label="Mapa de los proyectos. La misma información está en la lista."
      />
      {fallo && (
        <p className="mapa-aviso" role="status">
          No se pudo cargar el mapa. La lista tiene la misma información.
        </p>
      )}
    </div>
  );
}

// Pinta los puntos y encuadra el mapa en ellos: al cargar y al filtrar por
// municipio, para que no se amontonen en Mérida a la escala del estado.
function pinta(m: MapaGL, puntos: Punto[], animar: boolean) {
  (m.getSource('avisos') as GeoJSONSource | undefined)?.setData(
    geojson(puntos),
  );
  if (!puntos.length) return;
  const caja = new LngLatBounds();
  for (const p of puntos) caja.extend([p.lng, p.lat]);
  // Al filtrar, el mapa vuela al municipio en vez de saltar. MapLibre omite la
  // animación por su cuenta si el teléfono pide reducir movimiento.
  m.fitBounds(caja, { padding: 48, maxZoom: 12, duration: animar ? 700 : 0 });
}

function geojson(puntos: Punto[]): Parameters<GeoJSONSource['setData']>[0] {
  return {
    type: 'FeatureCollection',
    // Los vigentes se dibujan al final, encima de los cerrados.
    features: [...puntos]
      .sort(
        (a, b) =>
          Number(a.urgencia !== 'cerrado') - Number(b.urgencia !== 'cerrado'),
      )
      .map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
        properties: { expediente: p.expediente, color: COLOR[p.urgencia] },
      })),
  };
}
