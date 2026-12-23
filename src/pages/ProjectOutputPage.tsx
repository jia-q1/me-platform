import { Link, Navigate, useParams } from 'react-router';
import { getOutput, getProject, listCountries } from '../data/api';
import { useData } from '../data/useData';
import type { Country, CountryIndicator } from '../data/types';
import { IndicatorCard } from '../components/IndicatorCard';
import { Empty, Loaded, PageHeader, PeriodSelect, StatusBadge, TabLinks, VerificationSummary } from '../components/ui';
import { num, usdM } from '../lib/format';
import { indicatorLabel, indicatorValue, onTrackSummary, outputLabel, yesNoText } from '../lib/indicators';
import { forPeriod, periodWindow, usePeriod } from '../lib/period';
import { SHOW_ON_TRACK } from '../lib/settings';

type Tab = 'kpis' | 'infrastructure' | 'countries';

export function ProjectOutputPage({ tab }: { tab: Tab }) {
  const { projectId = '', outputId = '' } = useParams();
  const [period, setPeriod] = usePeriod();

  const data = useData(async () => {
    const [project, output, countries] = await Promise.all([getProject(projectId), getOutput(outputId), listCountries()]);
    if (!project || !output || output.projectId !== project.id) return null;
    return { project, output, countries };
  }, [projectId, outputId]);

  return (
    <div className="wrap">
      <Loaded state={data} notFound="output">
        {({ project, output, countries }) => {
          const base = `/projects/${project.id}/outputs/${output.id}`;
          const hasInfrastructureTab = output.infrastructure.length > 0;
          if (tab === 'infrastructure' && !hasInfrastructureTab) return <Navigate to={base} replace />;
          const countryName = (id: string) => countries.find((c) => c.id === id)?.name ?? id;
          const window = periodWindow(period, project.reportingPeriod);
          const allCountryIndicators = output.byCountry.flatMap((r) => r.indicators).map((i) => forPeriod(i, window));
          const others = allCountryIndicators.filter((i) => i.projectIndicatorId === null);
          // Finance figures are by country office, not by output: hide the column until there are some.
          const hasMoney = output.byCountry.some((r) => r.budget != null || r.expenditure != null);
          return (
            <>
              <PageHeader
                crumbs={[
                  { label: 'Home', to: '/' },
                  { label: 'Projects', to: '/projects' },
                  { label: project.name, to: `/projects/${project.id}` },
                  { label: outputLabel(output) },
                ]}
                eyebrow={`${outputLabel(output)} · ${project.name} · all countries`}
                title={output.title}
                meta={<StatusBadge status={output.status} />}
                actions={tab === 'kpis' && <PeriodSelect value={period} onChange={setPeriod} />}
              />
              <TabLinks
                tabs={[
                  { to: base, label: 'KPIs', end: true },
                  ...(hasInfrastructureTab ? [{ to: `${base}/infrastructure`, label: 'Type of infrastructure' }] : []),
                  { to: `${base}/countries`, label: 'By country' },
                ]}
              />

              {tab === 'kpis' && (
                <>
                  {output.indicators.length === 0 ? (
                    <Empty>No KPIs defined for this output yet.</Empty>
                  ) : (
                    <div className="stack">
                      {output.indicators.map((i) => (
                        <IndicatorCard key={i.id} indicator={forPeriod(i, window)} showTrend context="Total of all countries" window={window}>
                          <CountryContributions rows={allCountryIndicators.filter((c) => c.projectIndicatorId === i.id)} countries={countries} outputId={output.id} />
                        </IndicatorCard>
                      ))}
                    </div>
                  )}
                  {others.length > 0 && (
                    <>
                      <h2 className="serif section-title">Other indicators reported by countries</h2>
                      <p className="muted">These are country offices' own indicators that don't add up to one of the KPIs above.</p>
                      <div className="grid-2">
                        {others.map((i) => (
                          <IndicatorCard
                            key={i.id}
                            indicator={i}
                            window={window}
                            context={<Link to={`/countries/${i.countryId}/outputs/${output.id}`}>{countryName(i.countryId)} →</Link>}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}

              {tab === 'infrastructure' && (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Type of infrastructure</th>
                        <th className="num">Planned</th>
                        <th className="num">Completed</th>
                        <th className="num">Spent (USD)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {output.infrastructure.map((r) => (
                        <tr key={r.type}>
                          <td>{r.type}</td>
                          <td className="num">{num(r.planned)}</td>
                          <td className="num">{num(r.completed)}</td>
                          <td className="num">{usdM(r.spent)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {tab === 'countries' &&
                (output.byCountry.length === 0 ? (
                  <Empty>No country results yet.</Empty>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Country</th>
                          <th className="num">{SHOW_ON_TRACK ? 'Indicators on track' : 'Indicators'}</th>
                          {hasMoney && <th className="num">Spent / budget</th>}
                          {SHOW_ON_TRACK && <th>Status</th>}
                          <th>Verification</th>
                        </tr>
                      </thead>
                      <tbody>
                        {output.byCountry.map((r) => (
                          <tr key={r.countryId}>
                            <td>
                              <Link to={`/countries/${r.countryId}/outputs/${output.id}`}>{countryName(r.countryId)} →</Link>
                            </td>
                            <td className="num">{SHOW_ON_TRACK ? onTrackSummary(r.indicators).text : r.indicators.length}</td>
                            {hasMoney && (
                              <td className="num">
                                {usdM(r.expenditure)} / {usdM(r.budget)}
                              </td>
                            )}
                            {SHOW_ON_TRACK && (
                              <td>
                                <StatusBadge status={r.status} />
                              </td>
                            )}
                            <td>
                              <VerificationSummary items={r.indicators} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

/** Under a project KPI: each country's own indicator that counts towards it. */
function CountryContributions({ rows, countries, outputId }: { rows: CountryIndicator[]; countries: Country[]; outputId: string }) {
  if (rows.length === 0) return null;
  const hasIndirect = rows.some((r) => r.countsPeople && (r.target.indirect != null || r.achieved.indirect != null));
  const v = (i: CountryIndicator, n: number | null) => indicatorValue(i, n);
  return (
    <div className="table-wrap contrib">
      <table className="table table-sm">
        <thead>
          <tr>
            <th>Country</th>
            <th>Country office indicator</th>
            <th className="num">{hasIndirect ? 'Direct: achieved / target' : 'Achieved / target'}</th>
            {hasIndirect && <th className="num">Indirect: achieved / target</th>}
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i.id}>
              <td>
                <Link to={`/countries/${i.countryId}/outputs/${outputId}`}>{countries.find((c) => c.id === i.countryId)?.name ?? i.countryId}</Link>
              </td>
              <td>
                <span className="muted">{indicatorLabel(i)}</span> {i.title}
              </td>
              <td className="num">
                {i.kind === 'yes-no' ? `${yesNoText(i.yesNo?.achieved ?? null)} / ${yesNoText(i.yesNo?.target ?? null)}` : `${v(i, i.achieved.direct)} / ${v(i, i.target.direct)}`}
              </td>
              {hasIndirect && (
                <td className="num">
                  {v(i, i.achieved.indirect)} / {v(i, i.target.indirect)}
                </td>
              )}
              <td>
                <StatusBadge status={i.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
