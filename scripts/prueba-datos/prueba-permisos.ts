/**
 * Comprueba las reglas de lectura y escritura (migrations/) como visitante sin
 * sesión, el mismo rol que la app.
 *
 *   npx tsx scripts/prueba-datos/prueba-permisos.ts
 *
 * Sin variables usa el backend local; con AMPLIFY_BACKEND_URL y
 * AMPLIFY_BACKEND_PUBLISHABLE_KEY, uno desplegado (ver conexion.ts).
 *
 * Lo que tiene que pasar, según CLAUDE.md: cualquiera lee los avisos sin
 * iniciar sesión, nadie los cambia sin ser administrador, y la lista de
 * administradores no se ve sin sesión.
 */
import { backend } from './conexion';

let fallas = 0;
const revisa = (titulo: string, bien: boolean, detalle = '') => {
  if (!bien) fallas++;
  console.log(
    `${bien ? '✓' : '✗'} ${titulo}${detalle && !bien ? ` → ${detalle}` : ''}`,
  );
};

const PRUEBA = 'PRUEBA/0000';

// 1. Visitante sin sesión: puede leer los avisos.
const lectura = await backend.from('aviso').select('expediente').limit(1);
revisa(
  'un visitante sin sesión lee los avisos',
  !lectura.error,
  JSON.stringify(lectura.error),
);

// 2. Visitante sin sesión: NO puede crear avisos.
const alta = await backend
  .from('aviso')
  .insert({
    expediente: PRUEBA,
    municipio: 'Mérida',
    fechaPublicacion: '2026-01-01',
    fechaLimite: '2026-01-08',
    pdfUrl: 'https://example.com/x.pdf',
    pagina: 1,
  })
  .select();
revisa(
  'un visitante sin sesión NO puede crear avisos',
  Boolean(alta.error) && !alta.data?.length,
  'se creó el aviso: la regla de escritura no está cerrada',
);

// 3. Visitante sin sesión: NO puede cambiar avisos (la regla filtra: 0 filas).
const cambio = await backend
  .from('aviso')
  .update({ estado: 'publicado' })
  .neq('expediente', '')
  .select('expediente');
revisa(
  'un visitante sin sesión NO puede cambiar avisos',
  Boolean(cambio.error) || !cambio.data?.length,
  `cambió ${cambio.data?.length} aviso(s)`,
);

// 4. Visitante sin sesión: NO ve quién es administrador.
const admins = await backend.from('administrador').select('user_id');
revisa(
  'un visitante sin sesión NO ve la lista de administradores',
  Boolean(admins.error) || !admins.data?.length,
  'devolvió datos sin sesión',
);

console.log(
  fallas
    ? `\n${fallas} regla(s) mal.`
    : '\nLas 4 reglas se comportan como se esperaba.',
);
process.exit(fallas ? 1 : 0);
