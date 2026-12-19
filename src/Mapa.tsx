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
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../amplify/data/resource';
import { poligonoEnLatLng } from '../amplify/shared/coordenadas';
import type { Urgencia } from './plazo';
import { albarrada, arboles, VACIO } from './terreno3d';
import type { Cenotes } from '../amplify/shared/cenotes';
import type { CeldasArboles } from '../amplify/shared/terreno';
import type { Alertas } from '../amplify/shared/desmonte';
import { leeJson } from './leeJson';

export type Punto = {
  expediente: string;
  lat: number;
  lng: number;
  urgencia: Urgencia;
  /** Hectáreas de árboles medidas en el terreno; 0 si no se pudo medir. */
  ha: number;
  /** Proyecto federal: ubicación aproximada, se dibuja hueco. */
  federal?: boolean;
};

/** El proyecto que se ve en 3D (solo en computadora). */
export type Foco = Pick<
  Schema['Aviso']['type'],
  | 'expediente'
  | 'coordenadasUtm'
  | 'superficieM2'
  | 'lat'
  | 'lng'
  | 'cenotes'
  | 'fuente'
  | 'alertas'
>;

const client = generateClient<Schema>();

setWorkerUrl(urlWorker);

// Mismos colores que la leyenda y las fichas (index.css).
const COLOR: Record<Urgencia, string> = {
  holgado: '#0b6e78',
  pronto: '#8f5c00',
  ultimo: '#a3361c',
  cerrado: '#69726c',
};

// Encuadre inicial: el estado de Yucatán.
const YUCATAN: [[number, number], [number, number]] = [
  [-90.45, 19.55],
  [-87.5, 21.65],
];

// Alturas de dibujo, en metros: el satélite mide dónde hay árboles, no qué tan
// altos son. Exageradas para que se vean desde la vista oblicua.
const ALTO_ARBOL = 18;
const ALTO_MURO = 6;
// Con "reducir movimiento", los árboles desaparecen sin animación.
const VERDE = '#4a7d36';
const KANKAB = '#b3401f';
const AMBAR = '#e0a526';
// Azul agua, distinto del verde azulado de «3 días o más» en los puntos.
const CENOTE = '#1f9bd7';
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

type Props = {
  region: string;
  llave: string;
  puntos: Punto[];
  onElegir: (expediente: string) => void;
  /** Con foco, el mapa baja al terreno en 3D. */
  foco?: Foco | null;
  desmonte?: boolean;
  /** Satélite con calles (computadora) o mapa claro y ligero (celular). */
  satelite?: boolean;
};

