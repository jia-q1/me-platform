/**
 * The "Period" selector on the output pages. Results are reported by month, so the
 * achieved figures can be added up for a shorter window than the whole project.
 *
 * - since-start: everything reported (the figures as they are in the data)
 * - ytd:         from January of the latest month's year
 * - quarter:     the calendar quarter of the latest month
 *
 * "Latest month" is this month, or the project's last month if it has ended.
 * Targets don't change: they're for the whole project.
 * Only 'number' KPIs have monthly figures. Percent and yes/no KPIs show their latest
 * value, and female/male/youth and other breakdowns are totals since the start.
 */
import { useSearchParams } from 'react-router';
import type { Indicator, Month, Period, Project } from '../data/types';
import { monthLabel } from './format';

export interface Window {
  start: Month;
  end: Month;
}

const thisMonth = (): Month => new Date().toISOString().slice(0, 7);

export function periodWindow(period: Period, reporting: Project['reportingPeriod']): Window | null {
  if (period === 'since-start') return null;
  const now = thisMonth();
  const end = reporting && reporting.end < now ? reporting.end : now;
  const [y, m] = end.split('-').map(Number);
  const startMonth = period === 'ytd' ? 1 : Math.floor((m - 1) / 3) * 3 + 1;
  return { start: `${y}-${String(startMonth).padStart(2, '0')}`, end };
}

/** "Oct 2026 – Dec 2026", for the note under the selector. */
export function windowText(w: Window): string {
  return w.start === w.end ? monthLabel(w.start) : `${monthLabel(w.start)} – ${monthLabel(w.end)}`;
}

/** Whether the period changes this KPI's figures. */
export const followsPeriod = (i: Indicator) => i.kind === 'number';

/** The indicator with its achieved figures added up over the window only. */
export function forPeriod<T extends Indicator>(i: T, w: Window | null): T {
  if (!w || !followsPeriod(i)) return i;
  const months = i.monthly.filter((p) => p.month >= w.start && p.month <= w.end);
  const sum = (k: 'direct' | 'indirect') =>
    months.reduce<number | null>((t, p) => (p[k] == null ? t : (t ?? 0) + p[k]), null);
  return {
    ...i,
    achieved: { direct: sum('direct'), indirect: i.achieved.indirect == null && i.target.indirect == null ? null : sum('indirect') },
  };
}

const PERIODS: Period[] = ['since-start', 'ytd', 'quarter'];

/**
 * The Period selector's value, kept in the address bar (?period=…) so it survives a
 * reload or a shared link. "Since start" by default.
 */
export function usePeriod(): [Period, (p: Period) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get('period') as Period | null;
  const period = raw && PERIODS.includes(raw) ? raw : 'since-start';
  const set = (p: Period) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (p === 'since-start') next.delete('period');
        else next.set('period', p);
        return next;
      },
      { replace: true },
    );
  return [period, set];
}
