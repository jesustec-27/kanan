import type { EventBridgeHandler } from 'aws-lambda';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import type { Aviso, Database } from '../compartido/aviso';
import {
  avisosDelDia,
  explicaImpacto,
  traduceImpacto,
  type Vertice,
} from '../compartido/diario-oficial';
import type { Impacto } from '../compartido/impacto';
import {
  avisosDeGaceta,
  DIAS_CONSULTA_FEDERAL,
  type AvisoFederal,
} from '../compartido/gaceta-semarnat';
import type { Entorno, Terreno } from '../compartido/terreno';
import { cenotesCerca, type Cenotes } from '../compartido/cenotes';
import { poligonoEnLatLng } from '../compartido/coordenadas';
import { alertasEn } from '../compartido/desmonte';
import webpush from 'web-push';
import {
  claveMunicipio,
  mensajeDe,
  SITIO,
  VAPID_PUBLICA,
} from '../compartido/notificaciones';
import {
  coberturaDelTerreno,
  coberturaDeZona,
  parteArbolada,
} from '../compartido/terreno';

// El backend de Amplify Gen 3 (producción). La firma SigV4 con el rol de esta
// función da `service_role`: escribe sin pasar por las reglas de la tabla.
// El rol solo tiene amplifygen3:Connect sobre esa rama (infra/ingesta.yaml).
const bd = createClient<Database>(process.env.AMPLIFY_BACKEND_URL!, {
  awsCredentialsProvider: fromNodeProviderChain(),
});

/** Un valor cifrado de Parameter Store (llaves de GFW y de notificaciones). */
async function parametro(nombre: string | undefined) {
  const r = await new SSMClient({}).send(
    new GetParameterCommand({ Name: nombre, WithDecryption: true }),
  );
  return r.Parameter!.Value!;
}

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
  const cenotes = pol ? cenotesCerca(pol) : null;
  try {
    const r = await coberturaDelTerreno(vertices, superficieM2);
    console.log(
      r
        ? `  ${expediente}: terreno medido, ${JSON.stringify(r.terreno.clases)}`
        : `  ${expediente}: el polígono no cuadra con la superficie; no se mide`,
    );
    return {
      terreno: r?.terreno ?? null,
      terrenoCeldas: r?.celdas ?? null,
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
    terreno: Terreno | null;
    cenotes: Cenotes | null;
    entorno?: Entorno | null;
  },
) {
  try {
    return await explicaImpacto({
      ...aviso,
      terreno: medido.terreno,
      cenotes: medido.cenotes,
      entorno: medido.entorno ?? null,
    });
  } catch (e) {
    console.error(`  ${aviso.expediente}: sin explicación del impacto:`, e);
    return null;
  }
}

type Registro = Partial<Aviso> &
  Pick<
    Aviso,
    | 'expediente'
    | 'municipio'
    | 'fechaPublicacion'
    | 'fechaLimite'
    | 'pdfUrl'
    | 'pagina'
  >;

/** Cambia solo los campos dados de un aviso que ya existe. */
async function cambia(expediente: string, campos: Partial<Aviso>) {
  const { error } = await bd
    .from('aviso')
    .update({ ...campos, updatedAt: new Date().toISOString() })
    .eq('expediente', expediente);
  if (error) throw new Error(`${error.code}: ${error.message}`);
}

/** Todos los avisos. ponytail: una sola consulta; son ~20 al año. */
async function todos() {
  const { data, error } = await bd.from('aviso').select('*');
  if (error) throw new Error(`${error.code}: ${error.message}`);
  return data as Aviso[];
}

/**
 * Crea o actualiza: el expediente identifica al aviso, no se duplica. Al
 * actualizar solo cambian los campos que trae el registro.
 */
async function guarda(registro: Registro) {
  const previo = await bd
    .from('aviso')
    .select('expediente')
    .eq('expediente', registro.expediente)
    .limit(1);
  const { error } = await bd
    .from('aviso')
    .upsert(
      { ...registro, updatedAt: new Date().toISOString() },
      { onConflict: 'expediente' },
    );
  if (error) {
    console.error(
      `No se pudo guardar ${registro.expediente}:`,
      `${error.code}: ${error.message}`,
    );
    return false;
  }
  console.log(
    `Guardado ${registro.expediente} · ${registro.municipio} · ${registro.tipoProyecto} · ` +
      `vence ${registro.fechaLimite}`,
  );
  // Solo los avisos que no estaban: recargar un día no vuelve a avisar. Si no
  // se pudo saber si estaba, no se avisa (mejor callar que repetir).
  if (!previo.error && !previo.data.length) {
    try {
      await notifica(registro);
    } catch (e) {
      console.error(`Notificaciones de ${registro.expediente}:`, e);
    }
  }
  return true;
}

let vapidListo = false;

/**
 * Notificación del navegador a quien sigue el municipio del aviso, si su
 * plazo sigue abierto. Las suscripciones que el servicio da por muertas (404
 * o 410: la persona dejó de seguir o borró los datos del sitio) se borran.
 */
