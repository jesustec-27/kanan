/**
 * Catálogo de las 106 cabeceras municipales de Yucatán (INEGI, Catálogo Único
 * de Claves Geoestadísticas) → amplify/shared/municipios.json:
 * { "Nombre": [lng, lat] }. Sirve para ubicar proyectos que solo dicen su
 * municipio, como los de la Gaceta Ecológica de Semarnat.
 *
 * También escribe amplify/shared/localidades.json, con todas las localidades
 * de cada municipio: { "Municipio": { "Localidad": [lng, lat] } }, para
 * acercar el punto cuando la gaceta dice la localidad («Chablekal»).
 *
 *   npx tsx scripts/prueba-datos/municipios-inegi.ts
 */
import { writeFile } from 'node:fs/promises';

const API = 'https://gaia.inegi.org.mx/wscatgeo/v2';
type Loc = {
  cve_loc: string;
  nomgeo: string;
  latitud: string;
  longitud: string;
};
const redondea = (n: string) => Math.round(Number(n) * 1e5) / 1e5;

const { datos } = (await (await fetch(`${API}/mgem/31`)).json()) as {
  datos: { cve_mun: string; nomgeo: string; cve_cab: string }[];
};
const salida: Record<string, [number, number]> = {};
const localidades: Record<string, Record<string, [number, number]>> = {};
let n = 0;
for (const m of datos) {
  const todas: Loc[] = [];
  for (const ambito of ['U', 'R']) {
    const r = await fetch(`${API}/localidades/31/${m.cve_mun}/${ambito}`);
    todas.push(...(((await r.json()) as { datos?: Loc[] }).datos ?? []));
  }
  const cab = todas.find((l) => l.cve_loc === m.cve_cab);
  if (!cab) throw new Error(`Sin cabecera para ${m.nomgeo}`);
  salida[m.nomgeo] = [redondea(cab.longitud), redondea(cab.latitud)];
  localidades[m.nomgeo] = Object.fromEntries(
    todas.map((l) => [l.nomgeo, [redondea(l.longitud), redondea(l.latitud)]]),
  );
  n += todas.length;
}
await writeFile('amplify/shared/municipios.json', JSON.stringify(salida));
await writeFile('amplify/shared/localidades.json', JSON.stringify(localidades));
console.log(`${Object.keys(salida).length} cabeceras y ${n} localidades guardadas`);
