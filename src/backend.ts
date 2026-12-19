import { createClient } from '@aws-amplifygen3/backend-client-js';
import type { Aviso, Database } from '../compartido/aviso';

export type { Aviso };

/**
 * Cliente del backend de Amplify Gen 3. La URL y la llave publicable las
 * pone Amplify al construir (vite.config.ts); la llave solo da el rol `anon`,
 * y las reglas de la tabla (migrations/) dicen que puede leer.
 */
export const backend = createClient<Database>(
  import.meta.env.AMPLIFY_BACKEND_URL,
  import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
);
