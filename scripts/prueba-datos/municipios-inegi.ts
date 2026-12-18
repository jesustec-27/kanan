/**
 * Catálogo de las 106 cabeceras municipales de Yucatán (INEGI, Catálogo Único
 * de Claves Geoestadísticas) → amplify/shared/municipios.json:
 * { "Nombre": [lng, lat] }. Sirve para ubicar proyectos que solo dicen su
 * municipio, como los de la Gaceta Ecológica de Semarnat.
 *
 *   npx tsx scripts/prueba-datos/municipios-inegi.ts
 */
import { writeFile } from 'node:fs/promises';

const API = 'https://gaia.inegi.org.mx/wscatgeo/v2';
type Loc = { cve_loc: string; latitud: string; longitud: string };

const { datos } = (await (await fetch(`${API}/mgem/31`)).json()) as {
  datos: { cve_mun: string; nomgeo: string; cve_cab: string }[];
};
const salida: Record<string, [number, number]> = {};
for (const m of datos) {
  let cab: Loc | undefined;
  for (const ambito of ['U', 'R']) {
    const r = await fetch(`${API}/localidades/31/${m.cve_mun}/${ambito}`);
    const j = (await r.json()) as { datos?: Loc[] };
    cab = j.datos?.find((l) => l.cve_loc === m.cve_cab);
    if (cab) break;
  }
  if (!cab) throw new Error(`Sin cabecera para ${m.nomgeo}`);
  salida[m.nomgeo] = [Number(cab.longitud), Number(cab.latitud)];
}
await writeFile('amplify/shared/municipios.json', JSON.stringify(salida));
console.log(`${Object.keys(salida).length} cabeceras guardadas`);
