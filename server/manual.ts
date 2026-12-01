/**
 * What people add through the "Update data" forms (risks, map sites, contacts, photos),
 * and how it is merged into the dataset. Shared by the local dev server (server/local.ts)
 * and the published site (server/online.ts), so both behave the same.
 */
import { randomUUID } from 'node:crypto';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface Contact {
  name: string;
  title: string;
  email: string;
}

export interface Manual {
  risks: { id: string; countryId: string; title: string; level: string; owner?: string; mitigation?: string; nextReview?: string }[];
  sites: { id: string; name: string; countryId: string; projectId: string; outputId?: string; lat: number; lng: number; peopleReached: number | null }[];
  photos: { id: string; file: string; caption: string; countryId: string | null; projectId: string | null; date: string | null }[];
  contacts: { portfolio: Contact | null; projects: Record<string, Contact> };
}

export const emptyManual = (): Manual => ({ risks: [], sites: [], photos: [], contacts: { portfolio: null, projects: {} } });

export const PHOTO_TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

// Short, cleaned-up text from a form.
export const text = (v: unknown, max = 500): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const optText = (v: unknown, max = 500): string | undefined => text(v, max) || undefined;
const numOrNull = (v: unknown): number | null => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
export const newId = () => randomUUID().slice(0, 8);

export function cleanRisk(b: Record<string, unknown>): Manual['risks'][number] {
  const level = text(b.level);
  if (!text(b.countryId) || !text(b.title)) throw new HttpError(400, 'A risk needs a country and a description.');
  if (!['high', 'medium', 'low'].includes(level)) throw new HttpError(400, 'Choose a risk level.');
  return {
    id: text(b.id, 40) || newId(),
    countryId: text(b.countryId, 80),
    title: text(b.title, 300),
    level,
    owner: optText(b.owner, 120),
    mitigation: optText(b.mitigation, 1000),
    nextReview: optText(b.nextReview, 10),
  };
}

export function cleanSite(b: Record<string, unknown>): Manual['sites'][number] {
  const lat = numOrNull(b.lat);
  const lng = numOrNull(b.lng);
  if (!text(b.name) || !text(b.countryId) || !text(b.projectId)) throw new HttpError(400, 'A site needs a name, a country and a project.');
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new HttpError(400, 'The location is not valid.');
  return {
    id: text(b.id, 40) || newId(),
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

export function cleanContacts(b: Record<string, unknown>): Manual['contacts'] {
  const projects = (b.projects ?? {}) as Record<string, unknown>;
  return {
    portfolio: cleanContact(b.portfolio),
    projects: Object.fromEntries(
      Object.entries(projects).flatMap(([id, c]) => {
        const contact = cleanContact(c);
        return contact ? [[id.slice(0, 80), contact]] : [];
      }),
    ),
  };
}

export function photoDetails(b: Record<string, unknown>) {
  return { caption: text(b.caption, 300), countryId: text(b.countryId, 80) || null, projectId: text(b.projectId, 80) || null, date: text(b.date, 10) || null };
}

/** The file extension of an uploaded photo, or an error if it isn't an image we accept. */
export function photoExt(name: unknown): string {
  const ext = (text(name).split('.').pop() ?? '').toLowerCase();
  if (!PHOTO_TYPES[ext]) throw new HttpError(400, 'Use a JPG, PNG, WebP or GIF image.');
  return ext;
}

/**
 * Applies a form change (PUT/DELETE on risks, sites or photos) to `m`.
 * Returns the saved item and, for a deleted photo, its file so the caller can remove it.
 */
export function applyItem(m: Manual, kind: 'risks' | 'sites' | 'photos', method: string, id: string | undefined, b: Record<string, unknown>) {
  const list = m[kind] as { id: string; file?: string }[];
  if (method === 'DELETE' && id) {
    const i = list.findIndex((x) => x.id === id);
    const [gone] = i >= 0 ? list.splice(i, 1) : [];
    return { saved: null, removedFile: kind === 'photos' ? (gone?.file ?? null) : null };
  }
  if (method !== 'PUT') throw new HttpError(405, 'Not allowed.');
  let saved: { id: string; [field: string]: unknown };
  if (kind === 'risks') saved = cleanRisk(b);
  else if (kind === 'sites') saved = cleanSite(b);
  else {
    const existing = m.photos.find((x) => x.id === text(b.id, 40));
    if (!existing) throw new HttpError(404, 'Photo not found.');
    saved = { ...existing, ...photoDetails(b) };
  }
  const i = list.findIndex((x) => x.id === saved.id);
  if (i >= 0) list[i] = saved as never;
  else list.push(saved as never);
  return { saved, removedFile: null };
}

/** The pipeline's dataset, plus what people added through the forms. */
export function mergeManual(ds: Record<string, any>, m: Manual, photoBase: string) {
  for (const c of ds.countries ?? []) c.risks = m.risks.filter((r) => r.countryId === c.id);
  for (const p of ds.projects ?? []) p.focalPoint = m.contacts.projects[p.id] ?? null;
  if (m.contacts.portfolio && ds.portfolio) ds.portfolio.focalPoint = m.contacts.portfolio;
  ds.sites = m.sites;
  ds.photos = m.photos.map(({ file, ...p }) => ({ ...p, url: `${photoBase}${file}` }));
  return ds;
}
