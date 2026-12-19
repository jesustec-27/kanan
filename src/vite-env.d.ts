interface ImportMetaEnv {
  readonly AMPLIFY_BACKEND_URL: string;
  readonly AMPLIFY_BACKEND_PUBLISHABLE_KEY: string;
  /** Llave de Amazon Location para los mosaicos (infra/ingesta.yaml). */
  readonly VITE_MAPA_LLAVE?: string;
}
