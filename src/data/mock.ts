/**
 * SAMPLE DATA. Every name and number here is made up so the screens have something
 * to show. Country names are placeholders ("Country A") on purpose; the coordinates
 * only give the map dots somewhere to sit.
 *
 * The *shape* follows the real project trackers (see pipeline/ and types.ts): each
 * project has its own outputs and KPIs, each country office reports its own version
 * of a KPI, targets are set separately for direct and indirect beneficiaries, and
 * results are monthly. Project-level figures are always the sum of the countries.
 *
 * When real data arrives this file is no longer used for the live app (see
 * src/data/api.ts), but keep it: it is handy for development and demos.
 */
import type {
  AnalyticsTool,
  BreakdownRow,
  Country,
  CountryIndicator,
  Demographics,
  FundingSource,
  GroupResult,
  Indicator,
  IndicatorKind,
  InfrastructureRow,
  Month,
  MonthPoint,
  Output,
  OutputCountryResult,
  PortfolioSummary,
  Project,
  ResultStatus,
  Site,
  Split,
  ValidationStatus,
  YesNo,
} from './types';

const M = 1_000_000;

/** The sample pretends this is the latest month reported. */
const SAMPLE_LAST_MONTH: Month = '2026-10';

// ---------------------------------------------------------------------------
// Results frameworks: each project has its own
// ---------------------------------------------------------------------------

interface KpiDef {
  code: string | null;
  title: string;
  /** 'direct-indirect' = people with both; 'direct-only' = people, direct only; false = not people. */
  people: 'direct-indirect' | 'direct-only' | false;
  /** Sample target for the whole project (for 'percent', the target percentage). */
  target: number;
  ref?: string;
  kind?: IndicatorKind;
  unit?: string;
  /** Left empty in the sample so the "no data" state appears. */
  sampleEmpty?: boolean;
}

interface OutputDef {
  number: number | null;
  title: string;
  kpis: KpiDef[];
  /** Index of the KPI whose target sizes the sample "Type of infrastructure" table. */
  infrastructureFrom?: number;
}

/**
 * REVIVE-style framework. KPI wording is from the Mural (docs/mural-notes.md); codes,
 * units and global framework (IRRF) refs are from the REVIVE 2 Results Framework sheet.
 * Targets are made up.
 */
const REVIVE_FRAMEWORK: OutputDef[] = [
  {
    number: 1,
    title: 'Community infrastructure',
    infrastructureFrom: 0,
    kpis: [
      { code: '1.1.2', title: 'Number of community infrastructure', people: false, target: 105, ref: 'A.3.2.1(c)' },
      { code: '1.1.3', title: 'Number of people benefitting from improved community infrastructure', people: 'direct-indirect', target: 40_000, ref: 'A.3.2.1(c)' },
      { code: '1.1.4', title: 'Number of people access clean and renewable energy', people: 'direct-indirect', target: 12_000, ref: 'A.3.2.1(c)' },
      { code: '1.1.5', title: 'Number of grids or networks rehabilitated', people: false, target: 12, ref: 'A.3.2.1(c)' },
      { code: '1.2.1.1', title: 'Volume of debris and solid waste cleared', people: false, target: 50_000, ref: 'A.3.2.1(b)', unit: 'tonnes' },
      { code: '1.2.1.2', title: 'Volume of debris recycled', people: false, target: 15_000, ref: 'A.3.2.1(b)', unit: 'tonnes' },
      { code: '1.2.2', title: 'Number of people benefitting from areas cleared', people: 'direct-only', target: 20_000, ref: 'A.3.2.1(b)' },
      { code: '1.2.3', title: 'Number of people benefitting from EORE', people: 'direct-indirect', target: 8_000, ref: 'A.3.2.1(b)' },
      { code: '1.2.4', title: 'UXO hazardous areas cleared', people: false, target: 300_000, ref: 'A.3.2.1(b)', unit: 'm²', sampleEmpty: true },
    ],
  },
  {
    number: 2,
    title: 'Local economies and livelihoods',
    kpis: [
      { code: '2.1', title: 'Number of people benefitting from emergency employment and/or cash-based assistance', people: 'direct-indirect', target: 18_000, ref: 'A.3.2.1(a)' },
      { code: '2.2.1', title: 'Number of productive assets and markets restored to operation', people: false, target: 60, ref: 'A.3.2.1(a)' },
      { code: '2.2.2', title: 'Number of people benefitting from productive units', people: 'direct-indirect', target: 6_000, ref: 'A.3.2.1(a)' },
      { code: '2.3.1', title: 'Number of households and micro- and small businesses supported to restore livelihoods', people: false, target: 900, ref: 'A.3.2.1(a)' },
      { code: '2.3.2', title: 'Number of people trained in essential economic skills', people: 'direct-indirect', target: 3_000, ref: 'A.3.2.1(a)' },
    ],
  },
  {
    number: 3,
    title: 'Local capacities for early recovery',
    kpis: [
      { code: '3.1', title: 'Number of people participating in community engagement processes for early recovery planning and implementation', people: 'direct-indirect', target: 6_000, ref: 'A.3.2.2' },
      { code: '3.2.1', title: 'Number of local officials and community leaders with strengthened capacities to support humanitarian response and recovery efforts', people: 'direct-indirect', target: 600, ref: 'A.3.2.2' },
      { code: '3.2.2', title: 'Number of people benefitting from civic and administrative services that facilitate crisis response and recovery', people: 'direct-indirect', target: 25_000, ref: 'A.3.2.2' },
    ],
  },
];

