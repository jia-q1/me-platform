/**
 * Larger pieces shared by several screens.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { AnalyticsTool, Demographics, Indicator, Photo, ResultStatus, Risk } from '../data/types';
import { date, num, pct, pctText, photoKindLabel, usdM } from '../lib/format';
import { onTrackSummary } from '../lib/indicators';
import { SHOW_ON_TRACK } from '../lib/settings';
import { Note, Panel, ProgressBar, RiskBadge, StatTile, StatusBadge } from './ui';

export function DemographicsPanel({ data }: { data: Demographics }) {
  const rows: [string, number | null][] = [
    ['Female', data.women],
    ['Male', data.men],
    ['Youth', data.youth],
  ];
  if (data.total == null && rows.every(([, v]) => v == null)) {
    return (
      <Panel title="Demographics">
        <Note>
          Female, male and youth figures will show here once the "people reached" indicator is confirmed. Each indicator's own breakdown is on
          the output pages.
        </Note>
      </Panel>
    );
  }
  return (
    <Panel title="Demographics" aside={<span>People reached: <strong>{num(data.total)}</strong></span>}>
      <div className="demo">
        {rows.map(([label, v]) => {
          const p = pct(v, data.total);
          return (
            <div key={label} className="demo-row">
              <div className="demo-top">
                <span>{label}</span>
                <strong>
                  {num(v)} · {pctText(p)}
                </strong>
              </div>
              <ProgressBar value={p} label={label} />
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export function MoneyOverview({
  budget,
  expenditure,
  extra = [],
  footer,
}: {
  budget: number | null;
  expenditure: number | null;
  extra?: { label: string; value: string }[];
  footer?: ReactNode;
}) {
  const delivery = pct(expenditure, budget);
  // No figures in the data yet: budget and spending are in the finance team's Power BI report.
  if (budget == null && expenditure == null && extra.length === 0) {
    return (
      <Panel title="Overview">
        <p className="muted" style={{ marginTop: 0 }}>
          Budget and spending are in the finance dashboard, by country office. <Link to="/finances">Open Finances</Link>
        </p>
        {footer}
      </Panel>
    );
  }
  return (
    <Panel title="Overview">
      <div className="stats-row">
        <StatTile label="Budget (USD)" value={usdM(budget)} />
        <StatTile label="Expenditure (USD)" value={usdM(expenditure)} />
        {extra.map((e) => (
          <StatTile key={e.label} label={e.label} value={e.value} />
        ))}
      </div>
      <div className="demo-top" style={{ marginTop: 16 }}>
        <span>Delivery rate</span>
        <strong>{pctText(delivery)}</strong>
      </div>
      <ProgressBar value={delivery} label="Delivery rate" />
      {footer}
    </Panel>
  );
}

export function RiskList({ risks }: { risks: Risk[] }) {
  if (risks.length === 0) return <Note>No risks recorded.</Note>;
  const order = { high: 0, medium: 1, low: 2 };
  return (
    <ul className="risks">
      {[...risks]
        .sort((a, b) => order[a.level] - order[b.level])
        .map((r) => (
          <li key={r.id}>
            <span>
              {r.title}
              {r.mitigation && <span className="risk-detail">{r.mitigation}</span>}
              {(r.owner || r.nextReview) && (
                <span className="risk-detail">{[r.owner && `Followed up by ${r.owner}`, r.nextReview && `next review ${date(r.nextReview)}`].filter(Boolean).join(', ')}</span>
              )}
            </span>
            <RiskBadge level={r.level} />
          </li>
        ))}
    </ul>
  );
}

/**
 * RAPIDA and Impact Dashboard cards. The Mural/Miro board puts them at the bottom of the
 * country, country-output and donor pages, as well as on Analytics.
 */
export function AnalyticsLinks({ tools }: { tools: AnalyticsTool[] }) {
  const shown = tools.filter((t) => (t.id === 'rapida' || t.id === 'impact-dashboard') && t.url);
  if (shown.length === 0) return null;
  return (
    <div className="grid-2 analytics-links">
      {shown.map((t) => (
        <a key={t.id} className="tile" href={t.url!} target="_blank" rel="noreferrer">
          <span className="tile-title serif">{t.name}</span>
          <span className="tile-text">{t.description}</span>
          <span className="tile-cta">Open {t.name} ↗</span>
        </a>
      ))}
    </div>
  );
}

/** Photos from the field. Renders nothing when there are none. */
export function PhotoGallery({ photos, caption }: { photos: Photo[]; caption?: (p: Photo) => string }) {
  if (photos.length === 0) return null;
  return (
    <Panel title="Photos">
      <div className="photo-grid">
        {photos.map((p) => (
          <figure key={p.id} className="photo">
            <a href={p.url} target="_blank" rel="noreferrer">
              <img src={p.url} alt={p.caption} loading="lazy" />
            </a>
            <figcaption>
              {p.caption}
              <span className="muted">{[p.kind && photoKindLabel[p.kind], caption?.(p), p.date && date(p.date)].filter(Boolean).join(' · ')}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </Panel>
  );
}

/**
 * One output as a clickable row: title, how many of its indicators are on track,
 * spent vs budget, status. (Outputs have no target of their own; progress is per indicator.)
 */
export function OutputRow({
  to,
  eyebrow,
  title,
  indicators,
  budget,
  expenditure,
  status,
}: {
  to: string;
  eyebrow: string;
  title: string;
  indicators: Indicator[];
  budget: number | null;
  expenditure: number | null;
  status: ResultStatus;
}) {
  const onTrack = onTrackSummary(indicators);
  return (
    <Link to={to} className="row-link">
      <div className="row-main">
        <div className="eyebrow-sm">{eyebrow}</div>
        <div className="row-title">{title}</div>
      </div>
      {/* Without "on track", the indicator count is already in the eyebrow. */}
      {SHOW_ON_TRACK && (
        <div className="row-metric">
          <div className="demo-top">
            <span>Indicators on track</span>
            <strong>{onTrack.text}</strong>
          </div>
          <ProgressBar value={onTrack.pct} />
        </div>
      )}
      {/* Finance figures are by country office, not by output: only show this once there are some. */}
      {(budget != null || expenditure != null) && (
        <div className="row-metric-sm">
          <span>Spent / budget</span>
          <strong>
            {usdM(expenditure)} / {usdM(budget)}
          </strong>
        </div>
      )}
      <StatusBadge status={status} />
      <span className="row-arrow" aria-hidden="true">→</span>
    </Link>
  );
}
