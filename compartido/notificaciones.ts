/**
 * Notificaciones del navegador (Web Push), compartido entre la app y la
 * ingesta. La llave pública VAPID es pública por diseño: el navegador la usa
 * para saber que los mensajes vienen de Kanan Lu'um. La privada está cifrada
 * en Parameter Store (/kanan/VAPID_PRIVADA) y solo la lee la ingesta.
 */
import { tipoEnIngles } from './impacto';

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
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', {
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
  const en = tipoEnIngles(a.tipoProyecto);
  const tipo = en.charAt(0).toUpperCase() + en.slice(1);
  const nombre = a.nombreProyecto ? `${tipo} “${a.nombreProyecto}”` : tipo;
  const accion =
    a.fuente === 'gaceta_semarnat' ? 'request a consultation' : 'comment';
  return {
    titulo: `New project under consultation in ${a.municipio}`,
    cuerpo: `${nombre}. You have until ${fechaCorta(a.fechaLimite)} to ${accion}.`,
    url: `${SITIO}/?aviso=${encodeURIComponent(a.expediente)}`,
  };
}