/** A second, differently organised framework, like the JSB tracker: no KPI codes, a cross-cutting section. */
const JSB_FRAMEWORK: OutputDef[] = [
  {
    number: 1,
    title: 'Rehabilitate infrastructure',
    infrastructureFrom: 1,
    kpis: [
      { code: null, title: 'Number of people benefiting from rehabilitated infrastructure', people: 'direct-indirect', target: 30_000, ref: 'A.3.2.1(c)' },
      { code: null, title: 'Number of infrastructure rehabilitated', people: false, target: 25, ref: 'A.3.2.1(c)' },
    ],
  },
  {
    number: 2,
    title: 'Revive local economy',
    kpis: [
      { code: null, title: 'Number of people benefiting from jobs and improved livelihoods', people: 'direct-indirect', target: 3_000, ref: 'A.3.2.1(a)' },
      { code: null, title: 'Number of MSMEs supported', people: false, target: 250, ref: 'A.3.2.1(a)' },
    ],
  },
  {
    number: 3,
    title: 'Governance for peace',
    kpis: [{ code: null, title: 'Number of people trained in conflict mediation, local governance or service delivery', people: 'direct-only', target: 260, ref: 'C.2.3' }],
  },
  {
    number: null,
    title: 'Cross-cutting (Gender)',
    kpis: [{ code: null, title: 'Number of women who reported increased capacity to take part in early recovery, livelihoods or peacebuilding', people: 'direct-only', target: 300, ref: 'C.2.3' }],
  },
];

// ---------------------------------------------------------------------------
// Helpers that build sample indicators
// ---------------------------------------------------------------------------

