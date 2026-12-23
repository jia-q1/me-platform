/**
 * The "Update data" page talks to a server through these functions:
 *  - `npm run dev:data`: the local dev server (server/local.ts), at /local-api/
 *  - the published site: the Vercel functions (server/online.ts), at /api/update/
 * Both answer the same requests in the same way. With `npm run dev` (sample data) there is
 * nothing to save to, so the page says so instead.
 */
import { isLocalRealData, isOnline, reloadData } from './api';
import type { Contact, FundingType, PhotoKind, RiskLevel, Site, VerificationLevel } from './types';

export const updatesAvailable = isLocalRealData || isOnline;
/** On the published site: no automatic updates from a folder, only uploads. */
export const updatesOnline = isOnline;
const BASE = isOnline ? '/api/update' : '/local-api';

export interface Issue {
  level: 'error' | 'warning';
  project: string;
  /** "Sheet!Cell" */
  where: string;
  message: string;
  /** The country of the spreadsheet row, when the issue points to one. Missing in reports from before Dec 2026. */
  country?: string | null;
  /** That row's indicator code and title. */
  indicator?: string | null;
  /** Figures that can be corrected on the Data issues page (the cell, and for a target its female/male/total). */
  figures?: { cell: string; label: string; value: number | null }[];
}

/** Identifies an issue for "Mark as checked". A changed figure gives a new message, so a new issue. */
export const issueKey = (i: Issue) => `${i.project}|${i.where}|${i.message}`;

export interface Report {
  generatedAt: string;
  folder: string;
  files: { project: string; projectId: string; file: string | null; modified?: string; figures: number; message: string | null }[];
  errors: number;
  warnings: number;
  issues: Issue[];
  /** Whether each correction is used: only while the spreadsheet still has the corrected value. */
  corrections?: { id: string; applied: boolean; found: boolean; now: number | null }[];
}

export interface Change {
  kind: 'added' | 'changed' | 'removed';
  project: string;
  country: string | null;
  funding: string | null;
  indicator: string;
  breakdown: string;
  measure: string;
  month: string | null;
  before: number | string | null;
  after: number | string | null;
  source: string;
}

export interface Changes {
  comparedWith: boolean;
  summary: Record<string, { added: number; changed: number; removed: number }>;
  total: number;
  items: Change[];
}

export interface LastRun {
  at: string;
  trigger: 'automatic' | 'manual' | 'upload' | 'start';
  ok: boolean;
  message: string | null;
}

export interface Status {
  /** True on the published site. */
  online?: boolean;
  running: boolean;
  lastRun: LastRun | null;
  watching: string[];
  trackersFolder: string | null;
  report: Report | null;
}

export interface CheckResult {
  id: string | null;
  uploaded: { project: string; projectId: string; file: string }[];
  kept: { project: string; projectId: string; file: string }[];
  unmatched: { file: string; reason: string }[];
  report: Report | null;
  changes: Changes | null;
}

export interface ManualRisk {
  id: string;
  countryId: string;
  title: string;
  level: RiskLevel;
  owner?: string;
  mitigation?: string;
  nextReview?: string;
}

export type ManualSite = Omit<Site, 'outputId'> & { outputId?: string };

export interface ManualPhoto {
  id: string;
  file: string;
  caption: string;
  kind?: PhotoKind | null;
  countryId: string | null;
  projectId: string | null;
  date: string | null;
}

/** A donor typed in on the Donors tab (server/manual.ts Donor). */
export interface ManualDonor {
  id: string;
  name: string;
  type: FundingType;
  agreement?: string;
  startYear: number | null;
  endYear: number | null;
  projects: { projectId: string; amount: number | null }[];
  reports: { name: string; due: string; submitted: boolean }[];
}

export interface Manual {
  risks: ManualRisk[];
  sites: ManualSite[];
  photos: ManualPhoto[];
  contacts: { portfolio: Contact | null; projects: Record<string, Contact> };
  donors: ManualDonor[];
  checks?: IssueCheck[];
  corrections?: ManualCorrection[];
}

/** "Mark as checked" on the Data issues page (server/manual.ts IssueCheck). */
export interface IssueCheck {
  id: string;
  key: string;
  note: string;
  by?: string;
  at: string;
}

/** A figure corrected on the Data issues page (server/manual.ts Correction). */
export interface ManualCorrection {
  id: string;
  project: string;
  cell: string;
  label: string;
  was: number | null;
  value: number;
  reason: string;
  by?: string;
  at: string;
}

async function call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? 'GET',
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Something went wrong (${res.status}).`);
  return data;
}

/** A file as base64 text, to send in JSON. */
function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(new Error(`Couldn't read ${file.name}.`));
    r.readAsDataURL(file);
  });
}

/** Runs after anything that changes the data, so every page shows the new version. */
const changed = <T,>(v: T): T => {
  reloadData();
  return v;
};

