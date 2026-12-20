/**
 * Avisos por notificación del navegador, sin cuenta. Qué municipios sigue la
 * persona se guarda en este teléfono (localStorage); en la base solo queda la
 * dirección de notificaciones del navegador por municipio, que nadie puede
 * leer desde la app (migrations/…_suscripciones_a_notificaciones.sql).
 *
 * Dejar de seguir un municipio: se anula la suscripción del navegador (la
 * ingesta borra sus filas cuando el servicio responde 410) y, si quedan otros
 * municipios, se pide una nueva y se dan de alta solo esos.
 */
import { backend } from './backend';
import { VAPID_PUBLICA } from '../compartido/notificaciones';

export type Soporte = 'si' | 'instalar-ios' | 'no';

export function soporte(): Soporte {
  if (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
    return 'si';
  // En iPhone y iPad solo hay notificaciones si Kanan se abre desde la
  // pantalla de inicio (iOS 16.4 o más reciente).
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return ios ? 'instalar-ios' : 'no';
}

const CLAVE = 'kanan-avisarme';
const oyentes = new Set<() => void>();

function lee(): string[] {
  try {
    const l: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '[]');
    return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

let seguidosAhora = lee();

function guarda(lista: string[]) {
  seguidosAhora = lista;
  localStorage.setItem(CLAVE, JSON.stringify(lista));
  oyentes.forEach((f) => f());
}

/** Para useSyncExternalStore: los municipios que sigue este teléfono. */
export const seguidos = {
  suscribe(f: () => void) {
    oyentes.add(f);
    return () => {
      oyentes.delete(f);
    };
  },
  lee: () => seguidosAhora,
};

/** La llave pública en bytes, como la pide pushManager.subscribe. */
function llave() {
  const b64 = VAPID_PUBLICA.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

const registro = () => navigator.serviceWorker.register('/sw.js');

async function alta(sub: PushSubscription, municipios: string[]) {
  const { endpoint, keys } = sub.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth)
    throw new Error('El navegador no dio una suscripción completa');
  // Un insert por municipio: el público no puede hacer «insert o ignora»
  // (ON CONFLICT pide leer la tabla). 409 = esa fila ya estaba.
  for (const municipio of municipios) {
    const { error, status } = await backend
      .from('suscripcion_push')
      .insert({ endpoint, p256dh: keys.p256dh, auth: keys.auth, municipio });
    if (error && status !== 409) throw new Error(error.message);
  }
}

export class Bloqueado extends Error {}

export async function seguir(municipio: string) {
  const permiso = await Notification.requestPermission();
  if (permiso === 'denied') throw new Bloqueado();
  if (permiso !== 'granted') return;
  const reg = await registro();
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: llave(),
    }));
  await alta(sub, [municipio]);
  guarda([...new Set([...seguidosAhora, municipio])]);
}

export async function dejar(municipio: string) {
  const resto = seguidosAhora.filter((m) => m !== municipio);
  const reg = await registro();
  await (await reg.pushManager.getSubscription())?.unsubscribe();
  if (resto.length) {
    const nueva = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: llave(),
    });
    await alta(nueva, resto);
  }
  guarda(resto);
}

/**
 * Si la persona quitó el permiso desde el navegador, este teléfono ya no
 * recibe nada: se olvida la lista para no decirle que sí.
 */
function revisaPermiso() {
  if (
    seguidosAhora.length &&
    soporte() === 'si' &&
    Notification.permission !== 'granted'
  )
    guarda([]);
}
revisaPermiso();
