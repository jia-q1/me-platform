/**
 * The local dev server's extra jobs (`npm run dev` / `npm run dev:data`). None of this is
 * part of the published site.
 *
 *  - loginGate:  the sign-in page, same rules as the published site (server/auth.ts).
 *  - localData:  only with `npm run dev:data`. Serves the real tracker data and runs the
 *                "Update data" page:
 *      1. automatic updates: when a tracker spreadsheet changes, re-reads the data
 *         (in data/raw, or in TRACKERS_FOLDER, e.g. a SharePoint folder synced by OneDrive)
 *      2. uploads: checks uploaded spreadsheets, shows the problems and changes, publishes
 *      5. forms: risks, map sites, contacts and photos, saved in data/manual/
 *
 * Everything is stored under data/, which git ignores.
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Plugin } from 'vite';
import { configFromEnv, gate } from './auth';

type Env = Record<string, string>;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, 'The files are too large.'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

async function writeJsonSafely(file: string, data: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID().slice(0, 8)}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 1), 'utf8');
  await rename(tmp, file);
}

const isTrackerName = (name: string) => /\.xlsx$/i.test(name) && !name.startsWith('~$');

/** The same simple patterns as pipeline/config/projects.toml: * = anything. */
function globMatches(pattern: string, name: string): boolean {
  const re = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${re}$`, 'i').test(name);
}

const inside = (file: string, dir: string) => {
  const rel = path.relative(dir, file);
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
};

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const lastLines = (text: string, n = 6) => text.trim().split(/\r?\n/).slice(-n).join('\n');

// Short, cleaned-up text from a form.
const text = (v: unknown, max = 500): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const optText = (v: unknown, max = 500): string | undefined => text(v, max) || undefined;
const numOrNull = (v: unknown): number | null => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// ---------------------------------------------------------------------------
// Sign-in (local)
// ---------------------------------------------------------------------------

export function loginGate(env: Env): Plugin {
  return {
    name: 'login-gate',
    apply: 'serve',
    configureServer(server) {
      if (env.SITE_LOGIN === 'off') {
        server.config.logger.warn('\n  Sign-in is turned off (SITE_LOGIN=off).\n');
        return;
      }
      const cfg = configFromEnv(env, false);
      if (!cfg) server.config.logger.warn('\n  Sign-in is not set up: add SITE_USERNAME and SITE_PASSWORD to .env.local\n');
      server.middlewares.use(async (req, res, next) => {
        try {
          const result = await gate(
            {
              method: req.method ?? 'GET',
              url: new URL(req.url ?? '/', 'http://localhost'),
              cookie: req.headers.cookie ?? null,
              accept: req.headers.accept ?? null,
              form: async () => new URLSearchParams((await readBody(req, 64 * 1024)).toString('utf8')),
            },
            cfg,
          );
          if (!result) return next();
          res.statusCode = result.status;
          for (const [k, v] of result.headers) res.setHeader(k, v);
          res.end(result.body);
        } catch (e) {
          next(e);
        }
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Real data, updates and forms (local only)
// ---------------------------------------------------------------------------

interface ProjectCfg {
  id: string;
  name: string;
  file: string;
}

interface Contact {
  name: string;
  title: string;
  email: string;
}

interface Manual {
  risks: { id: string; countryId: string; title: string; level: string; owner?: string; mitigation?: string; nextReview?: string }[];
  sites: { id: string; name: string; countryId: string; projectId: string; outputId?: string; lat: number; lng: number; peopleReached: number | null }[];
  photos: { id: string; file: string; caption: string; countryId: string | null; projectId: string | null; date: string | null }[];
  contacts: { portfolio: Contact | null; projects: Record<string, Contact> };
}

const emptyManual = (): Manual => ({ risks: [], sites: [], photos: [], contacts: { portfolio: null, projects: {} } });

const PHOTO_TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

export function localData(env: Env): Plugin {
  return {
    name: 'local-data',
    apply: 'serve',
    async configureServer(server) {
      const root = server.config.root;
      const log = server.config.logger;
      const dirs = {
        raw: path.join(root, 'data', 'raw'),
        out: path.join(root, 'data', 'out'),
        staging: path.join(root, 'data', 'staging'),
        manual: path.join(root, 'data', 'manual'),
      };
      const manualFile = path.join(dirs.manual, 'manual.json');
      const photoDir = path.join(dirs.manual, 'photos');
      const python = env.PYTHON || 'python';
      const trackersFolder = env.TRACKERS_FOLDER?.trim() ? path.resolve(root, env.TRACKERS_FOLDER.trim()) : null;

      function runPython(args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
        return new Promise((resolve) => {
          const child = spawn(python, ['pipeline/run.py', ...args], { cwd: root, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
          let stdout = '';
          let stderr = '';
          child.stdout.on('data', (d) => (stdout += d));
          child.stderr.on('data', (d) => (stderr += d));
          child.on('error', (e) => resolve({ code: null, stdout, stderr: `Couldn't start Python (${e.message}).` }));
          child.on('close', (code) => resolve({ code, stdout, stderr }));
        });
      }

      // Which file belongs to which project, from pipeline/config/projects.toml.
      let projects: ProjectCfg[] = [];
      const listed = await runPython(['--list-projects']);
      try {
        projects = JSON.parse(listed.stdout) as ProjectCfg[];
      } catch {
        log.error(`  Couldn't read the project settings: ${lastLines(listed.stderr || listed.stdout)}`);
      }
      const projectFor = (name: string) => projects.find((p) => globMatches(p.file, name));

      // Leftovers from checks that were never published or cancelled.
      await rm(dirs.staging, { recursive: true, force: true });

      /** The folder the pipeline reads: the newest dated folder in data/raw, else data/raw. */
      async function currentFolder(): Promise<string> {
        const entries = await readdir(dirs.raw, { withFileTypes: true }).catch(() => []);
        const dated = entries.filter((e) => e.isDirectory()).map((e) => e.name).sort().reverse();
        for (const d of dated) {
          const files = await readdir(path.join(dirs.raw, d)).catch(() => [] as string[]);
          if (files.some((f) => /\.xlsx$/i.test(f))) return path.join(dirs.raw, d);
        }
        return dirs.raw;
      }

      // ---- 1. Automatic updates ---------------------------------------------

      const state = {
        running: false,
        pending: null as string | null,
        lastRun: null as null | { at: string; trigger: string; ok: boolean; message: string | null },
      };
      /** Our own writes to data/raw shouldn't start another update. */
      let quietUntil = 0;

      /** Copies tracker files into today's folder in data/raw, replacing that project's file there. */
      async function placeFiles(files: { project: ProjectCfg; src: string }[]): Promise<string> {
        const target = path.join(dirs.raw, today());
        await mkdir(target, { recursive: true });
        quietUntil = Date.now() + 10_000;
        const existing = await readdir(target);
        for (const { project, src } of files) {
          for (const f of existing) {
            if (globMatches(project.file, f) && f !== path.basename(src)) await unlink(path.join(target, f)).catch(() => {});
          }
          await copyFile(src, path.join(target, path.basename(src)));
        }
        quietUntil = Date.now() + 10_000;
        return target;
      }

      /** Re-reads the trackers into data/out. One at a time; a request during a run queues one more. */
      async function update(trigger: string): Promise<void> {
        if (state.running) {
          state.pending = trigger;
          return;
        }
        state.running = true;
        const started = Date.now();
        try {
          const r = await runPython([]);
          const report = await stat(path.join(dirs.out, 'report.json')).catch(() => null);
          // Exit code 1 also means "finished, but the data has errors"; a fresh report tells them apart.
          const ok = (r.code === 0 || r.code === 1) && !!report && report.mtimeMs >= started - 1000;
          state.lastRun = { at: new Date().toISOString(), trigger, ok, message: ok ? null : lastLines(r.stderr || r.stdout) };
          if (ok) {
            log.info(`  [data] updated (${trigger})`, { timestamp: true });
            server.ws.send({ type: 'custom', event: 'cbme:data-updated', data: { at: state.lastRun.at } });
          } else log.error(`  [data] update failed: ${state.lastRun.message}`, { timestamp: true });
        } finally {
          state.running = false;
          if (state.pending) {
            const next = state.pending;
            state.pending = null;
            void update(next);
          }
        }
      }

      async function syncFromTrackersFolder() {
        if (!trackersFolder) return;
        const names = (await readdir(trackersFolder).catch(() => [] as string[])).filter(isTrackerName);
        const files = names.flatMap((n) => {
          const project = projectFor(n);
          return project ? [{ project, src: path.join(trackersFolder, n) }] : [];
        });
        if (files.length) await placeFiles(files);
      }

      let timer: ReturnType<typeof setTimeout> | undefined;
      let syncNeeded = false;
      const onFileEvent = (file: string) => {
        if (!isTrackerName(path.basename(file))) return;
        const fromTrackers = !!trackersFolder && path.dirname(path.resolve(file)) === trackersFolder;
        const fromRaw = inside(path.resolve(file), dirs.raw);
        if (!fromTrackers && !fromRaw) return;
        if (fromRaw && !fromTrackers && Date.now() < quietUntil) return;
        syncNeeded ||= fromTrackers;
        // Wait until saving has finished (Excel and OneDrive write in several steps).
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const sync = syncNeeded;
          syncNeeded = false;
          try {
            if (sync) await syncFromTrackersFolder();
            await update('automatic');
          } catch (e) {
            log.error(`  [data] automatic update failed: ${(e as Error).message}`);
          }
        }, 4000);
      };
      if (trackersFolder) server.watcher.add(trackersFolder);
      server.watcher.on('add', onFileEvent);
      server.watcher.on('change', onFileEvent);

      // ---- 2. Upload, check, publish ------------------------------------------

      async function check(files: { name: string; data: string }[]) {
        const id = `${today()}-${randomUUID().slice(0, 8)}`;
        const dir = path.join(dirs.staging, id);
        const inDir = path.join(dir, 'in');
        await mkdir(inDir, { recursive: true });

        const uploaded: { project: string; projectId: string; file: string }[] = [];
        const unmatched: { file: string; reason: string }[] = [];
        for (const f of files) {
          const name = path.basename(String(f.name ?? ''));
          const project = projectFor(name);
          if (!isTrackerName(name)) unmatched.push({ file: name, reason: 'Not an Excel workbook (.xlsx).' });
          else if (!project) unmatched.push({ file: name, reason: "The file name doesn't match any project." });
          else if (uploaded.some((u) => u.projectId === project.id))
            unmatched.push({ file: name, reason: `Another file for ${project.name} was already added. Upload one file per project.` });
          else {
            await writeFile(path.join(inDir, name), Buffer.from(String(f.data ?? ''), 'base64'));
            uploaded.push({ project: project.name, projectId: project.id, file: name });
          }
        }
        if (uploaded.length === 0) {
          await rm(dir, { recursive: true, force: true });
          return { id: null, uploaded, unmatched, kept: [], report: null, changes: null };
        }

        // Projects that weren't uploaded keep their current file, so the check covers everything.
        const current = await currentFolder();
        const currentFiles = (await readdir(current).catch(() => [] as string[])).filter(isTrackerName);
        const kept: { project: string; projectId: string; file: string }[] = [];
        for (const p of projects) {
          if (uploaded.some((u) => u.projectId === p.id)) continue;
          const f = currentFiles.find((n) => globMatches(p.file, n));
          if (!f) continue;
          await copyFile(path.join(current, f), path.join(inDir, f));
          kept.push({ project: p.name, projectId: p.id, file: f });
        }

        const outDir = path.join(dir, 'out');
        const r = await runPython(['--folder', inDir, '--out', outDir, '--compare', path.join(dirs.out, 'tidy.csv')]);
        const report = await readJson(path.join(outDir, 'report.json'));
        const changes = await readJson(path.join(outDir, 'changes.json'));
        if (!report) {
          await rm(dir, { recursive: true, force: true });
          throw new HttpError(500, `The check couldn't finish: ${lastLines(r.stderr || r.stdout)}`);
        }
        return { id, uploaded, unmatched, kept, report, changes };
      }

      async function publish(id: string) {
        if (!/^[\w-]+$/.test(id)) throw new HttpError(400, 'Unknown upload.');
        const dir = path.join(dirs.staging, id);
        const report = await readJson<{ errors: number }>(path.join(dir, 'out', 'report.json'));
        if (!report) throw new HttpError(404, 'This upload has expired. Please upload the files again.');
        if (report.errors > 0) throw new HttpError(400, 'Fix the errors in the spreadsheets before publishing.');
        const inDir = path.join(dir, 'in');
        const files = (await readdir(inDir)).flatMap((n) => {
          const project = projectFor(n);
          return project ? [{ project, src: path.join(inDir, n) }] : [];
        });
        const folder = await placeFiles(files);
        await rm(dir, { recursive: true, force: true });
        await update('upload');
        return { folder: path.relative(root, folder).split(path.sep).join('/') };
      }

      // ---- 5. Forms: risks, sites, contacts, photos ---------------------------

      const loadManual = async (): Promise<Manual> => ({ ...emptyManual(), ...((await readJson<Partial<Manual>>(manualFile)) ?? {}) });
      const saveManual = (m: Manual) => writeJsonSafely(manualFile, m);

      function cleanRisk(b: Record<string, unknown>): Manual['risks'][number] {
        const level = text(b.level);
        if (!text(b.countryId) || !text(b.title)) throw new HttpError(400, 'A risk needs a country and a description.');
        if (!['high', 'medium', 'low'].includes(level)) throw new HttpError(400, 'Choose a risk level.');
        return {
          id: text(b.id, 40) || randomUUID().slice(0, 8),
          countryId: text(b.countryId, 80),
          title: text(b.title, 300),
          level,
          owner: optText(b.owner, 120),
          mitigation: optText(b.mitigation, 1000),
          nextReview: optText(b.nextReview, 10),
        };
      }

      function cleanSite(b: Record<string, unknown>): Manual['sites'][number] {
        const lat = numOrNull(b.lat);
        const lng = numOrNull(b.lng);
        if (!text(b.name) || !text(b.countryId) || !text(b.projectId)) throw new HttpError(400, 'A site needs a name, a country and a project.');
        if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new HttpError(400, 'The location is not valid.');
        return {
          id: text(b.id, 40) || randomUUID().slice(0, 8),
          name: text(b.name, 160),
          countryId: text(b.countryId, 80),
          projectId: text(b.projectId, 80),
          outputId: optText(b.outputId, 80),
          lat,
          lng,
          peopleReached: numOrNull(b.peopleReached),
        };
      }

      function cleanContact(b: unknown): Contact | null {
        const c = (b ?? {}) as Record<string, unknown>;
        const contact = { name: text(c.name, 120), title: text(c.title, 120), email: text(c.email, 160) };
        return contact.name || contact.email ? contact : null;
      }

      async function savePhoto(b: Record<string, unknown>) {
        const ext = path.extname(text(b.name)).slice(1).toLowerCase();
        if (!PHOTO_TYPES[ext]) throw new HttpError(400, 'Use a JPG, PNG, WebP or GIF image.');
        const id = randomUUID().slice(0, 8);
        const file = `${id}.${ext}`;
        await mkdir(photoDir, { recursive: true });
        await writeFile(path.join(photoDir, file), Buffer.from(text(b.data, 40_000_000), 'base64'));
        return { id, file, caption: text(b.caption, 300), countryId: text(b.countryId, 80) || null, projectId: text(b.projectId, 80) || null, date: text(b.date, 10) || null };
      }

      /** The pipeline's dataset, plus what people added through the forms. */
      async function dataset() {
        const ds = await readJson<Record<string, any>>(path.join(dirs.out, 'dataset.json'));
        if (!ds) return null;
        const m = await loadManual();
        for (const c of ds.countries ?? []) c.risks = m.risks.filter((r) => r.countryId === c.id);
        for (const p of ds.projects ?? []) p.focalPoint = m.contacts.projects[p.id] ?? null;
        if (m.contacts.portfolio && ds.portfolio) ds.portfolio.focalPoint = m.contacts.portfolio;
        ds.sites = m.sites;
        ds.photos = m.photos.map(({ file, ...p }) => ({ ...p, url: `/local-data/photos/${file}` }));
        return ds;
      }

      // ---- Routes -------------------------------------------------------------

      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const p = url.pathname;
        if (!p.startsWith('/local-data/') && !p.startsWith('/local-api/')) return next();
        const method = req.method ?? 'GET';
        const body = async (limit = 1_000_000) => {
          try {
            return JSON.parse((await readBody(req, limit)).toString('utf8') || '{}') as Record<string, any>;
          } catch (e) {
            if (e instanceof HttpError) throw e;
            throw new HttpError(400, 'Bad request.');
          }
        };
        try {
          if (p === '/local-data/dataset.json') {
            const ds = await dataset();
            return ds ? sendJson(res, 200, ds) : sendJson(res, 404, { error: 'Run `npm run data` first.' });
          }
          const photo = p.match(/^\/local-data\/photos\/([\w-]+\.(\w+))$/);
          if (photo && PHOTO_TYPES[photo[2].toLowerCase()]) {
            const data = await readFile(path.join(photoDir, photo[1])).catch(() => null);
            if (!data) return sendJson(res, 404, { error: 'Photo not found.' });
            res.setHeader('Content-Type', PHOTO_TYPES[photo[2].toLowerCase()]);
            return res.end(data);
          }

          if (p === '/local-api/status' && method === 'GET') {
            return sendJson(res, 200, {
              running: state.running,
              lastRun: state.lastRun,
              watching: [path.relative(root, dirs.raw).split(path.sep).join('/'), ...(trackersFolder ? [trackersFolder] : [])],
              trackersFolder,
              report: await readJson(path.join(dirs.out, 'report.json')),
            });
          }
          if (p === '/local-api/refresh' && method === 'POST') {
            await syncFromTrackersFolder();
            await update('manual');
            return sendJson(res, 200, { lastRun: state.lastRun });
          }
          if (p === '/local-api/check' && method === 'POST') {
            const b = await body(120_000_000);
            return sendJson(res, 200, await check(Array.isArray(b.files) ? b.files : []));
          }
          if (p === '/local-api/publish' && method === 'POST') {
            const b = await body();
            const result = await publish(text(b.id, 80));
            return sendJson(res, 200, { ...result, lastRun: state.lastRun });
          }
          if (p === '/local-api/discard' && method === 'POST') {
            const id = text((await body()).id, 80);
            if (/^[\w-]+$/.test(id)) await rm(path.join(dirs.staging, id), { recursive: true, force: true });
            return sendJson(res, 200, { ok: true });
          }

          if (p === '/local-api/manual' && method === 'GET') return sendJson(res, 200, await loadManual());
          if (p === '/local-api/contacts' && method === 'PUT') {
            const b = await body();
            const m = await loadManual();
            const projectsIn = (b.projects ?? {}) as Record<string, unknown>;
            m.contacts = {
              portfolio: cleanContact(b.portfolio),
              projects: Object.fromEntries(
                Object.entries(projectsIn).flatMap(([id, c]) => {
                  const contact = cleanContact(c);
                  return contact ? [[id.slice(0, 80), contact]] : [];
                }),
              ),
            };
            await saveManual(m);
            return sendJson(res, 200, m.contacts);
          }
          if (p === '/local-api/photos' && method === 'POST') {
            const item = await savePhoto(await body(30_000_000));
            const m = await loadManual();
            m.photos.push(item);
            await saveManual(m);
            return sendJson(res, 200, item);
          }
          const item = p.match(/^\/local-api\/manual\/(risks|sites|photos)(?:\/([\w-]+))?$/);
          if (item) {
            const kind = item[1] as 'risks' | 'sites' | 'photos';
            const m = await loadManual();
            if (method === 'DELETE' && item[2]) {
              const list = m[kind] as { id: string; file?: string }[];
              const i = list.findIndex((x) => x.id === item[2]);
              const [gone] = i >= 0 ? list.splice(i, 1) : [];
              if (kind === 'photos' && gone?.file) await unlink(path.join(photoDir, gone.file)).catch(() => {});
              await saveManual(m);
              return sendJson(res, 200, { ok: true });
            }
            if (method === 'PUT') {
              const b = await body();
              let saved: { id: string; [field: string]: unknown };
              if (kind === 'risks') saved = cleanRisk(b);
              else if (kind === 'sites') saved = cleanSite(b);
              else {
                const existing = m.photos.find((x) => x.id === text(b.id, 40));
                if (!existing) throw new HttpError(404, 'Photo not found.');
                saved = { ...existing, caption: text(b.caption, 300), countryId: text(b.countryId, 80) || null, projectId: text(b.projectId, 80) || null, date: text(b.date, 10) || null };
              }
              const list = m[kind] as { id: string }[];
              const i = list.findIndex((x) => x.id === saved.id);
              if (i >= 0) list[i] = saved;
              else list.push(saved);
              await saveManual(m);
              return sendJson(res, 200, saved);
            }
          }
          return sendJson(res, 404, { error: 'Not found.' });
        } catch (e) {
          const status = e instanceof HttpError ? e.status : 500;
          if (status === 500) log.error(`  [data] ${(e as Error).stack ?? e}`);
          return sendJson(res, status, { error: (e as Error).message });
        }
      });

      if (trackersFolder) log.info(`  Watching ${trackersFolder} for tracker updates.`);
      // First run, or data from before the report existed: read the trackers once now.
      if (!(await stat(path.join(dirs.out, 'report.json')).catch(() => null))) void update('start');
    },
  };
}
