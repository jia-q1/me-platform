/**
 * Small calculations on indicators, shared by the screens.
 */
import type { Indicator, Output, YesNo } from '../data/types';
import { EMPTY, num, pct } from './format';

/** A figure with its unit: 1200 tonnes, 75%, 30. */
export function indicatorValue(i: Pick<Indicator, 'kind' | 'unit'>, value: number | null): string {
  if (value == null) return EMPTY;
  if (i.kind === 'percent') return `${value}%`;
  return i.unit ? `${num(value)} ${i.unit}` : num(value);
}

export function yesNoText(v: YesNo): string {
  return v === 'yes' ? 'Yes' : v === 'no' ? 'No' : EMPTY;
}

/**
 * Progress against target, as a percentage. Uses the direct figures: they are the
 * main figure for every KPI, and indirect beneficiaries aren't set for all of them.
 */
export function progressPct(i: Indicator): number | null {
  if (i.kind === 'yes-no') return i.yesNo?.achieved == null ? null : i.yesNo.achieved === 'yes' ? 100 : 0;
  return pct(i.achieved.direct, i.target.direct);
}

/** Running total of the direct figures, for the trend line. */
export function cumulativeDirect(i: Indicator): (number | null)[] {
  let total = 0;
  return i.monthly.map((p) => (p.direct == null ? null : (total += p.direct)));
}

/** "3 of 5" indicators on track, and the share as a percentage. */
export function onTrackSummary(indicators: Indicator[]): { text: string; pct: number | null } {
  const onTrack = indicators.filter((i) => i.status === 'on-track').length;
  return { text: `${onTrack} of ${indicators.length}`, pct: pct(onTrack, indicators.length) };
}

/** "Output 2", or the title for unnumbered sections such as "Cross-cutting (Gender)". */
export function outputLabel(o: Pick<Output, 'number' | 'title'>): string {
  return o.number != null ? `Output ${o.number}` : o.title;
}

/** "Indicator 1.1.3", or just "Indicator" when the tracker gives no code. */
export function indicatorLabel(i: Pick<Indicator, 'code'>): string {
  return i.code ? `Indicator ${i.code}` : 'Indicator';
}

/**
 * The unit to show after a figure, when the pipeline didn't find one in the title
 * (owner, 23 Dec 2026: "people, units, tonnes, etc."). People counts say "people" (or
 * "households"), other counts "units". Volumes and areas without a unit in their title
 * stay without one: tonnes or m³ can't be guessed.
 */
export function guessUnit(i: Pick<Indicator, 'kind' | 'unit' | 'title' | 'countsPeople'>): string | null {
  if (i.unit || i.kind !== 'number') return i.unit;
  // Activity rows quote the indicator after "Indicator 1.1": use that part.
  const t = (i.title.split(/\bindicator\s+[\d.]+\s*/i).pop() ?? i.title).toLowerCase();
  if (/\bhouseholds?\b/.test(t) && !/\bpeople|individuals?\b/.test(t)) return 'households';
  if (i.countsPeople) return 'people';
  if (/^\s*(number|no\.|#)\b/.test(t) || /\bnumber of\b/.test(t)) return 'units';
  return null;
}
