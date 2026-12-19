/**
 * Alertas de desmonte y texto de la denuncia.
 *
 *   npx tsx scripts/prueba-datos/prueba-desmonte.ts
 *   GFW_API_KEY=… npx tsx scripts/prueba-datos/prueba-desmonte.ts   # además, consulta real
 */
import assert from 'node:assert/strict';
import { alertasEn, resumeAlertas } from '../../amplify/shared/desmonte';
import { ligaCorreo, textoDenuncia } from '../../src/denuncia';

// Antes y después de la publicación se cuentan por separado.
const al = resumeAlertas(
  [
    { latitude: 21, longitude: -89.6, fecha: '2026-03-02', ha: 0.3 },
    { latitude: 21, longitude: -89.6, fecha: '2026-03-20', ha: 0.3 },
    // Un solo cuadro después: no cuenta (menos de MIN_HA).
    { latitude: 21, longitude: -89.6, fecha: '2026-06-10', ha: 0.07 },
  ],
  '2026-06-01',
  '2025-06-01',
  '2026-12-18',
);
assert.deepEqual(al.antes, {
  hectareas: 0.6,
  primera: '2026-03-02',
  ultima: '2026-03-20',
});
assert.equal(al.despues, null);
assert.equal(al.puntos.length, 2);
assert.equal(
  resumeAlertas([], '2026-06-01', '2025-06-01', '2026-12-18').antes,
  null,
);

// La denuncia lleva lo que pide el art. 190 y los datos del aviso.
const texto = textoDenuncia({
  expediente: '30/2026',
  nombre: 'Fraccionamiento Tágora',
  municipio: 'Mérida',
  localidad: 'Temozón Norte',
  promovente: 'Inmobiliaria X',
  fechaPublicacion: '2026-06-01',
  fuente: 'diario_oficial',
  lat: 21.0812345,
  lng: -89.6123456,
  ubicacionAproximada: false,
  pdfUrl:
    'https://www.yucatan.gob.mx/docs/diario_oficial/diarios/2026/2026-06-01_1.pdf',
  pagina: 6,
  liga: 'https://ejemplo/?aviso=30%2F2026',
  alertas: al,
  reserva: true,
});
for (const parte of [
  'artículos 189 y 190',
  '[tu nombre completo]',
  '[tu domicilio]',
  'reserva',
  'expediente 30/2026',
  'Temozón Norte, Mérida',
  '21.08123, -89.61235',
  'antes de que se publicara',
  '0.6 ha',
  'página 6',
])
  assert.ok(texto.includes(parte), `falta «${parte}»`);
const liga = ligaCorreo(texto);
assert.ok(liga.startsWith('mailto:denuncias@profepa.gob.mx?subject=Denuncia'));
assert.ok(!decodeURIComponent(liga.split('&body=')[1]).startsWith('Asunto'));
console.log('Alertas y denuncia: bien');

// Consulta real: un cuadro de 1 km al sur de Mérida, últimos 12 meses.
const llave = process.env.GFW_API_KEY;
if (llave) {
  const real = await alertasEn(
    [
      [-89.62, 20.9],
      [-89.61, 20.9],
      [-89.61, 20.91],
      [-89.62, 20.91],
    ],
    '2026-06-01',
    '2026-12-18',
    llave,
  );
  console.log(
    `GFW: antes ${JSON.stringify(real.antes)}, después ${JSON.stringify(real.despues)}, ${real.puntos.length} cuadros`,
  );
}
