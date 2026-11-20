/**
 * The "Update data" page talks to the local dev server through these functions
 * (server/local.ts). They only work with `npm run dev:data`. On the published site there is
 * no server to save to yet, so the page says so instead.
 */
import { isLocalRealData, reloadData } from './api';
import type { Contact, RiskLevel, Site } from './types';

export const updatesAvailable = isLocalRealData;

export interface Issue {
  level: 'error' | 'warning';
  project: string;
  /** "Sheet!Cell" */
  where: string;
  message: string;
}

export interface Report {
  generatedAt: string;
  folder: string;
  files: { project: string; projectId: string; file: string | null; modified?: string; figures: number; message: string | null }[];
  errors: number;
  warnings: number;
  issues: Issue[];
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
  countryId: string | null;
  projectId: string | null;
  date: string | null;
}

export interface Manual {
  risks: ManualRisk[];
  sites: ManualSite[];
  photos: ManualPhoto[];
  contacts: { portfolio: Contact | null; projects: Record<string, Contact> };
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

export const getStatus = () => call<Status>('/local-api/status');
export const refreshNow = () => call<{ lastRun: LastRun | null }>('/local-api/refresh', { method: 'POST' }).then(changed);

export async function checkFiles(files: File[]): Promise<CheckResult> {
  const payload = await Promise.all(files.map(async (f) => ({ name: f.name, data: await toBase64(f) })));
  return call<CheckResult>('/local-api/check', { method: 'POST', body: { files: payload } });
}
export const publishUpload = (id: string) => call<{ folder: string; lastRun: LastRun | null }>('/local-api/publish', { method: 'POST', body: { id } }).then(changed);
export const discardUpload = (id: string) => call('/local-api/discard', { method: 'POST', body: { id } });

export const getManual = () => call<Manual>('/local-api/manual');
export const saveRisk = (r: Omit<ManualRisk, 'id'> & { id?: string }) => call<ManualRisk>('/local-api/manual/risks', { method: 'PUT', body: r }).then(changed);
export const saveSite = (s: Omit<ManualSite, 'id'> & { id?: string }) => call<ManualSite>('/local-api/manual/sites', { method: 'PUT', body: s }).then(changed);
export const savePhotoDetails = (p: Omit<ManualPhoto, 'file'>) => call<ManualPhoto>('/local-api/manual/photos', { method: 'PUT', body: p }).then(changed);
export const deleteItem = (kind: 'risks' | 'sites' | 'photos', id: string) => call(`/local-api/manual/${kind}/${id}`, { method: 'DELETE' }).then(changed);
export const saveContacts = (c: Manual['contacts']) => call<Manual['contacts']>('/local-api/contacts', { method: 'PUT', body: c }).then(changed);

export async function uploadPhoto(file: File, details: { caption: string; countryId: string; projectId: string; date: string }) {
  return call<ManualPhoto>('/local-api/photos', { method: 'POST', body: { name: file.name, data: await toBase64(file), ...details } }).then(changed);
}

export const photoUrl = (p: ManualPhoto) => `/local-data/photos/${p.file}`;

/** "JSB!R14" → "tab “JSB”, cell R14" */
export function whereLabel(where: string): string {
  const i = where.lastIndexOf('!');
  return i < 0 ? `tab “${where}”` : `tab “${where.slice(0, i)}”, cell ${where.slice(i + 1)}`;
}
