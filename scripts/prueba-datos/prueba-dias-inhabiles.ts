/**
 * Comprueba el cálculo de la fecha límite contra el calendario oficial de 2026
 * (D.O. 2025-12-05, pág. 6) y contra el artículo 55 de la Ley de Actos y
 * Procedimientos Administrativos del Estado de Yucatán.
 *
 *   npx tsx scripts/prueba-datos/prueba-dias-inhabiles.ts
 */
import {
  diasInhabiles,
  esInhabil,
  fechaLimiteHabil,
} from '../../amplify/shared/dias-inhabiles';

let fallas = 0;
const revisa = (titulo: string, obtenido: unknown, esperado: unknown) => {
  const bien = JSON.stringify(obtenido) === JSON.stringify(esperado);
  if (!bien) fallas++;
  console.log(
    `${bien ? '✓' : '✗'} ${titulo}` +
      (bien
        ? ` → ${JSON.stringify(obtenido)}`
        : `\n    salió ${JSON.stringify(obtenido)}, se esperaba ${JSON.stringify(esperado)}`),
  );
};

console.log('— Días del calendario publicado de 2026 —');
revisa(
  '17 feb 2026 (Martes de Carnaval) es inhábil',
  esInhabil(new Date('2026-02-17T12:00:00Z')),
  true,
);
revisa(
  '3 abr 2026 (Viernes Santo) es inhábil',
  esInhabil(new Date('2026-04-03T12:00:00Z')),
  true,
);
revisa(
  '18 dic 2026 (ley de trabajadores) es inhábil',
  esInhabil(new Date('2026-12-18T12:00:00Z')),
  true,
);
revisa(
  '1 jun 2026 (lunes común) es hábil',
  esInhabil(new Date('2026-06-01T12:00:00Z')),
  false,
);
revisa(
  '6 jun 2026 (sábado) es inhábil',
  esInhabil(new Date('2026-06-06T12:00:00Z')),
  true,
);

console.log('\n— Plazos de los avisos reales de 2026 —');
// Publicado lunes 1 de junio: cuenta 2, 3, 4, 5 y 8.
revisa('aviso del 1 jun 2026', fechaLimiteHabil('2026-06-01'), {
  fecha: '2026-06-08',
  aproximada: false,
});
// Publicado viernes 17 de abril: cuenta 20, 21, 22, 23 y 24.
revisa('aviso del 17 abr 2026', fechaLimiteHabil('2026-04-17'), {
  fecha: '2026-04-24',
  aproximada: false,
});
// Publicado miércoles 19 de agosto: cuenta 20, 21, 24, 25 y 26.
revisa('aviso del 19 ago 2026', fechaLimiteHabil('2026-08-19'), {
  fecha: '2026-08-26',
  aproximada: false,
});

console.log('\n— Plazos que cruzan un día inhábil —');
// Viernes 13 de febrero: el martes 17 es Carnaval, así que el plazo se recorre.
revisa(
  'aviso del 13 feb 2026 (cruza el Carnaval)',
  fechaLimiteHabil('2026-02-13'),
  { fecha: '2026-02-23', aproximada: false },
);
// Viernes 11 de diciembre: el 18 es inhábil, así que vence el 21.
revisa(
  'aviso del 11 dic 2026 (cruza el 18 de diciembre)',
  fechaLimiteHabil('2026-12-11'),
  { fecha: '2026-12-21', aproximada: false },
);
// Jueves 31 de marzo de 2026 no existe; se usa el 31 de marzo (martes) con Semana Santa el 3 de abril.
revisa(
  'aviso del 31 mar 2026 (cruza el Viernes Santo)',
  fechaLimiteHabil('2026-03-31'),
  { fecha: '2026-04-08', aproximada: false },
);

console.log('\n— Años sin calendario publicado —');
revisa(
  '2027 todavía no tiene acuerdo de la SAF',
  diasInhabiles(2027).publicado,
  false,
);
revisa(
  'un aviso de 2027 marca su fecha como aproximada',
  fechaLimiteHabil('2027-01-11').aproximada,
  true,
);
// Diciembre de 2026 con plazo que cae en enero de 2027: el año sin calendario manda.
revisa(
  'un aviso de fin de 2026 que vence en 2027 también queda aproximado',
  fechaLimiteHabil('2026-12-29').aproximada,
  true,
);
revisa(
  'martes de carnaval de 2027 (9 de febrero)',
  esInhabil(new Date('2027-02-09T12:00:00Z')),
  true,
);

console.log(
  fallas
    ? `\n${fallas} comprobación(es) mal.`
    : '\nTodas las comprobaciones pasan.',
);
process.exit(fallas ? 1 : 0);
