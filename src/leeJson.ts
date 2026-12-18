/** Los campos a.json() llegan como texto o ya como objeto, según el cliente. */
export function leeJson<T>(crudo: unknown): T | null {
  try {
    return typeof crudo === 'string'
      ? JSON.parse(crudo)
      : ((crudo as T) ?? null);
  } catch {
    return null;
  }
}
