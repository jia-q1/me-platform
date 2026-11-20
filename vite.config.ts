import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { localData, loginGate } from './server/local';

/**
 * - loginGate: the sign-in page on the local dev server (the published site has the same
 *   one, in middleware.ts). Username and password come from .env.local.
 * - localData: `npm run dev:data` only. Serves the real tracker data from data/out and runs
 *   the "Update data" page. It is not part of `npm run build`, so real data never ends up
 *   in the published site.
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['SITE_', 'TRACKERS_', 'PYTHON']);
  return {
    plugins: [react(), loginGate(env), ...(mode === 'localdata' ? [localData(env)] : [])],
    // Shows the "Sign out" link. The published site always has sign-in (middleware.ts).
    define: { __SIGN_IN__: JSON.stringify(env.SITE_LOGIN !== 'off') },
  };
});
