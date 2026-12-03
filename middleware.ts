/**
 * Vercel runs this before every request to the published site: nothing is sent until
 * someone signs in. The logic is in server/auth.ts, shared with the local dev server.
 * Needs SITE_USERNAME and SITE_PASSWORD in Vercel → Project → Settings → Environment Variables.
 */
import { next } from '@vercel/functions';
import { configFromEnv, gate } from './server/auth.js'; // .js is required: Vercel runs this as plain Node ESM

export default async function middleware(request: Request): Promise<Response> {
  const result = await gate(
    {
      method: request.method,
      url: new URL(request.url),
      cookie: request.headers.get('cookie'),
      accept: request.headers.get('accept'),
      form: async () => new URLSearchParams(await request.text()),
    },
    configFromEnv(process.env, true),
  );
  if (!result) return next();
  return new Response(result.body || null, { status: result.status, headers: result.headers });
}
