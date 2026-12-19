/**
 * Días inhábiles del Gobierno del Estado de Yucatán, para contar los cinco días
 * hábiles del plazo de consulta pública.
 *
 * Base legal: artículo 55 de la Ley de Actos y Procedimientos Administrativos
 * del Estado de Yucatán (D.O. 7-dic-2009, última reforma 4-ene-2021). Son
 * inhábiles los sábados, domingos, 1 de enero, primer lunes de febrero, martes
 * de carnaval, tercer lunes de marzo, 1 de mayo, 16 de septiembre, tercer lunes
 * de noviembre, 1 de diciembre cada seis años cuando hay transmisión del Poder
 * Ejecutivo Federal, y 25 de diciembre, "así como aquellos en que se suspendan
 * labores por acuerdo del titular de la dependencia correspondiente, publicado
 * en el Diario Oficial del Gobierno del Estado".
 *
 * Ese acuerdo es lo que importa: cada diciembre, la Secretaría de Administración
 * y Finanzas publica el calendario del año siguiente para todas las oficinas del
 * gobierno estatal, y agrega días que la ley no menciona (Viernes Santo, Fieles
 * Difuntos, 5 de mayo). Por eso aquí hay dos caminos:
 *
 *  - año con calendario publicado: se usa tal cual, y la fecha límite es exacta;
 *  - año sin calendario: se usan solo los días de la ley, y la fecha límite se
 *    marca como aproximada. Se queda corta, nunca larga: decir "vence el 8"
 *    cuando vence el 9 hace que la gente se apure, y ese es el error seguro.
 *
 * Cómo contar, artículo 58: los términos se cuentan por días hábiles y empiezan
 * a correr el día hábil siguiente. Artículo 57: si el último día cae inhábil, el
 * plazo se recorre al siguiente hábil.
 */

/**
 * Calendarios publicados en el Diario Oficial. Al agregar un año, deja escrita
 * la edición y la página de donde salió: es lo que permite verificarlo.
 */
const CALENDARIO_PUBLICADO: Record<number, { fuente: string; dias: string[] }> =
  {
    2026: {
      // Oficio SAF/1301/2025 de la Secretaría de Administración y Finanzas,
      // "Calendario de días inhábiles 2026", publicado en el Diario Oficial del
      // 5 de diciembre de 2025, página 6.
      fuente: 'D.O. 2025-12-05, pág. 6 (oficio SAF/1301/2025)',
      dias: [
        '2026-01-01', // Año Nuevo
        '2026-02-02', // Promulgación de la Constitución
        '2026-02-17', // Martes de Carnaval
        '2026-03-16', // Natalicio de Benito Juárez
        '2026-04-03', // Viernes Santo
        '2026-05-01', // Día del Trabajo
        '2026-05-05', // Batalla de Puebla
        '2026-09-16', // Independencia
        '2026-11-02', // Fieles Difuntos
        '2026-11-16', // Revolución Mexicana
        '2026-12-18', // Promulgación de la Ley de los Trabajadores al Servicio del Estado
        '2026-12-25', // Navidad
      ],
    },
    // Pendiente 2027: la SAF no lo había publicado al 16 de diciembre de 2026.
    // Mientras tanto, los avisos de 2027 llevan la fecha límite marcada como
    // aproximada. En cuanto salga, se agrega aquí con su edición y página.
  };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const fecha = (texto: string) => new Date(`${texto}T12:00:00Z`);

/** Domingo de Pascua (algoritmo de Meeus/Butcher), para carnaval y Viernes Santo. */
function pascua(anio: number) {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(anio, mes - 1, dia, 12));
}

const sumaDias = (d: Date, n: number) => {
  const r = new Date(d);
  r.setUTCDate(r.getUTCDate() + n);
  return r;
};

/** Enésimo lunes del mes (1 = primero). */
function lunesDelMes(anio: number, mes: number, cual: number) {
  const d = new Date(Date.UTC(anio, mes - 1, 1, 12));
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCDate(d.getUTCDate() + 7 * (cual - 1));
  return d;
}

/** Solo los días que marca el artículo 55, para los años sin acuerdo publicado. */
function diasDeLey(anio: number) {
  const dias = [
    `${anio}-01-01`,
    iso(lunesDelMes(anio, 2, 1)), // primer lunes de febrero
    iso(sumaDias(pascua(anio), -47)), // martes de carnaval
    iso(lunesDelMes(anio, 3, 3)), // tercer lunes de marzo
    `${anio}-05-01`,
    `${anio}-09-16`,
    iso(lunesDelMes(anio, 11, 3)), // tercer lunes de noviembre
    `${anio}-12-25`,
  ];
  // Transmisión del Poder Ejecutivo Federal: 2024, 2030, 2036…
  if ((anio - 2024) % 6 === 0) dias.push(`${anio}-12-01`);
  return dias;
}

export function diasInhabiles(anio: number) {
  const publicado = CALENDARIO_PUBLICADO[anio];
  return {
    dias: new Set(publicado ? publicado.dias : diasDeLey(anio)),
    publicado: Boolean(publicado),
    fuente:
      publicado?.fuente ??
      'artículo 55 de la Ley de Actos y Procedimientos Administrativos',
  };
}

export function esInhabil(d: Date) {
  const diaSemana = d.getUTCDay();
  if (diaSemana === 0 || diaSemana === 6) return true;
  return diasInhabiles(d.getUTCFullYear()).dias.has(iso(d));
}

/**
 * Fecha límite del plazo: `dias` días hábiles contados a partir del día hábil
 * siguiente a la publicación.
 *
 * `aproximada` es true cuando algún día del plazo cae en un año sin calendario
 * publicado: la fecha puede recorrerse hacia adelante, nunca hacia atrás.
 */
export function fechaLimiteHabil(publicacion: string, dias = 5) {
  const d = fecha(publicacion);
  const anios = new Set([d.getUTCFullYear()]);
  let habiles = 0;
  while (habiles < dias) {
    d.setUTCDate(d.getUTCDate() + 1);
    anios.add(d.getUTCFullYear());
    if (!esInhabil(d)) habiles++;
  }
  const aproximada = [...anios].some((a) => !diasInhabiles(a).publicado);
  return { fecha: iso(d), aproximada };
}
