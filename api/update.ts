/**
 * Vercel function behind the "Update data" page and the published data:
 *   /api/data, /api/photo/<file>, /api/update/<route>   (see vercel.json)
 * The logic is in server/online.ts. This file connects it to:
 *   - Vercel Blob, a private store. Connecting the store to the project sets BLOB_STORE_ID,
 *     and the function signs in with Vercel's automatic OIDC token (older stores use
 *     BLOB_READ_WRITE_TOKEN instead; @vercel/blob handles both), and
 *   - the Python pipeline function (api/process.py).
 * Sign-in is checked before any of this runs (middleware.ts).
 */
import { copy, del, get, list, put } from '@vercel/blob';
import { createHandler, type Store } from '../server/online.js';

const store: Store = {
  async get(path) {
    const r = await get(path, { access: 'private', useCache: false }).catch(() => null);
    if (!r || r.statusCode !== 200) return null;
    return new Uint8Array(await new Response(r.stream).arrayBuffer());
  },
  async put(path, data, contentType) {
    await put(path, typeof data === 'string' ? data : Buffer.from(data), {
      access: 'private',
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
    });
  },
  async copy(from, to) {
    await copy(from, to, { access: 'private', addRandomSuffix: false, allowOverwrite: true });
  },
  async list(prefix) {
    const out: { path: string; uploadedAt: Date }[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor });
      out.push(...page.blobs.map((b) => ({ path: b.pathname, uploadedAt: new Date(b.uploadedAt) })));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return out;
  },
  async del(paths) {
    if (paths.length) await del(paths);
  },
};

const handle = createHandler(store, async (payload, request) => {
  // The Python function is on the same site; the sign-in cookie is passed on.
  const res = await fetch(new URL('/api/process', request.url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', cookie: request.headers.get('cookie') ?? '' },
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => ({ error: `Reading the spreadsheets failed (${res.status}).` }))) as { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Reading the spreadsheets failed (${res.status}).`);
  return body as never;
});

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
