import { Link } from 'react-router';
import { getPortfolio } from '../data/api';
import { useData } from '../data/useData';
import { Loaded, StatTile } from '../components/ui';
import { date, pct, pctText, usdM } from '../lib/format';

const VIEWS = [
  {
    to: '/projects',
    icon: '▦',
    title: 'M&E by project',
    text: 'Results against targets for each project, by output and country, with female, male and youth breakdowns.',
    cta: 'Open projects',
  },
  {
    to: '/countries',
    icon: '◍',
    title: 'M&E by country',
    text: 'Each country at a glance for senior management: map, results by output, risks and photos.',
    cta: 'Open countries',
  },
  {
    to: '/funding-sources',
    icon: '◈',
    title: 'M&E by funding source',
    text: 'What each donor contributes, the projects and countries it funds, and the reports it is owed.',
    cta: 'Open funding sources',
  },
  {
    to: '/analytics',
    icon: '▥',
    title: 'Analytics',
    text: 'RAPIDA, the Impact Dashboard, the risk registry, and trends and gaps across the portfolio.',
    cta: 'Open analytics',
  },
];

export function HomePage() {
  const portfolio = useData(() => getPortfolio(), []);

  return (
    <>
      <section className="hero">
        <div className="in">
          <div className="eyebrow eyebrow-light">Crisis Bureau · Monitoring and evaluation</div>
          <h1 className="serif">Results, resources and risk across the crisis portfolio</h1>
          <p>
            Track results against targets and link them to budget and spending. One view by project, by country and by funding
            source.
          </p>
          <div className="hero-actions">
            <Link to="/countries?view=map" className="btn-w">
              Open portfolio map
            </Link>
            <Link to="/projects" className="btn-wo">
              Browse projects
            </Link>
          </div>
        </div>
      </section>

      <div className="wrap">
        <Loaded state={portfolio}>
          {(p) => (
            <>
              <div className="stats-grid stats-hero">
                <StatTile label="Active projects" value={p.activeProjects} />
                <StatTile label="Countries" value={p.countries} />
                <StatTile label="Budget (USD)" value={usdM(p.budget)} />
                <StatTile label="Delivery rate" value={pctText(pct(p.expenditure, p.budget))} />
              </div>
              <div className="stats-grid stats-warn">
                <StatTile
                  label="Countries with results reported"
                  value={`${p.submissionsReceived} of ${p.submissionsExpected}`}
                  sub={
                    p.submissionsReceived < p.submissionsExpected ? <Link to="/countries?status=missing">See which have none yet</Link> : 'Every country has reported results'
                  }
                />
              </div>

              <div className="grid-2">
                <section className="panel contact">
                  <div className="avatar" aria-hidden="true">
                    ◯
                  </div>
                  <div>
                    <div className="eyebrow">Responsible</div>
                    <div className="serif contact-name">
                      {p.focalPoint.name}, {p.focalPoint.title}
                    </div>
                    <p className="muted">
                      {p.focalPoint.email ? (
                        <>
                          M&amp;E focal point, Crisis Bureau. Contact for data questions, access and corrections:{' '}
                          <a href={`mailto:${p.focalPoint.email}`}>{p.focalPoint.email}</a>
                        </>
                      ) : (
                        <>
                          Add the contact person on <Link to="/update?tab=contacts">Update data → Contacts</Link>.
                        </>
                      )}
                    </p>
                  </div>
                </section>
                <section className="panel">
                  <div className="eyebrow">Next deadlines</div>
                  {p.deadlines.length === 0 && (
                    <p className="muted">
                      No report dates yet. They come from the donors added on <Link to="/update?tab=donors">Update data → Donors</Link>.
                    </p>
                  )}
                  <ul className="deadlines">
                    {p.deadlines.map((d) => (
                      <li key={d.label}>
                        <span>{d.label}</span>
                        <strong>{date(d.date)}</strong>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </>
          )}
        </Loaded>

        <h2 className="serif section-title">Choose a view</h2>
        <div className="grid-2">
          {VIEWS.map((v) => (
            <Link key={v.to} to={v.to} className="tile">
              <span className="tile-icon" aria-hidden="true">
                {v.icon}
              </span>
              <span className="tile-title serif">{v.title}</span>
              <span className="tile-text">{v.text}</span>
              <span className="tile-cta">{v.cta} →</span>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
