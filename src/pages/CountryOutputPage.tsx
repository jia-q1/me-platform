import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { getCountry, getOutput, getProject, listAnalyticsTools, listPhotos, listSites } from '../data/api';
import { useData } from '../data/useData';
import { AnalyticsLinks, PhotoGallery } from '../components/blocks';
import { MapPanel } from '../components/MapPanel';
import { IndicatorCard } from '../components/IndicatorCard';
import { VerifyControl } from '../components/VerifyControl';
import { updatesAvailable } from '../data/updates';
import type { Indicator } from '../data/types';
import { Loaded, Note, PageHeader, Panel, PeriodSelect, ProgressBar, StatTile, StatusBadge } from '../components/ui';
import { num, usdM } from '../lib/format';
import { indicatorLabel, onTrackSummary, outputLabel } from '../lib/indicators';
import { forPeriod, periodWindow, usePeriod } from '../lib/period';
import { SHOW_ON_TRACK } from '../lib/settings';

export function CountryOutputPage() {
  const { countryId = '', outputId = '' } = useParams();
  const [showDisagg, setShowDisagg] = useState(true);
  const [period, setPeriod] = usePeriod();
  // Verifications saved on this page, shown straight away without reloading the data.
  const [verified, setVerified] = useState<Record<string, Indicator['verification']>>({});

  const data = useData(async () => {
    const [country, output, sites] = await Promise.all([getCountry(countryId), getOutput(outputId), listSites({ countryId, outputId })]);
    if (!country || !output) return null;
    const result = output.byCountry.find((r) => r.countryId === countryId);
    if (!result) return null;
    const [project, photos, tools] = await Promise.all([getProject(output.projectId), listPhotos({ countryId, projectId: output.projectId }), listAnalyticsTools()]);
    return { country, output, result, sites, project, photos, tools };
  }, [countryId, outputId]);

  return (
    <div className="wrap">
      <Loaded state={data} notFound="output for this country">
        {({ country, output, result, sites, project, photos, tools }) => {
          const onTrack = onTrackSummary(result.indicators);
          const window = periodWindow(period, project?.reportingPeriod ?? null);
          const indicators = result.indicators.map((i) => forPeriod(i.id in verified ? { ...i, verification: verified[i.id] } : i, window));
          const verify = (i: { id: string; verification?: Indicator['verification'] }) =>
            updatesAvailable && (
              <VerifyControl indicatorId={i.id} current={i.verification ?? null} onSaved={(v) => setVerified((m) => ({ ...m, [i.id]: v }))} />
            );
          const rolledUp = indicators.filter((i) => i.projectIndicatorId !== null);
          const others = indicators.filter((i) => i.projectIndicatorId === null);
          const projectIndicator = (id: string | null) => output.indicators.find((p) => p.id === id);
          return (
            <>
              <PageHeader
                crumbs={[
                  { label: 'Home', to: '/' },
                  { label: 'Countries', to: '/countries' },
                  { label: country.name, to: `/countries/${country.id}` },
                  { label: outputLabel(output) },
                ]}
                eyebrow={`${outputLabel(output)} · ${project?.name ?? ''} · ${country.name}`}
                title={output.title}
                actions={
                  <>
                    <PeriodSelect value={period} onChange={setPeriod} />
                    <Link className="btn-o" to={`/projects/${output.projectId}/outputs/${output.id}${period === 'since-start' ? '' : `?period=${period}`}`}>
                      Same output across all countries
                    </Link>
                  </>
                }
              />

              <Panel title="Where this output is delivered">
                {sites.length > 0 || !country.position ? (
                  <MapPanel
                    sizeLabel="people reached at site"
                    points={sites.map((s) => ({ id: s.id, label: `${s.name} · ${num(s.peopleReached)} people`, lat: s.lat, lng: s.lng, value: s.peopleReached }))}
                  />
                ) : (
                  <>
                    <MapPanel points={[{ id: country.id, label: country.name, lat: country.position.lat, lng: country.position.lng, value: null }]} />
                    <Note>The sites where this output is delivered will appear once the country office's map locations are added.</Note>
                  </>
                )}
              </Panel>

              <div className="grid-2">
                {SHOW_ON_TRACK ? (
                  <Panel title="Results against targets" aside={<StatusBadge status={result.status} />}>
                    <div className="big-pct serif">{onTrack.text}</div>
                    <p className="muted">indicators on track in {country.name}</p>
                    <ProgressBar value={onTrack.pct} label="Indicators on track" />
                  </Panel>
                ) : (
                  <Panel title="Results against targets">
                    <div className="big-pct serif">{result.indicators.length}</div>
                    <p className="muted">indicators reported in {country.name}. Each one's progress against its target is shown below.</p>
                  </Panel>
                )}
                <Panel title="Resources for this output">
                  {result.budget != null || result.expenditure != null ? (
                    <>
                      <div className="stats-row">
                        <StatTile label="Budget (USD)" value={usdM(result.budget)} />
                        <StatTile label="Expenditure (USD)" value={usdM(result.expenditure)} />
                      </div>
                      <p className="note">Source: Quantum, output-level project ID {result.quantumOutputId ?? '—'}</p>
                    </>
                  ) : (
                    <p className="muted">
                      Budget and spending are tracked by country office, not by output.{' '}
                      <Link to="/finances">See the finance dashboard</Link>.
                    </p>
                  )}
                </Panel>
              </div>

              <div className="section-head">
                <h2 className="serif section-title">Indicators</h2>
                <button type="button" className="btn-o" aria-pressed={showDisagg} onClick={() => setShowDisagg((v) => !v)}>
                  {showDisagg ? 'Hide breakdown' : 'Show breakdown'}
                </button>
              </div>
              <div className="stack">
                {rolledUp.map((i) => {
                  const parent = projectIndicator(i.projectIndicatorId);
                  return (
                    <IndicatorCard
                      key={i.id}
                      indicator={i}
                      showDisaggregation={showDisagg}
                      showTrend
                      window={window}
                      context={parent && `Counts towards project ${indicatorLabel(parent).toLowerCase()}: ${parent.title}`}
                    >
                      {verify(i)}
                    </IndicatorCard>
                  );
                })}
              </div>

              {others.length > 0 && (
                <>
                  <h2 className="serif section-title">Other indicators</h2>
                  <p className="muted">{country.name}'s own indicators that don't add up to a project KPI.</p>
                  <div className="stack">
                    {others.map((i) => (
                      <IndicatorCard key={i.id} indicator={i} showDisaggregation={showDisagg} showTrend window={window}>
                        {verify(i)}
                      </IndicatorCard>
                    ))}
                  </div>
                </>
              )}

              {/* The board asks for images with the output's KPIs: photos for this country and project. */}
              <div style={{ marginTop: 32 }}>
                <PhotoGallery photos={photos} />
              </div>
              <AnalyticsLinks tools={tools} />
            </>
          );
        }}
      </Loaded>
    </div>
  );
}