export default function Mapa({
  region,
  llave,
  puntos,
  onElegir,
  foco = null,
  desmonte = false,
  satelite = false,
}: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaGL | null>(null);
  // Si falla antes de dibujarse por primera vez (sin red, worker, llave), el
  // mapa quedaría como un rectángulo gris sin explicación: se dice qué pasó.
  const [fallo, setFallo] = useState(false);
  const elegir = useRef(onElegir);
  // Los puntos más recientes, para pintarlos cuando el mapa termine de cargar.
  const ultimos = useRef(puntos);
  const enfocado = useRef(foco);
  const [listo, setListo] = useState(false);
  useEffect(() => {
    elegir.current = onElegir;
    ultimos.current = puntos;
    enfocado.current = foco;
  });

  useEffect(() => {
    const m = new MapaGL({
      container: contenedor.current!,
      style: `https://maps.geo.${region}.amazonaws.com/v2/styles/${satelite ? 'Hybrid' : 'Monochrome'}/descriptor?key=${llave}&color-scheme=Light`,
      bounds: YUCATAN,
      // Solo Yucatán: sin esto se podía alejar hasta ver el mundo entero.
      maxBounds: [
        [-92.2, 18.6],
        [-85.8, 22.6],
      ],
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
      // Con la vista inclinada se ve el horizonte: cielo claro en vez de vacío.
      m.setSky({
        'sky-color': '#bcd3e0',
        'horizon-color': '#e8eef0',
        'fog-color': '#e8eef0',
        'sky-horizon-blend': 0.6,
        'horizon-fog-blend': 0.6,
        'fog-ground-blend': 0.85,
      });
      m.addSource('celdas', { type: 'geojson', data: VACIO });
      m.addSource('albarrada', { type: 'geojson', data: VACIO });
      m.addSource('borde', { type: 'geojson', data: VACIO });
      // Escenario "si se desmonta": tierra roja donde hoy hay árboles.
      m.addLayer({
        id: 'desmonte',
        type: 'fill',
        source: 'celdas',
        paint: {
          'fill-color': KANKAB,
          'fill-opacity': 0,
          'fill-opacity-transition': { duration: quieto ? 0 : 700 },
        },
      });
      m.addLayer({
        id: 'arboles',
        type: 'fill-extrusion',
        source: 'celdas',
        paint: {
          'fill-extrusion-color': VERDE,
          'fill-extrusion-color-transition': { duration: quieto ? 0 : 900 },
          'fill-extrusion-height': ALTO_ARBOL,
          'fill-extrusion-height-transition': { duration: quieto ? 0 : 900 },
          'fill-extrusion-opacity': 0.95,
        },
      });
      // Árboles de la franja de alrededor: de pie siempre; en el escenario se
      // pintan de ámbar, porque resienten el desmonte de al lado.
      m.addLayer({
        id: 'borde',
        type: 'fill-extrusion',
        source: 'borde',
        paint: {
          'fill-extrusion-color': VERDE,
          'fill-extrusion-color-transition': { duration: quieto ? 0 : 900 },
          'fill-extrusion-height': ALTO_ARBOL,
          'fill-extrusion-opacity': 0.95,
        },
      });
      m.addLayer({
        id: 'albarrada',
        type: 'fill-extrusion',
        source: 'albarrada',
        paint: {
          'fill-extrusion-color': '#dcdbd2',
          'fill-extrusion-height': ALTO_MURO,
          'fill-extrusion-opacity': 1,
        },
      });
      // Cenotes conocidos del terreno enfocado (amplify/shared/cenotes.ts).
      // Predio de un proyecto federal: del tamaño que dice la gaceta, en su
      // lugar aproximado (su terreno no se publica).
      m.addSource('zona', { type: 'geojson', data: VACIO });
      m.addLayer({
        id: 'zona-relleno',
        type: 'fill',
        source: 'zona',
        paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.15 },
      });
      m.addLayer({
        id: 'zona',
        type: 'line',
        source: 'zona',
        paint: {
          'line-color': '#ffffff',
          'line-width': 2.5,
          'line-dasharray': [2, 2],
        },
      });
      m.addLayer({
        id: 'zona-nombre',
        type: 'symbol',
        source: 'zona',
        layout: {
          'symbol-placement': 'line',
          'text-field': 'Tamaño del predio, lugar aproximado',
          'text-size': 13,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': '#1b2a24',
          'text-halo-width': 1.5,
        },
      });
      // Cuadros de 30 m con alerta de pérdida de vegetación (Global Forest Watch).
      m.addSource('alertas', { type: 'geojson', data: VACIO });
      m.addLayer({
        id: 'alertas',
        type: 'circle',
        source: 'alertas',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 2, 17, 9],
          'circle-color': KANKAB,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1,
          'circle-pitch-alignment': 'map',
        },
      });
      m.addSource('cenotes', { type: 'geojson', data: VACIO });
      m.addLayer({
        id: 'cenotes',
        type: 'circle',
        source: 'cenotes',
        paint: {
          'circle-radius': 7,
          'circle-color': CENOTE,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
          'circle-pitch-alignment': 'map',
        },
      });
      m.addLayer({
        id: 'cenotes-nombre',
        type: 'symbol',
        source: 'cenotes',
        layout: {
          'text-field': ['get', 'nombre'],
          'text-size': 13,
          'text-offset': [0, 1.2],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': CENOTE,
          'text-halo-width': 1.5,
        },
      });
      m.addSource('avisos', { type: 'geojson', data: geojson([]) });
      m.addLayer({
        id: 'avisos',
        type: 'circle',
        source: 'avisos',
        paint: {
          // Más grande cuantos más árboles se midieron en su terreno.
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['sqrt', ['get', 'ha']],
            0,
            8,
            14,
            20,
          ],
          // Hueco = federal, en el centro de su municipio (aproximado).
          'circle-color': [
            'case',
            ['get', 'federal'],
            '#ffffff',
            ['get', 'color'],
          ],
          'circle-stroke-color': [
            'case',
            ['get', 'federal'],
            ['get', 'color'],
            '#ffffff',
          ],
          'circle-stroke-width': ['case', ['get', 'federal'], 4, 2.5],
        },
      });
      // El proyecto elegido: un anillo alrededor de su punto, para que se
      // note cuál está abierto aunque haya otros cerca.
      m.addLayer({
        id: 'avisos-elegido',
        type: 'circle',
        source: 'avisos',
        filter: ['==', ['get', 'expediente'], ''],
        paint: {
          'circle-radius': 18,
          'circle-color': 'rgba(0,0,0,0)',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 3,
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
      pinta(m, ultimos.current, false, !enfocado.current);
      setListo(true);
    });
    return () => {
      m.remove();
      mapa.current = null;
      setListo(false);
    };
    // El mapa se crea una vez; los puntos se actualizan en el efecto de abajo.
  }, [region, llave, satelite]);

  useEffect(() => {
    if (mapa.current) pinta(mapa.current, puntos, true, !enfocado.current);
  }, [puntos]);

  // Al elegir un proyecto, la cámara baja a su terreno: la albarrada en la
  // orilla y los árboles de pie. Al cerrarlo, regresa a todos los puntos.
  const exp = foco?.expediente;
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m) return;
    const f = enfocado.current;
    const fuente = (id: string) => m.getSource(id) as GeoJSONSource;
    fuente('celdas').setData(VACIO);
    fuente('borde').setData(VACIO);
    const cenotes = f ? (leeJson<Cenotes>(f.cenotes)?.lista ?? []) : [];
    const alertas = f ? (leeJson<Alertas>(f.alertas)?.puntos ?? []) : [];
    fuente('alertas').setData({
      type: 'FeatureCollection',
      features: alertas.map(([lng, lat, fecha]) => ({
        type: 'Feature',
        properties: { fecha },
        geometry: { type: 'Point', coordinates: [lng, lat] },
      })),
    });
    fuente('cenotes').setData({
      type: 'FeatureCollection',
      features: cenotes.map((c) => ({
        type: 'Feature',
        properties: { nombre: c.nombre },
        geometry: { type: 'Point', coordinates: [c.lng, c.lat] },
      })),
    });
    const anillo =
      f && poligonoEnLatLng(leeJson(f.coordenadasUtm), f.superficieM2);
    // Con terreno, el punto se esconde (la albarrada lo sustituye); sin
    // terreno se queda, para ver dónde cae respecto a los cenotes.
    m.setFilter(
      'avisos',
      f && anillo ? ['!=', ['get', 'expediente'], f.expediente] : null,
    );
    m.setFilter('avisos-elegido', [
      '==',
      ['get', 'expediente'],
      f && !anillo ? f.expediente : '',
    ]);
    const federal =
      f?.fuente === 'gaceta_semarnat' && f.lat != null && f.lng != null;
    // Un círculo con el área del predio: da idea de su tamaño real. Sin
    // superficie no se dibuja nada, solo el punto.
    const zona =
      federal && f.superficieM2
        ? circulo(f.lng!, f.lat!, Math.sqrt(f.superficieM2 / Math.PI))
        : null;
    fuente('zona').setData(
      zona
        ? {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Polygon', coordinates: [zona] },
          }
        : VACIO,
    );
    if (!f) {
      fuente('albarrada').setData(VACIO);
      pinta(m, ultimos.current, true);
      return;
    }
    if (federal) {
      // Se ve el predio con algo de su alrededor (al menos 600 m).
      fuente('albarrada').setData(VACIO);
      const caja = new LngLatBounds();
      for (const p of zona ?? []) caja.extend(p);
      for (const p of circulo(f.lng!, f.lat!, 600)) caja.extend(p);
      const camara = m.cameraForBounds(caja, {
        padding: { top: 60, bottom: 60, left: 60, right: 60 },
        bearing: -15,
        pitch: 45,
        maxZoom: 16,
      });
      if (camara) m.flyTo({ ...camara, pitch: 45, duration: 2000 });
      return;
    }
    fuente('albarrada').setData(albarrada(anillo));
    const caja = new LngLatBounds();
    if (anillo) for (const p of anillo) caja.extend(p);
    else if (f.lat != null && f.lng != null)
      caja.extend([f.lng, f.lat]).extend([f.lng + 0.006, f.lat + 0.006]);
    // Que se vean también los cenotes de alrededor.
    for (const c of cenotes) caja.extend([c.lng, c.lat]);
    if (!caja.isEmpty()) {
      const camara = m.cameraForBounds(caja, {
        // Abajo queda el control "Hoy / Si se desmonta".
        padding: { top: 60, bottom: 180, left: 60, right: 60 },
        bearing: -20,
        pitch: 55,
        maxZoom: 17,
      });
      if (camara) m.flyTo({ ...camara, pitch: 55, duration: 2200 });
    }
    // Las celdas pesan decenas de KB: se piden solo al abrir el proyecto.
    let vigente = true;
    client.models.Aviso.get(
      { expediente: f.expediente },
      { selectionSet: ['expediente', 'terrenoCeldas'] },
    )
      .then(({ data }) => {
        const c = leeJson<CeldasArboles>(data?.terrenoCeldas);
        if (!vigente || !anillo || !c) return;
        fuente('celdas').setData(arboles(c));
        fuente('borde').setData(arboles({ ...c, corridas: c.borde ?? [] }));
      })
      .catch((e) => console.error('Celdas del terreno:', e));
    return () => {
      vigente = false;
    };
  }, [listo, exp]);

  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m) return;
    m.setPaintProperty(
      'arboles',
      'fill-extrusion-height',
      desmonte ? 0 : ALTO_ARBOL,
    );
    // Los árboles bajan y se vuelven tierra roja; la capa de abajo llena los
    // huecos entre cuadros para que no quede un tejido verde y rojo.
    m.setPaintProperty(
      'arboles',
      'fill-extrusion-color',
      desmonte ? KANKAB : VERDE,
    );
    m.setPaintProperty('desmonte', 'fill-opacity', desmonte ? 0.9 : 0);
    m.setPaintProperty(
      'borde',
      'fill-extrusion-color',
      desmonte ? AMBAR : VERDE,
    );
  }, [listo, desmonte, exp]);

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
// municipio, para que no se amontonen en Mérida a la escala del estado. Con un
// proyecto enfocado solo pinta: la cámara es del proyecto.
/** Un círculo de `radioM` metros, cerrado, como lista de [lng, lat]. */
function circulo(lng: number, lat: number, radioM: number) {
  const mLng = 111_320 * Math.cos((lat * Math.PI) / 180);
  return Array.from({ length: 65 }, (_, i) => {
    const a = (i / 64) * 2 * Math.PI;
    return [
      lng + (radioM * Math.cos(a)) / mLng,
      lat + (radioM * Math.sin(a)) / 110_574,
    ] as [number, number];
  });
}

function pinta(m: MapaGL, puntos: Punto[], animar: boolean, encuadra = true) {
  (m.getSource('avisos') as GeoJSONSource | undefined)?.setData(
    geojson(puntos),
  );
  if (!puntos.length || !encuadra) return;
  const caja = new LngLatBounds();
  for (const p of puntos) caja.extend([p.lng, p.lat]);
  // Al filtrar, el mapa vuela al municipio en vez de saltar. MapLibre omite la
  // animación por su cuenta si el teléfono pide reducir movimiento.
  m.fitBounds(caja, {
    // Arriba a la izquierda va el resumen; abajo, la leyenda.
    padding: matchMedia('(min-width: 1000px)').matches
      ? { top: 170, bottom: 80, left: 60, right: 60 }
      : 40,
    maxZoom: 12,
    pitch: 0,
    bearing: 0,
    duration: animar ? 900 : 0,
  });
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
        properties: {
          expediente: p.expediente,
          color: COLOR[p.urgencia],
          ha: p.ha,
          federal: Boolean(p.federal),
        },
      })),
  };
}
