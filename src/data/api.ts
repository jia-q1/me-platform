/**
 * THE DATA LAYER. Every screen gets its data through the functions in this file and
 * nowhere else. The screens don't care where the data comes from, only that it is
 * shaped like the types in ./types.ts.
 *
 * Four sources:
 *  - 'mock': the sample data in ./mock.ts. Used by `npm run dev`.
 *  - 'file': the real tracker data written by the pipeline to data/out/dataset.json.
 *    Only with `npm run dev:data`, on your own computer: the dev server hands the
 *    file to the browser (see vite.config.ts). It is never part of a build.
 *  - 'online': the published site. The data published on the "Update data" page, from
 *    /api/data (server/online.ts), after sign-in. Until something is published, the
 *    sample data is shown with a note saying so.
 *  - 'api': a future server. Set VITE_DATA_SOURCE=api and VITE_API_BASE_URL (see
 *    .env.example) and fill in the fetch paths below.
 *
 * All functions are async on purpose, so changing the source needs no changes in the
 * components.
 */
import * as mock from './mock';
import { guessUnit } from '../lib/indicators';
import type {
  AnalyticsTool,
  Country,
  Dataset,
  FundingSource,
  Output,
  OutputCountryResult,
  Photo,
  PortfolioSummary,
  Project,
  Site,
} from './types';

type Source = 'mock' | 'file' | 'online' | 'api';

const SOURCE: Source =
  (import.meta.env.VITE_DATA_SOURCE as Source | undefined) ??
  (import.meta.env.MODE === 'localdata' ? 'file' : import.meta.env.PROD ? 'online' : 'mock');
const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

/** Where the dev server serves the pipeline's output in 'file' mode. */
export const LOCAL_DATA_URL = '/local-data/dataset.json';

async function fromApi<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { credentials: 'include' });
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
  return (await res.json()) as T;
}

/** Small delay so loading states are visible during development. */
const tick = <T,>(value: T): Promise<T> => new Promise((r) => setTimeout(() => r(value), 80));

const mockData: Dataset = {
  generatedAt: 'sample',
  portfolio: mock.portfolio,
  projects: mock.projects,
  outputs: mock.outputs,
  countries: mock.countries,
  sites: mock.sites,
  fundingSources: mock.fundingSources,
  analyticsTools: mock.analyticsTools,
};

/** Where the published site gets its data in 'online' mode. */
export const ONLINE_DATA_URL = '/api/data';

let fileData: Promise<Dataset> | null = null;
/** 'online' only: true when nothing has been published yet and the sample data is shown. */
let showingSample = SOURCE === 'mock';

/** The whole dataset, for the 'mock', 'file' and 'online' sources. Loaded once. */
function store(): Promise<Dataset> {
  if (SOURCE === 'mock' || SOURCE === 'api') return tick(mockData);
  fileData ??=
    SOURCE === 'file'
      ? fetch(LOCAL_DATA_URL).then(async (res) => {
          if (!res.ok) throw new Error('No local data found. Run `npm run data` first, then restart `npm run dev:data`.');
          return withUnits((await res.json()) as Dataset);
        })
      : fetch(ONLINE_DATA_URL, { cache: 'no-store' }).then(async (res) => {
          const isJson = (res.headers.get('content-type') ?? '').includes('json');
          if (res.status === 404 || !isJson) {
            showingSample = true; // nothing published yet
            return mockData;
          }
          if (!res.ok) throw new Error(`Couldn't load the data (${res.status}). Try again in a moment.`);
          showingSample = false;
          return withUnits((await res.json()) as Dataset);
        });
  return fileData;
}

/** Fills in the unit of each real indicator where the title doesn't give one (guessUnit). */
function withUnits(ds: Dataset): Dataset {
  for (const o of ds.outputs) {
    for (const i of o.indicators) i.unit = guessUnit(i);
    for (const c of o.byCountry) for (const i of c.indicators) i.unit = guessUnit(i);
  }
  return ds;
}

