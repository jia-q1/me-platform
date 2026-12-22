/**
 * Data issues: what the check found in the spreadsheets that are published now, by
 * country, so the person who updates the data (or a country office) can see what to fix.
 * It reads the same check as the Update data page (`report` in /status).
 *
 * Each issue can be marked as checked (it moves to "Checked"), or, when it points to
 * figures, one of them corrected. A correction is applied by the pipeline, only while the
 * spreadsheet still has the old value (pipeline/run.py apply_corrections).
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { listCountries } from '../data/api';
import type { Country } from '../data/types';
import {
  deleteItem,
  getManual,
  getStatus,
  issueKey,
  saveCheck,
  saveCorrection,
  updatesAvailable,
  whereLabel,
  type Issue,
  type IssueCheck,
  type Manual,
  type ManualCorrection,
  type Report,
} from '../data/updates';
import { Empty, FilterBar, Note, PageHeader, Panel, SelectField, StatTile, useToast } from '../components/ui';
import { date, num, plural } from '../lib/format';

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

type Loaded = { report: Report | null; manual: Manual | null; countries: Country[] };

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

  // Kept on screen while reloading after a save, so the page doesn't jump.
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!updatesAvailable) return setData({ report: null, manual: null, countries: [] });
    try {
      const [status, manual, countries] = await Promise.all([getStatus(), getManual(), listCountries()]);
      setData({ report: status.report, manual, countries });
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const header = (
    <PageHeader
      crumbs={[{ label: 'Home', to: '/' }, { label: 'Data issues' }]}
      title="Data issues"
      meta="Figures in the trackers that look wrong or couldn't be read, by country. They come from the check that runs on every spreadsheet upload."
    />
  );
  if (error) return <div className="wrap">{header}<div className="state state-error">{error}</div></div>;
  if (!data) return <div className="wrap">{header}<div className="state">Loading…</div></div>;
  const { report, manual, countries } = data;
  if (!updatesAvailable || !report || !manual)
    return (
      <div className="wrap">
        {header}
        <Empty>{!updatesAvailable ? 'The data check only runs on the real data. This preview uses sample data.' : 'No spreadsheets have been published yet.'}</Empty>
      </div>
    );

  const checks = manual.checks ?? [];
  const corrections = manual.corrections ?? [];
  const checkFor = (i: Issue) => checks.find((c) => c.key === issueKey(i));
  const all = report.issues;
  const open = all.filter((i) => !checkFor(i));
  const checked = all.filter((i) => checkFor(i));
  const countryLink = (name: string) => countries.find((c) => c.name.toLowerCase() === name.toLowerCase());
  const matches = (i: Issue) =>
    (!project || i.project === project) && (!country || (i.country ?? NO_COUNTRY) === country) && (!kind || kindOf(i).id === kind);
  const shown = open.filter(matches);
  const projects = [...new Set(all.map((i) => i.project))].sort();
  const countryNames = [...new Set(all.map((i) => i.country ?? NO_COUNTRY))].sort(byCountry);
  const kindsPresent = [...KINDS, OTHER].filter((k) => all.some((i) => kindOf(i).id === k.id));
  const errors = shown.filter((i) => i.level === 'error');

  // Group by country, then by kind.
  const groups = new Map<string, Issue[]>();
  for (const i of shown) groups.set(i.country ?? NO_COUNTRY, [...(groups.get(i.country ?? NO_COUNTRY) ?? []), i]);
  const ordered = [...groups].sort(([a], [b]) => byCountry(a, b));

  return (
    <div className="wrap">
      {header}
      <div className="stats-grid">
        <StatTile label="Figures to check" value={String(shown.length - errors.length)} sub={errors.length ? `and ${plural(errors.length, 'cell')} that couldn't be read` : 'Published, but they look wrong'} />
        <StatTile label="Countries affected" value={String(ordered.filter(([c]) => c !== NO_COUNTRY).length)} />
        <StatTile label="Checked or corrected" value={String(checked.length + corrections.length)} sub={`${checked.length} checked · ${corrections.length} corrected`} />
        <StatTile label="Spreadsheets checked" value={date(report.generatedAt.slice(0, 10))} sub={plural(report.files.filter((f) => f.file).length, 'project')} />
      </div>

      <section className="panel issue-help">
        <h2 className="serif">What to do with an issue</h2>
        <p className="note">Under each issue, "The platform uses" says which number is shown on the site while the issue is open.</p>
        <dl>
          <div>
            <dt>Mark as checked</dt>
            <dd>
              Use this when you have looked into it and nothing needs to change. For example, the country office confirmed the figure is
              right, or the issue doesn't affect what the site shows. <strong>No numbers change.</strong> The issue moves to the "Checked"
              list at the bottom with your note, so others can see it has been dealt with. If the figure later changes in the spreadsheet,
              the issue comes back.
            </dd>
          </div>
          <div>
            <dt>Correct a figure</dt>
            <dd>
              Use this when a number is wrong and you know the right one. Choose the wrong figure, type the right number and say who
              confirmed it. <strong>The site uses your number straight away</strong>, and the totals are recalculated. Your number is used
              only until the country office changes that cell in the spreadsheet. After that, the spreadsheet's number is used again.
            </dd>
          </div>
        </dl>
      </section>

      <FilterBar>
        <SelectField label="Project" value={project} onChange={(v) => setFilter('project', v)} options={[{ value: '', label: 'All projects' }, ...projects.map((p) => ({ value: p, label: p }))]} />
        <SelectField label="Country" value={country} onChange={(v) => setFilter('country', v)} options={[{ value: '', label: 'All countries' }, ...countryNames.map((c) => ({ value: c, label: c }))]} />
        <SelectField
          label="Kind of issue"
          value={kind}
          onChange={(v) => setFilter('kind', v)}
          options={[{ value: '', label: 'All kinds' }, ...kindsPresent.map((k) => ({ value: k.id, label: k.label }))]}
        />
      </FilterBar>

      {shown.length === 0 ? (
        <Empty>{open.length === 0 ? 'No open issues: every figure has been read, checked or corrected.' : 'No open issues match these filters.'}</Empty>
      ) : (
        <div className="stack">
          {ordered.map(([name, list]) => {
            const c = name === NO_COUNTRY ? undefined : countryLink(name);
            const byKind = [...KINDS, OTHER].map((k) => ({ k, items: list.filter((i) => kindOf(i).id === k.id) })).filter((g) => g.items.length > 0);
            return (
              <Panel key={name} title={c ? <Link to={`/countries/${c.id}`}>{name}</Link> : name} aside={<span className="muted">{plural(list.length, 'issue')}</span>}>
                {byKind.map(({ k, items }) => (
                  <div key={k.id} className="issue-group">
                    <h3 className="issue-kind">
                      {k.label} <span className="muted">({items.length})</span>
                    </h3>
                    {k.help && <p className="note">{k.help}</p>}
                    <ul className="issue-rows">
                      {items.map((i) => (
                        <IssueRow key={issueKey(i)} issue={i} onSaved={load} />
                      ))}
                    </ul>
                  </div>
                ))}
              </Panel>
            );
          })}
        </div>
      )}

      {corrections.length > 0 && <CorrectionsPanel corrections={corrections} status={report.corrections ?? []} onChanged={load} />}
      {checked.length > 0 && <CheckedPanel issues={checked} checkFor={checkFor} onChanged={load} />}

      <Note>
        To fix an issue for good, ask the country office to correct the cell in the SharePoint tracker, then upload it on{' '}
        <Link to="/update">Update data</Link>. A figure corrected here is used only until that cell changes in the spreadsheet.
      </Note>
    </div>
  );
}

const byCountry = (a: string, b: string) => (a === NO_COUNTRY ? 1 : b === NO_COUNTRY ? -1 : a.localeCompare(b));

/** "1,500", or "—". */
const fig = (v: number | null | undefined) => (v == null ? '—' : num(v));