async function notifica(a: Registro) {
  if (a.fechaLimite < hoyEnMerida()) return;
  if (!vapidListo) {
    webpush.setVapidDetails(
      SITIO,
      VAPID_PUBLICA,
      await parametro(process.env.VAPID_PARAMETRO),
    );
    vapidListo = true;
  }
  // ponytail: se leen todas y se filtran aquí (el municipio puede venir sin
  // acentos). Con miles de suscripciones, guardar la clave normalizada.
  const { data, error } = await bd.from('suscripcion_push').select('*');
  if (error) throw new Error(`${error.code}: ${error.message}`);
  const clave = claveMunicipio(a.municipio);
  const subs = data.filter((s) => claveMunicipio(s.municipio) === clave);
  const mensaje = JSON.stringify(mensajeDe(a));
  let enviadas = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        mensaje,
        // Si el teléfono está apagado, el servicio la guarda hasta dos días.
        { TTL: 2 * 24 * 60 * 60, urgency: 'high' },
      );
      enviadas++;
    } catch (e) {
      const estado = (e as { statusCode?: number }).statusCode;
      if (estado === 404 || estado === 410)
        await bd.from('suscripcion_push').delete().eq('endpoint', s.endpoint);
      else console.error(`  envío a ${new URL(s.endpoint).host}:`, e);
    }
  }
  console.log(
    `Notificaciones de ${a.expediente} (${a.municipio}): ${enviadas} de ${subs.length}`,
  );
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
 *  - `{"traducirImpacto":true}` agrega el inglés a las explicaciones que no
 *    lo tienen, sin cambiar el español;
 *  - `{"revisarAlertas":true}` solo busca alertas de desmonte.
 */
export const handler: EventBridgeHandler<
  'Scheduled Event',
  {
    fecha?: string;
    gacetas?: { anio: number; desde: number; hasta: number };
    recalcularTerreno?: boolean;
    recalcularImpacto?: boolean;
    traducirImpacto?: boolean;
    revisarAlertas?: boolean;
  },
  void
> = async (evento) => {
  const d = evento.detail;
  if (d?.recalcularTerreno) return recalculaTerreno();
  if (d?.recalcularImpacto) return recalculaImpacto();
  if (d?.traducirImpacto) return traduceImpactos();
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
      coordenadasUtm: aviso.coordenadasUtm?.length
        ? aviso.coordenadasUtm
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
    a.sobre === 'localidad' ? cenotesCerca([[a.lng, a.lat]], radioM) : null;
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
    return { cenotes, entorno };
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
  const { data, error } = await bd
    .from('aviso')
    .select('pdfUrl')
    .eq('fuente', 'gaceta_semarnat');
  if (error) throw new Error(`${error.code}: ${error.message}`);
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
  const data = await todos();
  let medidos = 0;
  for (const a of data) {
    // Los federales no tienen terreno: su zona se mide al cargar la gaceta
    // (volver a cargarla con {"gacetas":…} la recalcula).
    if (a.fuente === 'gaceta_semarnat') continue;
    const vertices = a.coordenadasUtm as Vertice[] | null;
    const medido = await terrenoDe(a.expediente, vertices, a.superficieM2, a);
    try {
      await cambia(a.expediente, medido);
      if (medido.terreno) medidos++;
    } catch (e) {
      console.error(`No se pudo guardar ${a.expediente}:`, e);
    }
  }
  console.log(`Terreno medido en ${medidos} de ${data.length} aviso(s)`);
}

async function recalculaImpacto() {
  const data = await todos();
  let explicados = 0;
  for (const a of data) {
    const impacto = await impactoDe(
      { ...a, terreno: undefined, cenotes: undefined, entorno: undefined },
      {
        terreno: a.terreno as Terreno | null,
        cenotes: a.cenotes as Cenotes | null,
        entorno: a.entorno as Entorno | null,
      },
    );
    if (!impacto) continue;
    try {
      await cambia(a.expediente, { impacto });
      explicados++;
    } catch (e) {
      console.error(`No se pudo guardar ${a.expediente}:`, e);
    }
  }
  console.log(`Impacto explicado en ${explicados} de ${data.length} aviso(s)`);
}

async function traduceImpactos() {
  const data = await todos();
  let traducidos = 0;
  for (const a of data) {
    const impacto = a.impacto as Impacto | null;
    if (!impacto || impacto.en) continue;
    try {
      impacto.en = await traduceImpacto(impacto);
      await cambia(a.expediente, { impacto });
      traducidos++;
    } catch (e) {
      console.error(`No se pudo traducir ${a.expediente}:`, e);
    }
  }
  console.log(`Impacto traducido en ${traducidos} de ${data.length} aviso(s)`);
}

/** Avisos de hasta un año atrás: después el permiso ya se resolvió. */
const DIAS_VIGILANCIA = 365;

/**
 * Alertas de desmonte de Global Forest Watch en el terreno de cada aviso con
 * polígono. Un aviso que falla no detiene a los demás.
 */
async function revisaAlertas() {
  const llave = await parametro(process.env.GFW_PARAMETRO);
  const hoy = hoyEnMerida();
  const limite = new Date(`${hoy}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() - DIAS_VIGILANCIA);
  const { data, error } = await bd
    .from('aviso')
    .select('expediente,coordenadasUtm,superficieM2,fechaPublicacion')
    .gte('fechaPublicacion', limite.toISOString().slice(0, 10));
  if (error) throw new Error(`${error.code}: ${error.message}`);
  let revisados = 0;
  let conAlertas = 0;
  for (const a of data) {
    const pol = poligonoEnLatLng(
      a.coordenadasUtm as Vertice[] | null,
      a.superficieM2,
    );
    if (!pol) continue;
    try {
      const alertas = await alertasEn(pol, a.fechaPublicacion, hoy, llave);
      await cambia(a.expediente, { alertas });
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
