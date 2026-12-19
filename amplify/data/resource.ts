import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { ingestaDiaria } from '../functions/ingesta-diaria/resource';

/**
 * Esquema de Kanan.
 *
 * Modo de autorización: el camino principal es público y sin sesión (el mapa y
 * las fichas que cualquiera abre), así que `identityPool` es el modo por
 * omisión. Las llamadas a `Suscripcion`, que es de su dueño, tienen que pasar
 * `{ authMode: 'userPool' }`.
 *
 * Los campos salen de lo que la prueba de datos encontró de verdad en 11 avisos
 * de 2026 (ver docs/arquitectura.md), no del borrador inicial.
 */
const schema = a
  .schema({
    Aviso: a
      .model({
        // El expediente identifica el aviso: así, volver a correr la ingesta del
        // día actualiza el aviso en vez de duplicarlo.
        expediente: a.string().required(),
        // De dónde salió. Sin valor = Diario Oficial (los avisos de antes de
        // que existiera el campo). Los de Semarnat usan su clave como
        // expediente (31YU2026U0082) y no traen coordenadas.
        fuente: a.enum(['diario_oficial', 'gaceta_semarnat']),
        modalidad: a.string(),
        // Solo federales: qué hay en un círculo alrededor del punto
        // aproximado y lo que la gaceta declara que se desmontará (Entorno,
        // en amplify/shared/terreno.ts).
        entorno: a.json(),
        // Alertas de desmonte de Global Forest Watch en el terreno (Alertas,
        // en amplify/shared/desmonte.ts). Solo avisos con polígono.
        alertas: a.json(),

        tipoProyecto: a.string(),
        nombreProyecto: a.string(),
        descripcion: a.string(),
        promovente: a.string(),

        municipio: a.string().required(),
        localidad: a.string(),
        tablajes: a.string().array(),
        superficieM2: a.float(),

        // Vértices del polígono tal como vienen en el aviso: [{ x, y }] en UTM
        // zona 16N. `lat`/`lng` es el centro, ya convertido, para el mapa.
        coordenadasUtm: a.json(),
        lat: a.float(),
        lng: a.float(),
        // Qué hay hoy en el terreno según el satélite (amplify/shared/terreno.ts):
        // hectáreas por tipo de cobertura, con su fuente y año. Null si el
        // polígono no pasó la comprobación de área o el satélite no respondió.
        terreno: a.json(),
        // Dónde están los árboles medidos (CeldasArboles), para la vista 3D.
        // Aparte de `terreno` porque pesa decenas de KB: la lista no lo pide,
        // solo la ficha abierta en computadora.
        terrenoCeldas: a.json(),
        // Cenotes conocidos dentro del terreno o a menos de 1 km
        // (amplify/shared/cenotes.ts). Null si el polígono no se pudo dibujar.
        cenotes: a.json(),
        // Explicación en palabras sencillas y preguntas para la MIA, redactadas
        // por Bedrock con los datos de arriba (amplify/shared/impacto.ts). El
        // nivel no se guarda: sale de reglas fijas y se calcula en la ficha.
        impacto: a.json(),

        fechaPublicacion: a.date().required(),
        fechaLimite: a.date().required(),
        // El cálculo depende del calendario de días inhábiles que la Secretaría
        // de Administración y Finanzas publica cada diciembre. Mientras no exista
        // el del año del plazo, la fecha se marca como aproximada y la ficha lo
        // dice: puede recorrerse hacia adelante, nunca hacia atrás.
        fechaLimiteAproximada: a.boolean(),
        diasPlazo: a.integer(),

        // Siempre, para que cada ficha pueda ligar al documento original.
        pdfUrl: a.url().required(),
        pagina: a.integer().required(),
        textoOriginal: a.string(),

        // ponytail: `estado` filtra consultas, no permisos. Las reglas de Amplify
        // son por modelo, así que quien use el API puede leer también los avisos
        // en revisión. No es un hueco: todo lo que guardamos ya es público en el
        // Diario Oficial. Si algún día se guarda algo que no deba verse antes de
        // revisarlo, va en otro modelo con su propia regla.
        estado: a.enum(['pendiente_revision', 'publicado']),
        confianza: a.enum(['alta', 'media', 'baja']),
      })
      .identifier(['expediente'])
      .authorization((allow) => [
        allow.guest().to(['read']),
        allow.group('admin'),
      ]),

    Suscripcion: a
      .model({
        municipios: a.string().array().required(),
        canal: a.enum(['correo', 'whatsapp']),
        correo: a.email(),
        telefono: a.phone(),
        activa: a.boolean().default(true),
      })
      .authorization((allow) => [allow.owner()]),
  })
  // La función diaria escribe por el API de datos. A nivel de esquema, que es
  // lo que inyecta las variables del cliente en el Lambda.
  .authorization((allow) => [allow.resource(ingestaDiaria)]);

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'identityPool',
  },
});
