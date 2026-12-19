/**
 * Copia los avisos del backend de Gen 2 (DynamoDB) al de Gen 3 (Postgres).
 * Se usó una vez, en la mudanza a Gen 3 (19 dic 2026).
 *
 *   aws dynamodb scan --table-name Aviso-<api>-NONE --output json > aviso.json
 *   npx tsx scripts/importar-de-gen2.ts aviso.json
 *
 * Sin AMPLIFY_BACKEND_URL escribe en el backend local; con ella, en ese
 * backend, como `service_role` (firma SigV4 con tus credenciales de AWS).
 */
import { readFile } from 'node:fs/promises';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
import type { Database } from '../compartido/aviso';

type Valor = Record<string, unknown>;

/** Formato de DynamoDB ({ S: 'x' }, { N: '1' }...) a JSON simple. */
function simple(v: Valor): unknown {
  const [tipo, x] = Object.entries(v)[0];
  switch (tipo) {
    case 'S':
    case 'BOOL':
      return x;
    case 'N':
      return Number(x);
    case 'NULL':
      return null;
    case 'L':
      return (x as Valor[]).map(simple);
    case 'M':
      return Object.fromEntries(
        Object.entries(x as Record<string, Valor>).map(([k, w]) => [
          k,
          simple(w),
        ]),
      );
    default:
      throw new Error(`Tipo de DynamoDB sin convertir: ${tipo}`);
  }
}

const url = process.env.AMPLIFY_BACKEND_URL;
const local = JSON.parse(
  await readFile('amplify.local.json', 'utf8').catch(() => '{}'),
);
const bd = createClient<Database>(url ?? local.local.endpoint, {
  awsCredentialsProvider: fromNodeProviderChain(),
});

const { Items } = JSON.parse(await readFile(process.argv[2], 'utf8')) as {
  Items: Record<string, Valor>[];
};
const filas = Items.map((it) => {
  const { __typename, ...fila } = simple({ M: it }) as Record<string, unknown>;
  void __typename;
  return fila as Database['public']['Tables']['aviso']['Insert'];
});

const { error } = await bd
  .from('aviso')
  .upsert(filas, { onConflict: 'expediente' });
if (error) throw new Error(`${error.code}: ${error.message}`);
const { count } = await bd
  .from('aviso')
  .select('*', { count: 'exact', head: true });
console.log(`${filas.length} aviso(s) copiados; la tabla tiene ${count}.`);
