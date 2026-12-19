import type { EventBridgeHandler } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/ingesta-diaria';
import type { Schema } from '../../data/resource';
import {
  avisosDelDia,
  explicaImpacto,
  type Vertice,
} from '../../shared/diario-oficial';
import {
  avisosDeGaceta,
  DIAS_CONSULTA_FEDERAL,
  type AvisoFederal,
} from '../../shared/gaceta-semarnat';
import type { Entorno, Terreno } from '../../shared/terreno';
import { cenotesCerca, type Cenotes } from '../../shared/cenotes';
import { poligonoEnLatLng } from '../../shared/coordenadas';
import { alertasEn } from '../../shared/desmonte';
import {
  coberturaDelTerreno,
  coberturaDeZona,
  parteArbolada,
} from '../../shared/terreno';

const { resourceConfig, libraryOptions } =
  await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

/** Hoy en Mérida (UTC-6 todo el año). */
function hoyEnMerida() {
  const ahora = new Date();
  return new Date(ahora.getTime() - 6 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

/**
 * El dato del satélite nunca detiene la ingesta: si WorldCover no responde, el
 * aviso se guarda igual, sin `terreno`, y queda en el registro.
 */
async function terrenoDe(
  expediente: string,
  vertices: Vertice[] | null | undefined,
  superficieM2: number | null | undefined,
  centro?: { lat?: number | null; lng?: number | null },
) {
  // Los cenotes no dependen del satélite, solo del polígono; sin polígono
  // válido, desde el punto aproximado del aviso.
  const pol =
    poligonoEnLatLng(vertices, superficieM2) ??
    (centro?.lat != null && centro.lng != null
      ? [[centro.lng, centro.lat] as [number, number]]
      : null);
  const cenotes = pol ? JSON.stringify(cenotesCerca(pol)) : null;
  try {
    const r = await coberturaDelTerreno(vertices, superficieM2);
    console.log(
      r
        ? `  ${expediente}: terreno medido, ${JSON.stringify(r.terreno.clases)}`
        : `  ${expediente}: el polígono no cuadra con la superficie; no se mide`,
    );
    return {
      terreno: r ? JSON.stringify(r.terreno) : null,
      terrenoCeldas: r ? JSON.stringify(r.celdas) : null,
      cenotes,
    };
  } catch (e) {
    console.error(`  ${expediente}: WorldCover no respondió:`, e);
    return { terreno: null, terrenoCeldas: null, cenotes };
  }
}

/**
 * Igual que el terreno: si Bedrock falla, el aviso se guarda sin explicación
 * y la ficha muestra solo el nivel, que no depende de la IA.
 */
async function impactoDe(
  aviso: Parameters<typeof explicaImpacto>[0] & { expediente: string },
  medido: {
    terreno: string | null;
    cenotes: string | null;
    entorno?: string | null;
  },
) {
  try {
    const impacto = await explicaImpacto({
      ...aviso,
      terreno: medido.terreno ? (JSON.parse(medido.terreno) as Terreno) : null,
      cenotes: medido.cenotes ? (JSON.parse(medido.cenotes) as Cenotes) : null,
      entorno: medido.entorno ? (JSON.parse(medido.entorno) as Entorno) : null,
    });
    return JSON.stringify(impacto);
  } catch (e) {
    console.error(`  ${aviso.expediente}: sin explicación del impacto:`, e);
    return null;
  }
}

type Registro = Parameters<typeof client.models.Aviso.create>[0];

/** Crea o actualiza: el expediente identifica al aviso, no se duplica. */
async function guarda(registro: Registro) {
  const existente = await client.models.Aviso.get({
    expediente: registro.expediente,
  });
  const { errors } = existente.data
    ? await client.models.Aviso.update(registro)
    : await client.models.Aviso.create(registro);
  if (errors?.length) {
    console.error(
      `No se pudo guardar ${registro.expediente}:`,
      JSON.stringify(errors),
    );
    return false;
  }
  console.log(
    `Guardado ${registro.expediente} · ${registro.municipio} · ${registro.tipoProyecto} · ` +
      `vence ${registro.fechaLimite}`,
  );
  return true;
}

/**
 * Cada mañana: el Diario Oficial del día y, después, las gacetas de Semarnat
 * que hayan salido. Una falla en una fuente no detiene a la otra.
 *
 * A mano:
 *  - `{"fecha":"2026-06-01"}` recarga un día del Diario Oficial;
 *  - `{"gacetas":{"anio":2026,"desde":1,"hasta":8}}` carga gacetas de Semarnat
 *    (de pocas en pocas: cada una tarda hasta un minuto);
 *  - `{"recalcularTerreno":true}` vuelve a medir terreno y cenotes, sin OCR
 *    ni Bedrock;
 *  - `{"recalcularImpacto":true}` solo vuelve a redactar la explicación;
 *  - `{"revisarAlertas":true}` solo busca alertas de desmonte.
 */
export const handler: EventBridgeHandler<
  'Scheduled Event',
  {
    fecha?: string;
    gacetas?: { anio: number; desde: number; hasta: number };
    recalcularTerreno?: boolean;
    recalcularImpacto?: boolean;
    revisarAlertas?: boolean;
  },
  void
> = async (evento) => {
  const d = evento.detail;
  if (d?.recalcularTerreno) return recalculaTerreno();
  if (d?.recalcularImpacto) return recalculaImpacto();
  if (d?.revisarAlertas) return revisaAlertas();
  if (d?.gacetas)
    return void (await ingestaGacetas(
      d.gacetas.anio,
      d.gacetas.desde,
      d.gacetas.hasta,
    ));
  let fallo: unknown;
  try {
    await ingestaDiario(d?.fecha ?? hoyEnMerida());
  } catch (e) {
    console.error('Diario Oficial:', e);
    fallo = e;
  }
  if (!d?.fecha) {
    try {
      await gacetasNuevas();
    } catch (e) {
      console.error('Gaceta de Semarnat:', e);
      fallo ??= e;
    }
    try {
      await revisaAlertas();
    } catch (e) {
      console.error('Alertas de desmonte:', e);
      fallo ??= e;
    }
  }
  // Que la corrida quede marcada como fallida en CloudWatch.
  if (fallo) throw fallo;
};

async function ingestaDiario(fecha: string) {
  console.log(`Ingesta del ${fecha}`);

  const avisos = await avisosDelDia(fecha, (mensaje) => console.log(mensaje));
  if (!avisos.length) {
    console.log(`Ingesta del ${fecha}: sin avisos de consulta pública`);
    return;
  }

  let guardados = 0;
  for (const aviso of avisos) {
    // Sin expediente no hay identificador: se descarta y se registra para
    // revisarlo a mano, en vez de inventar uno.
    if (!aviso.expediente || !aviso.municipio) {
      console.error(
        `Aviso incompleto en ${aviso.pdfUrl} página ${aviso.pagina}: ` +
          `expediente=${aviso.expediente} municipio=${aviso.municipio}`,
      );
      continue;
    }

    const medido = await terrenoDe(
      aviso.expediente,
      aviso.coordenadasUtm,
      aviso.superficieM2,
      aviso,
    );
    const registro = {
      expediente: aviso.expediente,
      tipoProyecto: aviso.tipoProyecto ?? null,
      nombreProyecto: aviso.nombreProyecto ?? null,
      descripcion: aviso.descripcion ?? null,
      promovente: aviso.promovente ?? null,
      municipio: aviso.municipio,
      localidad: aviso.localidad ?? null,
      tablajes: aviso.tablajes ?? null,
      superficieM2: aviso.superficieM2 ?? null,
      // a.json() es AWSJSON en AppSync: viaja serializado, no como arreglo.
      coordenadasUtm: aviso.coordenadasUtm?.length
        ? JSON.stringify(aviso.coordenadasUtm)
        : null,
      lat: aviso.lat,
      lng: aviso.lng,
      ...medido,
      impacto: await impactoDe(
        { ...aviso, expediente: aviso.expediente },
        medido,
      ),
      fechaPublicacion: aviso.fechaPublicacion,
      fechaLimite: aviso.fechaLimite,
      fechaLimiteAproximada: aviso.fechaLimiteAproximada,
      diasPlazo: aviso.diasPlazo ?? null,
      pdfUrl: aviso.pdfUrl,
      pagina: aviso.pagina,
      textoOriginal: aviso.textoOriginal,
      estado: 'pendiente_revision' as const,
      confianza: aviso.confianza as 'alta' | 'media' | 'baja',
    };

    if (await guarda(registro)) guardados++;
  }

  console.log(
    `Ingesta del ${fecha}: ${guardados} de ${avisos.length} aviso(s) guardado(s)`,
  );
}

/**
 * Gacetas de Semarnat de un año, de `desde` a `hasta`; se detiene en la
 * primera que aún no sale. Devuelve el número de la última que sí existe.
 */
/** Zona alrededor del punto aproximado de un proyecto federal. */
const RADIO_LOCALIDAD_M = 2000;
const RADIO_MUNICIPIO_M = 5000;

async function entornoDe(a: AvisoFederal) {
  const radioM =
    a.sobre === 'localidad' ? RADIO_LOCALIDAD_M : RADIO_MUNICIPIO_M;
  // Cenotes solo si se sabe la localidad: a 5 km del centro del municipio
  // no dicen nada del terreno.
  const cenotes =
    a.sobre === 'localidad'
      ? JSON.stringify(cenotesCerca([[a.lng, a.lat]], radioM))
      : null;
  try {
    const zona = await coberturaDeZona(a.lng, a.lat, radioM);
    if (!zona) return { cenotes, entorno: null };
    const sup = a.superficieM2 ? a.superficieM2 / 10_000 : null;
    const entorno: Entorno = {
      ...zona,
      radioM,
      sobre: a.sobre,
      lugar: a.localidad ?? a.municipio,
      desmonteDeclaradoHa: a.desmonte?.hectareas ?? null,
      vegetacion: a.desmonte?.vegetacion ?? null,
      arbolesEstimadosHa:
        sup != null ? Math.round(sup * parteArbolada(zona) * 10) / 10 : null,
    };
    return { cenotes, entorno: JSON.stringify(entorno) };
  } catch (e) {
    console.error(`  ${a.clave}: WorldCover no respondió:`, e);
    return { cenotes, entorno: null };
  }
}

async function ingestaGacetas(anio: number, desde: number, hasta: number) {
  let ultima = desde - 1;
  for (let n = desde; n <= hasta; n++) {
    const avisos = await avisosDeGaceta(anio, n, (m) => console.log(m));
    if (!avisos) break;
    ultima = n;
    for (const a of avisos) {
      const zona = await entornoDe(a);
      const medido = { terreno: null, ...zona };
      await guarda({
        expediente: a.clave,
        fuente: 'gaceta_semarnat',
        modalidad: a.modalidad,
        tipoProyecto: a.tipoProyecto,
        nombreProyecto: a.nombreProyecto,
        descripcion: a.descripcion,
        promovente: a.promovente,
        municipio: a.municipio,
        localidad: a.localidad,
        superficieM2: a.superficieM2 ?? null,
        // Centro de la localidad o del municipio: la gaceta no trae
        // coordenadas.
        lat: a.lat,
        lng: a.lng,
        ...zona,
        impacto: await impactoDe({ ...a, expediente: a.clave }, medido),
        fechaPublicacion: a.fechaPublicacion,
        fechaLimite: a.fechaLimite,
        // Sin calendario de días inhábiles de Semarnat: puede ser más tarde.
        fechaLimiteAproximada: true,
        diasPlazo: DIAS_CONSULTA_FEDERAL,
        pdfUrl: a.pdfUrl,
        pagina: a.pagina,
        textoOriginal: a.textoOriginal,
        estado: 'pendiente_revision',
        // Texto del PDF, sin OCR; la ubicación sí es aproximada.
        confianza: 'media',
      });
    }
  }
  return ultima;
}

/**
 * Las gacetas que salieron desde la última guardada que trajo proyectos de
 * Yucatán. Una gaceta sin proyectos
 * de Yucatán no deja rastro en la base: se vuelve a revisar al día siguiente,
 * lo que cuesta una descarga y nada de Bedrock.
 */
async function gacetasNuevas() {
  const anio = Number(hoyEnMerida().slice(0, 4));
  const { data, errors } = await client.models.Aviso.list({
    filter: { fuente: { eq: 'gaceta_semarnat' } },
    selectionSet: ['pdfUrl'],
    limit: 1000,
  });
  if (errors?.length) throw new Error(JSON.stringify(errors));
  const sufijo = `-${String(anio).slice(2)}.pdf`;
  const numeros = data
    .filter((a) => a.pdfUrl.endsWith(sufijo))
    .map((a) => Number(a.pdfUrl.match(/gaceta_(\d{4})-/)?.[1]));
  // Año nuevo o base vacía: desde la primera del año.
  const desde = numeros.length ? Math.max(...numeros) + 1 : 1;
  // ponytail: ventana de 6. Si salieran más de 6 gacetas seguidas sin nada
  // de Yucatán (en 2026 nunca pasó de 1), se quedaría atorada en la misma.
  const ultima = await ingestaGacetas(anio, desde, desde + 5);
  console.log(
    ultima >= desde
      ? `Gaceta: revisadas de la ${desde} a la ${ultima}`
      : `Gaceta: la ${desde}-${anio} aún no sale`,
  );
}

async function recalculaTerreno() {
  const { data, errors } = await client.models.Aviso.list({ limit: 1000 });
  if (errors?.length) throw new Error(JSON.stringify(errors));
  let medidos = 0;
  for (const a of data) {
    // Los federales no tienen terreno: su zona se mide al cargar la gaceta
    // (volver a cargarla con {"gacetas":…} la recalcula).
    if (a.fuente === 'gaceta_semarnat') continue;
    const vertices =
      typeof a.coordenadasUtm === 'string'
        ? (JSON.parse(a.coordenadasUtm) as Vertice[])
        : null;
    const medido = await terrenoDe(a.expediente, vertices, a.superficieM2, a);
    const r = await client.models.Aviso.update({
      expediente: a.expediente,
      ...medido,
    });
    if (r.errors?.length)
      console.error(
        `No se pudo guardar ${a.expediente}:`,
        JSON.stringify(r.errors),
      );
    else if (medido.terreno) medidos++;
  }
  console.log(`Terreno medido en ${medidos} de ${data.length} aviso(s)`);
}

async function recalculaImpacto() {
  const { data, errors } = await client.models.Aviso.list({ limit: 1000 });
  if (errors?.length) throw new Error(JSON.stringify(errors));
  let explicados = 0;
  for (const a of data) {
    const impacto = await impactoDe(
      { ...a, terreno: undefined, cenotes: undefined, entorno: undefined },
      {
        terreno: typeof a.terreno === 'string' ? a.terreno : null,
        cenotes: typeof a.cenotes === 'string' ? a.cenotes : null,
        entorno: typeof a.entorno === 'string' ? a.entorno : null,
      },
    );
    if (!impacto) continue;
    const r = await client.models.Aviso.update({
      expediente: a.expediente,
      impacto,
    });
    if (r.errors?.length)
      console.error(
        `No se pudo guardar ${a.expediente}:`,
        JSON.stringify(r.errors),
      );
    else explicados++;
  }
  console.log(`Impacto explicado en ${explicados} de ${data.length} aviso(s)`);
}

/** Avisos de hasta un año atrás: después el permiso ya se resolvió. */
const DIAS_VIGILANCIA = 365;

/**
 * Alertas de desmonte de Global Forest Watch en el terreno de cada aviso con
 * polígono. Un aviso que falla no detiene a los demás.
 */
async function revisaAlertas() {
  const llave = env.GFW_API_KEY;
  const hoy = hoyEnMerida();
  const limite = new Date(`${hoy}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() - DIAS_VIGILANCIA);
  const { data, errors } = await client.models.Aviso.list({
    limit: 1000,
    selectionSet: [
      'expediente',
      'coordenadasUtm',
      'superficieM2',
      'fechaPublicacion',
    ],
  });
  if (errors?.length) throw new Error(JSON.stringify(errors));
  let revisados = 0;
  let conAlertas = 0;
  for (const a of data) {
    if (a.fechaPublicacion < limite.toISOString().slice(0, 10)) continue;
    const pol = poligonoEnLatLng(
      typeof a.coordenadasUtm === 'string'
        ? (JSON.parse(a.coordenadasUtm) as Vertice[])
        : null,
      a.superficieM2,
    );
    if (!pol) continue;
    try {
      const alertas = await alertasEn(pol, a.fechaPublicacion, hoy, llave);
      const r = await client.models.Aviso.update({
        expediente: a.expediente,
        alertas: JSON.stringify(alertas),
      });
      if (r.errors?.length) throw new Error(JSON.stringify(r.errors));
      revisados++;
      if (alertas.antes || alertas.despues) {
        conAlertas++;
        console.log(
          `  ${a.expediente}: antes ${alertas.antes?.hectareas ?? 0} ha, después ${alertas.despues?.hectareas ?? 0} ha`,
        );
      }
    } catch (e) {
      console.error(`  ${a.expediente}: sin alertas de desmonte:`, e);
    }
  }
  console.log(
    `Alertas de desmonte: ${revisados} terreno(s) revisado(s), ${conAlertas} con alertas`,
  );
}
