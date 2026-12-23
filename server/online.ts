/**
 * The "Update data" page on the published site (Vercel). It does the same jobs as the local
 * dev server (server/local.ts), but keeps everything in private Vercel storage (Blob):
 *
 *   state.json                     what is published now: the spreadsheets, the report, the dataset
 *   published/<id>/dataset.json    each published dataset (kept as history)
 *   published/<id>/example-*.xlsx  the example spreadsheets, made when first asked for
 *   raw/<date>-<id>/<file>.xlsx    each published spreadsheet (kept as history)
 *   staging/<id>/...               an upload that has been checked but not published yet
 *   manual.json, photos/<file>     what people added through the forms
 *
 * Reading the spreadsheets is done by the Python pipeline (api/process.py).
 * This file doesn't know about Vercel: api/update.ts connects it to Blob and to Python,
 * and a local test connects it to folders on disk.
 */
import {
  applyItem,
  attachmentHeaders,
  changesFigures,
  cleanContacts,
  emptyManual,
  exampleName,
  HttpError,
  ITEM_KINDS,
  mergeManual,
  newId,
  photoDetails,
  photoExt,
  PHOTO_TYPES,
  text,
  XLSX_TYPE,
  type Correction,
  type ItemKind,
  type Manual,
} from './manual.js';

export interface Store {
  get(path: string): Promise<Uint8Array | null>;
  put(path: string, data: Uint8Array | string, contentType: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  list(prefix: string): Promise<{ path: string; uploadedAt: Date }[]>;
  del(paths: string[]): Promise<void>;
}

interface FileRef {
  project: string;
  projectId: string;
  file: string;
  /** Where it is in the store. */
  path: string;
}

interface ProcessResult {
  uploaded: { project: string; projectId: string; file: string }[];
  kept: { project: string; projectId: string; file: string }[];
  unmatched: { file: string; reason: string }[];
  report: { errors: number; generatedAt: string; files: unknown[] } | null;
  changes: unknown;
  dataset: Record<string, any> | null;
  /** With `example`: the example spreadsheet (base64). */
  example?: string | null;
}

/** Sends spreadsheets (base64) to the Python pipeline and returns what it read. */
export type RunPipeline = (
  payload: {
    uploaded: { name: string; data: string }[];
    current: { name: string; data: string }[];
    corrections: Correction[];
    /** No upload: read the published spreadsheets again (after a correction). */
    rebuild?: boolean;
    /** Make the example version of one published spreadsheet (pipeline/example.py). */
    example?: { projectId: string; name: string; data: string };
  },
  request: Request,
) => Promise<ProcessResult>;

interface State {
  id: string;
  publishedAt: string;
  files: FileRef[];
  report: ProcessResult['report'];
  datasetPath: string;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });

const decode = (b: Uint8Array) => new TextDecoder().decode(b);
const toBase64 = (b: Uint8Array) => Buffer.from(b).toString('base64');
const safeId = (id: string) => {
  if (!/^[\w-]{1,80}$/.test(id)) throw new HttpError(400, 'Unknown upload.');
  return id;
};
const safeName = (name: string) => name.replace(/[\\/]/g, '_').slice(0, 200);

