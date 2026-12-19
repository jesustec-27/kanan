/**
 * Cliente del backend de Gen 3 para los scripts, como visitante sin sesión
 * (rol `anon`, el mismo que la app).
 *
 * Con AMPLIFY_BACKEND_URL y AMPLIFY_BACKEND_PUBLISHABLE_KEY en el entorno usa
 * ese backend (los de un despliegue: `aws amplifygen3 deployment get`); sin
 * ellos, el backend local de `aws amplifygen3 local run`.
 */
import { readFile } from 'node:fs/promises';
import {
  createClient,
  createClientFromEnv,
} from '@aws-amplifygen3/backend-client-js';

async function conecta() {
  if (process.env.AMPLIFY_BACKEND_URL) return createClientFromEnv();
  const local = JSON.parse(await readFile('amplify.local.json', 'utf8'));
  return createClient(local.local.endpoint, 'hpk_v1.local');
}

export const backend = await conecta();
