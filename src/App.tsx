import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../amplify/data/resource';
import outputs from '../amplify_outputs.json';
import {
  diasRestantes,
  fechaLarga,
  hoyEnMerida,
  urgencia,
  type Urgencia,
} from './plazo';
import { leeJson } from './leeJson';
import type { Terreno as Medicion } from '../amplify/shared/terreno';

const Mapa = lazy(() =>
  import('./Mapa').catch(() => ({
    default: () => (
      <div className="mapa mapa-vacio">
        No se pudo cargar el mapa. La lista tiene la misma información.
      </div>
    ),
  })),
);
// La imagen de satélite necesita proj4 para pasar las coordenadas UTM del
// aviso a latitud y longitud: se carga solo al abrir una ficha.
const Terreno = lazy(() => import('./Terreno'));
const client = generateClient<Schema>();
const NINGUNO: never[] = [];

// Todo menos el texto del aviso y las celdas de árboles, que pesan y la lista
// no usa: las celdas las pide el mapa al abrir un proyecto.
const CAMPOS = [
  'expediente',
  'tipoProyecto',
  'nombreProyecto',
  'descripcion',
  'promovente',
  'municipio',
  'localidad',
  'tablajes',
  'superficieM2',
  'coordenadasUtm',
  'lat',
  'lng',
  'terreno',
  'fechaPublicacion',
  'fechaLimite',
  'fechaLimiteAproximada',
  'diasPlazo',
  'pdfUrl',
  'pagina',
  'estado',
  'confianza',
  'createdAt',
  'updatedAt',
] as const;

// En computadora: mapa satelital a todo lo alto, ficha como panel encima y el
// terreno en 3D. En celular: mapa claro, ficha como hoja e imagen fija.
const ANCHA = '(min-width: 1000px)';
const escuchaAncho = (avisar: () => void) => {
  const q = matchMedia(ANCHA);
  q.addEventListener('change', avisar);
  return () => q.removeEventListener('change', avisar);
};
const useEscritorio = () =>
  useSyncExternalStore(escuchaAncho, () => matchMedia(ANCHA).matches);

/** Hectáreas de árboles medidas en el terreno; 0 si no se midió. */
const haArboles = (a: AvisoBD) =>
  leeJson<Medicion>(a.terreno)?.clases?.find((c) => c.clase === 'arboles')
    ?.hectareas ?? 0;

type AvisoBD = Schema['Aviso']['type'];
type Aviso = AvisoBD & { dias: number; urgencia: Urgencia };

// Sale de backend.ts (custom.mapa). Si falta, la app sigue con la lista.
const mapa = (
  outputs as { custom?: { mapa?: { region: string; llave: string } } }
).custom?.mapa;

const SDS = {
  direccion: 'Calle 64 núm. 437, entre 53 y 47-A, Centro, Mérida',
  // Viene en el pie de página de cada aviso.
  telefono: '999 930 3380',
};

type Carga =
  | { estado: 'cargando' }
  | { estado: 'error'; mensaje: string }
  // `guardadoEl`: los avisos vienen de la copia del teléfono, no del servidor.
  // `sinActualizar`: se intentó traer la lista nueva y falló.
  | {
      estado: 'listo';
      avisos: Aviso[];
      guardadoEl?: string;
      sinActualizar?: boolean;
    };

// La última lista que llegó del servidor se guarda en el teléfono: se muestra
// al instante mientras llega la nueva (la primera respuesta tarda 2-3 s) y
// sirve sin conexión. Sin `textoOriginal`, que pesa y la app no lo muestra.
const CACHE = 'kanan-avisos-v1';
type Guardado = { guardadoEl: string; avisos: AvisoBD[] };

function leeGuardado(): Guardado | null {
  try {
    return JSON.parse(localStorage.getItem(CACHE) ?? 'null');
  } catch {
    return null;
  }
}

const conPlazo = (lista: AvisoBD[]): Aviso[] =>
  lista
    .map((a) => {
      const dias = diasRestantes(a.fechaPublicacion, a.fechaLimite);
      return { ...a, dias, urgencia: urgencia(dias) } as Aviso;
    })
    .sort((a, b) => (a.fechaLimite < b.fechaLimite ? 1 : -1));