/**
 * Which number the platform shows while the issue is open, following pipeline/build.py:
 * an indicator's target is its Total target row (female and male are shown as entered),
 * a project target is the project row's figure, and results are the sum of the months.
 */
function numberUsed(i: Issue): string | null {
  const f = i.figures ?? [];
  const by = (label: string) => f.find((x) => x.label.startsWith(label));
  switch (kindOf(i).id) {
    case 'total': {
      const m = i.message.match(/months add up to ([\d,]+(?:\.\d+)?)/);
      return m ? `the months added up, ${m[1]}. The sheet's Total isn't used.` : 'the months added up. The sheet’s Total isn’t used.';
    }
    case 'gender': {
      const total = by('Total');
      const fem = by('Female');
      const male = by('Male');
      return total
        ? `${fig(total.value)} as the target, from the Total target. Female (${fig(fem?.value)}) and male (${fig(male?.value)}) are shown as entered in the female/male breakdown.`
        : 'the Total target as the target. Female and male are shown as entered.';
    }
    case 'project-target': {
      const total = by('Total');
      return total ? `${fig(total.value)}, the target on the project row. It isn’t replaced by the sum of the countries.` : 'the target on the project row.';
    }
    case 'no-target':
      return 'the results are shown, but without progress against a target.';
    case 'future':
      return 'nothing: this figure is ignored until that month.';
    case 'skipped':
      return 'nothing: this row isn’t in the platform.';
    default:
      return null;
  }
}

