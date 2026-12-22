import { Link, useSearchParams } from 'react-router';
import { listCountries, listProjects } from '../data/api';
import { useData } from '../data/useData';
import type { ResultStatus } from '../data/types';
import { BudgetBars } from '../components/charts';
import { MapPanel } from '../components/MapPanel';
import { ViewToggle } from '../components/ViewToggle';
import { FilterBar, Loaded, Note, PageHeader, Panel, SearchField, SelectField, StatusBadge } from '../components/ui';
import { monthRange, pct, pctText, usdM, years } from '../lib/format';
import { SHOW_ON_TRACK } from '../lib/settings';

export function ProjectsPage() {
  const [params, setParams] = useSearchParams();
  const pillar = params.get('pillar') ?? 'all';
  const status = (params.get('status') ?? 'all') as ResultStatus | 'all';
  const q = params.get('q') ?? '';
  const view = params.get('view') === 'map' ? 'map' : 'list';

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (!value || value === 'all' || (key === 'view' && value === 'list')) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const data = useData(() => Promise.all([listProjects(), listCountries()]).then(([projects, countries]) => ({ projects, countries })), []);

  return (
    <div className="wrap">
      <PageHeader
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Projects' }]}
        title="M&E by project"
        meta="Every project in the portfolio, with its countries and results. Projects come from the results tracker spreadsheets."
        actions={<ViewToggle value={view} onChange={(v) => set('view', v)} />}
      />
      <Loaded state={data}>
        {({ projects, countries }) => {
          const pillars = [...new Set(projects.map((p) => p.pillar))];
          // Finance isn't in the data yet (it's in the Power BI report on /finances).
          const hasMoney = projects.some((p) => p.budget != null || p.expenditure != null);
          const filtered = projects.filter(
            (p) =>
              (pillar === 'all' || p.pillar === pillar) &&
              (!SHOW_ON_TRACK || status === 'all' || p.status === status) &&
              (!q || p.name.toLowerCase().includes(q.toLowerCase())),
          );
          return (
            <>
              <FilterBar>
                <SelectField label="Pillar" value={pillar} onChange={(v) => set('pillar', v)} options={[{ value: 'all', label: 'All pillars' }, ...pillars.map((p) => ({ value: p, label: p }))]} />
                {SHOW_ON_TRACK && (
                  <SelectField
                    label="Status"
                    value={status}
                    onChange={(v) => set('status', v)}
                    options={[
                      { value: 'all', label: 'All' },
                      { value: 'on-track', label: 'On track' },
                      { value: 'behind', label: 'Behind' },
                      { value: 'no-data', label: 'No data' },
                    ]}
                  />
                )}
                <SearchField value={q} onChange={(v) => set('q', v)} placeholder="Project name" />
              </FilterBar>

              {view === 'map' ? (
                <Panel title="Participating countries">
                  <MapPanel
                    sizeLabel="number of projects"
                    points={countries
                      .map((c) => ({ c, n: filtered.filter((p) => p.countryIds.includes(c.id)).length }))
                      .filter(({ c, n }) => n > 0 && c.position)
                      .map(({ c, n }) => ({
                        id: c.id,
                        label: `${c.name} · ${n} project${n > 1 ? 's' : ''}`,
                        lat: c.position!.lat,
                        lng: c.position!.lng,
                        value: n,
                        to: `/countries/${c.id}`,
                      }))}
                  />
                </Panel>
              ) : filtered.length === 0 ? (
                <div className="empty">No projects match these filters.</div>
              ) : (
                <div className="grid-3">
                  {filtered.map((p) => (
                    <Link key={p.id} to={`/projects/${p.id}`} className="tile card">
                      <span className="card-top">
                        <span className="eyebrow-sm">
                          {p.quantumId ? `Quantum ID ${p.quantumId} · ` : ''}
                          {p.countryIds.length} countries
                        </span>
                        <StatusBadge status={p.status} />
                      </span>
                      <span className="tile-title serif">{p.name}</span>
                      {hasMoney ? (
                        <>
                          <span className="kv">
                            <span>Budget (USD)</span>
                            <strong>{usdM(p.budget)}</strong>
                          </span>
                          <span className="kv">
                            <span>Delivery</span>
                            <strong>{pctText(pct(p.expenditure, p.budget))}</strong>
                          </span>
                        </>
                      ) : (
                        <span className="kv">
                          <span>Outputs</span>
                          <strong>{p.outputIds.length}</strong>
                        </span>
                      )}
                      <span className="kv">
                        <span>Results tracked</span>
                        <strong>{p.reportingPeriod ? monthRange(p.reportingPeriod) : years(p.startYear, p.endYear)}</strong>
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              {hasMoney ? (
                <Panel title="Budget and expenditure by project">
                  <BudgetBars rows={filtered.map((p) => ({ label: p.name, budget: p.budget, expenditure: p.expenditure }))} />
                  <Note>Source: Quantum.</Note>
                </Panel>
              ) : (
                <Note>
                  Budget and spending for each project are in the finance team's dashboard: <Link to="/finances">open Finances</Link>.
                </Note>
              )}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}
