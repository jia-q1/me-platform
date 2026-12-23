/**
 * Data model for the M&E platform.
 *
 * These types are the contract between the UI and the data pipeline (pipeline/).
 * Every screen reads data shaped like this, whether it comes from the sample data or
 * the real sources. Any field that doesn't exist yet stays `null` and the UI shows "—"
 * instead of breaking.
 *
 * How results are structured (from the project tracker workbooks):
 *   Project → its own Outputs → project-level Indicators
 *                             → per country: that country office's own Indicators,
 *                               each rolling up to one project Indicator (or to none,
 *                               for those reported under "Others")
 *
 * Money is always in USD (whole dollars). Percentages are 0–100.
 */

export type Id = string;

/** Delivery status of a project, output or indicator against its targets. */
export type ResultStatus = 'on-track' | 'behind' | 'no-data';

/** Whether a country office has submitted its results for the current period. */
export type SubmissionStatus = 'submitted' | 'late' | 'missing';

/** Whether a reported value has been checked by the M&E focal point. */
export type ValidationStatus = 'validated' | 'awaiting' | 'missing';
/** Owner's list (23 Dec 2026), weakest to strongest is not implied. */
export type VerificationLevel = 'evidence' | 'field' | 'remote' | 'tpm' | 'final';

export type RiskLevel = 'high' | 'medium' | 'low';

export type Region =
  | 'Africa'
  | 'Arab States'
  | 'Asia and the Pacific'
  | 'Europe and Central Asia'
  | 'Latin America and the Caribbean';

export type FundingType = 'bilateral' | 'multilateral' | 'core';

/** Time window the user is looking at (the "Period" selector). */
export type Period = 'quarter' | 'ytd' | 'since-start';

/** A month as YEAR-MONTH, e.g. "2026-04". */
export type Month = string;

export interface Money {
  budget: number | null;
  expenditure: number | null;
}

/**
 * People reached, for the project and country summary panels. Only female, male and
 * youth are measured. Youth overlaps with female and male, so the three don't add up
 * to the total.
 */
export interface Demographics {
  total: number | null;
  women: number | null;
  men: number | null;
  youth: number | null;
}

/**
 * Direct and indirect figures. The trackers set targets for each separately and report
 * them in separate columns. They are kept apart rather than added together, because
 * adding them may double count people. For KPIs that don't count people, only
 * `direct` is used and `indirect` is null.
 */
export interface Split {
  direct: number | null;
  indirect: number | null;
}

/**
 * - 'number':  a count or quantity (people, facilities, tonnes...)
 * - 'percent': a share, 0–100. Not added up across countries or months.
 * - 'yes-no':  done or not done (e.g. "Gender responsive conflict analysis completed")
 */
export type IndicatorKind = 'number' | 'percent' | 'yes-no';

export type YesNo = 'yes' | 'no' | null;

/** Target and achieved for one group of people (female, male or youth). */
export interface GroupResult {
  target: Split;
  achieved: Split;
}

/** A labelled sub-row of an indicator: an infrastructure type, a district, or a funding tranche. */
export interface BreakdownRow {
  label: string;
  /** 'funding' = additional funding reported on its own rows (counted in the indicator's totals). */
  group: 'funding' | 'other';
  target: Split;
  achieved: Split;
}

/** Results reported for one month. */
export interface MonthPoint {
  month: Month;
  direct: number | null;
  indirect: number | null;
}

export interface Indicator {
  id: Id;
  /** The code as written in the tracker, e.g. "1.1.3". Null when the tracker has none. */
  code: string | null;
  /** Global framework (IRRF) reference, e.g. "A.3.2.1(c)". */
  frameworkRef: string | null;
  title: string;
  kind: IndicatorKind;
  /** e.g. "tonnes", "m²". Null for plain counts. */
  unit: string | null;
  /** True when the KPI counts people. Only these have indirect figures and a female/male/youth breakdown. */
  countsPeople: boolean;
  baseline: number | null;
  target: Split;
  /** Total achieved so far: the sum of the months (for 'percent', the latest value). */
  achieved: Split;
  /** Only for kind 'yes-no'. */
  yesNo: { baseline: YesNo; target: YesNo; achieved: YesNo } | null;
  /** Female / male / youth. Null for KPIs that don't count people. */
  disaggregation: { women: GroupResult; men: GroupResult; youth: GroupResult } | null;
  /** Other sub-rows reported under the indicator. */
  breakdown: BreakdownRow[];
  /** Results per month, oldest first. Empty for 'percent' and 'yes-no'. */
  monthly: MonthPoint[];
  status: ResultStatus;
  validation: ValidationStatus;
  /**
   * How the figure was verified, set by hand on the platform (server/manual.ts). A project KPI has
   * a level only when all its countries with results share it.
   */
  verification?: { id: string | null; level: VerificationLevel; note: string; by: string | null; at: string | null } | null;
  /** Project KPIs: how many of its countries with results have a verification. */
  verifiedCountries?: { verified: number; of: number } | null;
  /** Figures corrected on the Data issues page that this indicator uses (a project KPI includes its countries'). */
  corrections?: { label: string; was: number | null; value: number; reason: string }[];
}

/**
 * A country office's own indicator. `code` and `title` are the country's own wording,
 * which often differs from the project indicator it rolls up to.
 */
