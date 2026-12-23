/**
 * What people add through the "Update data" forms (risks, map sites, contacts, photos,
 * donors) and the Data issues page (checks, corrections), and how it is merged into the
 * dataset. Corrections aren't merged here: the pipeline applies them when it reads the
 * spreadsheets, so totals stay right. Shared by the local dev server (server/local.ts)
 * and the published site (server/online.ts), so both behave the same.
 */
import { randomUUID } from 'node:crypto';
import { addPlannedProjects } from './projects.js';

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
  photos: { id: string; file: string; caption: string; kind?: PhotoKind | null; countryId: string | null; projectId: string | null; date: string | null }[];
  contacts: { portfolio: Contact | null; projects: Record<string, Contact> };
  /** Donors, typed in by hand: the trackers have no funding data (Dec 2026). */
  donors: Donor[];
  /** Data issues someone has looked at ("Mark as checked" on the Data issues page). */
  checks: IssueCheck[];
  /** Figures corrected on the Data issues page. The pipeline applies them (pipeline/run.py). */
  corrections: Correction[];
  /** How a country's figure for an indicator was verified (owner, 23 Dec 2026). */
  verifications?: Verification[];
}

/** Levels of verification, from the owner's list. Labels are in src/lib/format.ts verificationLabel. */
export const VERIFICATION_LEVELS = ['evidence', 'field', 'remote', 'tpm', 'final'] as const;
export type VerificationLevel = (typeof VERIFICATION_LEVELS)[number];

export interface Verification {
  id: string;
  /** The country indicator (dataset Output.byCountry[].indicators[].id). */
  indicatorId: string;
  level: VerificationLevel;
  note: string;
  by?: string;
  at: string;
}

export interface IssueCheck {
  id: string;
  /** Which issue: "project|where|message". A changed figure gives a new message, so a new issue. */
  key: string;
  note: string;
  by?: string;
  at: string;
}

export interface Correction {
  id: string;
  /** Project name and cell, as in the tidy table: "REVIVE 1", "Master Results Tracker!D118". */
  project: string;
  cell: string;
  /** What the figure is, e.g. "DRC · 1.1.4 … · Female target (direct)". */
  label: string;
  /** The spreadsheet's value. The correction is used only while the spreadsheet still has it. */
  was: number | null;
  value: number;
  reason: string;
  by?: string;
  at: string;
}

export interface Donor {
  id: string;
  name: string;
  type: 'bilateral' | 'multilateral' | 'core';
  agreement?: string;
  startYear: number | null;
  endYear: number | null;
  /** How much the donor gives to each project, in USD (null = not known yet). */
  projects: { projectId: string; amount: number | null }[];
  /** Reports owed to the donor. */
  reports: { name: string; due: string; submitted: boolean }[];
}

