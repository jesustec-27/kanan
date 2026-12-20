/**
 * Notificaciones del navegador (Web Push), compartido entre la app y la
 * ingesta. La llave pública VAPID es pública por diseño: el navegador la usa
 * para saber que los mensajes vienen de Kanan Lu'um. La privada está cifrada
 * en Parameter Store (/kanan/VAPID_PRIVADA) y solo la lee la ingesta.
 */
export const VAPID_PUBLICA =
  'BBUoh_hJLK9uzvq3Qyw4K9RtF7OUp0ysn2l1KNAU9Q1y4ymUOvJpqQtW46C06NlbIzeCBuT27T0ny8SFoBcazag';

/** Sitio que firma los envíos (VAPID pide un correo o una URL). */
export const SITIO = 'https://kanan-luum.amplify.app';

/**
 * El mismo municipio puede venir escrito distinto en el aviso y en el
 * catálogo de INEGI ("Merida" / "Mérida"): se comparan sin acentos ni
 * mayúsculas.
 */
export const claveMunicipio = (m: string) =>
  m
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

const fechaCorta = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'long',
  });

/** Lo que recibe el service worker (public/sw.js). */
export type Mensaje = { titulo: string; cuerpo: string; url: string };

export function mensajeDe(a: {
  expediente: string;
  municipio: string;
  tipoProyecto?: string | null;
  nombreProyecto?: string | null;
  fechaLimite: string;
  fuente?: string | null;
}): Mensaje {
  const tipo = a.tipoProyecto
    ? a.tipoProyecto.charAt(0).toUpperCase() + a.tipoProyecto.slice(1)
    : 'Proyecto';
  const nombre = a.nombreProyecto ? `${tipo} «${a.nombreProyecto}»` : tipo;
  const accion =
    a.fuente === 'gaceta_semarnat' ? 'pedir la consulta' : 'opinar';
  return {
    titulo: `Nuevo proyecto en consulta en ${a.municipio}`,
    cuerpo: `${nombre}. Tienes hasta el ${fechaCorta(a.fechaLimite)} para ${accion}.`,
    url: `${SITIO}/?aviso=${encodeURIComponent(a.expediente)}`,
  };
}