/** One open issue, with "Mark as checked" and (when it points to figures) "Correct a figure". */
function IssueRow({ issue: i, onSaved }: { issue: Issue; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const [mode, setMode] = useState<'none' | 'check' | 'correct'>('none');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [by, setBy] = useState(() => localStorage.getItem('cbme:name') ?? '');
  const figures = i.figures ?? [];
  const [cell, setCell] = useState(figures[0]?.cell ?? '');
  const [value, setValue] = useState('');
  const chosen = figures.find((f) => f.cell === cell);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (by) localStorage.setItem('cbme:name', by);
      if (mode === 'check') {
        await saveCheck({ key: issueKey(i), note, by: by || undefined });
        toast('Marked as checked.');
      } else if (chosen) {
        const n = Number(value.replace(/[,\s]/g, ''));
        if (value.trim() === '' || !Number.isFinite(n)) throw new Error('Enter the correct number.');
        await saveCorrection({
          project: i.project,
          cell: chosen.cell,
          label: [i.country, i.indicator, chosen.label].filter(Boolean).join(' · '),
          was: chosen.value,
          value: n,
          reason: note,
          by: by || undefined,
        });
        toast('Corrected. The figures have been recalculated.');
      }
      await onSaved();
    } catch (err) {
      toast((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <li className={i.level === 'error' ? 'issue-row text-bad' : 'issue-row'}>
      <span className="muted">{i.project}</span>
      {i.indicator && <> · {i.indicator}</>}
      <br />
      {i.message} <span className="muted">({whereLabel(i.where)})</span>
      {numberUsed(i) && (
        <div className="issue-used">
          <strong>The platform uses</strong> {numberUsed(i)}
        </div>
      )}
      {mode === 'none' ? (
        <div className="issue-actions">
          <button
            type="button"
            className="btn-o btn-sm"
            onClick={() => setMode('check')}
            title="The figure is fine, or it doesn't matter: nothing changes in the figures, the issue moves to the Checked list."
          >
            Mark as checked
          </button>
          {figures.length > 0 && (
            <button
              type="button"
              className="btn-o btn-sm"
              onClick={() => setMode('correct')}
              title="One of these numbers is wrong: type the right one. The platform uses it until the spreadsheet changes."
            >
              Correct a figure
            </button>
          )}
        </div>
      ) : (
        <form className="issue-form" onSubmit={submit}>
          {mode === 'correct' && (
            <>
              <fieldset className="issue-figures">
                <legend>Which figure is wrong?</legend>
                {figures.map((f) => (
                  <label key={f.cell} className="check">
                    <input type="radio" name={`fig-${issueKey(i)}`} checked={cell === f.cell} onChange={() => setCell(f.cell)} />
                    {f.label}: <strong>{fig(f.value)}</strong> <span className="muted">(cell {f.cell.split('!').pop()})</span>
                  </label>
                ))}
              </fieldset>
              <label className="field">
                <span>Correct number</span>
                <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={chosen ? fig(chosen.value) : ''} required />
              </label>
            </>
          )}
          <label className="field field-grow">
            <span>{mode === 'check' ? 'Note (optional)' : 'Why, or who confirmed it'}</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required={mode === 'correct'}
              placeholder={mode === 'check' ? 'e.g. Confirmed with the country office: the figure is right' : 'e.g. DRC CO confirmed by email on 22 Dec'}
            />
          </label>
          <label className="field">
            <span>Your name (optional)</span>
            <input value={by} onChange={(e) => setBy(e.target.value)} />
          </label>
          <div className="issue-form-buttons">
            <button type="submit" className="btn btn-sm" disabled={busy}>
              {busy ? (mode === 'correct' ? 'Recalculating…' : 'Saving…') : mode === 'check' ? 'Mark as checked' : 'Save correction'}
            </button>
            <button type="button" className="btn-o btn-sm" onClick={() => setMode('none')} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

function CorrectionsPanel({
  corrections,
  status,
  onChanged,
}: {
  corrections: ManualCorrection[];
  status: NonNullable<Report['corrections']>;
  onChanged: () => Promise<void>;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  async function remove(c: ManualCorrection) {
    if (!window.confirm(`Remove this correction? The platform will use the spreadsheet's figure (${fig(c.was)}) again.`)) return;
    setBusy(c.id);
    try {
      await deleteItem('corrections', c.id);
      toast('Correction removed. The figures have been recalculated.');
      await onChanged();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <Panel title="Figures corrected on the platform" aside={<span className="muted">{corrections.length}</span>}>
      <p className="note">
        These replace the spreadsheet's figure until the country office changes that cell. Then the spreadsheet is used again.
      </p>
      <div className="table-wrap">
        <table className="table table-sm">
          <thead>
            <tr>
              <th>Figure</th>
              <th className="num">Spreadsheet</th>
              <th className="num">Corrected to</th>
              <th>Why</th>
              <th>In use</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {corrections.map((c) => {
              const s = status.find((x) => x.id === c.id);
              return (
                <tr key={c.id}>
                  <td>
                    <span className="muted">{c.project}</span> · {c.label} <span className="muted">(cell {c.cell.split('!').pop()})</span>
                  </td>
                  <td className="num">{fig(c.was)}</td>
                  <td className="num">
                    <strong>{fig(c.value)}</strong>
                  </td>
                  <td>
                    {c.reason}
                    <br />
                    <span className="muted">
                      {c.by ? `${c.by}, ` : ''}
                      {date(c.at.slice(0, 10))}
                    </span>
                  </td>
                  <td>
                    {!s ? (
                      <span className="muted">Not yet</span>
                    ) : s.applied ? (
                      'Yes'
                    ) : (
                      <span className="text-bad">No: the spreadsheet {s.found ? `now has ${fig(s.now)}` : 'no longer has this cell'}</span>
                    )}
                  </td>
                  <td>
                    <button type="button" className="btn-o btn-sm" onClick={() => remove(c)} disabled={busy === c.id}>
                      {busy === c.id ? 'Removing…' : 'Remove'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function CheckedPanel({ issues, checkFor, onChanged }: { issues: Issue[]; checkFor: (i: Issue) => IssueCheck | undefined; onChanged: () => Promise<void> }) {
  const toast = useToast();
  async function undo(c: IssueCheck) {
    try {
      await deleteItem('checks', c.id);
      await onChanged();
    } catch (e) {
      toast((e as Error).message);
    }
  }
  return (
    <details className="panel how-to issue-checked">
      <summary>
        <h2 className="serif">Checked</h2> <span className="muted">{plural(issues.length, 'issue')} someone has looked at</span>
      </summary>
      <ul className="issue-rows">
        {issues.map((i) => {
          const c = checkFor(i)!;
          return (
            <li key={issueKey(i)}>
              <span className="muted">
                {i.project}
                {i.country ? ` · ${i.country}` : ''}
              </span>
              {i.indicator && <> · {i.indicator}</>}
              <br />
              {i.message}
              <br />
              <span className="muted">
                Checked {date(c.at.slice(0, 10))}
                {c.by ? ` by ${c.by}` : ''}
                {c.note ? `: ${c.note}` : ''}
              </span>{' '}
              <button type="button" className="link-button" onClick={() => undo(c)}>
                Undo
              </button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
