import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { getProject, listCountries, listFundingSources, listOutputs, listPhotos } from '../data/api';
import { useData } from '../data/useData';
import { financeDashboardsFor } from '../data/finance';
import { SHOW_ON_TRACK } from '../lib/settings';
import type { Period } from '../data/types';
import { DemographicsPanel, MoneyOverview, OutputRow, PhotoGallery } from '../components/blocks';
import { MapPanel } from '../components/MapPanel';
import { Loaded, PageHeader, Panel, PendingButton, PeriodSelect, StatusBadge } from '../components/ui';
import { date, monthRange, plural, years } from '../lib/format';

export function ProjectPage() {
  const { projectId = '' } = useParams();
  const [period, setPeriod] = useState<Period>('quarter');

  const data = useData(
    () =>
      Promise.all([getProject(projectId), listOutputs(projectId), listCountries(), listFundingSources(), listPhotos({ projectId })]).then(
        ([project, outputs, countries, funding, photos]) => (project ? { project, outputs, countries, funding, photos } : null),
      ),
    [projectId, period],
  );

  return (
    <div className="wrap">
      <Loaded state={data} notFound="project">
        {({ project, outputs, countries, funding, photos }) => {
          const donors = funding.filter((f) => project.fundingSourceIds.includes(f.id));
          const onTrack = outputs.filter((o) => o.status === 'on-track').length;
          return (
            <>
              <PageHeader
                crumbs={[{ label: 'Home', to: '/' }, { label: 'Projects', to: '/projects' }, { label: project.name }]}
                title={project.name}
                meta={
                  <>
                    <StatusBadge status={project.status} />
                    <span>
                      Quantum ID {project.quantumId ?? '—'} · {years(project.startYear, project.endYear)} · Results tracked{' '}
                      {monthRange(project.reportingPeriod)} · Funded by{' '}
                      {donors.length === 0
                        ? '—'
                        : donors.map((d, i) => (
                            <span key={d.id}>
                              {i > 0 && ', '}
                              <Link to={`/funding-sources/${d.id}`}>{d.name}</Link>
                            </span>
                          ))}
                      {project.focalPoint && (
                        <>
                          {' '}
                          · M&amp;E focal point:{' '}
                          {project.focalPoint.email ? <a href={`mailto:${project.focalPoint.email}`}>{project.focalPoint.name || project.focalPoint.email}</a> : project.focalPoint.name}
                        </>
                      )}
                    </span>
                  </>
                }
                actions={
                  <>
                    <PeriodSelect value={period} onChange={setPeriod} />
                    <PendingButton>Generate quarterly report draft</PendingButton>
                  </>
                }
              />
              {project.countryIds.length > 0 && (
                <div className="chips chips-row">
                  <span className="muted">Countries:</span>
                  {project.countryIds.map((id) => (
                    <Link key={id} to={`/countries/${id}`} className="chip">
                      {countries.find((c) => c.id === id)?.name ?? id}
                    </Link>
                  ))}
                </div>
              )}

              <Panel title="Participating countries">
                <MapPanel
                  sizeLabel="outputs delivered in the country"
                  points={countries
                    .filter((c) => project.countryIds.includes(c.id) && c.position)
                    .map((c) => {
                      const n = outputs.filter((o) => o.byCountry.some((r) => r.countryId === c.id)).length;
                      return {
                        id: c.id,
                        label: `${c.name} · ${plural(n, 'output')}`,
                        lat: c.position!.lat,
                        lng: c.position!.lng,
                        value: n,
                        to: `/countries/${c.id}`,
                      };
                    })}
                />
              </Panel>

              <div className="grid-2">
                <MoneyOverview
                  budget={project.budget}
                  expenditure={project.expenditure}
                  footer={
                    <div className="stats-row" style={{ marginTop: 20 }}>
                      <div className="kv-block">
                        <span>{SHOW_ON_TRACK ? 'Outputs on track' : 'Outputs'}</span>
                        <strong>{SHOW_ON_TRACK ? `${onTrack} of ${outputs.length}` : outputs.length}</strong>
                      </div>
                      <div className="kv-block">
                        <span>Next report due</span>
                        <strong>{date(project.nextReportDue)}</strong>
                      </div>
                      {financeDashboardsFor(project.id).map((d) => (
                        <Link key={d.id} className="btn-o btn-sm" to={`/finances?d=${d.id}`}>
                          Finance dashboard: {d.name}
                        </Link>
                      ))}
                    </div>
                  }
                />
                <DemographicsPanel data={project.demographics} />
              </div>

              <PhotoGallery photos={photos} caption={(p) => countries.find((c) => c.id === p.countryId)?.name ?? ''} />

              <h2 className="serif section-title">Outputs</h2>
              {outputs.length === 0 ? (
                <div className="empty">No outputs defined for this project yet.</div>
              ) : (
                <div className="stack">
                  {outputs.map((o) => (
                    <OutputRow
                      key={o.id}
                      to={`/projects/${project.id}/outputs/${o.id}`}
                      eyebrow={`${o.number != null ? `Output ${o.number} · ` : ''}${plural(o.indicators.length, 'indicator')} · ${plural(o.byCountry.length, 'country', 'countries')}`}
                      title={o.title}
                      indicators={o.indicators}
                      budget={o.budget}
                      expenditure={o.expenditure}
                      status={o.status}
                    />
                  ))}
                </div>
              )}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}
