import type { Database } from './basedatos';

export type { Database };

/**
 * Un aviso tal como está en la tabla `aviso` (migrations/). basedatos.ts lo
 * genera `aws amplifygen3 local gen-types --output-file compartido/basedatos.ts`
 * después de cada migración.
 */
export type Aviso = Database['public']['Tables']['aviso']['Row'];
