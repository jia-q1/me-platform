import { Link, useParams, useSearchParams } from 'react-router';
import { getCountry, listAnalyticsTools, listOutputsInCountry, listPhotos, listProjects, listSites } from '../data/api';
import { useData } from '../data/useData';
import type { Output, OutputCountryResult, Photo } from '../data/types';
import { AnalyticsLinks, DemographicsPanel, MoneyOverview, PhotoGallery, RiskList } from '../components/blocks';
import { MapPanel } from '../components/MapPanel';
import { Loaded, Note, PageHeader, Panel, PendingButton, ProgressBar, SubmissionBadge, ValidationBadge } from '../components/ui';
import { pctText, plural, usdM } from '../lib/format';
import { indicatorLabel, indicatorValue, progressPct, yesNoText } from '../lib/indicators';

export function CountryPage() {
  const { countryId = '' } = useParams();
  // Outputs opened on the page (?open=id,id), so a link or a reload keeps them open.
  const [params, setParams] = useSearchParams();
  const open = new Set((params.get('open') ?? '').split(',').filter(Boolean));
  const setOpen = (id: string, on: boolean) => {
    const next = new Set(open);
    if (on) next.add(id);
    else next.delete(id);
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next.size) p.set('open', [...next].join(','));
        else p.delete('open');
        return p;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  /** A location on the map was clicked: open its output and scroll to it. */
  const showOutput = (id: string) => {
    setOpen(id, true);
    window.setTimeout(() => document.getElementById(`output-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  const data = useData(
    () =>
      Promise.all([
        getCountry(countryId),
        listOutputsInCountry(countryId),
        listProjects(),
        listSites({ countryId }),
        listPhotos({ countryId }),
        listAnalyticsTools(),
      ]).then(([country, outputs, projects, sites, photos, tools]) => (country ? { country, outputs, projects, sites, photos, tools } : null)),
    [countryId],
  );

  return (
    <div className="wrap">
      <Loaded state={data} notFound="country">
        {({ country, outputs, projects, sites, photos, tools }) => {
          const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? id;
          return (
            <>
              <PageHeader
                crumbs={[{ label: 'Home', to: '/' }, { label: 'Countries', to: '/countries' }, { label: country.name }]}
                title={country.name}
                meta={
                  <>
                    <SubmissionBadge status={country.submission} />
                    {country.lastSubmittedQuarter && <span>Latest results {country.lastSubmittedQuarter}</span>}
                    <span className="chips">
                      {country.projectIds.map((id) => (
                        <Link key={id} to={`/projects/${id}`} className="chip">
                          {projectName(id)}
                        </Link>
                      ))}
                    </span>
                  </>
                }
                actions={
                  <>
                    <PendingButton>Generate report draft</PendingButton>
                  </>
                }
              />

              <Panel title="Project locations">
                {sites.length > 0 || !country.position ? (
                  <MapPanel
                    sizeLabel="people reached at site"
                    onSelect={showOutput}
                    points={sites.map((s) => ({
                      id: s.id,
                      label: `${s.name} · ${projectName(s.projectId)}`,
                      lat: s.lat,
                      lng: s.lng,
                      value: s.peopleReached,
                      group: projectName(s.projectId),
                      // The board: "clicking on locations will expand the output section".
                      select: s.outputId && outputs.some((o) => o.output.id === s.outputId) ? s.outputId : undefined,
                    }))}
                  />
                ) : (
                  <>
                    {/* No sites yet (geocodes are being collected from the country offices): show the country itself. */}
                    <MapPanel points={[{ id: country.id, label: country.name, lat: country.position.lat, lng: country.position.lng, value: null }]} />
                    <Note>Project site locations will appear here once the country office's map locations are added.</Note>
                  </>
                )}
              </Panel>

              <div className="grid-2">
                <MoneyOverview
                  budget={country.budget}
                  expenditure={country.expenditure}
                  extra={country.setAsideAllocation != null ? [{ label: 'Set-aside allocation', value: usdM(country.setAsideAllocation) }] : []}
                  footer={
                    <>
                      <div className="eyebrow" style={{ marginTop: 20 }}>
                        Top risks
                      </div>
                      <RiskList risks={country.risks} />
                    </>
                  }
                />
                <DemographicsPanel data={country.demographics} />
              </div>

              <PhotoGallery photos={photos} caption={(p) => (p.projectId ? projectName(p.projectId) : '')} />

              <h2 className="serif section-title">Outputs in {country.name}</h2>
              {outputs.length === 0 ? (
                <div className="empty">No outputs reported for this country yet.</div>
              ) : (
                <div className="stack">
                  {outputs.map(({ output, result }) => (
                    <OutputSection
                      key={output.id}
                      countryId={country.id}
                      output={output}
                      result={result}
                      projectName={projectName(output.projectId)}
                      photos={photos.filter((p) => p.projectId === output.projectId)}
                      sites={sites.filter((x) => x.outputId === output.id).length}
                      open={open.has(output.id)}
                      onToggle={(on) => setOpen(output.id, on)}
                    />
                  ))}
                </div>
              )}

              <AnalyticsLinks tools={tools} />
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

/**
 * One output in the country, opened in place (the board: clicking a location "will
 * expand the output section and will show kpis, images and progress"). The full page,
 * with the map, breakdowns and trends, is one click further.
 */
function OutputSection({
  countryId,
  output,
  result,
  projectName,
  photos,
  sites,
  open,
  onToggle,
}: {
  countryId: string;
  output: Output;
  result: OutputCountryResult;
  projectName: string;
  photos: Photo[];
  sites: number;
  open: boolean;
  onToggle: (open: boolean) => void;
}) {
  const full = `/countries/${countryId}/outputs/${output.id}`;
  const panelId = `output-body-${output.id}`;
  return (
    <section id={`output-${output.id}`} className={`panel output-section${open ? ' is-open' : ''}`}>
      <button type="button" className="output-toggle" aria-expanded={open} aria-controls={panelId} onClick={() => onToggle(!open)}>
        <span className="row-main">
          <span className="eyebrow-sm">
            {output.number != null ? `Output ${output.number} · ` : ''}
            {projectName} · {plural(result.indicators.length, 'indicator')}
          </span>
          <span className="row-title">{output.title}</span>
        </span>
        <span className="output-chevron" aria-hidden="true">
          {open ? '▾' : '▸'}
        </span>
      </button>
      {open && (
        <div id={panelId} className="output-body">
          {result.indicators.length === 0 ? (
            <p className="muted">No indicators reported for this output yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Indicator</th>
                    <th className="num">Achieved / target</th>
                    <th>Progress</th>
                    <th>Data</th>
                  </tr>
                </thead>
                <tbody>
                  {result.indicators.map((i) => {
                    const p = progressPct(i);
                    return (
                      <tr key={i.id}>
                        <td>
                          <span className="muted">{indicatorLabel(i)}</span> {i.title}
                        </td>
                        <td className="num">
                          {i.kind === 'yes-no'
                            ? `${yesNoText(i.yesNo?.achieved ?? null)} / ${yesNoText(i.yesNo?.target ?? null)}`
                            : `${indicatorValue(i, i.achieved.direct)} / ${indicatorValue(i, i.target.direct)}`}
                        </td>
                        <td className="output-progress">
                          {i.kind === 'yes-no' ? null : (
                            <>
                              <ProgressBar value={p} label="Achieved against target" />
                              <span className="note">{pctText(p)}</span>
                            </>
                          )}
                        </td>
                        <td>
                          <ValidationBadge status={i.validation} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {result.indicators.some((i) => i.countsPeople && i.target.indirect != null) && (
            <p className="note">Direct figures. Indirect figures and the female, male and youth breakdown are on the full page.</p>
          )}
          {photos.length > 0 && <PhotoGallery photos={photos} />}
          <p className="output-more">
            <Link to={full}>
              Open the full page{sites > 0 ? `: map of ${plural(sites, 'site')}, breakdowns and trends` : ': breakdowns and trends'} →
            </Link>
          </p>
        </div>
      )}
    </section>
  );
}
