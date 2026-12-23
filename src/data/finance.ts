/**
 * The finance team's Power BI report ("C3RT PMU Dashboard"), shown inside the platform
 * on the Finances page (/finances). Owner's choice, Dec 2026: embed the report instead of
 * copying the figures, so the money data stays in UNDP's systems.
 *
 * This uses Power BI's "secure embed" link (File → Embed report → Website or portal).
 * It isn't a secret: each viewer signs in with their own UNDP Microsoft account and only
 * sees the report if they have access to it in Power BI. Never use "Publish to web".
 *
 * To open a dashboard on the right page, fill in `pageName`: the last part of the browser
 * address when that page is open in Power BI (…/reports/<report id>/<page name>).
 */
export const FINANCE_REPORT_URL =
  'https://app.powerbi.com/reportEmbed?reportId=58107877-a0ac-4f6c-87e3-9c2cd6cb2fef&autoAuth=true&ctid=b3e5db5e-2944-4837-99f5-7488ace54319';

export interface FinanceDashboard {
  /** Used in the page address: /finances?d=<id> */
  id: string;
  /** The page's name in the Power BI report. */
  name: string;
  description: string;
  /** The platform project it belongs to, if any. Venezuela isn't one of the tracker projects. */
  projectId: string | null;
  /** The Power BI page to open. Null opens the report's first page. */
  pageName: string | null;
}

// Same order as the pages in the Power BI report (owner, 23 Dec 2026).
// REVIVE I and PAPP DM: pages matched by the order the owner sent the addresses.
export const FINANCE_DASHBOARDS: FinanceDashboard[] = [
  { id: 'revive-1', name: 'REVIVE I', description: 'REVIVE 1', projectId: 'revive-1', pageName: '258a98061ce192545614' },
  { id: 'papp-dm', name: 'PAPP DM', description: 'PAPP-Gaza Debris Removal', projectId: 'papp-gaza-debris', pageName: 'f857bc0fa6a38002894e' },
  { id: 'revive-2', name: 'REVIVE II', description: 'REVIVE 2', projectId: 'revive-2', pageName: '600fa1d5d63505a6dabb' },
  { id: 'ven', name: 'Venezuela', description: 'Venezuela Debris Removal (VEN)', projectId: 'venezuela-debris', pageName: 'c43a62ae3abaaa10239b' },
  { id: 'jsb-hdp-2026', name: 'JSB HDP 2026', description: 'JSB Global Project, country offices', projectId: 'jsb', pageName: '93bf63d5655000b30c6d' },
  { id: 'jsb-hdp-2026-hq', name: 'JSB HDP 2026 HQ', description: 'JSB Global Project, headquarters', projectId: 'jsb', pageName: 'c37ef428a8b04a97dbe3' },
];

/** The address to show in the frame: the chosen page, without Power BI's own page list. */
export function financeEmbedUrl(d: FinanceDashboard): string {
  const url = new URL(FINANCE_REPORT_URL);
  if (d.pageName) {
    url.searchParams.set('pageName', d.pageName);
    url.searchParams.set('navContentPaneEnabled', 'false');
  }
  return url.toString();
}

export function financeDashboardsFor(projectId: string): FinanceDashboard[] {
  return FINANCE_DASHBOARDS.filter((d) => d.projectId === projectId);
}
