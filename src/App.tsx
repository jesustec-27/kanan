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
import { backend, type Aviso as AvisoBD } from './backend';
import {
  diasRestantes,
  fechaLarga,
  hoyEnMerida,
  urgencia,
  type Urgencia,
} from './plazo';
import { leeJson } from './leeJson';
import type { Alertas } from '../compartido/desmonte';
import { ligaCorreo, textoDenuncia } from './denuncia';
import { textoObservaciones } from './observaciones';
import { Bloqueado, dejar, seguidos, seguir, soporte } from './notificaciones';
import { claveMunicipio } from '../compartido/notificaciones';
import catalogoMunicipios from '../compartido/municipios.json';
import type { Entorno, Terreno as Medicion } from '../compartido/terreno';
import type { Cenotes } from '../compartido/cenotes';
import {
  NIVELES,
  nivelDeImpacto,
  tipoEnIngles,
  type Impacto,
} from '../compartido/impacto';

const Mapa = lazy(() =>
  import('./Mapa').catch(() => ({
    default: () => (
      <div className="mapa mapa-vacio">
        The map couldn't load. The list has the same information.
      </div>
    ),
  })),
);
// La imagen de satélite necesita proj4 para pasar las coordenadas UTM del
// aviso a latitud y longitud: se carga solo al abrir una ficha.
const Terreno = lazy(() => import('./Terreno'));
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
  'impacto',
  'cenotes',
  'entorno',
  'alertas',
  'fuente',
  'modalidad',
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

/** De la Gaceta Ecológica de Semarnat: proyecto federal, sin coordenadas. */
const federal = (a: AvisoBD) => a.fuente === 'gaceta_semarnat';

/** Hectáreas de árboles medidas en el terreno; 0 si no se midió. */
const haArboles = (a: AvisoBD) =>
  leeJson<Medicion>(a.terreno)?.clases?.find((c) => c.clase === 'arboles')
    ?.hectareas ?? 0;

type Aviso = AvisoBD & { dias: number; urgencia: Urgencia };