export interface CountryIndicator extends Indicator {
  countryId: Id;
  /** The project indicator this counts towards. Null for indicators that don't roll up ("Others"). */
  projectIndicatorId: Id | null;
}

export interface Site {
  id: Id;
  name: string;
  countryId: Id;
  projectId: Id;
  outputId?: Id;
  /** WGS84 coordinates, for the map layer. */
  lat: number;
  lng: number;
  peopleReached: number | null;
}

export interface Contact {
  name: string;
  title: string;
  email: string;
}

export type PhotoKind = 'field' | 'before-after' | 'geotagged' | 'satellite' | 'aerial' | 'event' | 'people';

/** A photo from the field, added on the "Update data" page. */
export interface Photo {
  id: Id;
  url: string;
  caption: string;
  /** Field / progress, before / after, satellite… (see photoKindLabel). Older photos have none. */
  kind?: PhotoKind | null;
  countryId: Id | null;
  projectId: Id | null;
  /** When it was taken, YYYY-MM-DD. */
  date: string | null;
}

export interface Risk {
  id: Id;
  title: string;
  level: RiskLevel;
  owner?: string;
  mitigation?: string;
  nextReview?: string;
}

export interface InfrastructureRow {
  type: string;
  planned: number | null;
  completed: number | null;
  spent: number | null;
}

/** Results and money for one output in one country. */
export interface OutputCountryResult {
  outputId: Id;
  countryId: Id;
  budget: number | null;
  expenditure: number | null;
  status: ResultStatus;
  validation: ValidationStatus;
  /** Quantum output-level project ID. */
  quantumOutputId: string | null;
  indicators: CountryIndicator[];
}

/**
 * One output of one project. Each project has its own outputs: titles, numbering and
 * KPIs differ between projects. There is no output-level target; progress is measured
 * per indicator.
 */
export interface Output {
  id: Id;
  projectId: Id;
  /** As numbered in the project's results framework. Null for sections such as "Cross-cutting (Gender)". */
  number: number | null;
  title: string;
  pillar: string;
  status: ResultStatus;
  budget: number | null;
  expenditure: number | null;
  /** Project-level indicators. Their figures are the sum of the country indicators that roll up to them. */
  indicators: Indicator[];
  infrastructure: InfrastructureRow[];
  byCountry: OutputCountryResult[];
}

export interface Project {
  id: Id;
  name: string;
  /** For projects without a results tracker yet (server/projects.ts). */
  note?: string;
  quantumId: string | null;
  startYear: number | null;
  endYear: number | null;
  /** First and last month of the results tracker. */
  reportingPeriod: { start: Month; end: Month } | null;
  pillar: string;
  status: ResultStatus;
  fundingSourceIds: Id[];
  countryIds: Id[];
  outputIds: Id[];
  budget: number | null;
  expenditure: number | null;
  nextReportDue: string | null;
  demographics: Demographics;
  /** The project's M&E focal point. */
  focalPoint?: Contact | null;
}

export interface Country {
  id: Id;
  name: string;
  region: Region;
  /** ISO 3166-1 alpha-3, once real countries are used. */
  iso3: string | null;
  /** Where to put the country on a map (roughly its centre). */
  position: { lat: number; lng: number } | null;
  submission: SubmissionStatus;
  lastSubmittedQuarter: string | null;
  projectIds: Id[];
  budget: number | null;
  expenditure: number | null;
  setAsideAllocation: number | null;
  risks: Risk[];
  demographics: Demographics;
}

export interface ReportingObligation {
  name: string;
  due: string | null;
  status: 'due' | 'submitted' | 'overdue' | 'upcoming';
}

export interface FundingSource {
  id: Id;
  name: string;
  type: FundingType;
  agreement: string | null;
  startYear: number | null;
  endYear: number | null;
  contribution: number | null;
  expenditure: number | null;
  /** How results are credited to this source. Still to be agreed. */
  attributionRule: string | null;
  projects: { projectId: Id; amount: number | null; countryIds: Id[] }[];
  byCountry: { countryId: Id; amount: number | null }[];
  byPillar: { pillar: string; amount: number | null }[];
  byOutput: { label: string; amount: number | null }[];
  obligations: ReportingObligation[];
  peopleReached: number | null;
  outputsOnTrack: number | null;
  outputsTotal: number | null;
}

export interface AnalyticsTool {
  id: Id;
  name: string;
  description: string;
  linksTo: string;
  linkStatus: 'live' | 'pending' | 'to-build';
  url: string | null;
}

/**
 * Everything at once, as written by the pipeline to data/out/dataset.json.
 * Analytics tools aren't in the trackers, so the app keeps its own list for now.
 */
export interface Dataset {
  generatedAt: string;
  portfolio: PortfolioSummary;
  projects: Project[];
  outputs: Output[];
  countries: Country[];
  sites: Site[];
  fundingSources: FundingSource[];
  analyticsTools?: AnalyticsTool[];
  photos?: Photo[];
}

export interface PortfolioSummary {
  activeProjects: number;
  countries: number;
  budget: number | null;
  expenditure: number | null;
  submissionsReceived: number;
  submissionsExpected: number;
  focalPoint: Contact;
  deadlines: { label: string; date: string }[];
  lastRefresh: string | null;
}
