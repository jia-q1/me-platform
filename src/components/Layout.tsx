import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { getDataMode, isOnline, reloadData } from '../data/api';
import { updatesAvailable } from '../data/updates';
import { useData } from '../data/useData';

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/projects', label: 'Projects' },
  { to: '/countries', label: 'Countries' },
  { to: '/funding-sources', label: 'Funding sources' },
  { to: '/finances', label: 'Finances' },
  { to: '/analytics', label: 'Analytics' },
  ...(updatesAvailable
    ? [
        { to: '/data-issues', label: 'Data issues' },
        { to: '/update', label: 'Update data' },
      ]
    : []),
];

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const updatedAt = useDataUpdates();
  const mode = useData(() => getDataMode(), [pathname]).data;

  // Start each new screen at the top, like a normal page load.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <>
      <a href="#main" className="skip">
        Skip to content
      </a>
      {mode === 'sample' && (
        <div className="sample-banner" role="note">
          <div className="in">
            <strong>Sample data.</strong>{' '}
            {isOnline ? (
              <>
                All names and figures are placeholders: no real data has been published yet.{' '}
                <Link to="/update" className="banner-link">
                  Publish the spreadsheets
                </Link>
              </>
            ) : (
              'All names and figures are placeholders until the data pipeline is connected.'
            )}
          </div>
        </div>
      )}
      {mode === 'local' && (
        <div className="sample-banner" role="note">
          <div className="in">
            <strong>Real tracker data, local preview only.</strong> Budgets and funding aren't in the trackers yet.
          </div>
        </div>
      )}
      {updatedAt && pathname !== '/update' && (
        <div className="update-banner" role="status">
          <div className="in">
            <span>
              <strong>New data arrived</strong> at {new Date(updatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.
            </span>
            <button type="button" className="btn-w btn-sm" onClick={() => window.location.reload()}>
              Show the new figures
            </button>
          </div>
        </div>
      )}
      <header className="site-head">
        <div className="in">
          <Link to="/" className="brand">
            <span>CB M&amp;E Platform</span>
            <span>Crisis Bureau · Results and resources</span>
          </Link>
          <nav className="nav" aria-label="Main">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? 'on' : undefined)}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          {__SIGN_IN__ && (
            <a href="/logout" className="sign-out">
              Sign out
            </a>
          )}
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="site-foot">
        <div className="in">
          <span>United Nations Development Programme · Crisis Bureau</span>
          <span>Sources: country office results trackers, finance team's Power BI dashboard</span>
        </div>
      </footer>
    </>
  );
}

/**
 * `npm run dev:data` only: the dev server says when it has read new spreadsheets
 * (server/local.ts). Returns when that happened, so the page can offer to show them.
 */
function useDataUpdates(): string | null {
  const [at, setAt] = useState<string | null>(null);
  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot) return;
    const onUpdate = (d: { at: string }) => {
      reloadData();
      setAt(d.at);
    };
    hot.on('cbme:data-updated', onUpdate);
    return () => hot.off('cbme:data-updated', onUpdate);
  }, []);
  return at;
}