function cargaInicial(): Carga {
  const g = leeGuardado();
  return g
    ? { estado: 'listo', avisos: conPlazo(g.avisos), guardadoEl: g.guardadoEl }
    : { estado: 'cargando' };
}

/** Quita acentos y mayúsculas, para buscar "merida" y encontrar "Mérida". */
const normal = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export default function App() {
  const [carga, setCarga] = useState<Carga>(cargaInicial);
  const [municipio, setMunicipio] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [abierto, setAbierto] = useState<string | null>(() =>
    new URLSearchParams(location.search).get('aviso'),
  );

  const cargar = useCallback(async () => {
    try {
      // ponytail: una sola página de hasta 1000 avisos; son ~20 al año.
      // Paginar con nextToken cuando pase de unos cientos.
      const { data: lista, errors } = await client.models.Aviso.list({
        limit: 1000,
        selectionSet: CAMPOS,
      });
      if (errors?.length) throw new Error(errors[0].message);
      const data = lista as unknown as AvisoBD[];
      setCarga({ estado: 'listo', avisos: conPlazo(data) });
      try {
        localStorage.setItem(
          CACHE,
          JSON.stringify({ guardadoEl: hoyEnMerida(), avisos: data }),
        );
      } catch {
        // Sin espacio o en modo privado: la app sigue, solo sin copia.
      }
    } catch (e) {
      console.error(e);
      const mensaje = navigator.onLine
        ? 'No se pudieron cargar los avisos. Vuelve a intentar en un momento.'
        : 'Sin conexión a internet. Conéctate y vuelve a intentar.';
      // Con copia guardada se sigue mostrando, con su fecha; sin ella, el error.
      setCarga((c) =>
        c.estado === 'listo' && c.guardadoEl
          ? { ...c, sinActualizar: true }
          : { estado: 'error', mensaje },
      );
    }
  }, []);

  const reintentar = () => {
    setCarga({ estado: 'cargando' });
    cargar();
  };

  useEffect(() => {
    cargar();
  }, [cargar]);

  const avisos = carga.estado === 'listo' ? carga.avisos : NINGUNO;
  const municipios = useMemo(
    () =>
      [...new Set(avisos.map((a) => a.municipio))].sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    [avisos],
  );
  const visibles = useMemo(() => {
    const q = normal(busqueda.trim());
    return avisos.filter(
      (a) =>
        (!municipio || a.municipio === municipio) &&
        (!q ||
          normal(
            [
              a.nombreProyecto,
              a.tipoProyecto,
              a.expediente,
              a.promovente,
              a.localidad,
              a.municipio,
            ].join(' '),
          ).includes(q)),
    );
  }, [avisos, municipio, busqueda]);
  const abiertos = visibles.filter((a) => a.urgencia !== 'cerrado');
  const cerrados = visibles.filter((a) => a.urgencia === 'cerrado');
  const puntos = useMemo(
    () =>
      visibles.flatMap((a) =>
        a.lat != null && a.lng != null
          ? [
              {
                expediente: a.expediente,
                lat: a.lat,
                lng: a.lng,
                urgencia: a.urgencia,
                ha: haArboles(a),
              },
            ]
          : [],
      ),
    [visibles],
  );

  // Abrir una ficha agrega una entrada al historial, para que el botón
  // "atrás" del teléfono la cierre en vez de sacar a la persona de Kanan.
  const abrir = useCallback((exp: string) => {
    setAbierto(exp);
    const url = new URL(location.href);
    url.searchParams.set('aviso', exp);
    history.pushState({ ficha: true }, '', url);
  }, []);

  const cerrar = useCallback(() => {
    // Abierta desde Kanan: se regresa en el historial y popstate la cierra.
    // Abierta desde una liga compartida: no hay a dónde regresar, se limpia.
    if (history.state?.ficha) return history.back();
    setAbierto(null);
    const url = new URL(location.href);
    url.searchParams.delete('aviso');
    history.replaceState(null, '', url);
  }, []);

  useEffect(() => {
    const alNavegar = () =>
      setAbierto(new URLSearchParams(location.search).get('aviso'));
    addEventListener('popstate', alNavegar);
    return () => removeEventListener('popstate', alNavegar);
  }, []);

  const avisoAbierto = avisos.find((a) => a.expediente === abierto);
  const escritorio = useEscritorio();
  const [desmonte, setDesmonte] = useState(false);
  // Cada proyecto se abre mostrando el terreno de hoy.
  const [ultimoAbierto, setUltimoAbierto] = useState(abierto);
  if (abierto !== ultimoAbierto) {
    setUltimoAbierto(abierto);
    setDesmonte(false);
  }
  const medidos = avisos.filter((a) => haArboles(a) > 0);
  const haTotal = medidos.reduce((s, a) => s + haArboles(a), 0);

  return (
    <div className="app">
      <header className="encabezado">
        <p className="marca">Kanan</p>
        <h1>Proyectos en consulta pública ambiental en Yucatán</h1>
        <p className="entrada">
          Cuando el Estado publica un proyecto, hay 5 días hábiles para
          revisarlo en persona y opinar. Aquí ves cuáles son y cuánto tiempo
          queda.
        </p>
      </header>

      <div className="lienzo">
        {mapa ? (
          <Suspense
            fallback={<div className="mapa mapa-vacio">Cargando el mapa…</div>}
          >
            <Mapa
              region={mapa.region}
              llave={mapa.llave}
              puntos={puntos}
              onElegir={abrir}
              satelite={escritorio}
              foco={escritorio ? avisoAbierto : null}
              desmonte={desmonte}
            />
          </Suspense>
        ) : (
          <div className="mapa mapa-vacio">
            El mapa no está disponible. La lista sí.
          </div>
        )}
        <ul
          className="leyenda"
          aria-label="Colores del mapa"
          hidden={escritorio && !!avisoAbierto}
        >
          <li data-urgencia="holgado">Quedan 3 o más</li>
          <li data-urgencia="pronto">Quedan 2</li>
          <li data-urgencia="ultimo">Último día</li>
          <li data-urgencia="cerrado">Ya cerró</li>
          <li className="leyenda-tamano">Más grande: más árboles medidos</li>
        </ul>
        {escritorio && !avisoAbierto && medidos.length > 0 && (
          <p className="resumen">
            <strong>
              {haTotal.toLocaleString('es-MX', { maximumFractionDigits: 0 })}{' '}
              hectáreas de árboles
            </strong>{' '}
            hay hoy en los terrenos de {medidos.length} proyectos, según el
            satélite. Elige uno para verlo en 3D.
          </p>
        )}
      </div>

      <main className="lista">
        {carga.estado === 'cargando' && (
          <p className="estado">Cargando avisos…</p>
        )}
        {carga.estado === 'error' && (
          <div className="estado" role="alert">
            <p>{carga.mensaje}</p>
            <button type="button" className="boton" onClick={reintentar}>
              Volver a intentar
            </button>
          </div>
        )}
        {carga.estado === 'listo' && (
          <>
            {carga.guardadoEl && (
              <p className="estado" role="status">
                Mostrando los avisos guardados en este teléfono el{' '}
                {fechaLarga(carga.guardadoEl)}.{' '}
                {carga.sinActualizar
                  ? 'No se pudieron traer avisos nuevos: revisa tu conexión.'
                  : 'Buscando avisos nuevos…'}
              </p>
            )}
            <label className="filtro">
              Buscar
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Nombre, expediente, empresa o lugar"
              />
            </label>
            <label className="filtro">
              Municipio
              <select
                value={municipio}
                onChange={(e) => setMunicipio(e.target.value)}
              >
                <option value="">Todos ({avisos.length} avisos)</option>
                {municipios.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>

            <section aria-labelledby="t-abiertos">
              <h2 id="t-abiertos">En consulta ahora</h2>
              {abiertos.length ? (
                <Lista avisos={abiertos} onAbrir={abrir} />
              ) : (
                <p className="vacio">
                  {busqueda
                    ? `Ningún proyecto en consulta coincide con «${busqueda}».`
                    : `Hoy no hay proyectos en consulta${municipio ? ` en ${municipio}` : ''}. Kanan revisa el Diario Oficial cada mañana a las 7.`}
                </p>
              )}
            </section>

            {cerrados.length > 0 && (
              <section aria-labelledby="t-cerrados">
                <h2 id="t-cerrados">Consultas que ya cerraron</h2>
                <Lista avisos={cerrados} onAbrir={abrir} />
              </section>
            )}
          </>
        )}
      </main>

      <footer className="pie">
        Kanan lee el Diario Oficial del Gobierno del Estado de Yucatán cada
        mañana y extrae los avisos de la Secretaría de Desarrollo Sustentable.{' '}
        <em>Kanan</em> significa «cuidar» en maya.
      </footer>

      <Ficha
        aviso={avisoAbierto}
        avisos={avisos}
        onAbrir={abrir}
        onCerrar={cerrar}
        escritorio={escritorio}
        desmonte={desmonte}
        onDesmonte={setDesmonte}
      />
    </div>
  );
}

function Lista({
  avisos,
  onAbrir,
}: {
  avisos: Aviso[];
  onAbrir: (exp: string) => void;
}) {
  return (
    <ul className="avisos">
      {avisos.map((a) => (
        <li key={a.expediente}>
          <button
            type="button"
            className="aviso"
            data-urgencia={a.urgencia}
            onClick={() => onAbrir(a.expediente)}
          >
            <span className="cuenta" aria-hidden="true">
              {a.urgencia === 'cerrado' ? (
                <span className="cuenta-u">cerró</span>
              ) : (
                <>
                  <span className="cuenta-n">{a.dias}</span>
                  <span className="cuenta-u">
                    {a.dias === 1 ? 'día' : 'días'}
                  </span>
                </>
              )}
            </span>
            <span className="aviso-texto">
              <strong>{titulo(a)}</strong>
              <span>{lugar(a)}</span>
              <span className="tenue">{resumenPlazo(a)}</span>
              {a.urgencia !== 'cerrado' && <Cinta aviso={a} />}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Los días hábiles del plazo como una cinta: los que quedan, en color. */
function Cinta({ aviso }: { aviso: Aviso }) {
  const total = Math.max(aviso.diasPlazo ?? 5, aviso.dias);
  return (
    <span className="cinta" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} data-queda={i >= total - aviso.dias} />
      ))}
    </span>
  );
}

function Ficha({
  aviso,
  avisos,
  onAbrir,
  onCerrar,
  escritorio,
  desmonte,
  onDesmonte,
}: {
  aviso: Aviso | undefined;
  avisos: Aviso[];
  onAbrir: (exp: string) => void;
  onCerrar: () => void;
  escritorio: boolean;
  desmonte: boolean;
  onDesmonte: (si: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Al cerrar, `aviso` pasa a undefined de inmediato, pero la ficha tarda
  // 180 ms en bajar: se sigue mostrando el último para no bajar una hoja vacía.
  const [mostrado, setMostrado] = useState(aviso);
  if (aviso && aviso !== mostrado) setMostrado(aviso);
  const a = aviso ?? mostrado;
  useEffect(() => {
    const d = ref.current!;
    // En computadora es un panel sobre el mapa, sin tapar lo demás: así se
    // puede mover el mapa en 3D o elegir otro proyecto de la lista.
    if (aviso && !d.open) {
      if (escritorio) d.show();
      else d.showModal();
    }
    if (!aviso && d.open) d.close();
    // Al pasar a otro proyecto desde "Otros proyectos cerca", empieza arriba.
    d.scrollTop = 0;
  }, [aviso, escritorio]);

  // Un panel no modal no se cierra solo con Escape.
  useEffect(() => {
    if (!aviso || !escritorio) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  }, [aviso, escritorio, onCerrar]);

  return (
    <dialog
      ref={ref}
      className="ficha"
      onClose={onCerrar}
      aria-labelledby="ficha-titulo"
    >
      {a && (
        <>
          <button type="button" className="cerrar" onClick={onCerrar}>
            Cerrar
          </button>
          {nombreCorto(a) && (
            <p className="ficha-tipo">
              {capital(a.tipoProyecto ?? 'Proyecto')}
            </p>
          )}
          <h2 id="ficha-titulo">
            {nombreCorto(a) ?? capital(a.tipoProyecto ?? 'Proyecto')}
          </h2>
          <p className="ficha-lugar">{lugar(a)}</p>

          {mapa && (
            <Suspense fallback={<div className="terreno-espera" />}>
              <Terreno
                key={a.expediente}
                aviso={a}
                mapa={mapa}
                descripcionLugar={lugar(a)}
                vista3d={escritorio ? { desmonte, onDesmonte } : undefined}
              />
            </Suspense>
          )}

          <div className="plazo" data-urgencia={a.urgencia}>
            {a.urgencia === 'cerrado' ? (
              <p className="plazo-frase">
                La consulta cerró el {fechaLarga(a.fechaLimite)}.
              </p>
            ) : (
              <>
                <p className="plazo-numero">{a.dias}</p>
                <p className="plazo-frase">
                  {a.dias === 1
                    ? 'Hoy es el último día hábil para revisarlo.'
                    : `días hábiles para revisarlo. Vence el ${fechaLarga(a.fechaLimite)}.`}
                </p>
              </>
            )}
            {a.fechaLimiteAproximada && (
              <p className="nota">
                Fecha aproximada: el calendario oficial de días inhábiles de ese
                año aún no se publica. Podría vencer uno o dos días después,
                nunca antes.
              </p>
            )}
          </div>

          {a.urgencia !== 'cerrado' && (
            <section className="ficha-bloque">
              <h3>Cómo revisarlo</h3>
              <p>
                En persona, en la Secretaría de Desarrollo Sustentable:{' '}
                {SDS.direccion}. Pide la Manifestación de Impacto Ambiental del
                expediente <strong>{a.expediente}</strong>: el estudio que
                explica qué daños podría causar el proyecto y cómo piensa
                reducirlos.
              </p>
              <p>
                Según el propio aviso, la consulta sirve para hacer
                observaciones y proponer medidas adicionales para prevenir o
                reducir los daños. Llévalas por escrito.
              </p>
              <p>
                Antes de ir, confirma el horario al{' '}
                <a href={`tel:+52${SDS.telefono.replace(/\s/g, '')}`}>
                  {SDS.telefono}
                </a>
                .
              </p>
            </section>
          )}

          <dl className="datos">
            {a.nombreProyecto && !nombreCorto(a) && (
              <>
                <dt>Nombre en el aviso</dt>
                <dd>{a.nombreProyecto}</dd>
              </>
            )}
            {a.promovente && (
              <>
                <dt>Quién lo promueve</dt>
                <dd>{a.promovente}</dd>
              </>
            )}
            {a.superficieM2 != null && (
              <>
                <dt>Superficie</dt>
                <dd>{superficie(a.superficieM2)}</dd>
              </>
            )}
            <dt>Expediente</dt>
            <dd>{a.expediente}</dd>
            <dt>Publicado</dt>
            <dd>{fechaLarga(a.fechaPublicacion)}</dd>
          </dl>

          {a.descripcion && <p className="descripcion">{a.descripcion}</p>}

          <Cercanos aviso={a} avisos={avisos} onAbrir={onAbrir} />

          {/* Una consulta cerrada ya no se puede revisar: lo útil es el aviso
              original, y compartir pasa a segundo plano. */}
          <div className="acciones" data-cerrado={a.urgencia === 'cerrado'}>
            <a
              className={`boton ${a.urgencia === 'cerrado' ? 'boton-secundario' : 'boton-whatsapp'}`}
              href={ligaWhatsApp(a)}
              target="_blank"
              rel="noopener"
            >
              Compartir por WhatsApp
            </a>
            <a
              className={`boton ${a.urgencia === 'cerrado' ? '' : 'boton-secundario'}`}
              href={`${a.pdfUrl}#page=${a.pagina}`}
              target="_blank"
              rel="noopener"
            >
              Ver el aviso original (página {a.pagina})
            </a>
          </div>

          <p className="advertencia">
            Información extraída automáticamente; verifica en el documento
            oficial.
            {a.estado !== 'publicado' &&
              ' Este aviso aún no lo revisa una persona.'}
          </p>
        </>
      )}
    </dialog>
  );
}

// Proyectos de Kanan a menos de esta distancia del centro de otro.
const RADIO_KM = 10;

function Cercanos({
  aviso,
  avisos,
  onAbrir,
}: {
  aviso: Aviso;
  avisos: Aviso[];
  onAbrir: (exp: string) => void;
}) {
  if (aviso.lat == null || aviso.lng == null) return null;
  const cerca = avisos
    .flatMap((b) =>
      b.expediente !== aviso.expediente && b.lat != null && b.lng != null
        ? [{ b, km: distanciaKm(aviso.lat!, aviso.lng!, b.lat, b.lng) }]
        : [],
    )
    .filter((c) => c.km <= RADIO_KM)
    .sort((x, y) => x.km - y.km);
  if (!cerca.length) return null;
  return (
    <section className="ficha-bloque">
      <h3>
        {cerca.length === 1
          ? `Otro proyecto a menos de ${RADIO_KM} km`
          : `Otros ${cerca.length} proyectos a menos de ${RADIO_KM} km`}
      </h3>
      <ul className="cercanos">
        {cerca.map(({ b, km }) => (
          <li key={b.expediente}>
            <button type="button" onClick={() => onAbrir(b.expediente)}>
              <strong>{titulo(b)}</strong>
              <span>
                A {km.toLocaleString('es-MX', { maximumFractionDigits: 1 })} km,
                en {lugar(b)}. {resumenPlazo(b)}.
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function distanciaKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) *
      Math.cos(lat2 * r) *
      Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * El nombre entre comillas del aviso, solo si sirve como título. Algunos
 * avisos ponen ahí el título del trámite ("Manifiesto de Impacto Ambiental por
 * la Operación de una Granja Avícola en…"): largo y repite el tipo. Ese se
 * muestra tal cual en la ficha, como "Nombre en el aviso", pero no de título.
 */
function nombreCorto(a: AvisoBD) {
  const n = a.nombreProyecto?.trim();
  if (!n || n.length > 45) return null;
  if (a.tipoProyecto && normal(n).includes(normal(a.tipoProyecto))) return null;
  return n;
}

const titulo = (a: AvisoBD) => {
  const tipo = capital(a.tipoProyecto ?? 'Proyecto');
  const n = nombreCorto(a);
  return n ? `${tipo} «${n}»` : tipo;
};

const lugar = (a: AvisoBD) =>
  a.localidad ? `${a.localidad}, ${a.municipio}` : a.municipio;

const resumenPlazo = (a: Aviso) =>
  a.urgencia === 'cerrado'
    ? `Cerró el ${fechaLarga(a.fechaLimite)}`
    : a.dias === 1
      ? 'Hoy es el último día'
      : `Quedan ${a.dias} días hábiles, vence el ${fechaLarga(a.fechaLimite)}`;

const superficie = (m2: number) =>
  m2 >= 10_000
    ? `${(m2 / 10_000).toLocaleString('es-MX', { maximumFractionDigits: 1 })} hectáreas`
    : `${m2.toLocaleString('es-MX', { maximumFractionDigits: 0 })} m²`;

function ligaWhatsApp(a: Aviso) {
  const liga = `${location.origin}/?aviso=${encodeURIComponent(a.expediente)}`;
  const plazo =
    a.urgencia === 'cerrado'
      ? `La consulta cerró el ${fechaLarga(a.fechaLimite)}.`
      : `Hay hasta el ${fechaLarga(a.fechaLimite)} para revisarlo en persona en la Secretaría de Desarrollo Sustentable (${SDS.direccion}).`;
  const texto = `Proyecto en consulta pública ambiental en ${lugar(a)}: ${titulo(a)}. ${plazo}\n\nDetalles y aviso oficial: ${liga}`;
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}