// La pone Amplify al construir (VITE_MAPA_LLAVE). Si falta, la app sigue con
// la lista.
const mapa = import.meta.env.VITE_MAPA_LLAVE
  ? { region: 'us-east-1', llave: import.meta.env.VITE_MAPA_LLAVE }
  : undefined;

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
      // Paginar con .range() cuando pase de unos cientos.
      const { data: lista, error } = await backend
        .from('aviso')
        .select(CAMPOS.join(','))
        .limit(1000);
      if (error) throw new Error(error.message);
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
        ? "Couldn't load the projects. Try again in a moment."
        : 'No internet connection. Connect and try again.';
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
              tipoEnIngles(a.tipoProyecto),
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
  // Dónde se dibuja cada proyecto. Los federales que comparten punto (el
  // centro de la misma localidad o municipio) se acomodan en espiral a su
  // alrededor (~200 m) para elegirlos uno por uno. Se calcula con todos los
  // avisos, ordenados por expediente, para que un proyecto no cambie de lugar
  // al filtrar; el mapa usa este mismo punto para su círculo y su cámara.
  const posiciones = useMemo(() => {
    const r = new Map<string, { lat: number; lng: number }>();
    const enPunto = new Map<string, number>();
    for (const a of [...avisos].sort((x, y) =>
      x.expediente.localeCompare(y.expediente),
    )) {
      if (a.lat == null || a.lng == null) continue;
      let { lat, lng } = a;
      if (federal(a)) {
        const clave = `${lat.toFixed(4)},${lng.toFixed(4)}`;
        const i = enPunto.get(clave) ?? 0;
        enPunto.set(clave, i + 1);
        if (i > 0) {
          const ang = i * 2.4; // ángulo dorado: no se enciman
          const d = 0.0018 + 0.0007 * Math.sqrt(i);
          lat += d * Math.sin(ang);
          lng += d * Math.cos(ang);
        }
      }
      r.set(a.expediente, { lat, lng });
    }
    return r;
  }, [avisos]);

  const puntos = useMemo(
    () =>
      visibles.flatMap((a) => {
        const p = posiciones.get(a.expediente);
        return p
          ? [
              {
                expediente: a.expediente,
                ...p,
                urgencia: a.urgencia,
                ha: haArboles(a),
                federal: federal(a),
              },
            ]
          : [];
      }),
    [visibles, posiciones],
  );

  // Abrir una ficha agrega una entrada al historial, para que el botón
  // "atrás" del teléfono la cierre en vez de sacar a la persona de Kanan.
  const abrir = useCallback((exp: string) => {
    setAbierto(exp);
    const url = new URL(location.href);
    url.searchParams.set('aviso', exp);
    // De una ficha a otra se reemplaza: «Todos los proyectos» (y el botón
    // atrás del teléfono) regresan a la lista, no a la ficha anterior.
    if (history.state?.ficha) history.replaceState({ ficha: true }, '', url);
    else history.pushState({ ficha: true }, '', url);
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

  const conTerreno = avisoAbierto && medicion(avisoAbierto);

  return (
    <div className="app">
      <header className="encabezado">
        <p className="marca" translate="no">
          Kanan Lu'um
        </p>
        <h1>Projects under public environmental consultation in Yucatán</h1>
        <p className="entrada">
          When the state publishes a project, people have 5 business days to
          review it in person and comment; for federal projects (Semarnat), 10
          days to request a public consultation. See which projects are open,
          how much time is left and how much forest is at stake.
        </p>
        <Avisarme filtro={municipio} />
      </header>

      <div className="lienzo">
        {mapa ? (
          <Suspense
            fallback={<div className="mapa mapa-vacio">Loading the map…</div>}
          >
            <Mapa
              region={mapa.region}
              llave={mapa.llave}
              puntos={puntos}
              onElegir={abrir}
              satelite={escritorio}
              foco={
                escritorio && avisoAbierto
                  ? {
                      ...avisoAbierto,
                      ...posiciones.get(avisoAbierto.expediente),
                    }
                  : null
              }
              desmonte={desmonte}
            />
          </Suspense>
        ) : (
          <div className="mapa mapa-vacio">
            The map isn't available. The list is.
          </div>
        )}

        {escritorio && !avisoAbierto && carga.estado === 'listo' && (
          <div className="mapa-titulo vidrio-oscuro">
            <p className="mapa-titulo-n">
              {abiertos.length === 0
                ? 'No projects under consultation today'
                : abiertos.length === 1
                  ? '1 project under consultation'
                  : `${abiertos.length} projects under consultation`}
            </p>
            {medidos.length > 0 && (
              <p>
                {ha(haTotal, 0)} ha of trees on the {medidos.length} sites that
                could be measured. Pick one to see it in 3D.
              </p>
            )}
          </div>
        )}

        {escritorio && avisoAbierto && conTerreno ? (
          <div className="escenario vidrio">
            <div className="conmutador" role="group" aria-label="What to show">
              <button
                type="button"
                aria-pressed={!desmonte}
                onClick={() => setDesmonte(false)}
              >
                Today
              </button>
              <button
                type="button"
                aria-pressed={desmonte}
                onClick={() => setDesmonte(true)}
              >
                If it is cleared
              </button>
            </div>
            <ul className="claves" aria-label="Map key">
              {desmonte ? (
                <>
                  <li data-clave="desmonte">Cleared land</li>
                  <li data-clave="borde">
                    Trees within {conTerreno.alrededor?.distanciaM ?? 100} m
                  </li>
                </>
              ) : (
                <li data-clave="arbol">
                  Trees seen by satellite (height exaggerated)
                </li>
              )}
              <li data-clave="muro">Site boundary</li>
            </ul>
            <p aria-live="polite" className="escenario-nota">
              {desmonte
                ? "A scenario, not a prediction: the notice doesn't say how much would be cleared."
                : 'What the satellite sees today on and around the site.'}
            </p>
          </div>
        ) : (
          !(escritorio && avisoAbierto) && (
            <ul className="leyenda vidrio" aria-label="Map colors">
              <li data-urgencia="holgado">3 days or more</li>
              <li data-urgencia="pronto">2 days</li>
              <li data-urgencia="ultimo">Last day</li>
              <li data-urgencia="cerrado">Closed</li>
              <li className="leyenda-tamano">Bigger, more trees</li>
              <li className="leyenda-federal">Federal, approximate location</li>
            </ul>
          )
        )}
      </div>

      <main className="lista">
        {carga.estado === 'cargando' && (
          <p className="estado">Loading projects…</p>
        )}
        {carga.estado === 'error' && (
          <div className="estado" role="alert">
            <p>{carga.mensaje}</p>
            <button type="button" className="boton" onClick={reintentar}>
              Try again
            </button>
          </div>
        )}
        {carga.estado === 'listo' && (
          <>
            {carga.guardadoEl && (
              <p className="estado" role="status">
                Showing the projects saved on this device on{' '}
                {fechaLarga(carga.guardadoEl)}.{' '}
                {carga.sinActualizar
                  ? "Couldn't get new ones: check your connection."
                  : 'Checking for new ones…'}
              </p>
            )}
            <div className="filtros">
              <label className="buscar">
                <span className="oculto">Search</span>
                <Lupa />
                <input
                  type="search"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Project or place"
                />
              </label>
              <label className="municipio">
                <span className="oculto">Municipality</span>
                <select
                  value={municipio}
                  onChange={(e) => setMunicipio(e.target.value)}
                >
                  <option value="">All of Yucatán ({avisos.length})</option>
                  {municipios.map((m) => (
                    <option key={m} value={m} translate="no">
                      {m}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <section aria-labelledby="t-abiertos">
              <h2 id="t-abiertos">
                Open for consultation{' '}
                <span className="cuantos">{abiertos.length}</span>
              </h2>
              {abiertos.length ? (
                <ul className="avisos">
                  {abiertos.map((a) => (
                    <li key={a.expediente}>
                      <TarjetaAbierta aviso={a} onAbrir={abrir} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="vacio">
                  {busqueda
                    ? `No project under consultation matches “${busqueda}”.`
                    : `No projects under consultation today${municipio ? ` in ${municipio}` : ''}. Kanan Lu'um checks the state's official gazette and Semarnat's gazette every morning at 7.`}
                </p>
              )}
            </section>

            {cerrados.length > 0 && (
              <section aria-labelledby="t-cerrados">
                <h2 id="t-cerrados">
                  Closed <span className="cuantos">{cerrados.length}</span>
                </h2>
                <ul className="avisos">
                  {cerrados.map((a) => (
                    <li key={a.expediente}>
                      <TarjetaCerrada aviso={a} onAbrir={abrir} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>

      <footer className="pie">
        Every morning, Kanan Lu'um reads Yucatán's official state gazette and
        Semarnat's federal gazette and extracts the consultation notices.{' '}
        <em translate="no">Kanan Lu'um</em> means “take care of the land” in
        Yucatec Maya.
      </footer>

      <Ficha
        aviso={avisoAbierto}
        avisos={avisos}
        onAbrir={abrir}
        onCerrar={cerrar}
        escritorio={escritorio}
      />
    </div>
  );
}

const ha = (n: number, decimales = 1) =>
  n.toLocaleString('es-MX', { maximumFractionDigits: decimales });

const fechaCorta = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

/** Lo que midió el satélite, o null si el terreno no se pudo medir. */
const medicion = (a: AvisoBD) => {
  const t = leeJson<Medicion>(a.terreno);
  return t?.clases?.length ? t : null;
};

const arbolesEn = (c?: { clases: { clase: string; hectareas: number }[] }) =>
  c?.clases.find((x) => x.clase === 'arboles')?.hectareas ?? 0;

/** Los 106 municipios de Yucatán (INEGI), para seguir cualquiera. */
const MUNICIPIOS = Object.keys(catalogoMunicipios).sort((a, b) =>
  a.localeCompare(b, 'es'),
);

/** El nombre del catálogo para un municipio escrito como venga en el aviso. */
const delCatalogo = (m: string) =>
  MUNICIPIOS.find((x) => claveMunicipio(x) === claveMunicipio(m)) ?? m;

const AVISO_IOS =
  'On iPhone, first add Kanan Lu’um to your Home Screen: tap Share, then “Add to Home Screen”. Open it from there to turn on alerts.';

function useAvisarme() {
  const lista = useSyncExternalStore(seguidos.suscribe, seguidos.lee);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState('');
  const corre = async (f: () => Promise<void>) => {
    setTrabajando(true);
    setError('');
    try {
      await f();
    } catch (e) {
      console.error(e);
      setError(
        e instanceof Bloqueado
          ? 'Notifications are blocked in this browser. Allow notifications for this site in your settings and try again.'
          : "That didn't work. Check your connection and try again.",
      );
    } finally {
      setTrabajando(false);
    }
  };
  return { lista, trabajando, error, corre };
}

/** En la lista: elegir cualquier municipio y ver los que ya se siguen. */
function Avisarme({ filtro }: { filtro: string }) {
  const s = soporte();
  const { lista, trabajando, error, corre } = useAvisarme();
  const [elegido, setElegido] = useState('');
  const m = elegido || (filtro ? delCatalogo(filtro) : '');
  if (s === 'no') return null;
  const resumen = !lista.length
    ? 'Notify me of new projects'
    : lista.length === 1
      ? `Alerts on for ${lista[0]}`
      : `Alerts on for ${lista[0]} and ${lista.length - 1} more`;
  return (
    <details className="avisarme">
      <summary className="boton boton-secundario">
        <Campana />
        {resumen}
      </summary>
      <div className="avisarme-panel">
        {s === 'instalar-ios' ? (
          <p>{AVISO_IOS}</p>
        ) : (
          <>
            <p className="tenue">
              Get a notification when a project in your municipality enters
              public consultation. No account, no personal data.
            </p>
            <div className="avisarme-fila">
              <label>
                <span className="oculto">Municipality to get alerts for</span>
                <select value={m} onChange={(e) => setElegido(e.target.value)}>
                  <option value="">Choose your municipality</option>
                  {MUNICIPIOS.map((x) => (
                    <option key={x} value={x} translate="no">
                      {x}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="boton"
                disabled={!m || trabajando || lista.includes(m)}
                onClick={() => corre(() => seguir(m))}
              >
                {lista.includes(m) ? 'Alerts already on' : 'Notify me'}
              </button>
            </div>
            {lista.length > 0 && (
              <ul className="seguidos">
                {lista.map((x) => (
                  <li key={x}>
                    <span>
                      Alerts on for <strong>{x}</strong>
                    </span>
                    <button
                      type="button"
                      className="boton-texto"
                      disabled={trabajando}
                      onClick={() => corre(() => dejar(x))}
                    >
                      Turn off
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {error && (
              <p className="avisarme-error" role="alert">
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </details>
  );
}

/** En la ficha: seguir el municipio del proyecto con un toque. */
function AvisarmeFicha({ municipio }: { municipio: string }) {
  const { lista, trabajando, error, corre } = useAvisarme();
  // En iPhone sin instalar, la instrucción está en la lista: la ficha no se
  // alarga con ella.
  if (soporte() !== 'si') return null;
  const m = delCatalogo(municipio);
  const sigue = lista.includes(m);
  return (
    <section className="widget avisarme-ficha" aria-label="Alerts">
      <p>
        {sigue ? (
          <>
            You get alerts for new projects in <strong>{m}</strong>.
          </>
        ) : (
          <>
            Want to know when there is another project in <strong>{m}</strong>?
          </>
        )}
      </p>
      <button
        type="button"
        className="boton boton-secundario"
        disabled={trabajando}
        onClick={() => corre(() => (sigue ? dejar(m) : seguir(m)))}
      >
        <Campana />
        {sigue ? 'Turn off alerts' : 'Notify me'}
      </button>
      {error && (
        <p className="avisarme-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Campana() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M10 20.5a2 2 0 0 0 4 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Lupa() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <circle
        cx="11"
        cy="11"
        r="6.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="m16 16 4.5 4.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Flecha() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M15 5l-7 7 7 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TarjetaAbierta({
  aviso: a,
  onAbrir,
}: {
  aviso: Aviso;
  onAbrir: (exp: string) => void;
}) {
  const arboles = haArboles(a);
  return (
    <button
      type="button"
      className="tarjeta"
      data-urgencia={a.urgencia}
      onClick={() => onAbrir(a.expediente)}
    >
      <span className="tarjeta-cabeza">
        <strong>{titulo(a)}</strong>
        <span className="chip chip-plazo">
          {a.dias === 1 ? 'Last day' : `${a.dias} days`}
        </span>
      </span>
      <span className="tenue">{lugar(a)}</span>
      <Linea aviso={a} />
      <span className="tarjeta-chips">
        <span className="chip chip-nivel" data-nivel={nivel(a).nivel}>
          {capital(NIVEL_EN[nivel(a).nivel])} impact
        </span>
        {federal(a) && <span className="chip chip-federal">Federal</span>}
      </span>
      {arboles > 0 && (
        <span className="tenue">{ha(arboles)} ha of trees on the site</span>
      )}
    </button>
  );
}

function TarjetaCerrada({
  aviso: a,
  onAbrir,
}: {
  aviso: Aviso;
  onAbrir: (exp: string) => void;
}) {
  const arboles = haArboles(a);
  return (
    <button
      type="button"
      className="tarjeta tarjeta-cerrada"
      onClick={() => onAbrir(a.expediente)}
    >
      <span className="tarjeta-fecha">{fechaCorta(a.fechaLimite)}</span>
      <span className="tarjeta-texto">
        <strong>{titulo(a)}</strong>
        <span>{lugar(a)}</span>
      </span>
      <span className="tarjeta-chips">
        <span
          className="chip chip-oscuro chip-punto"
          data-nivel={nivel(a).nivel}
        >
          {capital(NIVEL_EN[nivel(a).nivel])} impact
        </span>
        {arboles > 0 && (
          <span className="chip chip-oscuro">{ha(arboles, 0)} ha of trees</span>
        )}
        {federal(a) && <span className="chip chip-oscuro">Federal</span>}
      </span>
    </button>
  );
}

/**
 * El plazo como línea de tiempo: de la publicación al vencimiento, un punto
 * por día hábil; los que quedan, en el color de la urgencia.
 */
function Linea({ aviso: a, grande }: { aviso: Aviso; grande?: boolean }) {
  const total = Math.max(a.diasPlazo ?? 5, a.dias);
  return (
    <span
      className={`linea${grande ? ' linea-grande' : ''}`}
      data-urgencia={a.urgencia}
    >
      <span className="linea-puntos" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <i key={i} data-queda={i >= total - a.dias} />
        ))}
      </span>
      <span className="linea-fechas">
        <span>Published {fechaCorta(a.fechaPublicacion)}</span>
        <span>
          {a.urgencia === 'cerrado' ? 'Closed' : 'Due'}{' '}
          {fechaCorta(a.fechaLimite)}
        </span>
      </span>
    </span>
  );
}

function Ficha({
  aviso,
  avisos,
  onAbrir,
  onCerrar,
  escritorio,
}: {
  aviso: Aviso | undefined;
  avisos: Aviso[];
  onAbrir: (exp: string) => void;
  onCerrar: () => void;
  escritorio: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Al cerrar, `aviso` pasa a undefined de inmediato, pero la ficha tarda
  // 180 ms en bajar: se sigue mostrando el último para no bajar una hoja vacía.
  const [mostrado, setMostrado] = useState(aviso);
  if (aviso && aviso !== mostrado) setMostrado(aviso);
  const a = aviso ?? mostrado;
  useEffect(() => {
    const d = ref.current!;
    // En computadora es un panel sobre la lista, sin tapar el mapa: así se
    // puede mover el mapa en 3D o elegir otro punto.
    if (aviso && !d.open) {
      if (escritorio) d.show();
      else d.showModal();
    }
    if (!aviso && d.open) d.close();
    // Al pasar a otro proyecto desde "Cerca de aquí", empieza arriba.
    d.scrollTop = 0;
  }, [aviso, escritorio]);

  // Un panel no modal no se cierra solo con Escape.
  useEffect(() => {
    if (!aviso || !escritorio) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  }, [aviso, escritorio, onCerrar]);

  const t = a && medicion(a);
  return (
    <dialog
      ref={ref}
      className="ficha"
      onClose={onCerrar}
      aria-labelledby="ficha-titulo"
    >
      {a && (
        <>
          <button type="button" className="regresar" onClick={onCerrar}>
            <Flecha />
            {escritorio ? 'All projects' : 'Close'}
          </button>

          <header className="ficha-cabeza">
            {nombreCorto(a) && <p className="ficha-tipo">{tipo(a)}</p>}
            <h2 id="ficha-titulo">{nombreCorto(a) ?? tipo(a)}</h2>
            <p className="ficha-lugar">
              {lugar(a)}
              {federal(a) && (
                <span className="tenue">
                  {' '}
                  · approximate location: center of{' '}
                  {a.localidad ?? 'the municipality'}
                </span>
              )}
            </p>
            <p className="chips">
              {federal(a) && (
                <span className="chip chip-federal">Federal · Semarnat</span>
              )}
              <span className="chip chip-plazo" data-urgencia={a.urgencia}>
                {a.urgencia === 'cerrado'
                  ? 'Consultation closed'
                  : a.dias === 1
                    ? 'Last day'
                    : `${a.dias} business days left`}
              </span>
              <span className="chip">File {a.expediente}</span>
            </p>
          </header>

          {/* En celular no hay mapa 3D: una imagen fija del terreno. */}
          {!escritorio && mapa && !federal(a) && (
            <Suspense fallback={<div className="terreno-espera" />}>
              <Terreno
                key={a.expediente}
                aviso={a}
                mapa={mapa}
                descripcionLugar={lugar(a)}
              />
            </Suspense>
          )}

          <section className="widget" aria-labelledby="w-plazo">
            <h3 id="w-plazo">
              {federal(a)
                ? 'Time to request a public consultation'
                : 'Time to comment'}
            </h3>
            <p className="widget-n" data-urgencia={a.urgencia}>
              {a.urgencia === 'cerrado'
                ? `Closed on ${fechaCorta(a.fechaLimite)}`
                : a.dias === 1
                  ? 'Today is the last day'
                  : `${a.dias} business days`}
            </p>
            <Linea aviso={a} grande />
            {a.fechaLimiteAproximada && (
              <p className="widget-nota">Approximate date</p>
            )}
          </section>

          {/* Solo mientras la consulta sigue abierta; se apaga sola al
              vencer el plazo, que se calcula con la fecha de hoy. */}
          {a.urgencia !== 'cerrado' && (
            <Participa aviso={a} medido={Boolean(t)} />
          )}

          <Gravedad aviso={a} medicion={t} />

          <div className="widgets-2">
            <section className="widget" aria-labelledby="w-sup">
              <h3 id="w-sup">Area</h3>
              <p className="widget-n">
                {a.superficieM2 == null
                  ? '—'
                  : a.superficieM2 >= 10_000
                    ? `${ha(a.superficieM2 / 10_000)} ha`
                    : `${ha(a.superficieM2, 0)} m²`}
              </p>
              <p className="widget-nota">
                {federal(a)
                  ? 'According to the gazette'
                  : 'According to the notice'}
              </p>
            </section>
            {federal(a) ? (
              <MonteFederal entorno={leeJson<Entorno>(a.entorno)} />
            ) : (
              <section className="widget" aria-labelledby="w-arb">
                <h3 id="w-arb">Trees on the site</h3>
                <p className="widget-n">{t ? `${ha(arbolesEn(t))} ha` : '—'}</p>
                <p className="widget-nota">
                  {t
                    ? `${Math.round((100 * arbolesEn(t)) / t.hectareasMedidas)}% of the site`
                    : "Couldn't be measured"}
                </p>
              </section>
            )}
          </div>

          {federal(a) ? <Zona aviso={a} /> : <Huella medicion={t} />}
          <Desmonte aviso={a} />
          <CenotesCerca aviso={a} />
          {t && <Cobertura medicion={t} />}
          <Cercanos aviso={a} avisos={avisos} onAbrir={onAbrir} />

          <details className="widget datos-aviso">
            <summary>Notice details</summary>
            <dl className="datos">
              {a.nombreProyecto && (
                <>
                  <dt>Name in the notice</dt>
                  <dd>{a.nombreProyecto}</dd>
                </>
              )}
              {a.promovente && (
                <>
                  <dt>Proponent</dt>
                  <dd>{a.promovente}</dd>
                </>
              )}
              <dt>Published</dt>
              <dd>{fechaLarga(a.fechaPublicacion)}</dd>
            </dl>
            {a.descripcion && (
              <p className="descripcion" lang="es">
                {a.descripcion}
              </p>
            )}
          </details>

          <AvisarmeFicha municipio={a.municipio} />

          <p className="advertencia">
            Automatically extracted; check the official document.
            {a.confianza === 'baja' &&
              ' This notice was hard to read: check it with extra care.'}
          </p>

          {/* Una consulta cerrada ya no se puede revisar: lo útil es el aviso
              original, y compartir pasa a segundo plano. */}
          <div className="acciones" data-cerrado={a.urgencia === 'cerrado'}>
            <a
              className={`boton ${a.urgencia === 'cerrado' ? 'boton-secundario' : 'boton-whatsapp'}`}
              href={ligaWhatsApp(a)}
              target="_blank"
              rel="noopener"
            >
              Share on WhatsApp
            </a>
            <a
              className={`boton ${a.urgencia === 'cerrado' ? '' : 'boton-secundario'}`}
              href={`${a.pdfUrl}#page=${a.pagina}`}
              target="_blank"
              rel="noopener"
            >
              {federal(a) ? 'Semarnat gazette' : 'Original notice'}, p.{' '}
              {a.pagina}
            </a>
          </div>
        </>
      )}
    </dialog>
  );
}

/**
 * Cuánto monte podría perderse: el de adentro si se desmonta todo, más el de
 * la franja de alrededor que resiente el borde. Medido, no inventado: lo que
 * es estimación se dice.
 */
function Huella({ medicion: t }: { medicion: Medicion | null | undefined }) {
  if (!t)
    return (
      <section className="widget widget-oscuro" aria-labelledby="w-huella">
        <h3 id="w-huella">Forest at stake</h3>
        <p>
          Couldn't be measured: the notice's coordinates weren't read correctly,
          so the site can't be drawn.
        </p>
      </section>
    );
  const dentro = arbolesEn(t);
  const fuera = arbolesEn(t.alrededor);
  const distancia = t.alrededor?.distanciaM ?? 100;
  const total = dentro + fuera;
  return (
    <section className="widget widget-oscuro" aria-labelledby="w-huella">
      <h3 id="w-huella">Forest at stake</h3>
      <p className="widget-n">{ha(total)} ha of trees</p>
      {total > 0 && (
        <span className="barra" aria-hidden="true">
          <i data-clave="desmonte" style={{ flexGrow: dentro }} />
          <i data-clave="borde" style={{ flexGrow: fuera }} />
        </span>
      )}
      <ul className="huella">
        <li data-clave="desmonte">
          <span>
            <strong>{ha(dentro)} ha</strong> on the site: lost if it is all
            cleared.
          </span>
        </li>
        {t.alrededor && (
          <li data-clave="borde">
            <span>
              <strong>{ha(fuera)} ha</strong> within {distancia} m of the edge:
              forest next to a clearing gets more sun, wind and dryness, and
              loses trees.
            </span>
          </li>
        )}
      </ul>
    </section>
  );
}

const nivel = (a: AvisoBD) =>
  nivelDeImpacto({
    ...a,
    terreno: medicion(a),
    cenotes: leeJson<Cenotes>(a.cenotes),
    entorno: leeJson<Entorno>(a.entorno),
  });

/**
 * Qué tan grave podría ser: el nivel sale de reglas fijas (con sus razones a
 * la vista); la explicación en palabras sencillas, de la IA. Se dice cuál es
 * cuál.
 */
function Gravedad({
  aviso: a,
  medicion: t,
}: {
  aviso: AvisoBD;
  medicion: Medicion | null | undefined;
}) {
  const n = nivelDeImpacto({
    ...a,
    terreno: t,
    cenotes: leeJson<Cenotes>(a.cenotes),
    entorno: leeJson<Entorno>(a.entorno),
  });
  const imp = leeJson<Impacto>(a.impacto);
  const paso = NIVELES.indexOf(n.nivel);
  return (
    <section className="widget" aria-labelledby="w-grave" data-nivel={n.nivel}>
      <h3 id="w-grave">How serious could it be</h3>
      <p className="widget-n nivel-n">{capital(NIVEL_EN[n.nivel])} impact</p>
      <span
        className="medidor"
        role="img"
        aria-label={`Level ${paso + 1} of ${NIVELES.length}`}
      >
        {NIVELES.map((x, i) => (
          <i key={x} data-lleno={i <= paso} />
        ))}
      </span>
      {imp && (
        <p className="explicacion" lang={imp.en ? 'en' : 'es'}>
          {imp.en?.explicacion ?? imp.explicacion}
        </p>
      )}
      <details>
        <summary>Why this level</summary>
        <ul className="razones">
          {n.razones.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

const km = (m: number) =>
  m < 1000
    ? `${m} m`
    : `${(m / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })} km`;

/**
 * Cenotes conocidos dentro y alrededor. El atlas tiene una parte de los
 * cenotes de Yucatán: nunca se dice que no hay, solo que no se conocen.
 */
function CenotesCerca({ aviso: a }: { aviso: AvisoBD }) {
  const c = leeJson<Cenotes>(a.cenotes);
  if (!c) return null;
  const n = c.lista.length;
  const donde = c.desdePunto
    ? `within ${km(c.radioM)} of the project's approximate location`
    : `on the site or within ${km(c.radioM)}`;
  return (
    <section className="widget" aria-labelledby="w-cenotes">
      <h3 id="w-cenotes">Cenotes nearby</h3>
      <p className="widget-n cenotes-n">
        {n === 0 ? 'None known' : n === 1 ? '1 cenote' : `${n} cenotes`}
      </p>
      <p>
        {n === 0
          ? `No cenotes recorded ${donde}.`
          : c.dentro
            ? `${c.dentro === 1 ? 'One is' : `${c.dentro} are`} on the site.`
            : `Recorded ${donde}.`}
        {n === 0 &&
          c.masCercano &&
          ` The closest is ${c.masCercano.nombre}, ${km(c.masCercano.distanciaM)} away.`}
      </p>
      {n > 0 && (
        <ul className="clases">
          {c.lista.slice(0, 6).map((x) => (
            <li key={`${x.nombre}${x.lng}`}>
              <i className="punto-cenote" />
              {x.nombre}
              <span>{x.distanciaM ? km(x.distanciaM) : 'on site'}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Cómo se dice cada clase de WorldCover, y su color en la barra.
const CLASE: Record<string, { nombre: string; color: string }> = {
  arboles: { nombre: 'Trees', color: '#3f7a35' },
  matorral: { nombre: 'Shrubland', color: '#8a9a3c' },
  pastizal: { nombre: 'Grassland', color: '#c9c26a' },
  cultivo: { nombre: 'Cropland', color: '#e0a526' },
  construido: { nombre: 'Built-up', color: '#7d7f86' },
  suelo_desnudo: { nombre: 'Bare ground', color: '#c8a27a' },
  agua: { nombre: 'Water', color: '#2b7bb9' },
  humedal: { nombre: 'Wetland', color: '#4aa3a0' },
  manglar: { nombre: 'Mangrove', color: '#1f6b5a' },
};

function Cobertura({
  medicion: t,
  enZona,
}: {
  medicion: Pick<Medicion, 'clases' | 'fuente' | 'hectareasMedidas'>;
  /** En la zona de un federal: porcentajes, no hectáreas del terreno. */
  enZona?: boolean;
}) {
  if (enZona)
    return (
      <>
        <span className="barra" aria-hidden="true">
          {t.clases.map((c) => (
            <i
              key={c.clase}
              style={{
                flexGrow: c.hectareas,
                background: CLASE[c.clase]?.color,
              }}
            />
          ))}
        </span>
        <ul className="clases">
          {t.clases
            .filter((c) => c.hectareas / t.hectareasMedidas >= 0.01)
            .map((c) => (
              <li key={c.clase}>
                <i style={{ background: CLASE[c.clase]?.color }} />
                {CLASE[c.clase]?.nombre ?? c.clase}
                <span>
                  {Math.round((100 * c.hectareas) / t.hectareasMedidas)}%
                </span>
              </li>
            ))}
        </ul>
      </>
    );
  return (
    <section className="widget" aria-labelledby="w-hoy">
      <h3 id="w-hoy">What is on the site today</h3>
      <span className="barra" aria-hidden="true">
        {t.clases.map((c) => (
          <i
            key={c.clase}
            style={{
              flexGrow: c.hectareas,
              background: CLASE[c.clase]?.color,
            }}
          />
        ))}
      </span>
      <ul className="clases">
        {t.clases.map((c) => (
          <li key={c.clase}>
            <i style={{ background: CLASE[c.clase]?.color }} />
            {CLASE[c.clase]?.nombre ?? c.clase}
            <span>{ha(c.hectareas)} ha</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** La tarjeta chica junto a «Superficie», para un proyecto federal. */
function MonteFederal({ entorno: e }: { entorno: Entorno | null }) {
  const declarado = e?.desmonteDeclaradoHa;
  const estimado = e?.arbolesEstimadosHa;
  return (
    <section className="widget" aria-labelledby="w-arb">
      <h3 id="w-arb">{declarado ? 'Clearing' : 'Forest at stake'}</h3>
      <p className="widget-n">
        {declarado
          ? `${ha(declarado)} ha`
          : estimado != null
            ? `~${ha(estimado)} ha`
            : '—'}
      </p>
      <p className="widget-nota">
        {declarado
          ? 'Declared in the gazette'
          : estimado != null
            ? 'Estimate, see below'
            : "Can't be estimated"}
      </p>
    </section>
  );
}

/**
 * Lo que hay alrededor de un proyecto federal, cuyo terreno exacto no se
 * publica. Primero lo que la gaceta declara; luego una estimación dicha como
 * tal; al final, qué ve el satélite en la zona.
 */
function Zona({ aviso: a }: { aviso: AvisoBD }) {
  const e = leeJson<Entorno>(a.entorno);
  const lugar = a.localidad ?? `the center of ${a.municipio}`;
  if (!e)
    return (
      <section className="widget widget-oscuro" aria-labelledby="w-zona">
        <h3 id="w-zona">Forest in the area</h3>
        <p>
          The gazette doesn't publish the site, and the satellite service didn't
          respond when measuring the area. The real figures are in the
          Environmental Impact Statement (MIA).
        </p>
      </section>
    );
  return (
    <section className="widget widget-oscuro" aria-labelledby="w-zona">
      <h3 id="w-zona">Forest in the area</h3>
      {e.desmonteDeclaradoHa ? (
        <p>
          The gazette says the request is to change the use of{' '}
          <strong>{ha(e.desmonteDeclaradoHa)} ha</strong> of forest land
          {e.vegetacion ? (
            <>
              {' '}
              (<span lang="es">{e.vegetacion}</span>)
            </>
          ) : (
            ''
          )}
          : forest that would be cleared.
        </p>
      ) : e.arbolesEstimadosHa != null && a.superficieM2 ? (
        <p>
          <strong>Estimate:</strong> within {km(e.radioM)} of {lugar},{' '}
          {Math.round((100 * (e.arbolesEstimadosHa * 10_000)) / a.superficieM2)}
          % of the land that isn't built-up or water is forest (trees or
          mangrove). If the {ha(a.superficieM2 / 10_000)} ha site is like its
          surroundings, that would be about{' '}
          <strong>{ha(e.arbolesEstimadosHa)} ha of forest</strong>. The real
          figure is in the Environmental Impact Statement (MIA).
        </p>
      ) : (
        <p>
          The gazette doesn't give the area, so the forest on the site can't be
          estimated.
        </p>
      )}
      <Cobertura medicion={e} enZona />
    </section>
  );
}

/**
 * Alertas del satélite en el terreno. Antes de publicado el aviso: el monte se
 * tumbó antes de pedir permiso. Después: mientras el permiso está en trámite.
 */
function Desmonte({ aviso: a }: { aviso: AvisoBD }) {
  const al = leeJson<Alertas>(a.alertas);
  if (!al) return null;
  const hay = al.antes || al.despues;
  return (
    <section
      className={hay ? 'widget widget-alerta' : 'widget'}
      aria-labelledby="w-desmonte"
    >
      <h3 id="w-desmonte">Satellite watch</h3>
      {hay ? (
        <>
          <p className="widget-n">Possible clearing</p>
          {al.antes && (
            <p>
              <strong>{ha(al.antes.hectareas)} ha</strong> with vegetation loss
              between {fechaCorta(al.antes.primera)} and{' '}
              {fechaCorta(al.antes.ultima)}, <strong>before</strong> the permit
              request was published.
            </p>
          )}
          {al.despues && (
            <p>
              <strong>{ha(al.despues.hectareas)} ha</strong> with vegetation
              loss since {fechaCorta(al.despues.primera)},{' '}
              <strong>after</strong> the permit request was published.
            </p>
          )}
          <p className="tenue">
            It could be a burn, a harvest or a cloud: confirm it on the ground
            before reporting it.
          </p>
        </>
      ) : (
        <p>
          No vegetation loss detected on the site since {fechaCorta(al.desde)}.
          Last checked: {fechaCorta(al.consultado)}.
        </p>
      )}
    </section>
  );
}

/**
 * Lo que la persona puede hacer mientras la consulta sigue abierta, en un solo
 * bloque: qué entregar, dónde y hasta cuándo; el escrito ya armado y, si ya hay
 * obra, la denuncia. El botón principal lleva el color del plazo.
 */
function Participa({ aviso: a, medido }: { aviso: Aviso; medido: boolean }) {
  const al = leeJson<Alertas>(a.alertas);
  return (
    <section
      className="widget participa"
      data-urgencia={a.urgencia}
      aria-labelledby="w-participa"
    >
      <h3 id="w-participa">
        {federal(a)
          ? 'Request a public consultation'
          : 'Comment on the project'}
      </h3>
      {federal(a) ? (
        <p>
          There is only a consultation if someone asks for one. Deliver your
          written request to Semarnat's office in Mérida by{' '}
          <strong>{fechaLarga(a.fechaLimite)}</strong>.
        </p>
      ) : (
        <p>
          Review the Environmental Impact Statement (MIA) for file{' '}
          <strong>{a.expediente}</strong> at the state's Secretariat of
          Sustainable Development, SDS ({SDS.direccion}; opening hours at{' '}
          <a href={`tel:+52${SDS.telefono.replace(/\s/g, '')}`}>
            {SDS.telefono}
          </a>
          ), and submit your written comments by{' '}
          <strong>{fechaLarga(a.fechaLimite)}</strong>.
        </p>
      )}
      <details className="participa-panel">
        <summary className="boton boton-plazo">
          {federal(a) ? 'Write my request' : 'Write my comments'}
        </summary>
        <Escrito aviso={a} />
      </details>
      <details
        className="participa-panel"
        open={Boolean(al?.antes || al?.despues)}
      >
        <summary className="boton boton-secundario">
          Already being cleared? Report it
        </summary>
        <Denuncia aviso={a} medido={medido} />
      </details>
    </section>
  );
}

/** Copia un texto y recuerda si salió bien, para el rótulo del botón. */
function useCopiar(texto: string) {
  const [copiado, setCopiado] = useState<string | null>(null);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(texto);
    } catch {
      setCopiado(null);
    }
  };
  return [copiado === texto, copiar] as const;
}

/**
 * Escrito para entregar: a la SDS (observaciones) o, en los federales, a
 * Semarnat (solicitud de consulta). Las preguntas de la IA que la persona
 * marque más lo que escriba con sus palabras.
 */
function Escrito({ aviso: a }: { aviso: AvisoBD }) {
  const imp = leeJson<Impacto>(a.impacto);
  const preguntas = imp?.preguntas ?? [];
  // En pantalla, en inglés si se tradujo; en el escrito, siempre en español.
  const enIngles = imp?.en?.preguntas;
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [propias, setPropias] = useState('');
  const [firma, setFirma] = useState('');
  const texto = textoObservaciones({
    expediente: a.expediente,
    nombre: a.nombreProyecto ?? capital(a.tipoProyecto ?? 'proyecto'),
    municipio: a.municipio,
    localidad: a.localidad,
    fechaPublicacion: a.fechaPublicacion,
    fuente: federal(a) ? 'gaceta_semarnat' : 'diario_oficial',
    pdfUrl: a.pdfUrl,
    pagina: a.pagina,
    preguntas: preguntas
      .map((p) => p.pregunta)
      .filter((p) => marcadas.includes(p)),
    propias,
    firma,
  });
  const [copiado, copiar] = useCopiar(texto);
  return (
    <div className="panel">
      <p className="tenue">
        Kanan Lu'um drafts the letter in Spanish, as the authorities require;
        you print it, sign it and deliver it.
      </p>
      <label className="campo">
        What worries you, in your own words
        <textarea
          rows={4}
          value={propias}
          onChange={(e) => setPropias(e.target.value)}
          placeholder="For example: the site is next to the town's water well."
        />
      </label>
      {preguntas.length > 0 && (
        <fieldset className="campo">
          <legend>Questions for the MIA (optional)</legend>
          {preguntas.map((p, i) => (
            <label key={p.pregunta} className="reserva">
              <input
                type="checkbox"
                checked={marcadas.includes(p.pregunta)}
                onChange={(e) =>
                  setMarcadas((m) =>
                    e.target.checked
                      ? [...m, p.pregunta]
                      : m.filter((x) => x !== p.pregunta),
                  )
                }
              />
              <span>
                <span lang={enIngles ? 'en' : 'es'}>
                  {enIngles?.[i] ?? p.pregunta}
                </span>
                {!federal(a) && (
                  <span className="tenue">
                    Look for it in: {PARTE_EN[p.dondeBuscar] ?? p.dondeBuscar}
                  </span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <label className="campo">
        Your name
        <input
          type="text"
          autoComplete="name"
          value={firma}
          onChange={(e) => setFirma(e.target.value)}
        />
      </label>
      <button type="button" className="boton" onClick={copiar}>
        {copiado ? 'Letter copied' : 'Copy the letter'}
      </button>
      <details className="denuncia-texto">
        <summary>See the letter</summary>
        <pre translate="no">{texto}</pre>
      </details>
    </div>
  );
}

/**
 * La denuncia popular ante Profepa, ya escrita con los datos del aviso. Es
 * para cuando ya hay obra o desmonte. Kanan Lu'um no la envía.
 */
function Denuncia({ aviso: a, medido }: { aviso: AvisoBD; medido: boolean }) {
  const al = leeJson<Alertas>(a.alertas);
  const [reserva, setReserva] = useState(false);
  const texto = textoDenuncia({
    expediente: a.expediente,
    nombre: a.nombreProyecto ?? capital(a.tipoProyecto ?? 'proyecto'),
    municipio: a.municipio,
    localidad: a.localidad,
    promovente: a.promovente,
    fechaPublicacion: a.fechaPublicacion,
    fuente: federal(a) ? 'gaceta_semarnat' : 'diario_oficial',
    lat: a.lat,
    lng: a.lng,
    ubicacionAproximada: !medido,
    pdfUrl: a.pdfUrl,
    pagina: a.pagina,
    liga: `${location.origin}/?aviso=${encodeURIComponent(a.expediente)}`,
    alertas: al,
    reserva,
  });
  const [copiado, copiar] = useCopiar(texto);
  return (
    <div className="panel">
      <p className="tenue">
        If you see machinery, cut-down forest or construction, report it to
        Profepa, the federal environmental enforcement agency. The complaint is
        already written in Spanish with the project's details: add what you saw,
        your contact details and photos if you have them.
      </p>
      <label className="reserva">
        <input
          type="checkbox"
          checked={reserva}
          onChange={(e) => setReserva(e.target.checked)}
        />
        Ask for my name to be kept confidential
      </label>
      <a className="boton" href={ligaCorreo(texto)}>
        Write the email to Profepa
      </a>
      <button type="button" className="boton boton-secundario" onClick={copiar}>
        {copiado ? 'Text copied' : 'Copy the text'}
      </button>
      <details className="denuncia-texto">
        <summary>See the text</summary>
        <pre translate="no">{texto}</pre>
      </details>
    </div>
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
    <section className="widget" aria-labelledby="w-cerca">
      <h3 id="w-cerca">
        {cerca.length === 1
          ? `Another project within ${RADIO_KM} km`
          : `${cerca.length} other projects within ${RADIO_KM} km`}
      </h3>
      <ul className="cercanos">
        {cerca.map(({ b, km }) => (
          <li key={b.expediente}>
            <button type="button" onClick={() => onAbrir(b.expediente)}>
              <span>
                <strong>{titulo(b)}</strong>
                <span className="tenue">{lugar(b)}</span>
              </span>
              <span className="chip">
                {km.toLocaleString('en-US', { maximumFractionDigits: 1 })} km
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
  let n = a.nombreProyecto?.trim();
  // La gaceta escribe todo en mayúsculas y con nombres largos y descriptivos
  // («VIALIDADES Y URBANIZACIÓN DE CIUDAD BIENESTAR»): vale la pena mostrarlos.
  if (n && federal(a) && n === n.toUpperCase()) n = capital(n.toLowerCase());
  if (!n || n.length > (federal(a) ? 70 : 45)) return null;
  if (a.tipoProyecto && normal(n).includes(normal(a.tipoProyecto))) return null;
  return n;
}

/** El tipo de proyecto en inglés, para la interfaz (los escritos van en español). */
const tipo = (a: AvisoBD) => capital(tipoEnIngles(a.tipoProyecto));

const titulo = (a: AvisoBD) => {
  const n = nombreCorto(a);
  return n ? `${tipo(a)} “${n}”` : tipo(a);
};

const NIVEL_EN: Record<(typeof NIVELES)[number], string> = {
  bajo: 'low',
  medio: 'medium',
  alto: 'high',
  'muy alto': 'very high',
};

// Las partes de la MIA, como las nombra la IA (en español).
const PARTE_EN: Record<string, string> = {
  'Descripción del proyecto': 'Project description',
  'Descripción del sitio y su entorno': 'Site and surroundings',
  'Impactos identificados': 'Identified impacts',
  'Medidas de prevención y mitigación': 'Prevention and mitigation measures',
  'Programa de vigilancia ambiental': 'Environmental monitoring program',
};

const lugar = (a: AvisoBD) =>
  a.localidad ? `${a.localidad}, ${a.municipio}` : a.municipio;

function ligaWhatsApp(a: Aviso) {
  const liga = `${location.origin}/?aviso=${encodeURIComponent(a.expediente)}`;
  const plazo =
    a.urgencia === 'cerrado'
      ? `The consultation closed on ${fechaLarga(a.fechaLimite)}.`
      : federal(a)
        ? `It is a federal project: there is until ${fechaLarga(a.fechaLimite)} to ask Semarnat in writing for a public consultation.`
        : `It can be reviewed in person until ${fechaLarga(a.fechaLimite)} at the Secretariat of Sustainable Development (${SDS.direccion}).`;
  const texto = `Project under public environmental consultation in ${lugar(a)}: ${titulo(a)}. ${plazo}\n\nDetails and the official notice on Kanan Lu'um: ${liga}`;
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}
