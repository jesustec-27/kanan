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
import { NIVELES, nivelDeImpacto, type Impacto } from '../compartido/impacto';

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
        <h1>Proyectos en consulta pública ambiental en Yucatán</h1>
        <p className="entrada">
          Cuando el Estado publica un proyecto, hay 5 días hábiles para
          revisarlo en persona y opinar; en los federales de Semarnat, 10 para
          pedir una consulta pública. Aquí ves cuáles son, cuánto tiempo queda y
          qué monte hay en juego.
        </p>
        <Avisarme filtro={municipio} />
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
            El mapa no está disponible. La lista sí.
          </div>
        )}

        {escritorio && !avisoAbierto && carga.estado === 'listo' && (
          <div className="mapa-titulo vidrio-oscuro">
            <p className="mapa-titulo-n">
              {abiertos.length === 0
                ? 'Ningún proyecto en consulta hoy'
                : abiertos.length === 1
                  ? '1 proyecto en consulta'
                  : `${abiertos.length} proyectos en consulta`}
            </p>
            {medidos.length > 0 && (
              <p>
                {ha(haTotal, 0)} ha de árboles en los {medidos.length} terrenos
                que se pudieron medir. Elige uno para verlo en 3D.
              </p>
            )}
          </div>
        )}

        {escritorio && avisoAbierto && conTerreno ? (
          <div className="escenario vidrio">
            <div className="conmutador" role="group" aria-label="Qué mostrar">
              <button
                type="button"
                aria-pressed={!desmonte}
                onClick={() => setDesmonte(false)}
              >
                Hoy
              </button>
              <button
                type="button"
                aria-pressed={desmonte}
                onClick={() => setDesmonte(true)}
              >
                Si se desmonta
              </button>
            </div>
            <ul className="claves" aria-label="Qué se ve en el mapa">
              {desmonte ? (
                <>
                  <li data-clave="desmonte">Terreno desmontado</li>
                  <li data-clave="borde">
                    Árboles a menos de {conTerreno.alrededor?.distanciaM ?? 100}{' '}
                    m
                  </li>
                </>
              ) : (
                <li data-clave="arbol">
                  Árboles según el satélite (altura exagerada)
                </li>
              )}
              <li data-clave="muro">Orilla del terreno</li>
            </ul>
            <p aria-live="polite" className="escenario-nota">
              {desmonte
                ? 'Escenario, no una predicción: el aviso no dice cuánto se desmontaría.'
                : 'Lo que el satélite ve hoy dentro y alrededor del terreno.'}
            </p>
          </div>
        ) : (
          !(escritorio && avisoAbierto) && (
            <ul className="leyenda vidrio" aria-label="Colores del mapa">
              <li data-urgencia="holgado">3 días o más</li>
              <li data-urgencia="pronto">2 días</li>
              <li data-urgencia="ultimo">Último día</li>
              <li data-urgencia="cerrado">Cerró</li>
              <li className="leyenda-tamano">Más grande, más árboles</li>
              <li className="leyenda-federal">Federal, lugar aproximado</li>
            </ul>
          )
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
            <div className="filtros">
              <label className="buscar">
                <span className="oculto">Buscar</span>
                <Lupa />
                <input
                  type="search"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar proyecto o lugar"
                />
              </label>
              <label className="municipio">
                <span className="oculto">Municipio</span>
                <select
                  value={municipio}
                  onChange={(e) => setMunicipio(e.target.value)}
                >
                  <option value="">Todo Yucatán ({avisos.length})</option>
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
                En consulta ahora{' '}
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
                    ? `Ningún proyecto en consulta coincide con «${busqueda}».`
                    : `Hoy no hay proyectos en consulta${municipio ? ` en ${municipio}` : ''}. Kanan Lu'um revisa el Diario Oficial y la Gaceta de Semarnat cada mañana a las 7.`}
                </p>
              )}
            </section>

            {cerrados.length > 0 && (
              <section aria-labelledby="t-cerrados">
                <h2 id="t-cerrados">
                  Ya cerraron <span className="cuantos">{cerrados.length}</span>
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
        Kanan Lu'um lee el Diario Oficial del Gobierno del Estado de Yucatán
        cada mañana y extrae los avisos de la Secretaría de Desarrollo
        Sustentable. <em translate="no">Kanan Lu'um</em> significa «cuidar la
        tierra» en maya.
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
  new Date(`${d}T12:00:00Z`).toLocaleDateString('es-MX', {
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
  'En iPhone, primero agrega Kanan Lu’um a tu pantalla de inicio: toca Compartir y luego «Agregar a inicio». Ábrela desde ahí para activar los avisos.';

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
          ? 'Bloqueaste los avisos en este navegador. Permite las notificaciones de este sitio en la configuración y vuelve a intentar.'
          : 'No se pudo. Revisa tu conexión y vuelve a intentar.',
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
    ? 'Avisarme de proyectos nuevos'
    : lista.length === 1
      ? `Recibes avisos de ${lista[0]}`
      : `Recibes avisos de ${lista[0]} y ${lista.length - 1} más`;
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
              Te llega una notificación cuando entra a consulta un proyecto en
              tu municipio. Sin cuenta y sin dar tus datos.
            </p>
            <div className="avisarme-fila">
              <label>
                <span className="oculto">Municipio para recibir avisos</span>
                <select value={m} onChange={(e) => setElegido(e.target.value)}>
                  <option value="">Elige tu municipio</option>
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
                {lista.includes(m) ? 'Ya recibes avisos' : 'Avisarme'}
              </button>
            </div>
            {lista.length > 0 && (
              <ul className="seguidos">
                {lista.map((x) => (
                  <li key={x}>
                    <span>
                      Recibes avisos de <strong>{x}</strong>
                    </span>
                    <button
                      type="button"
                      className="boton-texto"
                      disabled={trabajando}
                      onClick={() => corre(() => dejar(x))}
                    >
                      Dejar de recibir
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
    <section className="widget avisarme-ficha" aria-label="Avisos">
      <p>
        {sigue ? (
          <>
            Recibes avisos de proyectos nuevos en <strong>{m}</strong>.
          </>
        ) : (
          <>
            ¿Quieres saber cuando haya otro proyecto en <strong>{m}</strong>?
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
        {sigue ? 'Dejar de recibir' : 'Avisarme'}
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
          {a.dias === 1 ? 'Último día' : `${a.dias} días`}
        </span>
      </span>
      <span className="tenue">{lugar(a)}</span>
      <Linea aviso={a} />
      <span className="tarjeta-chips">
        <span className="chip chip-nivel" data-nivel={nivel(a).nivel}>
          Impacto {nivel(a).nivel}
        </span>
        {federal(a) && <span className="chip chip-federal">Federal</span>}
      </span>
      {arboles > 0 && (
        <span className="tenue">{ha(arboles)} ha de árboles en el terreno</span>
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
          Impacto {nivel(a).nivel}
        </span>
        {arboles > 0 && (
          <span className="chip chip-oscuro">
            {ha(arboles, 0)} ha de árboles
          </span>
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
        <span>Publicado {fechaCorta(a.fechaPublicacion)}</span>
        <span>
          {a.urgencia === 'cerrado' ? 'Cerró' : 'Vence'}{' '}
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
            {escritorio ? 'Todos los proyectos' : 'Cerrar'}
          </button>

          <header className="ficha-cabeza">
            {nombreCorto(a) && (
              <p className="ficha-tipo">
                {capital(a.tipoProyecto ?? 'Proyecto')}
              </p>
            )}
            <h2 id="ficha-titulo">
              {nombreCorto(a) ?? capital(a.tipoProyecto ?? 'Proyecto')}
            </h2>
            <p className="ficha-lugar">
              {lugar(a)}
              {federal(a) && (
                <span className="tenue">
                  {' '}
                  · ubicación aproximada: centro{' '}
                  {a.localidad ? `de ${a.localidad}` : 'del municipio'}
                </span>
              )}
            </p>
            <p className="chips">
              {federal(a) && (
                <span className="chip chip-federal">Federal · Semarnat</span>
              )}
              <span className="chip chip-plazo" data-urgencia={a.urgencia}>
                {a.urgencia === 'cerrado'
                  ? 'Consulta cerrada'
                  : a.dias === 1
                    ? 'Último día'
                    : `Quedan ${a.dias} días hábiles`}
              </span>
              <span className="chip">Expediente {a.expediente}</span>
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
                ? 'Plazo para pedir consulta pública'
                : 'Plazo para opinar'}
            </h3>
            <p className="widget-n" data-urgencia={a.urgencia}>
              {a.urgencia === 'cerrado'
                ? `Cerró el ${fechaCorta(a.fechaLimite)}`
                : a.dias === 1
                  ? 'Hoy es el último día'
                  : `${a.dias} días hábiles`}
            </p>
            <Linea aviso={a} grande />
            {a.fechaLimiteAproximada && (
              <p className="widget-nota">Fecha aproximada</p>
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
              <h3 id="w-sup">Superficie</h3>
              <p className="widget-n">
                {a.superficieM2 == null
                  ? '—'
                  : a.superficieM2 >= 10_000
                    ? `${ha(a.superficieM2 / 10_000)} ha`
                    : `${ha(a.superficieM2, 0)} m²`}
              </p>
              <p className="widget-nota">
                {federal(a) ? 'Según la gaceta' : 'Según el aviso'}
              </p>
            </section>
            {federal(a) ? (
              <MonteFederal entorno={leeJson<Entorno>(a.entorno)} />
            ) : (
              <section className="widget" aria-labelledby="w-arb">
                <h3 id="w-arb">Árboles dentro</h3>
                <p className="widget-n">{t ? `${ha(arbolesEn(t))} ha` : '—'}</p>
                <p className="widget-nota">
                  {t
                    ? `${Math.round((100 * arbolesEn(t)) / t.hectareasMedidas)} % del terreno`
                    : 'No se pudo medir'}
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
            <summary>Datos del aviso</summary>
            <dl className="datos">
              {a.nombreProyecto && (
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
              <dt>Publicado</dt>
              <dd>{fechaLarga(a.fechaPublicacion)}</dd>
            </dl>
            {a.descripcion && <p className="descripcion">{a.descripcion}</p>}
          </details>

          <AvisarmeFicha municipio={a.municipio} />

          <p className="advertencia">
            Información extraída automáticamente; verifica en el documento
            oficial.
            {a.confianza === 'baja' &&
              ' La lectura de este aviso salió dudosa: revísalo con más cuidado.'}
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
              Compartir por WhatsApp
            </a>
            <a
              className={`boton ${a.urgencia === 'cerrado' ? '' : 'boton-secundario'}`}
              href={`${a.pdfUrl}#page=${a.pagina}`}
              target="_blank"
              rel="noopener"
            >
              {federal(a) ? 'Gaceta de Semarnat' : 'Aviso original'}, pág.{' '}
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
        <h3 id="w-huella">Monte en juego</h3>
        <p>
          No se pudo medir: las coordenadas del aviso no se leyeron bien y el
          terreno no se puede dibujar.
        </p>
      </section>
    );
  const dentro = arbolesEn(t);
  const fuera = arbolesEn(t.alrededor);
  const distancia = t.alrededor?.distanciaM ?? 100;
  const total = dentro + fuera;
  return (
    <section className="widget widget-oscuro" aria-labelledby="w-huella">
      <h3 id="w-huella">Monte en juego</h3>
      <p className="widget-n">{ha(total)} ha de árboles</p>
      {total > 0 && (
        <span className="barra" aria-hidden="true">
          <i data-clave="desmonte" style={{ flexGrow: dentro }} />
          <i data-clave="borde" style={{ flexGrow: fuera }} />
        </span>
      )}
      <ul className="huella">
        <li data-clave="desmonte">
          <span>
            <strong>{ha(dentro)} ha</strong> dentro del terreno: se perderían si
            se desmonta todo.
          </span>
        </li>
        {t.alrededor && (
          <li data-clave="borde">
            <span>
              <strong>{ha(fuera)} ha</strong> a menos de {distancia} m de la
              orilla: el monte junto a un desmonte recibe más sol, viento y
              sequedad, y pierde árboles.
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
      <h3 id="w-grave">Qué tan grave podría ser</h3>
      <p className="widget-n nivel-n">Impacto {n.nivel}</p>
      <span
        className="medidor"
        role="img"
        aria-label={`Nivel ${paso + 1} de ${NIVELES.length}`}
      >
        {NIVELES.map((x, i) => (
          <i key={x} data-lleno={i <= paso} />
        ))}
      </span>
      {imp && <p className="explicacion">{imp.explicacion}</p>}
      <details>
        <summary>Por qué este nivel</summary>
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
    : `${(m / 1000).toLocaleString('es-MX', { maximumFractionDigits: 1 })} km`;

/**
 * Cenotes conocidos dentro y alrededor. El atlas tiene una parte de los
 * cenotes de Yucatán: nunca se dice que no hay, solo que no se conocen.
 */
function CenotesCerca({ aviso: a }: { aviso: AvisoBD }) {
  const c = leeJson<Cenotes>(a.cenotes);
  if (!c) return null;
  const n = c.lista.length;
  const donde = c.desdePunto
    ? `a menos de ${km(c.radioM)} del punto aproximado del proyecto`
    : `dentro del terreno o a menos de ${km(c.radioM)}`;
  return (
    <section className="widget" aria-labelledby="w-cenotes">
      <h3 id="w-cenotes">Cenotes cerca</h3>
      <p className="widget-n cenotes-n">
        {n === 0 ? 'Ninguno conocido' : n === 1 ? '1 cenote' : `${n} cenotes`}
      </p>
      <p>
        {n === 0
          ? `No hay cenotes registrados ${donde}.`
          : c.dentro
            ? `${c.dentro === 1 ? 'Uno está' : `${c.dentro} están`} dentro del terreno.`
            : `Conocidos ${donde}.`}
        {n === 0 &&
          c.masCercano &&
          ` El más cercano es ${c.masCercano.nombre}, a ${km(c.masCercano.distanciaM)}.`}
      </p>
      {n > 0 && (
        <ul className="clases">
          {c.lista.slice(0, 6).map((x) => (
            <li key={`${x.nombre}${x.lng}`}>
              <i className="punto-cenote" />
              {x.nombre}
              <span>{x.distanciaM ? km(x.distanciaM) : 'dentro'}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Cómo se dice cada clase de WorldCover, y su color en la barra.
const CLASE: Record<string, { nombre: string; color: string }> = {
  arboles: { nombre: 'Árboles', color: '#3f7a35' },
  matorral: { nombre: 'Matorral', color: '#8a9a3c' },
  pastizal: { nombre: 'Pastizal', color: '#c9c26a' },
  cultivo: { nombre: 'Cultivo', color: '#e0a526' },
  construido: { nombre: 'Construcciones', color: '#7d7f86' },
  suelo_desnudo: { nombre: 'Suelo sin vegetación', color: '#c8a27a' },
  agua: { nombre: 'Agua', color: '#2b7bb9' },
  humedal: { nombre: 'Humedal', color: '#4aa3a0' },
  manglar: { nombre: 'Manglar', color: '#1f6b5a' },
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
                  {Math.round((100 * c.hectareas) / t.hectareasMedidas)} %
                </span>
              </li>
            ))}
        </ul>
      </>
    );
  return (
    <section className="widget" aria-labelledby="w-hoy">
      <h3 id="w-hoy">Qué hay hoy en el terreno</h3>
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
      <h3 id="w-arb">{declarado ? 'Desmonte' : 'Monte en juego'}</h3>
      <p className="widget-n">
        {declarado
          ? `${ha(declarado)} ha`
          : estimado != null
            ? `~${ha(estimado)} ha`
            : '—'}
      </p>
      <p className="widget-nota">
        {declarado
          ? 'Lo declara la gaceta'
          : estimado != null
            ? 'Estimación, ver abajo'
            : 'No se puede estimar'}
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
  const lugar = a.localidad ?? `el centro de ${a.municipio}`;
  if (!e)
    return (
      <section className="widget widget-oscuro" aria-labelledby="w-zona">
        <h3 id="w-zona">Monte en la zona</h3>
        <p>
          La gaceta no publica el terreno y el satélite no respondió al medir la
          zona. Las cifras reales vienen en la Manifestación de Impacto
          Ambiental.
        </p>
      </section>
    );
  return (
    <section className="widget widget-oscuro" aria-labelledby="w-zona">
      <h3 id="w-zona">Monte en la zona</h3>
      {e.desmonteDeclaradoHa ? (
        <p>
          La gaceta dice que se pide cambiar el uso de suelo forestal de{' '}
          <strong>{ha(e.desmonteDeclaradoHa)} ha</strong>
          {e.vegetacion ? `, con ${e.vegetacion}` : ''}: es monte que se
          desmontaría.
        </p>
      ) : e.arbolesEstimadosHa != null && a.superficieM2 ? (
        <p>
          <strong>Estimación:</strong> en {km(e.radioM)} alrededor de {lugar},
          el{' '}
          {Math.round((100 * (e.arbolesEstimadosHa * 10_000)) / a.superficieM2)}{' '}
          % de lo que no está construido ni es agua es monte (árboles o
          manglar). Si el predio de {ha(a.superficieM2 / 10_000)} ha se parece a
          su alrededor, serían unas{' '}
          <strong>{ha(e.arbolesEstimadosHa)} ha de monte</strong>. La cifra real
          viene en la Manifestación de Impacto Ambiental.
        </p>
      ) : (
        <p>
          La gaceta no dice la superficie, así que no se puede estimar cuánto
          monte hay en el predio.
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
      <h3 id="w-desmonte">Vigilancia del satélite</h3>
      {hay ? (
        <>
          <p className="widget-n">Posible desmonte</p>
          {al.antes && (
            <p>
              <strong>{ha(al.antes.hectareas)} ha</strong> con pérdida de
              vegetación entre el {fechaCorta(al.antes.primera)} y el{' '}
              {fechaCorta(al.antes.ultima)}, <strong>antes</strong> de que se
              publicara la solicitud de permiso.
            </p>
          )}
          {al.despues && (
            <p>
              <strong>{ha(al.despues.hectareas)} ha</strong> con pérdida de
              vegetación desde el {fechaCorta(al.despues.primera)},{' '}
              <strong>después</strong> de que se publicó la solicitud de
              permiso.
            </p>
          )}
          <p className="tenue">
            Puede ser una quema, una cosecha o una nube: confírmalo en el lugar
            antes de denunciar.
          </p>
        </>
      ) : (
        <p>
          Sin pérdida de vegetación detectada en el terreno desde el{' '}
          {fechaCorta(al.desde)}. Última revisión: {fechaCorta(al.consultado)}.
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
        {federal(a) ? 'Pide la consulta pública' : 'Opina sobre el proyecto'}
      </h3>
      {federal(a) ? (
        <p>
          Solo hay consulta si alguien la pide. Entrega tu solicitud por escrito
          en la Oficina de Semarnat en Mérida antes del{' '}
          <strong>{fechaLarga(a.fechaLimite)}</strong>.
        </p>
      ) : (
        <p>
          Revisa la MIA del expediente <strong>{a.expediente}</strong> en la
          Secretaría de Desarrollo Sustentable ({SDS.direccion}; horario al{' '}
          <a href={`tel:+52${SDS.telefono.replace(/\s/g, '')}`}>
            {SDS.telefono}
          </a>
          ) y entrega tus observaciones por escrito antes del{' '}
          <strong>{fechaLarga(a.fechaLimite)}</strong>.
        </p>
      )}
      <details className="participa-panel">
        <summary className="boton boton-plazo">
          {federal(a) ? 'Escribir mi solicitud' : 'Escribir mis observaciones'}
        </summary>
        <Escrito aviso={a} />
      </details>
      <details
        className="participa-panel"
        open={Boolean(al?.antes || al?.despues)}
      >
        <summary className="boton boton-secundario">
          ¿Ya están desmontando? Denunciar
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
  const preguntas = leeJson<Impacto>(a.impacto)?.preguntas ?? [];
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
        Kanan Lu'um arma el escrito; tú lo imprimes, lo firmas y lo entregas.
      </p>
      <label className="campo">
        Lo que te preocupa, con tus palabras
        <textarea
          rows={4}
          value={propias}
          onChange={(e) => setPropias(e.target.value)}
          placeholder="Por ejemplo: el terreno está junto al pozo de agua del pueblo."
        />
      </label>
      {preguntas.length > 0 && (
        <fieldset className="campo">
          <legend>Preguntas para la MIA (opcional)</legend>
          {preguntas.map((p) => (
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
                {p.pregunta}
                {!federal(a) && (
                  <span className="tenue">Búscalo en: {p.dondeBuscar}</span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <label className="campo">
        Tu nombre
        <input
          type="text"
          autoComplete="name"
          value={firma}
          onChange={(e) => setFirma(e.target.value)}
        />
      </label>
      <button type="button" className="boton" onClick={copiar}>
        {copiado ? 'Escrito copiado' : 'Copiar el escrito'}
      </button>
      <details className="denuncia-texto">
        <summary>Ver el escrito</summary>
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
        Si ves maquinaria, monte tumbado o construcción, denúncialo ante
        Profepa. El texto ya trae los datos del proyecto: agrega lo que viste,
        tus datos y fotos si tienes.
      </p>
      <label className="reserva">
        <input
          type="checkbox"
          checked={reserva}
          onChange={(e) => setReserva(e.target.checked)}
        />
        Pedir que mi nombre se guarde en reserva
      </label>
      <a className="boton" href={ligaCorreo(texto)}>
        Escribir el correo a Profepa
      </a>
      <button type="button" className="boton boton-secundario" onClick={copiar}>
        {copiado ? 'Texto copiado' : 'Copiar el texto'}
      </button>
      <details className="denuncia-texto">
        <summary>Ver el texto</summary>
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
          ? `Otro proyecto a menos de ${RADIO_KM} km`
          : `Otros ${cerca.length} proyectos a menos de ${RADIO_KM} km`}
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
                {km.toLocaleString('es-MX', { maximumFractionDigits: 1 })} km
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

const titulo = (a: AvisoBD) => {
  const tipo = capital(a.tipoProyecto ?? 'Proyecto');
  const n = nombreCorto(a);
  return n ? `${tipo} «${n}»` : tipo;
};

const lugar = (a: AvisoBD) =>
  a.localidad ? `${a.localidad}, ${a.municipio}` : a.municipio;

function ligaWhatsApp(a: Aviso) {
  const liga = `${location.origin}/?aviso=${encodeURIComponent(a.expediente)}`;
  const plazo =
    a.urgencia === 'cerrado'
      ? `La consulta cerró el ${fechaLarga(a.fechaLimite)}.`
      : federal(a)
        ? `Es un proyecto federal: hay hasta el ${fechaLarga(a.fechaLimite)} para pedir por escrito a la Semarnat una consulta pública.`
        : `Hay hasta el ${fechaLarga(a.fechaLimite)} para revisarlo en persona en la Secretaría de Desarrollo Sustentable (${SDS.direccion}).`;
  const texto = `Proyecto en consulta pública ambiental en ${lugar(a)}: ${titulo(a)}. ${plazo}\n\nDetalles y aviso oficial en Kanan Lu'um: ${liga}`;
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}
