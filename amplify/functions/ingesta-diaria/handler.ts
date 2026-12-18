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
import type { Terreno } from '../../shared/terreno';
import { cenotesCerca, type Cenotes } from '../../shared/cenotes';
import { poligonoEnLatLng } from '../../shared/coordenadas';
import { coberturaDelTerreno } from '../../shared/terreno';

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
  medido: { terreno: string | null; cenotes: string | null },
) {
  try {
    const impacto = await explicaImpacto({
      ...aviso,
      terreno: medido.terreno ? (JSON.parse(medido.terreno) as Terreno) : null,
      cenotes: medido.cenotes ? (JSON.parse(medido.cenotes) as Cenotes) : null,
    });
    return JSON.stringify(impacto);
  } catch (e) {
    console.error(`  ${aviso.expediente}: sin explicación del impacto:`, e);
    return null;
  }
}

/**
 * Se puede invocar a mano con `{"fecha":"2026-06-01"}` para recargar un día:
 * como el aviso se identifica por su expediente, volver a correrlo actualiza
 * en vez de duplicar. Con `{"recalcularTerreno":true}` solo vuelve a medir el
 * terreno de los avisos ya guardados, sin OCR ni Bedrock, y con
 * `{"recalcularImpacto":true}` solo vuelve a redactar su explicación.
 */
export const handler: EventBridgeHandler<
  'Scheduled Event',
  { fecha?: string; recalcularTerreno?: boolean; recalcularImpacto?: boolean },
  void
> = async (evento) => {
  if (evento.detail?.recalcularTerreno) return recalculaTerreno();
  if (evento.detail?.recalcularImpacto) return recalculaImpacto();
  const fecha = evento.detail?.fecha ?? hoyEnMerida();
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

    // Primero intenta actualizar: si el expediente ya existe, es el mismo aviso.
    const existente = await client.models.Aviso.get({
      expediente: aviso.expediente,
    });
    const { errors } = existente.data
      ? await client.models.Aviso.update(registro)
      : await client.models.Aviso.create(registro);

    if (errors?.length) {
      console.error(
        `No se pudo guardar ${aviso.expediente}:`,
        JSON.stringify(errors),
      );
      continue;
    }
    guardados++;
    console.log(
      `Guardado ${aviso.expediente} · ${aviso.municipio} · ${aviso.tipoProyecto} · ` +
        `vence ${aviso.fechaLimite}`,
    );
  }

  console.log(
    `Ingesta del ${fecha}: ${guardados} de ${avisos.length} aviso(s) guardado(s)`,
  );
};

async function recalculaTerreno() {
  const { data, errors } = await client.models.Aviso.list({ limit: 1000 });
  if (errors?.length) throw new Error(JSON.stringify(errors));
  let medidos = 0;
  for (const a of data) {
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
      { ...a, terreno: undefined, cenotes: undefined },
      {
        terreno: typeof a.terreno === 'string' ? a.terreno : null,
        cenotes: typeof a.cenotes === 'string' ? a.cenotes : null,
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
