/**
 * Sign-in for the whole site: one shared username and password.
 *
 * The check runs on the server (Vercel middleware in production, the dev server
 * locally), never in the browser, so the password is not in the site's code and no page
 * or file is sent before someone signs in.
 *
 * The username and password come from environment variables, never from the code:
 *   SITE_USERNAME, SITE_PASSWORD
 * Locally they are in .env.local (not committed). On Vercel: Project → Settings →
 * Environment Variables. Changing the password signs everyone out.
 *
 * This file uses only web-standard APIs so the same code runs on Vercel and in Node.
 */

export interface AuthConfig {
  username: string;
  password: string;
  /** Send the cookie over HTTPS only (true on the published site). */
  secure: boolean;
}

export interface GateRequest {
  method: string;
  url: URL;
  cookie: string | null;
  accept: string | null;
  form: () => Promise<URLSearchParams>;
}

export interface GateResponse {
  status: number;
  headers: [string, string][];
  body: string;
}

const COOKIE = 'cbme_session';
const THIRTY_DAYS = 60 * 60 * 24 * 30;

export function configFromEnv(env: Record<string, string | undefined>, secure: boolean): AuthConfig | null {
  const username = env.SITE_USERNAME?.trim();
  const password = env.SITE_PASSWORD;
  return username && password ? { username, password, secure } : null;
}

/** A value only someone who knows the password can produce. Stored in the cookie. */
async function sessionToken(cfg: AuthConfig): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(cfg.password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`cb-me-platform:${cfg.username}`));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function readCookie(header: string | null, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

function cookie(cfg: AuthConfig, value: string, maxAge: number): string {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${cfg.secure ? '; Secure' : ''}`;
}

/** Only redirect back to pages on this site. */
function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login') ? next : '/';
}

const html = (status: number, body: string, headers: [string, string][] = []): GateResponse => ({
  status,
  headers: [['Content-Type', 'text/html; charset=utf-8'], ['Cache-Control', 'no-store'], ...headers],
  body,
});

const redirect = (to: string, headers: [string, string][] = [], status = 303): GateResponse => ({
  status,
  headers: [['Location', to], ['Cache-Control', 'no-store'], ...headers],
  body: '',
});

/**
 * Decides what to do with a request. Returns null when the person is signed in and the
 * request can go ahead, otherwise the response to send (the sign-in page, a redirect...).
 */
export async function gate(req: GateRequest, cfg: AuthConfig | null): Promise<GateResponse | null> {
  if (!cfg) {
    return html(503, page({ message: 'Sign-in is not set up yet. Set SITE_USERNAME and SITE_PASSWORD.' }));
  }
  const path = req.url.pathname;
  const signedIn = sameText(readCookie(req.cookie, COOKIE) ?? '', await sessionToken(cfg));

  if (path === '/logout') return redirect('/login', [['Set-Cookie', cookie(cfg, '', 0)]]);

  if (path === '/login') {
    const next = safeNext(req.url.searchParams.get('next'));
    if (req.method === 'POST') {
      const form = await req.form();
      const formNext = safeNext(form.get('next'));
      const ok = sameText((form.get('username') ?? '').trim().toLowerCase(), cfg.username.toLowerCase()) && sameText(form.get('password') ?? '', cfg.password);
      if (ok) return redirect(formNext, [['Set-Cookie', cookie(cfg, await sessionToken(cfg), THIRTY_DAYS)]]);
      // Slow down guessing a little.
      await new Promise((r) => setTimeout(r, 800));
      return html(401, page({ error: 'That username or password is not right. Try again.', next: formNext, username: form.get('username') ?? '' }));
    }
    return signedIn ? redirect(next, [], 302) : html(200, page({ next }));
  }

  if (signedIn) return null;

  const wantsPage = req.method === 'GET' && (req.accept ?? '').includes('text/html');
  if (wantsPage) return redirect(`/login?next=${encodeURIComponent(path + req.url.search)}`, [], 302);
  return { status: 401, headers: [['Content-Type', 'text/plain'], ['Cache-Control', 'no-store']], body: 'Please sign in.' };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The sign-in page. Self-contained (no scripts or files), since nothing else is sent before sign-in. */
function page({ error, message, next = '/', username = '' }: { error?: string; message?: string; next?: string; username?: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Sign in · CB M&amp;E Platform</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='4' fill='%230468B1'/%3E%3Ctext x='16' y='21' font-family='Arial' font-weight='700' font-size='12' fill='%23fff' text-anchor='middle'%3EM%26amp;E%3C/text%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lora:wght@700&display=swap">
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;flex-direction:column;background:#f4f6f8;color:#1f2328;font:16px/1.45 'Proxima Nova',Arial,Helvetica,sans-serif}
  .top{background:#0468b1;color:#fff;padding:56px 16px 120px;text-align:center}
  .top h1{font-family:Lora,Georgia,serif;font-size:32px;margin:8px 0 4px}
  .top p{margin:0;color:#cfe3f3}
  .eyebrow{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#cfe3f3}
  main{flex:1;padding:0 16px}
  .card{max-width:400px;margin:-80px auto 0;background:#fff;border:1px solid #d9dee4;border-radius:4px;box-shadow:0 6px 20px rgba(4,104,177,.14);padding:32px}
  .card h2{font-family:Lora,Georgia,serif;font-size:22px;color:#0468b1;margin:0 0 20px}
  label{display:block;font-size:13px;font-weight:700;color:#55606e;margin-bottom:16px}
  input{display:block;width:100%;margin-top:4px;font:inherit;font-size:16px;min-height:44px;border:1px solid #8c96a3;border-radius:2px;padding:0 12px;color:#1f2328}
  input:focus-visible,button:focus-visible{outline:3px solid #fd6925;outline-offset:2px}
  button{width:100%;min-height:44px;border:0;border-radius:2px;background:#0468b1;color:#fff;font:inherit;font-weight:700;cursor:pointer;margin-top:4px}
  button:hover{background:#035086}
  .error{background:#fde8e7;color:#b3261e;border-radius:2px;padding:10px 12px;margin-bottom:16px;font-size:14px}
  .help{font-size:13px;color:#55606e;margin:20px 0 0}
  footer{text-align:center;font-size:13px;color:#55606e;padding:32px 16px}
</style>
</head>
<body>
<div class="top">
  <div class="eyebrow">United Nations Development Programme · Crisis Bureau</div>
  <h1>CB M&amp;E Platform</h1>
  <p>Results, resources and risk across the crisis portfolio</p>
</div>
<main>
  <div class="card">
    <h2>Sign in</h2>
    ${message ? `<div class="error" role="alert">${esc(message)}</div>` : `
    ${error ? `<div class="error" role="alert">${esc(error)}</div>` : ''}
    <form method="post" action="/login">
      <input type="hidden" name="next" value="${esc(next)}">
      <label>Username<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required value="${esc(username)}" ${username ? '' : 'autofocus'}></label>
      <label>Password<input name="password" type="password" autocomplete="current-password" required ${username ? 'autofocus' : ''}></label>
      <button type="submit">Sign in</button>
    </form>
    <p class="help">For UNDP staff. Ask the platform team if you need the sign-in details.</p>`}
  </div>
</main>
<footer>United Nations Development Programme · Crisis Bureau</footer>
</body>
</html>`;
}