function monthsBetween(start: Month, end: Month): Month[] {
  const out: Month[] = [];
  let [y, m] = start.split('-').map(Number);
  const [ey, em] = end.split('-').map(Number);
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/** Months with results so far: from the start of the tracker until the sample's "today". */
function reportedMonths(period: { start: Month; end: Month }): Month[] {
  const last = period.end < SAMPLE_LAST_MONTH ? period.end : SAMPLE_LAST_MONTH;
  return period.start > last ? [] : monthsBetween(period.start, last);
}

/** Splits a total over n months, growing over time, in whole numbers that add up exactly. */
function spread(total: number | null, n: number): (number | null)[] {
  if (total == null) return Array(n).fill(null);
  const weights = Array.from({ length: n }, (_, i) => i + 1);
  const sum = weights.reduce((a, b) => a + b, 0);
  const parts = weights.map((w) => Math.floor((total * w) / sum));
  parts[n - 1] += total - parts.reduce((a, b) => a + b, 0);
  return parts;
}

const round = (v: number | null, f: number) => (v == null ? null : Math.round(v * f));
const scaleSplit = (s: Split, f: number): Split => ({ direct: round(s.direct, f), indirect: round(s.indirect, f) });
const noSplit: Split = { direct: null, indirect: null };

function addNullable(a: number | null, b: number | null): number | null {
  return a == null ? b : b == null ? a : a + b;
}
function sumSplits(list: Split[]): Split {
  return list.reduce<Split>((acc, s) => ({ direct: addNullable(acc.direct, s.direct), indirect: addNullable(acc.indirect, s.indirect) }), noSplit);
}

/** Female / male / youth shares used throughout the sample. Youth overlaps the other two. */
const GROUP_SHARES = { women: 0.52, men: 0.48, youth: 0.27 } as const;

function groups(target: Split, achieved: Split): { women: GroupResult; men: GroupResult; youth: GroupResult } {
  const g = (f: number): GroupResult => ({ target: scaleSplit(target, f), achieved: scaleSplit(achieved, f) });
  return { women: g(GROUP_SHARES.women), men: g(GROUP_SHARES.men), youth: g(GROUP_SHARES.youth) };
}

interface CountryPlan {
  countryId: string;
  /** This country's share of the project's targets. */
  share: number;
  /** Achieved so far as a share of target. */
  pace: number;
  budget: number;
  spentPct: number;
  status: ResultStatus;
  validation: ValidationStatus;
  /** Label of additional funding reported on its own rows (e.g. "Sudan (El Obeid)" in the real data). */
  additionalFunding?: string;
}

function countryIndicator(args: {
  id: string;
  plan: CountryPlan;
  projectIndicatorId: string | null;
  def: KpiDef;
  code: string | null;
  scale: number;
  months: Month[];
}): CountryIndicator {
  const { id, plan, def, months } = args;
  const kind = def.kind ?? 'number';
  const empty = plan.status === 'no-data' || def.sampleEmpty === true || months.length === 0;
  const status: ResultStatus = empty ? 'no-data' : plan.status;
  const validation: ValidationStatus = empty ? 'missing' : plan.validation;
  const common = {
    id,
    countryId: plan.countryId,
    projectIndicatorId: args.projectIndicatorId,
    code: args.code,
    frameworkRef: def.ref ?? null,
    title: def.title,
    kind,
    unit: def.unit ?? null,
    countsPeople: def.people !== false,
    status,
    validation,
  };

  if (kind === 'yes-no') {
    const achieved: YesNo = empty ? null : plan.pace >= 0.6 ? 'yes' : 'no';
    return { ...common, baseline: null, target: noSplit, achieved: noSplit, yesNo: { baseline: 'no', target: 'yes', achieved }, disaggregation: null, breakdown: [], monthly: [] };
  }
  if (kind === 'percent') {
    const achieved = empty ? null : Math.min(100, Math.round(def.target * plan.pace));
    return { ...common, baseline: 0, target: { direct: def.target, indirect: null }, achieved: { direct: achieved, indirect: null }, yesNo: null, disaggregation: null, breakdown: [], monthly: [] };
  }

  const tDirect = Math.max(1, Math.round(def.target * args.scale));
  const target: Split = { direct: tDirect, indirect: def.people === 'direct-indirect' ? Math.round(tDirect * 1.8) : null };
  const achieved: Split = empty ? noSplit : scaleSplit(target, plan.pace);
  const d = spread(achieved.direct, months.length);
  const ind = spread(achieved.indirect, months.length);
  const monthly: MonthPoint[] = empty ? [] : months.map((month, i) => ({ month, direct: d[i], indirect: ind[i] }));
  // The additional-funding row is the remainder, so the two rows always add up to the total.
  const rest = (total: Split, part: Split): Split => ({
    direct: total.direct == null || part.direct == null ? null : total.direct - part.direct,
    indirect: total.indirect == null || part.indirect == null ? null : total.indirect - part.indirect,
  });
  const originalTarget = scaleSplit(target, 0.7);
  const originalAchieved = scaleSplit(achieved, 0.7);
  const breakdown: BreakdownRow[] = plan.additionalFunding
    ? [
        { label: 'Original funding', group: 'funding', target: originalTarget, achieved: originalAchieved },
        { label: plan.additionalFunding, group: 'funding', target: rest(target, originalTarget), achieved: rest(achieved, originalAchieved) },
      ]
    : [];
  return {
    ...common,
    baseline: 0,
    target,
    achieved,
    yesNo: null,
    disaggregation: def.people === false ? null : groups(target, achieved),
    breakdown,
    monthly,
  };
}

const STATUS_ORDER: ResultStatus[] = ['behind', 'on-track', 'no-data'];
const VALIDATION_ORDER: ValidationStatus[] = ['missing', 'awaiting', 'validated'];

/** Worst status among the countries that reported; no-data only if none reported. */
function rollStatus(list: ResultStatus[]): ResultStatus {
  return STATUS_ORDER.find((s) => list.includes(s)) ?? 'no-data';
}
function rollValidation(list: ValidationStatus[]): ValidationStatus {
  return VALIDATION_ORDER.find((s) => list.includes(s)) ?? 'missing';
}

/** A project indicator: the sum of the country indicators that roll up to it. */
function rollUp(id: string, def: KpiDef, children: CountryIndicator[]): Indicator {
  const kind = def.kind ?? 'number';
  const monthMap = new Map<Month, MonthPoint>();
  for (const c of children) {
    for (const p of c.monthly) {
      const m = monthMap.get(p.month) ?? { month: p.month, direct: null, indirect: null };
      monthMap.set(p.month, { month: p.month, direct: addNullable(m.direct, p.direct), indirect: addNullable(m.indirect, p.indirect) });
    }
  }
  const withDisagg = children.filter((c) => c.disaggregation);
  const sumGroup = (k: 'women' | 'men' | 'youth'): GroupResult => ({
    target: sumSplits(withDisagg.map((c) => c.disaggregation![k].target)),
    achieved: sumSplits(withDisagg.map((c) => c.disaggregation![k].achieved)),
  });
  return {
    id,
    code: def.code,
    frameworkRef: def.ref ?? null,
    title: def.title,
    kind,
    unit: def.unit ?? null,
    countsPeople: def.people !== false,
    baseline: 0,
    target: sumSplits(children.map((c) => c.target)),
    achieved: sumSplits(children.map((c) => c.achieved)),
    yesNo: null,
    disaggregation: withDisagg.length ? { women: sumGroup('women'), men: sumGroup('men'), youth: sumGroup('youth') } : null,
    breakdown: [],
    monthly: [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
    status: rollStatus(children.filter((c) => c.status !== 'no-data').map((c) => c.status)),
    validation: rollValidation(children.map((c) => c.validation)),
  };
}

// ---------------------------------------------------------------------------
// Countries
// ---------------------------------------------------------------------------

function demo(total: number): Demographics {
  return {
    total,
    women: Math.round(total * GROUP_SHARES.women),
    men: Math.round(total * GROUP_SHARES.men),
    youth: Math.round(total * GROUP_SHARES.youth),
  };
}

const noDemographics: Demographics = { total: null, women: null, men: null, youth: null };

export const countries: Country[] = [
  {
    id: 'country-a',
    name: 'Country A',
    region: 'Arab States',
    iso3: null,
    position: { lat: 33, lng: 44 },
    submission: 'submitted',
    lastSubmittedQuarter: 'Q3 2026',
    projectIds: ['revive-1', 'global-jsb', 'stabilization'],
    budget: 6.4 * M,
    expenditure: 3.9 * M,
    setAsideAllocation: 1.2 * M,
    risks: [
      { id: 'r1', title: 'Access constraints in northern districts', level: 'high', owner: 'CO Programme Lead', mitigation: 'Work through local partners', nextReview: '2026-12-01' },
      { id: 'r2', title: 'Procurement delays for construction materials', level: 'medium', owner: 'CO Operations', mitigation: 'Framework agreements', nextReview: '2026-12-15' },
    ],
    demographics: demo(48_200),
  },
  {
    id: 'country-b',
    name: 'Country B',
    region: 'Africa',
    iso3: null,
    position: { lat: 13, lng: -10 },
    submission: 'submitted',
    lastSubmittedQuarter: 'Q3 2026',
    projectIds: ['revive-1', 'revive-2'],
    budget: 5.1 * M,
    expenditure: 3.6 * M,
    setAsideAllocation: 0.8 * M,
    risks: [{ id: 'r3', title: 'Currency depreciation reducing purchasing power', level: 'medium' }],
    demographics: demo(36_900),
  },
  {
    id: 'country-c',
    name: 'Country C',
    region: 'Asia and the Pacific',
    iso3: null,
    position: { lat: 23, lng: 90 },
    submission: 'late',
    lastSubmittedQuarter: 'Q2 2026',
    projectIds: ['global-jsb', 'funding-windows'],
    budget: 3.8 * M,
    expenditure: 1.7 * M,
    setAsideAllocation: 0.5 * M,
    risks: [{ id: 'r4', title: 'Flood season disrupting site access', level: 'high' }],
    demographics: demo(21_400),
  },
  {
    id: 'country-d',
    name: 'Country D',
    region: 'Africa',
    iso3: null,
    position: { lat: 9, lng: 39 },
    submission: 'missing',
    lastSubmittedQuarter: 'Q1 2026',
    projectIds: ['revive-1'],
    budget: 2.9 * M,
    expenditure: 1.1 * M,
    setAsideAllocation: null,
    risks: [{ id: 'r5', title: 'Election-related insecurity', level: 'high' }],
    demographics: demo(12_700),
  },
  {
    id: 'country-e',
    name: 'Country E',
    region: 'Latin America and the Caribbean',
    iso3: null,
    position: { lat: 12, lng: -73 },
    submission: 'submitted',
    lastSubmittedQuarter: 'Q3 2026',
    projectIds: ['funding-windows', 'stabilization'],
    budget: 4.2 * M,
    expenditure: 2.8 * M,
    setAsideAllocation: 0.6 * M,
    risks: [{ id: 'r6', title: 'Partner capacity turnover', level: 'low' }],
    demographics: demo(27_300),
  },
];

// ---------------------------------------------------------------------------
// Sites (map points)
// ---------------------------------------------------------------------------

export const sites: Site[] = [
  { id: 's1', name: 'Site 1', countryId: 'country-a', projectId: 'revive-1', outputId: 'revive-1-o1', lat: 33.3, lng: 44.4, peopleReached: 14_200 },
  { id: 's2', name: 'Site 2', countryId: 'country-a', projectId: 'revive-1', outputId: 'revive-1-o2', lat: 36.2, lng: 43.1, peopleReached: 9_800 },
  { id: 's3', name: 'Site 3', countryId: 'country-a', projectId: 'stabilization', outputId: 'stabilization-o1', lat: 30.5, lng: 47.8, peopleReached: 6_300 },
  { id: 's4', name: 'Site 4', countryId: 'country-b', projectId: 'revive-1', outputId: 'revive-1-o1', lat: 12.6, lng: -8.0, peopleReached: 11_500 },
  { id: 's5', name: 'Site 5', countryId: 'country-b', projectId: 'revive-2', outputId: 'revive-2-o1', lat: 14.7, lng: -17.4, peopleReached: 8_100 },
  { id: 's6', name: 'Site 6', countryId: 'country-c', projectId: 'global-jsb', outputId: 'global-jsb-o3', lat: 23.8, lng: 90.4, peopleReached: 7_900 },
  { id: 's7', name: 'Site 7', countryId: 'country-d', projectId: 'revive-1', outputId: 'revive-1-o3', lat: 9.0, lng: 38.7, peopleReached: 5_200 },
  { id: 's8', name: 'Site 8', countryId: 'country-e', projectId: 'funding-windows', outputId: 'funding-windows-o2', lat: 18.5, lng: -72.3, peopleReached: 10_400 },
  { id: 's9', name: 'Site 9', countryId: 'country-e', projectId: 'stabilization', outputId: 'stabilization-o3', lat: 4.7, lng: -74.1, peopleReached: 6_700 },
  { id: 's10', name: 'Site 10', countryId: 'country-a', projectId: 'global-jsb', outputId: 'global-jsb-o1', lat: 35.5, lng: 45.4, peopleReached: 4_600 },
];

// ---------------------------------------------------------------------------
// Outputs
// ---------------------------------------------------------------------------

/** Tracker months of each sample project. */
const PERIODS: Record<string, { start: Month; end: Month }> = {
  'revive-1': { start: '2025-06', end: '2026-06' },
  'revive-2': { start: '2026-07', end: '2027-07' },
  'global-jsb': { start: '2026-04', end: '2027-04' },
  'funding-windows': { start: '2026-01', end: '2026-12' },
  stabilization: { start: '2025-10', end: '2026-09' },
};

/** A country indicator reported under "Others": it doesn't roll up to a project indicator. */
interface OtherDef {
  countryId: string;
  def: KpiDef;
}

/** Sample breakdown of an infrastructure output, sized from one KPI's target and the output's expenditure. */
function infrastructureRows(plannedTotal: number, pct: number, expenditure: number): InfrastructureRow[] {
  const types: [type: string, share: number][] = [
    ['Markets', 0.12],
    ['Roads and access', 0.28],
    ['Water points', 0.42],
    ['Health facilities', 0.08],
    ['Schools', 0.1],
  ];
  return types.map(([type, share]) => {
    const planned = Math.round(plannedTotal * share);
    return { type, planned, completed: Math.round(planned * pct), spent: Math.round(expenditure * share) };
  });
}

function output(
  projectId: string,
  framework: OutputDef[],
  index: number,
  status: ResultStatus,
  budget: number,
  expenditure: number,
  plans: CountryPlan[],
  others: OtherDef[] = [],
): Output {
  const def = framework[index];
  const id = `${projectId}-o${index + 1}`;
  const months = reportedMonths(PERIODS[projectId]);
  const totalShare = plans.reduce((s, p) => s + p.share, 0);

  const byCountry: OutputCountryResult[] = plans.map((plan, ci) => {
    const rolled = def.kpis.map((kpi, ki) =>
      countryIndicator({
        id: `${id}-${plan.countryId}-k${ki + 1}`,
        plan,
        projectIndicatorId: `${id}-k${ki + 1}`,
        def: kpi,
        // Country offices number their own indicators; the sample uses a simple local scheme.
        code: `${index + 1}.${ki + 1}`,
        scale: plan.share / totalShare,
        months,
      }),
    );
    const own = others
      .filter((o) => o.countryId === plan.countryId)
      .map((o, oi) => countryIndicator({ id: `${id}-${plan.countryId}-x${oi + 1}`, plan, projectIndicatorId: null, def: o.def, code: o.def.code, scale: 1, months }));
    return {
      outputId: id,
      countryId: plan.countryId,
      budget: plan.budget,
      expenditure: Math.round(plan.budget * plan.spentPct),
      status: plan.status,
      validation: plan.validation,
      quantumOutputId: `000${12345 + ci}`,
      indicators: [...rolled, ...own],
    };
  });

  const indicators = def.kpis.map((kpi, ki) => {
    const kid = `${id}-k${ki + 1}`;
    return rollUp(kid, kpi, byCountry.flatMap((r) => r.indicators.filter((i) => i.projectIndicatorId === kid)));
  });

  const infra = def.infrastructureFrom != null ? indicators[def.infrastructureFrom] : null;
  return {
    id,
    projectId,
    number: def.number,
    title: def.title,
    pillar: def.title,
    status,
    budget,
    expenditure,
    indicators,
    infrastructure: infra ? infrastructureRows(infra.target.direct ?? 0, (infra.achieved.direct ?? 0) / (infra.target.direct || 1), expenditure) : [],
    byCountry,
  };
}

/** Shorthand for a country plan. */
function plan(countryId: string, share: number, pace: number, budget: number, spentPct: number, status: ResultStatus, validation: ValidationStatus, additionalFunding?: string): CountryPlan {
  return { countryId, share, pace, budget, spentPct, status, validation, additionalFunding };
}

export const outputs: Output[] = [
  // REVIVE I: tracker June 2025 – June 2026, finished.
  output('revive-1', REVIVE_FRAMEWORK, 0, 'behind', 2.6 * M, 1.2 * M, [
    plan('country-a', 0.55, 0.4, 1.5 * M, 0.5, 'behind', 'validated'),
    plan('country-b', 0.45, 0.35, 1.1 * M, 0.42, 'behind', 'awaiting'),
  ]),
  output('revive-1', REVIVE_FRAMEWORK, 1, 'on-track', 3.2 * M, 2.1 * M, [
    plan('country-a', 0.5, 0.92, 1.4 * M, 0.68, 'on-track', 'validated'),
    plan('country-b', 0.33, 0.85, 1.1 * M, 0.64, 'on-track', 'awaiting'),
    plan('country-d', 0.17, 0, 0.7 * M, 0.4, 'no-data', 'missing'),
  ]),
  output('revive-1', REVIVE_FRAMEWORK, 2, 'on-track', 1.4 * M, 0.9 * M, [
    plan('country-a', 0.5, 0.95, 0.6 * M, 0.7, 'on-track', 'validated'),
    plan('country-d', 0.5, 0, 0.8 * M, 0.55, 'no-data', 'missing'),
  ]),

  // REVIVE II: tracker July 2026 – July 2027, just started. Country B has additional funding on separate rows.
  output('revive-2', REVIVE_FRAMEWORK, 0, 'on-track', 1.8 * M, 0.4 * M, [plan('country-b', 1, 0.22, 1.8 * M, 0.22, 'on-track', 'awaiting', 'Additional funding (northern area)')]),
  output('revive-2', REVIVE_FRAMEWORK, 1, 'on-track', 1.2 * M, 0.3 * M, [plan('country-b', 1, 0.2, 1.2 * M, 0.25, 'on-track', 'awaiting', 'Additional funding (northern area)')]),

  // JSB-style project: April 2026 – April 2027, its own outputs, plus indicators reported under "Others".
  output('global-jsb', JSB_FRAMEWORK, 0, 'behind', 1.1 * M, 0.4 * M, [
    plan('country-a', 0.6, 0.3, 0.6 * M, 0.35, 'behind', 'validated'),
    plan('country-c', 0.4, 0.25, 0.5 * M, 0.3, 'behind', 'awaiting'),
  ]),
  output(
    'global-jsb',
    JSB_FRAMEWORK,
    1,
    'on-track',
    0.8 * M,
    0.3 * M,
    [plan('country-a', 0.3, 0.55, 0.3 * M, 0.4, 'on-track', 'validated'), plan('country-c', 0.7, 0.5, 0.5 * M, 0.35, 'on-track', 'awaiting')],
    [
      { countryId: 'country-c', def: { code: '1.1', title: 'Gender responsive conflict analysis completed', people: false, target: 1, kind: 'yes-no' } },
      { countryId: 'country-c', def: { code: '1.4', title: 'Percentage of programme beneficiaries reporting an improvement in their income', people: false, target: 80, kind: 'percent' } },
    ],
  ),
  output(
    'global-jsb',
    JSB_FRAMEWORK,
    2,
    'behind',
    0.4 * M,
    0.1 * M,
    [plan('country-a', 0.5, 0.2, 0.2 * M, 0.25, 'behind', 'validated'), plan('country-c', 0.5, 0.45, 0.2 * M, 0.3, 'on-track', 'awaiting')],
    [{ countryId: 'country-a', def: { code: '3.1.2.1', title: 'Square metres of hazardous area released', people: false, target: 500_000, unit: 'm²' } }],
  ),
  output('global-jsb', JSB_FRAMEWORK, 3, 'on-track', 0.1 * M, 0.04 * M, [
    plan('country-a', 0.5, 0.5, 0.05 * M, 0.4, 'on-track', 'validated'),
    plan('country-c', 0.5, 0.45, 0.05 * M, 0.4, 'on-track', 'awaiting'),
  ]),

  // Other sample projects, reusing the REVIVE-style framework.
  output('funding-windows', REVIVE_FRAMEWORK, 1, 'on-track', 3.6 * M, 2.5 * M, [
    plan('country-c', 0.5, 0.75, 1.8 * M, 0.7, 'on-track', 'validated'),
    plan('country-e', 0.5, 0.7, 1.8 * M, 0.68, 'on-track', 'validated'),
  ]),
  output('stabilization', REVIVE_FRAMEWORK, 0, 'on-track', 1.7 * M, 1.1 * M, [
    plan('country-a', 0.5, 0.9, 0.85 * M, 0.65, 'on-track', 'validated'),
    plan('country-e', 0.5, 0.85, 0.85 * M, 0.62, 'on-track', 'validated'),
  ]),
  output('stabilization', REVIVE_FRAMEWORK, 2, 'behind', 2.4 * M, 0.8 * M, [
    plan('country-a', 0.5, 0.4, 1.2 * M, 0.35, 'behind', 'validated'),
    plan('country-e', 0.5, 0.3, 1.2 * M, 0.33, 'behind', 'awaiting'),
  ]),
];

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

function outputIdsFor(projectId: string) {
  return outputs.filter((o) => o.projectId === projectId).map((o) => o.id);
}

export const projects: Project[] = [
  {
    id: 'revive-1',
    name: 'REVIVE I',
    quantumId: '00134567',
    startYear: 2025,
    endYear: 2026,
    reportingPeriod: PERIODS['revive-1'],
    pillar: 'Local economies and livelihoods',
    status: 'on-track',
    fundingSourceIds: ['rok', 'cb-set-aside'],
    countryIds: ['country-a', 'country-b', 'country-d'],
    outputIds: outputIdsFor('revive-1'),
    budget: 7.2 * M,
    expenditure: 4.2 * M,
    nextReportDue: '2027-01-31',
    demographics: demo(52_400),
  },
  {
    id: 'revive-2',
    name: 'REVIVE II',
    quantumId: '00145678',
    startYear: 2026,
    endYear: 2029,
    reportingPeriod: PERIODS['revive-2'],
    pillar: 'Community infrastructure',
    status: 'on-track',
    fundingSourceIds: ['rok'],
    countryIds: ['country-b'],
    outputIds: outputIdsFor('revive-2'),
    budget: 3.0 * M,
    expenditure: 0.7 * M,
    nextReportDue: '2027-02-15',
    demographics: demo(6_100),
  },
  {
    id: 'global-jsb',
    name: 'JSB Global Project',
    quantumId: '00151234',
    startYear: 2026,
    endYear: 2027,
    reportingPeriod: PERIODS['global-jsb'],
    pillar: 'Local capacities for early recovery',
    status: 'behind',
    fundingSourceIds: ['japan'],
    countryIds: ['country-a', 'country-c'],
    outputIds: outputIdsFor('global-jsb'),
    budget: 2.4 * M,
    expenditure: 0.84 * M,
    nextReportDue: '2026-12-15',
    demographics: demo(9_600),
  },
  {
    id: 'funding-windows',
    name: 'Funding Windows',
    quantumId: '00122334',
    startYear: 2026,
    endYear: 2026,
    reportingPeriod: PERIODS['funding-windows'],
    pillar: 'Local economies and livelihoods',
    status: 'on-track',
    fundingSourceIds: ['donor-4', 'cb-set-aside'],
    countryIds: ['country-c', 'country-e'],
    outputIds: outputIdsFor('funding-windows'),
    budget: 3.6 * M,
    expenditure: 2.5 * M,
    nextReportDue: '2027-03-31',
    demographics: demo(21_000),
  },
  {
    id: 'stabilization',
    name: 'Stabilization',
    quantumId: '00119876',
    startYear: 2025,
    endYear: 2026,
    reportingPeriod: PERIODS.stabilization,
    pillar: 'Local capacities for early recovery',
    status: 'behind',
    fundingSourceIds: ['donor-3', 'donor-5'],
    countryIds: ['country-a', 'country-e'],
    outputIds: outputIdsFor('stabilization'),
    budget: 4.1 * M,
    expenditure: 1.9 * M,
    nextReportDue: '2027-01-15',
    demographics: demo(24_500),
  },
  {
    id: 'project-6',
    name: 'Project 6',
    quantumId: null,
    startYear: null,
    endYear: null,
    reportingPeriod: null,
    pillar: 'Community infrastructure',
    status: 'no-data',
    fundingSourceIds: [],
    countryIds: [],
    outputIds: [],
    budget: null,
    expenditure: null,
    nextReportDue: null,
    demographics: noDemographics,
  },
];

// ---------------------------------------------------------------------------
// Funding sources
// ---------------------------------------------------------------------------

export const fundingSources: FundingSource[] = [
  {
    id: 'rok',
    name: 'Republic of Korea',
    type: 'bilateral',
    agreement: 'AGR-2024-017',
    startYear: 2025,
    endYear: 2029,
    contribution: 8.0 * M,
    expenditure: 4.6 * M,
    attributionRule: null,
    projects: [
      { projectId: 'revive-1', amount: 5.0 * M, countryIds: ['country-a', 'country-d'] },
      { projectId: 'revive-2', amount: 3.0 * M, countryIds: ['country-b'] },
    ],
    byCountry: [
      { countryId: 'country-a', amount: 2.4 * M },
      { countryId: 'country-b', amount: 1.5 * M },
      { countryId: 'country-d', amount: 0.7 * M },
    ],
    byPillar: [
      { pillar: 'Community infrastructure', amount: 1.6 * M },
      { pillar: 'Local economies and livelihoods', amount: 2.3 * M },
      { pillar: 'Local capacities for early recovery', amount: 0.7 * M },
    ],
    byOutput: [
      { label: 'Community infrastructure', amount: 1.6 * M },
      { label: 'Local economies and livelihoods', amount: 2.3 * M },
      { label: 'Local capacities for early recovery', amount: 0.7 * M },
    ],
    obligations: [
      { name: 'Interim narrative and financial report', due: '2026-12-31', status: 'due' },
      { name: 'Annual report', due: '2026-03-31', status: 'submitted' },
      { name: 'Final report', due: '2029-06-30', status: 'upcoming' },
    ],
    peopleReached: 51_300,
    outputsOnTrack: 4,
    outputsTotal: 5,
  },
  fundingSimple('japan', 'Japan', 'bilateral', 2.4 * M, 0.84 * M, ['global-jsb'], ['country-a', 'country-c']),
  fundingSimple('donor-3', 'Donor 3', 'bilateral', 2.5 * M, 1.2 * M, ['stabilization'], ['country-a']),
  fundingSimple('donor-4', 'Donor 4', 'multilateral', 2.0 * M, 1.4 * M, ['funding-windows'], ['country-c', 'country-e']),
  fundingSimple('donor-5', 'Donor 5', 'multilateral', 1.6 * M, 0.7 * M, ['stabilization'], ['country-e']),
  fundingSimple('cb-set-aside', 'Crisis Bureau set-aside', 'core', 10.0 * M, 3.1 * M, ['revive-1', 'funding-windows'], ['country-a', 'country-b', 'country-c', 'country-e']),
];

function fundingSimple(
  id: string,
  name: string,
  type: FundingSource['type'],
  contribution: number,
  expenditure: number,
  projectIds: string[],
  countryIds: string[],
): FundingSource {
  const share = 1 / countryIds.length;
  // Split spending across the outputs these projects have, in proportion to budget.
  // Outputs differ between projects, so they're grouped by title.
  const funded = outputs.filter((o) => projectIds.includes(o.projectId));
  const fundedBudget = funded.reduce((sum, o) => sum + (o.budget ?? 0), 0);
  const byTitle = new Map<string, number>();
  for (const o of funded) byTitle.set(o.title, (byTitle.get(o.title) ?? 0) + (o.budget ?? 0));
  const perOutput = [...byTitle].map(([title, budget]) => ({ title, amount: Math.round((expenditure * budget) / fundedBudget) })).filter((o) => o.amount > 0);
  return {
    id,
    name,
    type,
    agreement: null,
    startYear: 2025,
    endYear: 2027,
    contribution,
    expenditure,
    attributionRule: null,
    projects: projectIds.map((projectId) => ({ projectId, amount: contribution / projectIds.length, countryIds })),
    byCountry: countryIds.map((countryId) => ({ countryId, amount: Math.round(expenditure * share) })),
    byPillar: perOutput.map((o) => ({ pillar: o.title, amount: o.amount })),
    byOutput: perOutput.map((o) => ({ label: o.title, amount: o.amount })),
    obligations: [{ name: 'Annual report', due: '2027-03-31', status: 'upcoming' }],
    peopleReached: null,
    outputsOnTrack: null,
    outputsTotal: null,
  };
}

// ---------------------------------------------------------------------------
// Analytics tools and portfolio summary
// ---------------------------------------------------------------------------

export const analyticsTools: AnalyticsTool[] = [
  {
    id: 'rapida',
    name: 'RAPIDA',
    description: 'Rapid digital assessment of damage and needs. Feeds baseline and targeting for recovery outputs in affected areas.',
    linksTo: 'Country map layer, output targets',
    linkStatus: 'live',
    url: 'https://undp.sharepoint.com/sites/CRPTeamsTemplate/SitePages/Crisis%20Response%20Assessments.aspx',
  },
  {
    id: 'impact-dashboard',
    name: 'Impact Dashboard',
    description: 'Satellite-based monitoring of early recovery, combining Earth Engine, ACLED and World Bank data. Provides the geospatial view used on country and output screens.',
    linksTo: 'Geospatial view, trends and gaps',
    linkStatus: 'live',
    url: 'https://earlyrecoveryimpact.undpgeohub.org/',
  },
  {
    id: 'risk-registry',
    name: 'Risk registry',
    description: 'Project and country risks with owner, likelihood, impact, mitigation and next review date. Top risks surface on each country dashboard.',
    linksTo: 'Country dashboards, project dashboards',
    linkStatus: 'to-build',
    url: null,
  },
  {
    id: 'trends-gaps',
    name: 'Trends and gaps',
    description: 'Indicator trajectories against targets over time, with flags where CO data is late, missing or not validated.',
    linksTo: 'Results tracker, CO submission log',
    linkStatus: 'to-build',
    url: null,
  },
];

export const portfolio: PortfolioSummary = {
  activeProjects: projects.filter((p) => p.status !== 'no-data').length,
  countries: countries.length,
  budget: projects.reduce((s, p) => s + (p.budget ?? 0), 0),
  expenditure: projects.reduce((s, p) => s + (p.expenditure ?? 0), 0),
  submissionsReceived: countries.filter((c) => c.submission === 'submitted').length,
  submissionsExpected: countries.length,
  focalPoint: { name: 'Name Surname', title: 'M&E Specialist', email: 'me.focalpoint@example.org' },
  deadlines: [
    { label: 'CO results submission, Q4', date: '2027-01-15' },
    { label: 'Quarterly donor report', date: '2027-01-31' },
  ],
  lastRefresh: '2026-11-06',
};