export const getStatus = () => call<Status>(`${BASE}/status`);
export const refreshNow = () => call<{ lastRun: LastRun | null }>(`${BASE}/refresh`, { method: 'POST' }).then(changed);

/** The spreadsheet the platform uses now for a project, to download and fill in. */
export const downloadUrl = (projectId: string) => `${BASE}/download/${encodeURIComponent(projectId)}`;
/** The same spreadsheet with made-up numbers, to show what a filled-in one looks like. */
export const exampleUrl = (projectId: string) => `${BASE}/example/${encodeURIComponent(projectId)}`;

/** The published site accepts up to 4.5 MB per request, so the spreadsheets are checked against that. */
const MAX_UPLOAD = 4_000_000;

export async function checkFiles(files: File[]): Promise<CheckResult> {
  const payload = await Promise.all(files.map(async (f) => ({ name: f.name, data: await toBase64(f) })));
  const size = payload.reduce((n, f) => n + f.data.length, 0);
  if (isOnline && size > MAX_UPLOAD) throw new Error('These files are too large to upload together. Upload them one at a time.');
  return call<CheckResult>(`${BASE}/check`, { method: 'POST', body: { files: payload } });
}
export const publishUpload = (id: string) => call<{ folder: string; lastRun: LastRun | null }>(`${BASE}/publish`, { method: 'POST', body: { id } }).then(changed);
export const discardUpload = (id: string) => call(`${BASE}/discard`, { method: 'POST', body: { id } });

export const getManual = () => call<Manual>(`${BASE}/manual`);
export const saveRisk = (r: Omit<ManualRisk, 'id'> & { id?: string }) => call<ManualRisk>(`${BASE}/manual/risks`, { method: 'PUT', body: r }).then(changed);
export const saveSite = (s: Omit<ManualSite, 'id'> & { id?: string }) => call<ManualSite>(`${BASE}/manual/sites`, { method: 'PUT', body: s }).then(changed);
export const savePhotoDetails = (p: Omit<ManualPhoto, 'file'>) => call<ManualPhoto>(`${BASE}/manual/photos`, { method: 'PUT', body: p }).then(changed);
export const saveDonor = (d: Omit<ManualDonor, 'id'> & { id?: string }) => call<ManualDonor>(`${BASE}/manual/donors`, { method: 'PUT', body: d }).then(changed);
export const saveCheck = (c: { key: string; note: string; by?: string }) => call<IssueCheck>(`${BASE}/manual/checks`, { method: 'PUT', body: c });
/** Saving or removing a correction reads the spreadsheets again, so it takes a few seconds. */
export const saveCorrection = (c: Omit<ManualCorrection, 'id' | 'at'>) =>
  call<ManualCorrection>(`${BASE}/manual/corrections`, { method: 'PUT', body: c }).then(changed);
export interface ManualVerification {
  id: string;
  indicatorId: string;
  level: VerificationLevel;
  note: string;
  by?: string;
  at: string;
}
/** How a country's figure was verified (owner's five levels). One per country indicator. */
export const saveVerification = (v: { indicatorId: string; level: VerificationLevel; note: string; by?: string }) =>
  call<ManualVerification>(`${BASE}/manual/verifications`, { method: 'PUT', body: v }).then(changed);

export const deleteItem = (kind: 'risks' | 'sites' | 'photos' | 'donors' | 'checks' | 'corrections' | 'verifications', id: string) => call(`${BASE}/manual/${kind}/${id}`, { method: 'DELETE' }).then(changed);
export const saveContacts = (c: Manual['contacts']) => call<Manual['contacts']>(`${BASE}/contacts`, { method: 'PUT', body: c }).then(changed);

/**
 * Photos are made smaller before upload (longest side 1600 px, JPEG), so they load quickly
 * and fit the published site's upload limit. If that fails, the original is sent.
 */
async function shrink(file: File): Promise<{ name: string; data: string }> {
  try {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (!blob) throw new Error('no blob');
    return { name: file.name.replace(/\.\w+$/, '') + '.jpg', data: await toBase64(new File([blob], 'photo.jpg')) };
  } catch {
    return { name: file.name, data: await toBase64(file) };
  }
}

export async function uploadPhoto(file: File, details: { caption: string; kind: string; countryId: string; projectId: string; date: string }) {
  const photo = await shrink(file);
  if (isOnline && photo.data.length > MAX_UPLOAD) throw new Error('This photo is too large. Use a smaller version.');
  return call<ManualPhoto>(`${BASE}/photos`, { method: 'POST', body: { ...photo, ...details } }).then(changed);
}

export const photoUrl = (p: ManualPhoto) => (isOnline ? `/api/photo/${p.file}` : `/local-data/photos/${p.file}`);

/** "JSB!R14" → "tab “JSB”, cell R14" */
export function whereLabel(where: string): string {
  const i = where.lastIndexOf('!');
  return i < 0 ? `tab “${where}”` : `tab “${where.slice(0, i)}”, cell ${where.slice(i + 1)}`;
}
