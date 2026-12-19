/**
 * Muestra los avisos que hay en la base, leyéndolos como los lee la app:
 * sin sesión (ver conexion.ts para elegir el backend).
 *
 *   npx tsx scripts/prueba-datos/ver-avisos.ts
 */
import type { Aviso } from '../../compartido/aviso';
import { backend } from './conexion';

const { data: filas, error } = await backend.from('aviso').select('*');
if (error) console.error(error);
const data = (filas ?? []) as Aviso[];

console.log(`${data.length} aviso(s) en la base\n`);
for (const a of [...data].sort((x, y) =>
  x.fechaPublicacion < y.fechaPublicacion ? -1 : 1,
)) {
  const vertices = (a.coordenadasUtm as unknown[] | null)?.length ?? 0;
  console.log(
    `${a.fechaPublicacion}  ${a.expediente} · ${a.municipio}${a.localidad ? `, ${a.localidad}` : ''}` +
      `\n            ${a.tipoProyecto}${a.nombreProyecto ? ` "${a.nombreProyecto}"` : ''}` +
      `\n            vence ${a.fechaLimite}${a.fechaLimiteAproximada ? ' (aproximada)' : ''} · ${a.lat?.toFixed(5) ?? '—'}, ${a.lng?.toFixed(5) ?? '—'}` +
      ` · ${vertices} vértices · ${a.estado} · confianza ${a.confianza}` +
      `\n            ${a.pdfUrl} pág ${a.pagina}\n`,
  );
}