export function createHandler(store: Store, runPipeline: RunPipeline) {
  async function readJson<T>(path: string): Promise<T | null> {
    const b = await store.get(path);
    return b ? (JSON.parse(decode(b)) as T) : null;
  }
  const writeJson = (path: string, data: unknown) => store.put(path, JSON.stringify(data), 'application/json');
  const loadManual = async (): Promise<Manual> => ({ ...emptyManual(), ...((await readJson<Partial<Manual>>('manual.json')) ?? {}) });
  const saveManual = (m: Manual) => writeJson('manual.json', m);
  const loadState = () => readJson<State>('state.json');

  /** The published spreadsheets, to send to the pipeline. */
  const currentFiles = (state: State | null) =>
    Promise.all(
      (state?.files ?? []).map(async (f) => {
        const b = await store.get(f.path);
        if (!b) throw new HttpError(500, `The published file for ${f.project} is missing from storage.`);
        return { name: f.file, data: toBase64(b) };
      }),
    );

  async function check(files: { name: string; data: string }[], request: Request) {
    if (files.length === 0) throw new HttpError(400, 'Choose at least one spreadsheet.');
    const state = await loadState();
    const current = await currentFiles(state);
    const { corrections } = await loadManual();
    const result = await runPipeline(
      { uploaded: files.map((f) => ({ name: safeName(String(f.name)), data: String(f.data) })), current, corrections },
      request,
    );
    if (result.uploaded.length === 0) return { id: null, ...result, dataset: undefined };
    if (!result.report || !result.dataset) throw new HttpError(500, "The check couldn't finish.");

    const id = `${new Date().toISOString().slice(0, 10)}-${newId()}`;
    const plan: FileRef[] = [];
    for (const u of result.uploaded) {
      const f = files.find((x) => safeName(String(x.name)) === u.file)!;
      const path = `staging/${id}/files/${u.file}`;
      await store.put(path, Buffer.from(String(f.data), 'base64'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      plan.push({ ...u, path });
    }
    for (const k of result.kept) {
      const f = state!.files.find((x) => x.projectId === k.projectId)!;
      plan.push({ ...k, path: f.path });
    }
    await writeJson(`staging/${id}/plan.json`, { files: plan, report: result.report, dataset: result.dataset });
    await cleanOldUploads(id);
    const { dataset: _dataset, ...rest } = result;
    return { id, ...rest };
  }

  /** Uploads that were checked but never published or cancelled, older than a day. */
  async function cleanOldUploads(keep: string) {
    const old = (await store.list('staging/')).filter((b) => !b.path.startsWith(`staging/${keep}/`) && Date.now() - b.uploadedAt.getTime() > 86_400_000);
    await store.del(old.map((b) => b.path));
  }

  async function publish(id: string) {
    const plan = await readJson<{ files: FileRef[]; report: State['report']; dataset: unknown }>(`staging/${safeId(id)}/plan.json`);
    if (!plan) throw new HttpError(404, 'This upload has expired. Please upload the files again.');
    if (!plan.report || plan.report.errors > 0) throw new HttpError(400, 'Fix the errors in the spreadsheets before publishing.');
    const files: FileRef[] = [];
    for (const f of plan.files) {
      if (f.path.startsWith(`staging/${id}/`)) {
        const path = `raw/${id}/${f.file}`;
        await store.copy(f.path, path);
        files.push({ ...f, path });
      } else files.push(f);
    }
    const datasetPath = `published/${id}/dataset.json`;
    await writeJson(datasetPath, plan.dataset);
    const state: State = { id, publishedAt: new Date().toISOString(), files, report: plan.report, datasetPath };
    await writeJson('state.json', state);
    await store.del((await store.list(`staging/${id}/`)).map((b) => b.path));
    return { folder: `raw/${id}`, lastRun: lastRun(state) };
  }

  /**
   * After a correction is saved or removed: read the published spreadsheets again with the
   * corrections, and publish the result in place of the current dataset and report.
   */
  async function rebuild(corrections: Correction[], request: Request) {
    const state = await loadState();
    if (!state) return;
    const result = await runPipeline({ uploaded: [], current: await currentFiles(state), corrections, rebuild: true }, request);
    if (!result.report || !result.dataset) throw new HttpError(500, "The correction was saved, but the figures couldn't be recalculated.");
    const datasetPath = `published/${state.id}/dataset-${newId()}.json`;
    await writeJson(datasetPath, result.dataset);
    await writeJson('state.json', { ...state, report: result.report, datasetPath } satisfies State);
  }

  /** A published spreadsheet to download: the real one, or the example made from it. */
  async function download(kind: 'download' | 'example', projectId: string, request: Request): Promise<Response> {
    const state = await loadState();
    // A project read from another project's file (PAPP-Gaza: a tab of the REVIVE 1 file) uses that file.
    const fileName = (state?.report?.files as { projectId?: string; file?: string }[] | undefined)?.find((x) => x.projectId === projectId)?.file;
    const f = state?.files.find((x) => x.projectId === projectId) ?? state?.files.find((x) => x.file === fileName);
    if (!state || !f) return json(404, { error: "There's no published spreadsheet for this project yet." });
    if (kind === 'download') {
      const b = await store.get(f.path);
      if (!b) throw new HttpError(500, `The published file for ${f.project} is missing from storage.`);
      return new Response(Buffer.from(b), { headers: attachmentHeaders(f.file) });
    }
    // Made once per published version, then kept.
    const cached = `published/${state.id}/example-${projectId}.xlsx`;
    let b = await store.get(cached);
    if (!b) {
      const src = await store.get(f.path);
      if (!src) throw new HttpError(500, `The published file for ${f.project} is missing from storage.`);
      const result = await runPipeline(
        { uploaded: [], current: [], corrections: [], example: { projectId, name: f.file, data: toBase64(src) } },
        request,
      );
      if (!result.example) throw new HttpError(500, "The example couldn't be made.");
      b = Buffer.from(result.example, 'base64');
      await store.put(cached, b, XLSX_TYPE);
    }
    return new Response(Buffer.from(b), { headers: attachmentHeaders(exampleName(f.file)) });
  }

  const lastRun = (s: State | null) => (s ? { at: s.publishedAt, trigger: 'upload', ok: true, message: null } : null);

  async function route(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const route = (url.searchParams.get('route') ?? url.pathname.replace(/^\/api\/update\/?/, '')).replace(/^\/+|\/+$/g, '');
    const method = request.method;
    const body = async () => {
      try {
        return (await request.json()) as Record<string, any>;
      } catch {
        throw new HttpError(400, 'Bad request.');
      }
    };

    // ---- Reading ----
    if (route === 'data' && method === 'GET') {
      const state = await loadState();
      const ds = state && (await readJson<Record<string, any>>(state.datasetPath));
      if (!ds) return json(404, { error: 'No data has been published yet.' });
      return json(200, mergeManual(ds, await loadManual(), '/api/photo/'));
    }
    const photo = route.match(/^photo\/([\w-]+\.(\w+))$/);
    if (photo && method === 'GET') {
      const type = PHOTO_TYPES[photo[2].toLowerCase()];
      const b = type ? await store.get(`photos/${photo[1]}`) : null;
      if (!b) return json(404, { error: 'Photo not found.' });
      return new Response(Buffer.from(b), { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' } });
    }

    // ---- Spreadsheets ----
    if (route === 'status' && method === 'GET') {
      const state = await loadState();
      return json(200, { running: false, lastRun: lastRun(state), watching: [], trackersFolder: null, online: true, report: state?.report ?? null });
    }
    const file = route.match(/^(download|example)\/([\w-]{1,40})$/);
    if (file && method === 'GET') return download(file[1] as 'download' | 'example', file[2], request);
    if (route === 'check' && method === 'POST') {
      const b = await body();
      return json(200, await check(Array.isArray(b.files) ? b.files : [], request));
    }
    if (route === 'publish' && method === 'POST') return json(200, await publish(text((await body()).id, 80)));
    if (route === 'discard' && method === 'POST') {
      const id = safeId(text((await body()).id, 80));
      await store.del((await store.list(`staging/${id}/`)).map((b) => b.path));
      return json(200, { ok: true });
    }

    // ---- Forms ----
    if (route === 'manual' && method === 'GET') return json(200, await loadManual());
    if (route === 'contacts' && method === 'PUT') {
      const m = await loadManual();
      m.contacts = cleanContacts(await body());
      await saveManual(m);
      return json(200, m.contacts);
    }
    if (route === 'photos' && method === 'POST') {
      const b = await body();
      const id = newId();
      const file = `${id}.${photoExt(b.name)}`;
      await store.put(`photos/${file}`, Buffer.from(text(b.data, 6_000_000), 'base64'), PHOTO_TYPES[file.split('.').pop()!]);
      const item = { id, file, ...photoDetails(b) };
      const m = await loadManual();
      m.photos.push(item);
      await saveManual(m);
      return json(200, item);
    }
    const item = route.match(new RegExp(`^manual/(${ITEM_KINDS})(?:/([\\w-]+))?$`));
    if (item) {
      const m = await loadManual();
      const { saved, removedFile } = applyItem(m, item[1] as ItemKind, method, item[2], method === 'PUT' ? await body() : {});
      if (removedFile) await store.del([`photos/${removedFile}`]);
      await saveManual(m);
      if (changesFigures(item[1] as ItemKind)) await rebuild(m.corrections, request);
      return json(200, saved ?? { ok: true });
    }
    if (route === 'refresh') return json(400, { error: 'On the published site, update the data by uploading the spreadsheets.' });
    return json(404, { error: 'Not found.' });
  }

  return async function handle(request: Request): Promise<Response> {
    try {
      return await route(request);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      return json(status, { error: status === 500 ? `Something went wrong: ${(e as Error).message}` : (e as Error).message });
    }
  };
}
