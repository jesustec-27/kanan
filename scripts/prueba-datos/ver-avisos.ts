/**
 * Muestra los avisos que hay en la base, leyéndolos como los lee la app:
 * sin sesión, con el modo identityPool.
 *
 *   npx tsx scripts/prueba-datos/ver-avisos.ts
 */
import { readFile } from 'node:fs/promises';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../amplify/data/resource';

Amplify.configure(JSON.parse(await readFile('amplify_outputs.json', 'utf8')));
const client = generateClient<Schema>();

const { data, errors } = await client.models.Aviso.list({
  authMode: 'identityPool',
});
if (errors) console.error(errors);

console.log(`${data.length} aviso(s) en la base\n`);
for (const a of [...data].sort((x, y) =>
  x.fechaPublicacion < y.fechaPublicacion ? -1 : 1,
)) {
  const vertices = JSON.parse(String(a.coordenadasUtm ?? '[]')).length;
  console.log(
    `${a.fechaPublicacion}  ${a.expediente} · ${a.municipio}${a.localidad ? `, ${a.localidad}` : ''}` +
      `\n            ${a.tipoProyecto}${a.nombreProyecto ? ` "${a.nombreProyecto}"` : ''}` +
      `\n            vence ${a.fechaLimite}${a.fechaLimiteAproximada ? ' (aproximada)' : ''} · ${a.lat?.toFixed(5) ?? '—'}, ${a.lng?.toFixed(5) ?? '—'}` +
      ` · ${vertices} vértices · ${a.estado} · confianza ${a.confianza}` +
      `\n            ${a.pdfUrl} pág ${a.pagina}\n`,
  );
}
