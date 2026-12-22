import { Link, useSearchParams } from 'react-router';
import { PageHeader } from '../components/ui';
import { FINANCE_DASHBOARDS, financeEmbedUrl } from '../data/finance';

/**
 * The finance team's Power BI report, one tab per dashboard page (src/data/finance.ts).
 * Viewers sign in to Power BI inside the frame with their UNDP account.
 */
export function FinancesPage() {
  const [params, setParams] = useSearchParams();
  const current = FINANCE_DASHBOARDS.find((d) => d.id === params.get('d')) ?? FINANCE_DASHBOARDS[0];
  const allOnFirstPage = FINANCE_DASHBOARDS.every((d) => !d.pageName);

  return (
    <div className="wrap">
      <PageHeader
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Finances' }]}
        title="Finances"
        meta="Budget and spending from the finance team's Power BI dashboard (source: Quantum). Figures are by country office, not by output."
      />
      <div className="tabs" role="tablist" aria-label="Dashboard">
        {FINANCE_DASHBOARDS.map((d) => (
          <button
            key={d.id}
            type="button"
            role="tab"
            aria-selected={d.id === current.id}
            className={d.id === current.id ? 'tab tab-on' : 'tab'}
            onClick={() => setParams({ d: d.id }, { replace: true })}
          >
            {d.name}
          </button>
        ))}
      </div>

      <p className="muted finance-note">
        {current.description}
        {current.projectId && (
          <>
            {' · '}
            <Link to={`/projects/${current.projectId}`}>See this project's results</Link>
          </>
        )}
        {allOnFirstPage && ' · Use the page list in the dashboard to open this page.'}
      </p>

      <div className="finance-frame">
        <iframe
          key={current.id}
          title={`Power BI dashboard: ${current.name}`}
          src={financeEmbedUrl(current)}
          allowFullScreen
        />
      </div>

      <p className="muted finance-note">
        Sign in with your UNDP account if the dashboard asks. If it says you don't have access, ask the finance team to share
        the C3RT PMU Dashboard with you in Power BI.
      </p>
    </div>
  );
}
