/**
 * Data issues: what the check found in the spreadsheets that are published now, by
 * country, so the person who updates the data (or a country office) can see what to fix.
 * It reads the same check as the Update data page (`report` in /status).
 */
import { Link, useSearchParams } from 'react-router';
import { listCountries } from '../data/api';
import { getStatus, updatesAvailable, whereLabel, type Issue } from '../data/updates';
import { useData } from '../data/useData';
import { Empty, FilterBar, Loaded, Note, PageHeader, Panel, SelectField, StatTile } from '../components/ui';
import { date, plural } from '../lib/format';

/** Plain names for the kinds of warning the pipeline gives (pipeline/reader.py, checks.py). */
const KINDS: { id: string; label: string; help: string; test: RegExp }[] = [
  {
    id: 'total',
    label: "The sheet's Total doesn't match the months",
    help: 'The platform adds up the months itself, so the figures shown are right. The Total formula in the spreadsheet may need fixing.',
    test: /^The sheet's Total/,
  },
  {
    id: 'gender',
    label: "Female + male targets don't add up to the total target",
    help: 'Ask the country office which is right: the total target, or the female and male targets.',
    test: /^Female .* \+ male/,
  },
  {
    id: 'no-target',
    label: 'Results reported, but no target',
    help: 'The progress against target can’t be shown until a target is entered.',
    test: /no target/,
  },
  {
    id: 'project-target',
    label: "The project target isn't the sum of the country targets",
    help: 'Check whether a country target or the project target is out of date.',
    test: /^Project target/,
  },
  {
    id: 'future',
    label: 'A figure is entered for a month that hasn’t happened yet',
    help: 'It isn’t used until that month. It may have been typed in the wrong column.',
    test: /hasn't happened yet/,
  },
  {
    id: 'skipped',
    label: 'A row couldn’t be read and was skipped',
    help: 'Often a label typed over by mistake. Its figures aren’t in the platform until it’s fixed.',
    test: /[Ss]kipped/,
  },
];
const OTHER = { id: 'other', label: 'Other', help: '', test: /./ };
const kindOf = (i: Issue) => KINDS.find((k) => k.test.test(i.message)) ?? OTHER;

const NO_COUNTRY = 'Project level';

export function DataIssuesPage() {
  const [params, setParams] = useSearchParams();
  const project = params.get('project') ?? '';
  const country = params.get('country') ?? '';
  const kind = params.get('kind') ?? '';
  const setFilter = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const data = useData(async () => {
    if (!updatesAvailable) return { report: null, countries: [] };
    const [status, countries] = await Promise.all([getStatus(), listCountries()]);
    return { report: status.report, countries };
  }, []);

  return (
    <div className="wrap">
      <PageHeader
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Data issues' }]}
        title="Data issues"
        meta="Figures in the trackers that look wrong or couldn't be read, by country. They come from the check that runs on every spreadsheet upload."
      />
      <Loaded state={data}>
        {({ report, countries }) => {
          if (!updatesAvailable) return <Empty>The data check only runs on the real data. This preview uses sample data.</Empty>;
          if (!report) return <Empty>No spreadsheets have been published yet.</Empty>;

          const issues = report.issues;
          const countryLink = (name: string) => countries.find((c) => c.name.toLowerCase() === name.toLowerCase());
          const shown = issues.filter(
            (i) =>
              (!project || i.project === project) &&
              (!country || (i.country ?? NO_COUNTRY) === country) &&
              (!kind || kindOf(i).id === kind),
          );
          const projects = [...new Set(issues.map((i) => i.project))].sort();
          const countryNames = [...new Set(issues.map((i) => i.country ?? NO_COUNTRY))].sort((a, b) =>
            a === NO_COUNTRY ? 1 : b === NO_COUNTRY ? -1 : a.localeCompare(b),
          );
          const kindsPresent = [...KINDS, OTHER].filter((k) => issues.some((i) => kindOf(i).id === k.id));
          const errors = shown.filter((i) => i.level === 'error');

          // Group by country, then by kind.
          const groups = new Map<string, Issue[]>();
          for (const i of shown) {
            const key = i.country ?? NO_COUNTRY;
            groups.set(key, [...(groups.get(key) ?? []), i]);
          }
          const ordered = [...groups].sort(([a], [b]) => (a === NO_COUNTRY ? 1 : b === NO_COUNTRY ? -1 : a.localeCompare(b)));

          return (
            <>
              <div className="stats-grid">
                <StatTile label="Cells that couldn't be read" value={String(errors.length)} sub={errors.length ? 'Must be fixed before the next publish' : 'None'} />
                <StatTile label="Figures to check" value={String(shown.length - errors.length)} sub="Published, but they look wrong" />
                <StatTile label="Countries affected" value={String(ordered.filter(([c]) => c !== NO_COUNTRY).length)} />
                <StatTile label="Spreadsheets checked" value={date(report.generatedAt.slice(0, 10))} sub={plural(report.files.filter((f) => f.file).length, 'project')} />
              </div>

              <FilterBar>
                <SelectField label="Project" value={project} onChange={(v) => setFilter('project', v)} options={[{ value: '', label: 'All projects' }, ...projects.map((p) => ({ value: p, label: p }))]} />
                <SelectField
                  label="Country"
                  value={country}
                  onChange={(v) => setFilter('country', v)}
                  options={[{ value: '', label: 'All countries' }, ...countryNames.map((c) => ({ value: c, label: c }))]}
                />
                <SelectField
                  label="Kind of issue"
                  value={kind}
                  onChange={(v) => setFilter('kind', v)}
                  options={[{ value: '', label: 'All kinds' }, ...kindsPresent.map((k) => ({ value: k.id, label: k.label }))]}
                />
              </FilterBar>

              {shown.length === 0 ? (
                <Empty>{issues.length === 0 ? 'No issues: every figure could be read and looks consistent.' : 'No issues match these filters.'}</Empty>
              ) : (
                <div className="stack">
                  {ordered.map(([name, list]) => {
                    const c = name === NO_COUNTRY ? undefined : countryLink(name);
                    const byKind = [...KINDS, OTHER]
                      .map((k) => ({ k, items: list.filter((i) => kindOf(i).id === k.id) }))
                      .filter((g) => g.items.length > 0);
                    return (
                      <Panel
                        key={name}
                        title={c ? <Link to={`/countries/${c.id}`}>{name}</Link> : name}
                        aside={<span className="muted">{plural(list.length, 'issue')}</span>}
                      >
                        {byKind.map(({ k, items }) => (
                          <div key={k.id} className="issue-group">
                            <h3 className="issue-kind">
                              {k.label} <span className="muted">({items.length})</span>
                            </h3>
                            {k.help && <p className="note">{k.help}</p>}
                            <ul className="issue-rows">
                              {items.map((i, n) => (
                                <li key={n} className={i.level === 'error' ? 'text-bad' : undefined}>
                                  <span className="muted">{i.project}</span>
                                  {i.indicator && <> · {i.indicator}</>}
                                  <br />
                                  {i.message} <span className="muted">({whereLabel(i.where)})</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </Panel>
                    );
                  })}
                </div>
              )}
              <Note>
                These issues stay here until a corrected spreadsheet is uploaded on <Link to="/update">Update data</Link>. To fix one, ask the
                country office to correct the cell in the SharePoint tracker.
              </Note>
            </>
          );
        }}
      </Loaded>
    </div>
  );
}
