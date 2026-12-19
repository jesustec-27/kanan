import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Amplify Gen 3 pone estas dos variables al construir y en `local run`.
  // Las dos son públicas: la llave publicable solo da el rol `anon`.
  define: {
    'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(
      process.env.AMPLIFY_BACKEND_URL ?? '',
    ),
    'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '',
    ),
  },
});
