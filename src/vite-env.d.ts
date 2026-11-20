/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DATA_SOURCE?: 'mock' | 'api';
  readonly VITE_API_BASE_URL?: string;
}

/** True when the site has a sign-in (always on the published site). Set in vite.config.ts. */
declare const __SIGN_IN__: boolean;
