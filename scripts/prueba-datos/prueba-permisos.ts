/**
 * Comprueba las reglas de lectura y escritura contra el backend desplegado.
 *
 *   npx ampx sandbox --once && npx tsx scripts/prueba-datos/prueba-permisos.ts
 *
 * Lo que tiene que pasar, según docs/arquitectura.md y CLAUDE.md:
 * cualquiera lee los avisos sin iniciar sesión, nadie escribe sin ser del grupo
 * admin, y la suscripción solo la ve su dueño.
 */
import { readFile } from 'node:fs/promises';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../amplify/data/resource';

Amplify.configure(JSON.parse(await readFile('amplify_outputs.json', 'utf8')));
const client = generateClient<Schema>();

let fallas = 0;
const revisa = (titulo: string, bien: boolean, detalle = '') => {
  if (!bien) fallas++;
  console.log(
    `${bien ? '✓' : '✗'} ${titulo}${detalle && !bien ? ` → ${detalle}` : ''}`,
  );
};

// 1. Visitante sin sesión: puede leer los avisos.
const lectura = await client.models.Aviso.list({ authMode: 'identityPool' });
revisa(
  'un visitante sin sesión lee los avisos',
  !lectura.errors,
  JSON.stringify(lectura.errors),
);

// 2. Visitante sin sesión: NO puede crear avisos.
const escritura = await client.models.Aviso.create(
  {
    expediente: 'PRUEBA/0000',
    municipio: 'Mérida',
    fechaPublicacion: '2026-01-01',
    fechaLimite: '2026-01-08',
    pdfUrl: 'https://example.com/x.pdf',
    pagina: 1,
  },
  { authMode: 'identityPool' },
);
revisa(
  'un visitante sin sesión NO puede crear avisos',
  Boolean(escritura.errors?.length) && !escritura.data,
  'se creó el aviso: la regla de escritura no está cerrada',
);

// 3. Visitante sin sesión: NO puede ver suscripciones de nadie.
const suscripciones = await client.models.Suscripcion.list({
  authMode: 'identityPool',
});
revisa(
  'un visitante sin sesión NO puede listar suscripciones',
  Boolean(suscripciones.errors?.length),
  'devolvió datos sin sesión',
);

if (escritura.data) {
  await client.models.Aviso.delete(
    { expediente: 'PRUEBA/0000' },
    { authMode: 'identityPool' },
  );
}

console.log(
  fallas
    ? `\n${fallas} regla(s) mal.`
    : '\nLas 3 reglas se comportan como se esperaba.',
);
process.exit(fallas ? 1 : 0);
