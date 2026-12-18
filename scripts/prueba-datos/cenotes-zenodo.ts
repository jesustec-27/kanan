/**
 * Baja el Cenote Atlas de Zenodo y escribe amplify/shared/cenotes.json con lo
 * único que Kanan Lu'um usa: [lng, lat, nombre]. Volver a correrlo solo si sale
 * una versión nueva del atlas.
 *
 *   npx tsx scripts/prueba-datos/cenotes-zenodo.ts
 */
import { writeFile } from 'node:fs/promises';

const URL_ATLAS =
  'https://zenodo.org/records/19715058/files/cenotes_unified.json?download=1';

// Zenodo rechaza (403) a clientes sin User-Agent.
const r = await fetch(URL_ATLAS, { headers: { 'User-Agent': 'curl/8' } });
if (!r.ok) throw new Error(`Zenodo respondió ${r.status}`);
const atlas = (await r.json()) as {
  name?: string;
  lat?: number;
  lon?: number;
  state?: string;
}[];

const cenotes = atlas
  .filter(
    (c) =>
      c.state === 'Yucatan' && Number.isFinite(c.lat) && Number.isFinite(c.lon),
  )
  .map((c) => [
    Math.round(c.lon! * 1e5) / 1e5,
    Math.round(c.lat! * 1e5) / 1e5,
    c.name?.trim() || 'Cenote sin nombre',
  ]);

await writeFile('amplify/shared/cenotes.json', JSON.stringify(cenotes));
console.log(`${cenotes.length} cenotes guardados de ${atlas.length}`);