/** After an update or a form save: load the data again on the next request. */
export function reloadData() {
  fileData = null;
}

const useApi = SOURCE === 'api';

export async function getPortfolio(): Promise<PortfolioSummary> {
  return useApi ? fromApi('/portfolio') : (await store()).portfolio;
}

export async function listProjects(): Promise<Project[]> {
  return useApi ? fromApi('/projects') : (await store()).projects;
}

export async function getProject(id: string): Promise<Project | null> {
  if (useApi) return fromApi(`/projects/${id}`);
  return (await store()).projects.find((p) => p.id === id) ?? null;
}

export async function listOutputs(projectId?: string): Promise<Output[]> {
  if (useApi) return fromApi(projectId ? `/projects/${projectId}/outputs` : '/outputs');
  const { outputs } = await store();
  return projectId ? outputs.filter((o) => o.projectId === projectId) : outputs;
}

export async function getOutput(id: string): Promise<Output | null> {
  if (useApi) return fromApi(`/outputs/${id}`);
  return (await store()).outputs.find((o) => o.id === id) ?? null;
}

export async function listCountries(): Promise<Country[]> {
  return useApi ? fromApi('/countries') : (await store()).countries;
}

export async function getCountry(id: string): Promise<Country | null> {
  if (useApi) return fromApi(`/countries/${id}`);
  return (await store()).countries.find((c) => c.id === id) ?? null;
}

/** Every output delivered in a country, with that country's results. */
export async function listOutputsInCountry(countryId: string): Promise<{ output: Output; result: OutputCountryResult }[]> {
  if (useApi) return fromApi(`/countries/${countryId}/outputs`);
  return (await store()).outputs.flatMap((output) =>
    output.byCountry.filter((r) => r.countryId === countryId).map((result) => ({ output, result })),
  );
}

export async function listSites(filter: { countryId?: string; projectId?: string; outputId?: string } = {}): Promise<Site[]> {
  if (useApi) {
    const q = new URLSearchParams(Object.entries(filter).filter(([, v]) => v) as [string, string][]);
    return fromApi(`/sites?${q}`);
  }
  return (await store()).sites.filter(
    (s) =>
      (!filter.countryId || s.countryId === filter.countryId) &&
      (!filter.projectId || s.projectId === filter.projectId) &&
      (!filter.outputId || s.outputId === filter.outputId),
  );
}

export async function listFundingSources(): Promise<FundingSource[]> {
  return useApi ? fromApi('/funding-sources') : (await store()).fundingSources;
}

export async function getFundingSource(id: string): Promise<FundingSource | null> {
  if (useApi) return fromApi(`/funding-sources/${id}`);
  return (await store()).fundingSources.find((f) => f.id === id) ?? null;
}

export async function listPhotos(filter: { countryId?: string; projectId?: string } = {}): Promise<Photo[]> {
  if (useApi) {
    const q = new URLSearchParams(Object.entries(filter).filter(([, v]) => v) as [string, string][]);
    return fromApi(`/photos?${q}`);
  }
  return ((await store()).photos ?? []).filter(
    (p) => (!filter.countryId || p.countryId === filter.countryId) && (!filter.projectId || p.projectId === filter.projectId),
  );
}

export async function listAnalyticsTools(): Promise<AnalyticsTool[]> {
  if (useApi) return fromApi('/analytics-tools');
  // Not in the trackers yet, so the real-data preview keeps the built-in list.
  return (await store()).analyticsTools ?? mock.analyticsTools;
}

export const isLocalRealData = SOURCE === 'file';
export const isOnline = SOURCE === 'online';

/** Which data the pages are showing, for the banner at the top. */
export async function getDataMode(): Promise<'sample' | 'local' | 'online'> {
  if (SOURCE === 'file') return 'local';
  if (SOURCE !== 'online') return 'sample';
  await store().catch(() => null);
  return showingSample ? 'sample' : 'online';
}
