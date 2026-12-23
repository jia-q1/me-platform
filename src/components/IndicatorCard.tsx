import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { GroupResult, Indicator, Split } from '../data/types';
import { pct, pctText } from '../lib/format';
import { cumulativeDirect, indicatorLabel, indicatorValue, progressPct, yesNoText } from '../lib/indicators';
import { followsPeriod, windowText, type Window } from '../lib/period';
import { Sparkline } from './charts';
import { ProgressBar, StatusBadge, VerificationBadge } from './ui';

/**
 * One indicator: baseline, targets and results, validation state, and optionally the
 * female/male/youth breakdown, other sub-rows and a trend line.
 *
 * Direct and indirect figures are shown side by side, not added together: the
 * trackers set a target for each, and adding them may double count people.
 */
export function IndicatorCard({
  indicator: i,
  showDisaggregation = false,
  showTrend = false,
  context,
  window,
  children,
}: {
  indicator: Indicator;
  showDisaggregation?: boolean;
  showTrend?: boolean;
  /** A line under the title, e.g. which project indicator this counts towards. */
  context?: ReactNode;
  /** The period chosen in the Period selector, when it's shorter than "since start". */
  window?: Window | null;
  /** Extra content at the bottom, e.g. the country breakdown. */
  children?: ReactNode;
}) {
  // Figures already cut to the period by the page (forPeriod), only labelled here.
  const inPeriod = !!window && followsPeriod(i);
  const progress = progressPct(i);
  const hasIndirect = i.countsPeople && (i.target.indirect != null || i.achieved.indirect != null);
  const v = (n: number | null) => indicatorValue(i, n);

  return (
    <article className="panel indicator">
      <div className="ind-head">
        <div>
          <div className="eyebrow-sm">{indicatorLabel(i)}</div>
          <h3 className="ind-title">{i.title}</h3>
          {context && <p className="ind-context">{context}</p>}
          {window && (
            <p className="ind-context">
              {inPeriod ? `Achieved in ${windowText(window)}. Targets are for the whole project.` : 'Latest value: this indicator isn’t reported by month.'}
            </p>
          )}
        </div>
        <div className="ind-badges">
          {showTrend && <StatusBadge status={i.status} />}
          <VerificationBadge item={i} />
        </div>
      </div>

      <div className="ind-body">
        {i.kind === 'yes-no' ? (
          <dl className="ind-nums">
            <Figure label="Baseline" value={yesNoText(i.yesNo?.baseline ?? null)} />
            <Figure label="Target" value={yesNoText(i.yesNo?.target ?? null)} />
            <Figure label="Achieved" value={yesNoText(i.yesNo?.achieved ?? null)} />
          </dl>
        ) : (
          <div className="ind-figures">
            <dl className="ind-nums">
              <Figure label="Baseline" value={v(i.baseline)} />
              <Figure label={hasIndirect ? 'Direct target' : 'Target'} value={v(i.target.direct)} />
              <Figure label={hasIndirect ? 'Direct achieved' : 'Achieved'} value={v(i.achieved.direct)} />
            </dl>
            {hasIndirect && (
              <dl className="ind-nums ind-nums-sm">
                <Figure label="Indirect target" value={v(i.target.indirect)} />
                <Figure label="Indirect achieved" value={v(i.achieved.indirect)} />
              </dl>
            )}
          </div>
        )}
        {showTrend && i.monthly.length > 0 && (
          <div className="ind-trend">
            <Sparkline values={cumulativeDirect(i)} target={i.target.direct} />
            <span className="note">Monthly progress{hasIndirect ? ' (direct)' : ''}, against target</span>
          </div>
        )}
      </div>

      {i.kind !== 'yes-no' && (
        <div className="ind-progress">
          <ProgressBar value={progress} label="Achieved against target" />
          <span className="note">{pctText(progress)} of {hasIndirect ? 'direct ' : ''}target</span>
        </div>
      )}

      {inPeriod && showDisaggregation && (i.disaggregation || i.breakdown.length > 0) && (
        <p className="note">The breakdown below is since the start: it isn’t reported by month.</p>
      )}
      {showDisaggregation && i.disaggregation && (
        <dl className="disagg">
          {(
            [
              ['Female', i.disaggregation.women],
              ['Male', i.disaggregation.men],
              ['Youth', i.disaggregation.youth],
            ] as const
          ).map(([label, g]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{groupText(g, v)}</dd>
            </div>
          ))}
        </dl>
      )}

      {showDisaggregation && i.breakdown.length > 0 && (
        <dl className="disagg">
          {i.breakdown.map((b) => (
            <div key={b.label}>
              <dt>{b.label}</dt>
              <dd>
                {v(b.achieved.direct)} / {v(b.target.direct)}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {i.corrections && i.corrections.length > 0 && (
        <div className="ind-corrected">
          <strong>Corrected on the platform:</strong>{' '}
          {i.corrections.map((c, n) => (
            <span key={n}>
              {n > 0 && '; '}
              {c.label} {v(c.was)} → {v(c.value)}
              {c.reason && <span className="muted"> ({c.reason})</span>}
            </span>
          ))}
          . <Link to="/data-issues">See Data issues</Link>
        </div>
      )}

      {children}
    </article>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/**
 * "1,200 / 1,500 (80%)" for the direct figures of one group, or just "1,200" when the
 * trackers set no target for the group (most don't: they only count female and male).
 */
function groupText(g: GroupResult, v: (n: number | null) => string): string {
  const d: Split = g.achieved;
  if (!g.target.direct) return v(d.direct);
  const p = pct(d.direct, g.target.direct);
  return `${v(d.direct)} / ${v(g.target.direct)}${p != null ? ` (${p}%)` : ''}`;
}
