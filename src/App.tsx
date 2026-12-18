import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../amplify/data/resource';
import outputs from '../amplify_outputs.json';
import { diasRestantes, fechaLarga, urgencia, type Urgencia } from './plazo';

const Mapa = lazy(() => import('./Mapa'));
const client = generateClient<Schema>();
const NINGUNO: never[] = [];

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
  | { estado: 'listo'; avisos: Aviso[] };

export default function App() {
  const [carga, setCarga] = useState<Carga>({ estado: 'cargando' });
  const [municipio, setMunicipio] = useState('');
  const [abierto, setAbierto] = useState<string | null>(() =>
    new URLSearchParams(location.search).get('aviso'),
  );

  const cargar = useCallback(async () => {
    try {
      // ponytail: una sola página de hasta 1000 avisos; son ~20 al año.
      // Paginar con nextToken cuando pase de unos cientos.
      const { data, errors } = await client.models.Aviso.list({ limit: 1000 });
      if (errors?.length) throw new Error(errors[0].message);
      const avisos = data
        .map((a) => {
          const dias = diasRestantes(a.fechaPublicacion, a.fechaLimite);
          return { ...a, dias, urgencia: urgencia(dias) } as Aviso;
        })
        .sort((a, b) => (a.fechaLimite < b.fechaLimite ? 1 : -1));
      setCarga({ estado: 'listo', avisos });
    } catch (e) {
      console.error(e);
      setCarga({
        estado: 'error',
        mensaje: navigator.onLine
          ? 'No se pudieron cargar los avisos. Vuelve a intentar en un momento.'
          : 'Sin conexión a internet. Conéctate y vuelve a intentar.',
      });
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
  const visibles = useMemo(
    () => avisos.filter((a) => !municipio || a.municipio === municipio),
    [avisos, municipio],
  );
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
              },
            ]
          : [],
      ),
    [visibles],
  );

  const abrir = useCallback((exp: string | null) => {
    setAbierto(exp);
    const url = new URL(location.href);
    if (exp) url.searchParams.set('aviso', exp);
    else url.searchParams.delete('aviso');
    history.replaceState(null, '', url);
  }, []);

  const avisoAbierto = avisos.find((a) => a.expediente === abierto);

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
            />
          </Suspense>
        ) : (
          <div className="mapa mapa-vacio">
            El mapa no está disponible. La lista sí.
          </div>
        )}
        <ul className="leyenda" aria-label="Colores del mapa">
          <li data-urgencia="holgado">3 días o más</li>
          <li data-urgencia="pronto">Quedan 2</li>
          <li data-urgencia="ultimo">Último día</li>
          <li data-urgencia="cerrado">Ya cerró</li>
        </ul>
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
                  Hoy no hay proyectos en consulta
                  {municipio && ` en ${municipio}`}. Kanan revisa el Diario
                  Oficial cada mañana a las 7.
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

      <Ficha aviso={avisoAbierto} onCerrar={() => abrir(null)} />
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
              {a.urgencia === 'cerrado' ? '–' : a.dias}
            </span>
            <span className="aviso-texto">
              <strong>{titulo(a)}</strong>
              <span>{lugar(a)}</span>
              <span className="tenue">{resumenPlazo(a)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Ficha({
  aviso,
  onCerrar,
}: {
  aviso: Aviso | undefined;
  onCerrar: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Al cerrar, `aviso` pasa a undefined de inmediato, pero la ficha tarda
  // 180 ms en bajar: se sigue mostrando el último para no bajar una hoja vacía.
  const [mostrado, setMostrado] = useState(aviso);
  if (aviso && aviso !== mostrado) setMostrado(aviso);
  const a = aviso ?? mostrado;
  useEffect(() => {
    const d = ref.current!;
    if (aviso && !d.open) d.showModal();
    if (!aviso && d.open) d.close();
  }, [aviso]);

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
          <p className="ficha-tipo">{capital(a.tipoProyecto ?? 'Proyecto')}</p>
          <h2 id="ficha-titulo">{a.nombreProyecto ?? titulo(a)}</h2>
          <p className="ficha-lugar">{lugar(a)}</p>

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
                expediente <strong>{a.expediente}</strong>.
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

          <div className="acciones">
            <a
              className="boton boton-whatsapp"
              href={ligaWhatsApp(a)}
              target="_blank"
              rel="noopener"
            >
              Compartir por WhatsApp
            </a>
            <a
              className="boton boton-secundario"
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

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const titulo = (a: AvisoBD) =>
  a.nombreProyecto
    ? `${capital(a.tipoProyecto ?? 'Proyecto')} «${a.nombreProyecto}»`
    : capital(a.tipoProyecto ?? 'Proyecto');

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