/** Kinds of photo (owner, 23 Dec 2026). Labels are in src/lib/format.ts photoKindLabel. */
export const PHOTO_KINDS = ['field', 'before-after', 'geotagged', 'satellite', 'aerial', 'event', 'people'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

export type ItemKind = 'risks' | 'sites' | 'photos' | 'donors' | 'checks' | 'corrections' | 'verifications';
export const ITEM_KINDS = 'risks|sites|photos|donors|checks|corrections|verifications';
/** Kinds whose change means the spreadsheets must be read again. */
export const changesFigures = (kind: ItemKind) => kind === 'corrections';

export const emptyManual = (): Manual => ({
  risks: [],
  sites: [],
  photos: [],
  contacts: { portfolio: null, projects: {} },
  donors: [],
  checks: [],
  corrections: [],
  verifications: [],
});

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

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const yearOrNull = (v: unknown): number | null => {
  const n = numOrNull(v);
  return n != null && Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null;
};

export function cleanDonor(b: Record<string, unknown>): Donor {
  const name = text(b.name, 120);
  if (!name) throw new HttpError(400, 'A donor needs a name.');
  const type = text(b.type) as Donor['type'];
  const projects = (Array.isArray(b.projects) ? b.projects : []).flatMap((x) => {
    const p = (x ?? {}) as Record<string, unknown>;
    const projectId = text(p.projectId, 80);
    if (!projectId) return [];
    const amount = numOrNull(p.amount);
    if (amount != null && amount < 0) throw new HttpError(400, 'Amounts can’t be negative.');
    return [{ projectId, amount }];
  });
  if (projects.length === 0) throw new HttpError(400, 'Choose at least one project this donor funds.');
  const reports = (Array.isArray(b.reports) ? b.reports : []).flatMap((x) => {
    const r = (x ?? {}) as Record<string, unknown>;
    const rName = text(r.name, 160);
    const due = text(r.due, 10);
    if (!rName && !due) return [];
    if (!rName || !isDate(due)) throw new HttpError(400, 'Each report needs a name and a due date.');
    return [{ name: rName, due, submitted: r.submitted === true }];
  });
  return {
    id: text(b.id, 40) || newId(),
    name,
    type: ['bilateral', 'multilateral', 'core'].includes(type) ? type : 'bilateral',
    agreement: optText(b.agreement, 120),
    startYear: yearOrNull(b.startYear),
    endYear: yearOrNull(b.endYear),
    projects,
    reports: reports.sort((a, c) => (a.due < c.due ? -1 : 1)),
  };
}

const now = () => new Date().toISOString();

export function cleanCheck(b: Record<string, unknown>): IssueCheck {
  const key = text(b.key, 1000);
  if (!key) throw new HttpError(400, 'Which issue was checked?');
  return { id: text(b.id, 40) || newId(), key, note: text(b.note, 500), by: optText(b.by, 120), at: now() };
}

export function cleanCorrection(b: Record<string, unknown>): Correction {
  const project = text(b.project, 120);
  const cell = text(b.cell, 120);
  const value = numOrNull(b.value);
  const reason = text(b.reason, 500);
  if (!project || !/^[^!]+![A-Z]{1,3}\d{1,6}$/.test(cell)) throw new HttpError(400, 'Which figure is being corrected?');
  if (value == null) throw new HttpError(400, 'Enter the correct number.');
  if (value < 0) throw new HttpError(400, 'The number can’t be negative.');
  if (!reason) throw new HttpError(400, 'Say why, or who confirmed it (e.g. "Confirmed by DRC CO by email, 22 Dec").');
  return {
    id: text(b.id, 40) || newId(),
    project,
    cell,
    label: text(b.label, 400),
    was: numOrNull(b.was),
    value,
    reason,
    by: optText(b.by, 120),
    at: now(),
  };
}

export function cleanVerification(b: Record<string, unknown>): Verification {
  const indicatorId = text(b.indicatorId, 120);
  const level = VERIFICATION_LEVELS.find((l) => l === b.level);
  if (!indicatorId) throw new HttpError(400, 'Which indicator?');
  if (!level) throw new HttpError(400, 'Choose how the figure was verified.');
  return { id: text(b.id, 40) || newId(), indicatorId, level, note: text(b.note, 500), by: optText(b.by, 120), at: now() };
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
  const kind = PHOTO_KINDS.find((k) => k === b.kind) ?? null;
  return { caption: text(b.caption, 300), kind, countryId: text(b.countryId, 80) || null, projectId: text(b.projectId, 80) || null, date: text(b.date, 10) || null };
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
export function applyItem(m: Manual, kind: ItemKind, method: string, id: string | undefined, b: Record<string, unknown>) {
  m.verifications ??= [];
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
  else if (kind === 'donors') saved = { ...cleanDonor(b) };
  else if (kind === 'checks') {
    const c = cleanCheck(b);
    // One check per issue: checking it again replaces the note.
    saved = { ...c, id: m.checks.find((x) => x.key === c.key)?.id ?? c.id };
  } else if (kind === 'corrections') {
    const c = cleanCorrection(b);
    // One correction per cell: correcting it again replaces the earlier one.
    saved = { ...c, id: m.corrections.find((x) => x.project === c.project && x.cell === c.cell)?.id ?? c.id };
  } else if (kind === 'verifications') {
    const v = cleanVerification(b);
    // One per country indicator: setting it again replaces the earlier one.
    saved = { ...v, id: m.verifications!.find((x) => x.indicatorId === v.indicatorId)?.id ?? v.id };
  } else {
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
  addPlannedProjects(ds);
  for (const c of ds.countries ?? []) c.risks = m.risks.filter((r) => r.countryId === c.id);
  for (const p of ds.projects ?? []) p.focalPoint = m.contacts.projects[p.id] ?? null;
  if (m.contacts.portfolio && ds.portfolio) ds.portfolio.focalPoint = m.contacts.portfolio;
  ds.sites = m.sites;
  ds.photos = m.photos.map(({ file, ...p }) => ({ ...p, url: `${photoBase}${file}` }));
  if (m.donors.length > 0) mergeDonors(ds, m.donors);
  mergeVerifications(ds, m.verifications ?? []);
  return ds;
}

/**
 * Each country indicator gets its verification. A project KPI shows a level only when all
 * its countries with results share it; otherwise it says how many are verified.
 */
function mergeVerifications(ds: Record<string, any>, verifications: Verification[]) {
  const byId = new Map(verifications.map((v) => [v.indicatorId, v]));
  for (const o of ds.outputs ?? []) {
    for (const c of o.byCountry ?? []) {
      for (const i of c.indicators ?? []) {
        const v = byId.get(i.id);
        i.verification = v ? { id: v.id, level: v.level, note: v.note, by: v.by ?? null, at: v.at } : null;
      }
    }
    for (const k of o.indicators ?? []) {
      const children = (o.byCountry ?? []).flatMap((c: any) => (c.indicators ?? []).filter((i: any) => i.projectIndicatorId === k.id && i.validation !== 'missing'));
      const levels = children.map((i: any) => i.verification?.level ?? null);
      const verified = levels.filter(Boolean).length;
      k.verification = verified > 0 && verified === levels.length && new Set(levels).size === 1 ? { id: null, level: levels[0], note: '', by: null, at: null } : null;
      k.verifiedCountries = children.length > 0 ? { verified, of: children.length } : null;
    }
  }
}

/** A report's status on the funding pages: due = within the next 30 days. */
function reportStatus(r: Donor['reports'][number], today: string, soon: string) {
  if (r.submitted) return 'submitted';
  if (r.due < today) return 'overdue';
  return r.due <= soon ? 'due' : 'upcoming';
}

/**
 * Donors from the form become the dataset's funding sources (types.ts FundingSource).
 * Only contributions and reports are known: spending by donor, pillar or output isn't,
 * and how results are credited to a donor is still to be agreed, so those stay empty.
 */
function mergeDonors(ds: Record<string, any>, donors: Donor[]) {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const soon = new Date(now.getTime() + 30 * 864e5).toISOString().slice(0, 10);
  const projectsById = new Map<string, any>((ds.projects ?? []).map((p: any) => [p.id, p]));
  const sum = (xs: (number | null)[]) => (xs.some((x) => x != null) ? xs.reduce<number>((s, x) => s + (x ?? 0), 0) : null);

  ds.fundingSources = donors.map((d) => {
    const projects = d.projects.map((p) => ({ projectId: p.projectId, amount: p.amount, countryIds: projectsById.get(p.projectId)?.countryIds ?? [] }));
    return {
      id: d.id,
      name: d.name,
      type: d.type,
      agreement: d.agreement ?? null,
      startYear: d.startYear,
      endYear: d.endYear,
      contribution: sum(d.projects.map((p) => p.amount)),
      expenditure: null,
      attributionRule: null,
      projects,
      byCountry: [...new Set(projects.flatMap((p) => p.countryIds as string[]))].map((countryId) => ({ countryId, amount: null })),
      byPillar: [],
      byOutput: [],
      obligations: d.reports.map((r) => ({ name: r.name, due: r.due, status: reportStatus(r, today, soon) })),
      peopleReached: null,
      outputsOnTrack: null,
      outputsTotal: null,
    };
  });

  // Each project: who funds it, and the next report it owes.
  for (const p of ds.projects ?? []) {
    const funders = donors.filter((d) => d.projects.some((x) => x.projectId === p.id));
    p.fundingSourceIds = funders.map((d) => d.id);
    const next = funders.flatMap((d) => d.reports.filter((r) => !r.submitted)).sort((a, b) => (a.due < b.due ? -1 : 1))[0];
    p.nextReportDue = next?.due ?? null;
  }
  if (ds.portfolio) {
    ds.portfolio.deadlines = donors
      .flatMap((d) => d.reports.filter((r) => !r.submitted).map((r) => ({ label: `${d.name}: ${r.name}`, date: r.due })))
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .slice(0, 5);
  }
}

// ---- Spreadsheet downloads (Update data page) --------------------------------

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The example's file name: different from the real one, so it can't be mistaken for it. */
export const exampleName = (name: string) => `EXAMPLE - ${name}`;
export const isExampleName = (name: string) => /^EXAMPLE\b/i.test(name);
/** Same wording as pipeline/reader.py and api/process.py. */
export const EXAMPLE_REFUSED =
  'This is the example file: its numbers are made up. Press “Download” on the Update data page to get the real spreadsheet, fill that in, and upload it.';

/** Headers that make the browser save the file under its own name. */
export function attachmentHeaders(name: string): Record<string, string> {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return {
    'Content-Type': XLSX_TYPE,
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'Cache-Control': 'no-store',
  };
}
