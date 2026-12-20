/**
 * Manda una notificación de prueba a quien sigue un municipio, con la misma
 * llave y el mismo texto que la ingesta (ingesta/handler.ts, `notifica`).
 *
 *   AMPLIFY_BACKEND_URL=<url del backend> npx tsx scripts/prueba-datos/prueba-notificacion.ts Ucú
 *
 * Usa tus credenciales de AWS: lee las suscripciones como service_role y la
 * llave privada de Parameter Store (/kanan/VAPID_PRIVADA). La URL del backend
 * sale de `aws amplifygen3 deployment get -e <entorno>`.
 */
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import webpush from 'web-push';
import type { Database } from '../../compartido/aviso';
import {
  claveMunicipio,
  mensajeDe,
  SITIO,
  VAPID_PUBLICA,
} from '../../compartido/notificaciones';

process.env.AWS_REGION ??= 'us-east-1';
const municipio = process.argv[2];
const url = process.env.AMPLIFY_BACKEND_URL;
if (!municipio || !url) {
  console.error(
    'Uso: AMPLIFY_BACKEND_URL=<url> … prueba-notificacion.ts <municipio>',
  );
  process.exit(1);
}

const bd = createClient<Database>(url, {
  awsCredentialsProvider: fromNodeProviderChain(),
});
const privada = await new SSMClient({ region: 'us-east-1' }).send(
  new GetParameterCommand({
    Name: '/kanan/VAPID_PRIVADA',
    WithDecryption: true,
  }),
);
webpush.setVapidDetails(SITIO, VAPID_PUBLICA, privada.Parameter!.Value!);

const { data, error } = await bd.from('suscripcion_push').select('*');
if (error) throw new Error(`${error.code}: ${error.message}`);
const subs = data.filter(
  (s) => claveMunicipio(s.municipio) === claveMunicipio(municipio),
);
console.log(`${subs.length} suscripción(es) en ${municipio}`);

const mensaje = mensajeDe({
  expediente: 'PRUEBA',
  municipio,
  tipoProyecto: 'prueba',
  nombreProyecto: 'Notificación de prueba de Kanan Lu’um',
  fechaLimite: new Date().toISOString().slice(0, 10),
});
for (const s of subs) {
  try {
    const r = await webpush.sendNotification(
      { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
      JSON.stringify(mensaje),
      { TTL: 60 * 60 },
    );
    console.log(`✓ ${new URL(s.endpoint).host}: ${r.statusCode}`);
  } catch (e) {
    console.log(
      `✗ ${new URL(s.endpoint).host}: ${(e as { statusCode?: number }).statusCode ?? e}`,
    );
  }
}
