/**
 * Projects that are in the portfolio but have no results tracker yet (owner, 23 Dec 2026:
 * "Total projects to be reflected: REVIVE 1, REVIVE 2, JSB HDP 2026, PAPP-Gaza Debris
 * Removal, Venezuela Debris Removal, Ukraine Debris Removal and Energy Restoration").
 *
 * They're added to the published data when it's served (mergeManual in server/manual.ts),
 * so they show without re-uploading anything. When one gets a tracker spreadsheet, add it
 * to pipeline/config/projects.toml with the same id and remove it here.
 */

export interface PlannedProject {
  id: string;
  name: string;
  countryIds: string[];
  note: string;
}

export const PLANNED_PROJECTS: PlannedProject[] = [
  // Read from the REVIVE 1 tracker's PAPP_DM tab since 23 Dec 2026: this entry only shows until
  // spreadsheets are published again with that change, then it's skipped.
  { id: 'papp-gaza-debris', name: 'PAPP-Gaza Debris Removal', countryIds: ['papp-gaza'], note: 'No results tracker yet.' },
  // Has a tracker since 23 Dec 2026 (pipeline/config/projects.toml): skipped once it's published.
  { id: 'venezuela-debris', name: 'Venezuela Debris Removal', countryIds: ['venezuela'], note: 'No results tracker yet.' },
  {
    id: 'ukraine-debris-energy',
    name: 'Ukraine Debris Removal and Energy Restoration',
    countryIds: ['ukraine'],
    note: 'No results tracker yet. Not yet set up in Quantum.',
  },
];

/** Countries the trackers don't have, for the planned projects. */
const EXTRA_COUNTRIES = [
  { id: 'venezuela', name: 'Venezuela', region: 'Latin America and the Caribbean', iso3: 'VEN', position: { lat: 7.1, lng: -66.2 } },
];

/** Names shown on the platform when they differ from the tracker's (owner, 23 Dec 2026). */
const DISPLAY_NAMES: Record<string, string> = { jsb: 'JSB HDP 2026' };

const empty = { total: null, women: null, men: null, youth: null };

export function addPlannedProjects(ds: Record<string, any>) {
  ds.projects ??= [];
  ds.countries ??= [];
  for (const p of ds.projects) if (DISPLAY_NAMES[p.id]) p.name = DISPLAY_NAMES[p.id];

  let added = 0;
  for (const pp of PLANNED_PROJECTS) {
    if (ds.projects.some((p: any) => p.id === pp.id)) continue; // it has a tracker now
    added++;
    ds.projects.push({
      id: pp.id,
      name: pp.name,
      quantumId: null,
      startYear: null,
      endYear: null,
      reportingPeriod: null,
      pillar: 'Not set',
      status: 'no-data',
      fundingSourceIds: [],
      countryIds: pp.countryIds,
      outputIds: [],
      budget: null,
      expenditure: null,
      nextReportDue: null,
      demographics: empty,
      note: pp.note,
    });
    for (const id of pp.countryIds) {
      let c = ds.countries.find((x: any) => x.id === id);
      if (!c) {
        const info = EXTRA_COUNTRIES.find((x) => x.id === id);
        if (!info) continue;
        c = {
          ...info,
          submission: 'missing',
          lastSubmittedQuarter: null,
          projectIds: [],
          budget: null,
          expenditure: null,
          setAsideAllocation: null,
          risks: [],
          demographics: empty,
          noTracker: true,
        };
        ds.countries.push(c);
        ds.countries.sort((a: any, b: any) => a.name.localeCompare(b.name));
        if (ds.portfolio) {
          ds.portfolio.countries += 1;
          ds.portfolio.submissionsExpected += 1;
        }
      }
      if (!c.projectIds.includes(pp.id)) c.projectIds.push(pp.id);
    }
  }
  if (ds.portfolio) ds.portfolio.activeProjects += added;
}
