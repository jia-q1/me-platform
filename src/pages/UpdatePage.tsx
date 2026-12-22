/**
 * "Update data": bring in new tracker spreadsheets, and add what the spreadsheets don't
 * have (risks, map sites, contacts, photos). Works with `npm run dev:data` only, for now.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { listCountries, listOutputs, listProjects } from '../data/api';
import { useData } from '../data/useData';
import type { Country, FundingType, Output, Project, RiskLevel } from '../data/types';
import {
  checkFiles,
  deleteItem,
  discardUpload,
  downloadUrl,
  exampleUrl,
  getManual,
  getStatus,
  photoUrl,
  publishUpload,
  refreshNow,
  saveContacts,
  saveDonor,
  savePhotoDetails,
  saveRisk,
  saveSite,
  updatesAvailable,
  updatesOnline,
  uploadPhoto,
  whereLabel,
  type Change,
  type Changes,
  type CheckResult,
  type Issue,
  type Manual,
  type ManualDonor,
  type ManualPhoto,
  type ManualRisk,
  type ManualSite,
  type Status,
} from '../data/updates';
import { MapPanel } from '../components/MapPanel';
import { Badge, Empty, Loaded, Note, PageHeader, Panel, RiskBadge, useToast } from '../components/ui';
import { date, monthLabel, num, plural } from '../lib/format';

const TABS = [
  { id: 'spreadsheets', label: 'Spreadsheets' },
  { id: 'risks', label: 'Risks' },
  { id: 'sites', label: 'Map sites' },
  { id: 'donors', label: 'Donors' },
  { id: 'contacts', label: 'Contacts' },
  { id: 'photos', label: 'Photos' },
] as const;
type TabId = (typeof TABS)[number]['id'];

interface Ref {
  projects: Project[];
  countries: Country[];
  outputs: Output[];
}

export function UpdatePage() {
  const [params, setParams] = useSearchParams();
  const tab: TabId = TABS.find((t) => t.id === params.get('tab'))?.id ?? 'spreadsheets';
  const ref = useData(
    () => Promise.all([listProjects(), listCountries(), listOutputs()]).then(([projects, countries, outputs]) => ({ projects, countries, outputs })),
    [],
  );
  const manual = useManual();

  return (
    <div className="wrap">
      <PageHeader
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Update data' }]}
        title="Update data"
        meta="Bring in the latest project spreadsheets, and add what the spreadsheets don't have: risks, map sites, donors, contacts and photos."
      />
      {!updatesAvailable ? (
        <Panel>
          <p style={{ marginTop: 0 }}>
            <strong>Updating isn't available on this version of the platform yet.</strong>
          </p>
          <Note>
            For now, data is updated on the platform team's computer. Once the platform is hosted with UNDP IT's approval, this page will let
            you upload spreadsheets and add risks, map sites, contacts and photos here.
          </Note>
        </Panel>
      ) : (
        <>
          <div className="tabs" role="tablist" aria-label="What to update">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={tab === t.id ? 'tab tab-on' : 'tab'}
                onClick={() => setParams(t.id === 'spreadsheets' ? {} : { tab: t.id })}
              >
                {t.label}
              </button>
            ))}
          </div>
          <Loaded state={ref}>
            {(r) =>
              tab === 'spreadsheets' ? (
                <SpreadsheetsTab />
              ) : !manual.data ? (
                <div className="state">{manual.error ?? 'Loading…'}</div>
              ) : tab === 'risks' ? (
                <RisksTab ref_={r} manual={manual.data} reload={manual.reload} />
              ) : tab === 'sites' ? (
                <SitesTab ref_={r} manual={manual.data} reload={manual.reload} />
              ) : tab === 'donors' ? (
                <DonorsTab ref_={r} manual={manual.data} reload={manual.reload} />
              ) : tab === 'contacts' ? (
                <ContactsTab ref_={r} manual={manual.data} reload={manual.reload} />
              ) : (
                <PhotosTab ref_={r} manual={manual.data} reload={manual.reload} />
              )
            }
          </Loaded>
        </>
      )}
    </div>
  );
}

function useManual() {
  const [data, setData] = useState<Manual | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    if (!updatesAvailable) return;
    getManual().then(setData, (e: Error) => setError(e.message));
  }, []);
  useEffect(reload, [reload]);
  return { data, error, reload };
}

// ---------------------------------------------------------------------------
// Spreadsheets: what's in the platform now, and uploading new ones
// ---------------------------------------------------------------------------

const triggerLabel: Record<string, string> = {
  automatic: 'automatically, after a spreadsheet changed',
  manual: 'by hand',
  upload: 'from an upload',
  start: 'when the platform started',
};

function when(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${date(iso.slice(0, 10))}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

function SpreadsheetsTab() {
  const toast = useToast();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => getStatus().then(setStatus, (e: Error) => setError(e.message)), []);
  useEffect(() => {
    void load();
    if (updatesOnline) return; // nothing changes by itself on the published site
    const t = window.setInterval(load, 8000);
    return () => window.clearInterval(t);
  }, [load]);

  async function refresh() {
    setRefreshing(true);
    try {
      const r = await refreshNow();
      toast(r.lastRun?.ok ? 'The spreadsheets were read again.' : 'The update failed. See the message on the page.');
      await load();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }

  if (error) return <div className="state state-error">{error}</div>;
  if (!status) return <div className="state">Loading…</div>;
  const report = status.report;
  const online = !!status.online;

  return (
    <>
      <HowToUpdate open={!report} />
      <Panel
        title="Data in the platform now"
        aside={
          status.running ? (
            <Badge tone="info">Updating…</Badge>
          ) : report ? (
            <span>
              {online ? 'Published' : 'Updated'} {when(online ? status.lastRun?.at : report.generatedAt)}
            </span>
          ) : null
        }
      >
        {status.lastRun && !status.lastRun.ok && (
          <div className="alert alert-bad" role="alert">
            <strong>The last update didn't work.</strong> The platform is still showing the data from before.
            {status.lastRun.message && <pre className="alert-detail">{status.lastRun.message}</pre>}
          </div>
        )}
        {!report ? (
          <Empty>
            {online
              ? 'Nothing has been published yet, so the platform shows sample data. To start, upload the spreadsheets of all three projects below.'
              : 'No data has been read yet.'}
          </Empty>
        ) : (
          <>
            {status.lastRun?.ok && !online && (
              <p className="muted" style={{ marginTop: 0 }}>
                Last updated {triggerLabel[status.lastRun.trigger] ?? ''}.
              </p>
            )}
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Project</th>
                    <th>Spreadsheet</th>
                    {!online && <th>Last saved</th>}
                    <th className="num">Figures read</th>
                    <th>To fill in</th>
                  </tr>
                </thead>
                <tbody>
                  {report.files.map((f) => (
                    <tr key={f.projectId}>
                      <td>{f.project}</td>
                      <td>{f.file ?? <span className="text-bad">Missing: {f.message}</span>}</td>
                      {!online && <td>{f.modified ? when(f.modified) : '—'}</td>}
                      <td className="num">{num(f.figures)}</td>
                      <td>
                        {f.file && (
                          <span className="file-links">
                            <a href={downloadUrl(f.projectId)} download title={`Download ${f.file}, with the figures in the platform now`}>
                              Download
                            </a>
                            <a href={exampleUrl(f.projectId)} download title="The same spreadsheet with made-up numbers">
                              See an example
                            </a>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted">
              <strong>Download</strong> gives you the spreadsheet the platform uses now, ready to fill in with the new numbers and
              upload below. <strong>See an example</strong> is the same spreadsheet filled in with made-up numbers, with a "Read me"
              tab explaining what goes where. The example can't be uploaded.
            </p>
            <IssueSummary issues={report.issues} />
            {report.issues.length > 0 && (
              <p>
                <Link to="/data-issues">See them by country on Data issues →</Link>
              </p>
            )}
          </>
        )}
        {!online && (
        <div className="auto-note">
          <div>
            <strong>Automatic updates are on.</strong> When a spreadsheet in{' '}
            {status.watching.map((w, i) => (
              <span key={w}>
                {i > 0 && ' or '}
                <code>{w}</code>
              </span>
            ))}{' '}
            is saved, the platform reads it again within a few seconds.
            {!status.trackersFolder && (
              <span className="muted"> The platform can also watch a shared SharePoint folder; the platform team sets this up once.</span>
            )}
          </div>
          <button type="button" className="btn-o" onClick={refresh} disabled={refreshing || status.running}>
            {refreshing ? 'Reading…' : 'Read the spreadsheets again now'}
          </button>
        </div>
        )}
      </Panel>

      <Upload current={report} onPublished={load} />
    </>
  );
}

/** Step-by-step help, for someone who updates the platform only every few months. */
function HowToUpdate({ open }: { open: boolean }) {
  return (
    <details className="panel how-to" open={open}>
      <summary>
        <h2 className="serif">How to update the data</h2>
        <span className="muted">Step by step, about 10 minutes</span>
      </summary>
      <ol className="how-to-steps">
        <li>
          <strong>Get the spreadsheet for each project.</strong> Either press <strong>Download</strong> under "Data in the platform
          now" and type the new numbers in (<strong>See an example</strong> shows a filled-in one), or download the latest version
          the country offices filled in on SharePoint, as an Excel file (<code>.xlsx</code>).
          <span className="hint-block">
            Save it as an Excel Workbook (<code>.xlsx</code>), keeping the same name. If SharePoint only offers PDF, CSV or ODS:
            choose <strong>Download as ODS</strong>, open the file in Excel, then <strong>File → Save As → Excel Workbook (.xlsx)</strong>.
            Don't use CSV: it rounds some figures.
          </span>
        </li>
        <li>
          <strong>Drag them into "Upload new spreadsheets"</strong> below. You can update one project or all of them.
        </li>
        <li>
          <strong>Read the check.</strong> A <span className="text-bad">red</span> box means a cell couldn't be read: ask the country
          office to fix it in the SharePoint spreadsheet, then download and upload again. <strong>Yellow</strong> boxes are figures
          that look odd; they can still be published, but it's worth asking about them. "What changes" lists every figure that will
          change.
        </li>
        <li>
          <strong>Press Publish.</strong> Everyone sees the new figures straight away. The previous spreadsheets are kept.
        </li>
        <li>
          <strong>Risks, map sites, contacts and photos</strong> aren't in the spreadsheets: add or edit them in the other tabs above.
        </li>
      </ol>
      <Note>Something looks wrong after publishing? Upload the previous spreadsheets again and publish them.</Note>
    </details>
  );
}

function IssueSummary({ issues, previous }: { issues: Issue[]; previous?: Issue[] }) {
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  const seen = new Set((previous ?? []).map((i) => `${i.project}|${i.where}|${i.message}`));
  const isNew = (i: Issue) => !previous || !seen.has(`${i.project}|${i.where}|${i.message}`);
  const newWarnings = warnings.filter(isNew);
  const oldWarnings = warnings.filter((i) => !isNew(i));

  return (
    <div className="issues">
      {errors.length > 0 ? (
        <div className="alert alert-bad">
          <strong>{plural(errors.length, 'problem')} to fix in the spreadsheets.</strong> These cells couldn't be read.
          <IssueList issues={errors} />
        </div>
      ) : (
        <div className="alert alert-good">
          <strong>Every cell could be read.</strong>
        </div>
      )}
      {previous ? (
        <>
          {newWarnings.length > 0 ? (
            <div className="alert alert-warn">
              <strong>{plural(newWarnings.length, 'new figure')} to check</strong> with the country office. They look wrong, but
              they can still be published.
              <IssueList issues={newWarnings} />
            </div>
          ) : (
            <p className="muted">No new figures to check.</p>
          )}
          {oldWarnings.length > 0 && (
            <details className="issue-more">
              <summary>{plural(oldWarnings.length, 'figure')} already flagged before</summary>
              <IssueList issues={oldWarnings} />
            </details>
          )}
        </>
      ) : (
        warnings.length > 0 && (
          <details className="issue-more">
            <summary>
              <strong>{plural(warnings.length, 'figure')} to check</strong> with the country offices (they look wrong)
            </summary>
            <IssueList issues={warnings} />
          </details>
        )
      )}
    </div>
  );
}

function IssueList({ issues }: { issues: Issue[] }) {
  const byProject = new Map<string, Issue[]>();
  for (const i of issues) byProject.set(i.project, [...(byProject.get(i.project) ?? []), i]);
  return (
    <div className="issue-list">
      {[...byProject].map(([project, list]) => (
        <div key={project}>
          <div className="eyebrow">{project}</div>
          <ul>
            {list.map((i, n) => (
              <li key={n}>
                {i.message} <span className="muted">({whereLabel(i.where)})</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

type Phase = 'choose' | 'checking' | 'checked' | 'publishing' | 'done';

function Upload({ current, onPublished }: { current: Status['report']; onPublished: () => void }) {
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>('choose');
  const [result, setResult] = useState<CheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function choose(list: FileList | null) {
    const files = [...(list ?? [])];
    if (files.length === 0) return;
    setError(null);
    setPhase('checking');
    try {
      setResult(await checkFiles(files));
      setPhase('checked');
    } catch (e) {
      setError((e as Error).message);
      setPhase('choose');
    }
  }

  async function publish() {
    if (!result?.id) return;
    setPhase('publishing');
    try {
      const r = await publishUpload(result.id);
      if (r.lastRun && !r.lastRun.ok) throw new Error('The files were saved, but reading them failed. See "Data in the platform now".');
      setPhase('done');
      toast('Published.');
      onPublished();
    } catch (e) {
      setError((e as Error).message);
      setPhase('checked');
    }
  }

  function reset() {
    if (result?.id && phase === 'checked') void discardUpload(result.id);
    setResult(null);
    setError(null);
    setPhase('choose');
    if (input.current) input.current.value = '';
  }

  const step = phase === 'choose' || phase === 'checking' ? 1 : phase === 'done' ? 3 : 2;

  return (
    <Panel title="Upload new spreadsheets">
      <ol className="steps" aria-label="Steps">
        {['Choose the spreadsheets', 'Check what changed', 'Publish'].map((s, i) => (
          <li key={s} className={i + 1 === step ? 'step-on' : i + 1 < step ? 'step-done' : ''}>
            <span className="step-n">{i + 1}</span> {s}
          </li>
        ))}
      </ol>

      {error && (
        <div className="alert alert-bad" role="alert">
          {error}
        </div>
      )}

      {phase === 'choose' && (
        <label
          className={`dropzone${dragging ? ' dropzone-on' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void choose(e.dataTransfer.files);
          }}
        >
          <input ref={input} type="file" accept=".xlsx" multiple className="sr-only" onChange={(e) => void choose(e.target.files)} />
          <strong>Drag the Excel spreadsheets here</strong>
          <span>or click to choose them. One file per project; you don't need to upload all three.</span>
          <span className="muted">Nothing changes on the platform until you press Publish.</span>
        </label>
      )}

      {phase === 'checking' && <div className="state">Checking the spreadsheets… this takes a few seconds.</div>}

      {result && (phase === 'checked' || phase === 'publishing') && (
        <CheckView result={result} current={current} publishing={phase === 'publishing'} onPublish={publish} onCancel={reset} />
      )}

      {phase === 'done' && (
        <div className="alert alert-good">
          <strong>Published.</strong> Every page of the platform now shows the figures from these spreadsheets. The previous files are kept
          as history.
          <div style={{ marginTop: 12 }}>
            <button type="button" className="btn-o" onClick={reset}>
              Upload more
            </button>{' '}
            <Link to="/projects" className="btn">
              See the projects
            </Link>
          </div>
        </div>
      )}
    </Panel>
  );
}

function CheckView({
  result,
  current,
  publishing,
  onPublish,
  onCancel,
}: {
  result: CheckResult;
  current: Status['report'];
  publishing: boolean;
  onPublish: () => void;
  onCancel: () => void;
}) {
  const report = result.report;
  const blocked = !result.id || !report || report.errors > 0;
  return (
    <div className="check">
      <h3 className="check-h">Files</h3>
      <ul className="file-list">
        {result.uploaded.map((u) => (
          <li key={u.file}>
            <Badge tone="good">New</Badge> <strong>{u.project}</strong>: {u.file}
          </li>
        ))}
        {result.kept.map((k) => (
          <li key={k.file}>
            <Badge tone="neutral">Unchanged</Badge> <strong>{k.project}</strong>: keeps the current file
          </li>
        ))}
        {result.unmatched.map((u) => (
          <li key={u.file}>
            <Badge tone="bad">Not used</Badge> {u.file}: {u.reason}
          </li>
        ))}
      </ul>
      {result.unmatched.some((u) => u.reason.includes("doesn't match")) && (
        <Note>
          File names need to start the same way as the current ones, for example “JSB Global Project Master Monitoring…” or “(REVIVE 2)
          Master Monitoring…”.
        </Note>
      )}

      {report && (
        <>
          <h3 className="check-h">Problems</h3>
          <IssueSummary issues={report.issues} previous={current?.issues ?? []} />
        </>
      )}

      {result.changes &&
        (report && report.errors > 0 ? (
          <>
            <h3 className="check-h">What changes</h3>
            <p className="muted">
              Shown once every file can be read. A file that couldn't be read would look as if all its figures were removed, but nothing
              changes: publishing is blocked until the problems are fixed.
            </p>
          </>
        ) : (
          <ChangesView changes={result.changes} />
        ))}

      <div className="check-actions">
        <button type="button" className="btn" onClick={onPublish} disabled={blocked || publishing}>
          {publishing ? 'Publishing…' : 'Publish this update'}
        </button>
        <button type="button" className="btn-o" onClick={onCancel} disabled={publishing}>
          Cancel
        </button>
        {report && report.errors > 0 && <span className="text-bad">Fix the problems in the spreadsheets, then upload them again.</span>}
      </div>
    </div>
  );
}

function changeWhat(c: Change): string {
  const parts = [c.measure];
  if (c.breakdown && c.breakdown !== 'total') parts.push(c.breakdown[0].toUpperCase() + c.breakdown.slice(1));
  if (c.funding) parts.push(c.funding);
  return parts.join(' · ');
}

const show = (v: number | string | null) => (v == null ? '—' : typeof v === 'number' ? num(v) : v);

function ChangesView({ changes }: { changes: Changes }) {
  const [all, setAll] = useState(false);
  const projects = Object.entries(changes.summary);
  const items = all ? changes.items : changes.items.slice(0, 25);
  return (
    <>
      <h3 className="check-h">What changes</h3>
      {changes.total === 0 ? (
        <p className="muted">No figures change compared with the data in the platform now.</p>
      ) : (
        <>
          <ul className="change-summary">
            {projects.map(([p, s]) => (
              <li key={p}>
                <strong>{p}</strong>: {[s.changed && `${plural(s.changed, 'figure')} changed`, s.added && `${num(s.added)} new`, s.removed && `${num(s.removed)} removed`]
                  .filter(Boolean)
                  .join(', ')}
              </li>
            ))}
          </ul>
          <div className="table-wrap">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Country</th>
                  <th>Indicator</th>
                  <th>Month</th>
                  <th>Figure</th>
                  <th className="num">Before</th>
                  <th className="num">After</th>
                </tr>
              </thead>
              <tbody>
                {items.map((c, i) => (
                  <tr key={i}>
                    <td>{c.country ?? <span className="muted">Whole project</span>}</td>
                    <td className="cell-wrap">{c.indicator}</td>
                    <td>{c.month ? monthLabel(c.month) : '—'}</td>
                    <td>{changeWhat(c)}</td>
                    <td className="num muted">{show(c.before)}</td>
                    <td className="num">
                      <strong>{show(c.after)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {changes.items.length > 25 && (
            <button type="button" className="link-btn" onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : `Show all ${num(changes.items.length)}`}
            </button>
          )}
          {changes.total > changes.items.length && <Note>Showing the first {num(changes.items.length)} of {num(changes.total)} changes.</Note>}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------

interface TabProps {
  ref_: Ref;
  manual: Manual;
  reload: () => void;
}

function Field({ label, hint, children, wide }: { label: string; hint?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`field${wide ? ' field-wide' : ''}`}>
      <span>{label}</span>
      {children}
      {hint && <small className="hint">{hint}</small>}
    </label>
  );
}

/** Save and delete with a message either way. */
function useSaver(reload: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (action: () => Promise<unknown>, done: string) => {
      setBusy(true);
      try {
        await action();
        toast(done);
        reload();
        return true;
      } catch (e) {
        toast((e as Error).message);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [reload, toast],
  );
  return { busy, run };
}

const countryName = (ref: Ref, id: string | null | undefined) => ref.countries.find((c) => c.id === id)?.name ?? '—';
const projectName = (ref: Ref, id: string | null | undefined) => ref.projects.find((p) => p.id === id)?.name ?? '—';

// ---- Risks ----------------------------------------------------------------

const emptyRisk = { id: undefined as string | undefined, countryId: '', title: '', level: 'medium' as RiskLevel, owner: '', mitigation: '', nextReview: '' };

function RisksTab({ ref_, manual, reload }: TabProps) {
  const [form, setForm] = useState(emptyRisk);
  const { busy, run } = useSaver(reload);
  const set = (k: keyof typeof emptyRisk) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const risks = [...manual.risks].sort((a, b) => countryName(ref_, a.countryId).localeCompare(countryName(ref_, b.countryId)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await run(() => saveRisk(form), form.id ? 'Risk updated.' : 'Risk added.')) setForm(emptyRisk);
  }
  const edit = (r: ManualRisk) => setForm({ ...emptyRisk, ...r, owner: r.owner ?? '', mitigation: r.mitigation ?? '', nextReview: r.nextReview ?? '' });

  return (
    <div className="grid-form">
      <Panel title={form.id ? 'Edit risk' : 'Add a risk'}>
        <form className="form" onSubmit={submit}>
          <Field label="Country">
            <select required value={form.countryId} onChange={set('countryId')}>
              <option value="">Choose…</option>
              {ref_.countries.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Level">
            <select value={form.level} onChange={set('level')}>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </Field>
          <Field label="Risk" wide>
            <input required value={form.title} onChange={set('title')} placeholder="e.g. Access to project sites restricted by insecurity" />
          </Field>
          <Field label="What is being done about it" wide>
            <textarea rows={3} value={form.mitigation} onChange={set('mitigation')} />
          </Field>
          <Field label="Who follows it up">
            <input value={form.owner} onChange={set('owner')} placeholder="Name or role" />
          </Field>
          <Field label="Next review">
            <input type="date" value={form.nextReview} onChange={set('nextReview')} />
          </Field>
          <FormButtons busy={busy} editing={!!form.id} onCancel={() => setForm(emptyRisk)} />
        </form>
      </Panel>
      <Panel title="Risks" aside={<span>{plural(risks.length, 'risk')}</span>}>
        {risks.length === 0 ? (
          <Empty>No risks added yet. They appear on each country's page.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Country</th>
                  <th>Risk</th>
                  <th>Level</th>
                  <th>Next review</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {risks.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={`/countries/${r.countryId}`}>{countryName(ref_, r.countryId)}</Link>
                    </td>
                    <td className="cell-wrap">
                      {r.title}
                      {r.owner && <div className="muted">Followed up by {r.owner}</div>}
                    </td>
                    <td>
                      <RiskBadge level={r.level} />
                    </td>
                    <td>{date(r.nextReview)}</td>
                    <RowActions onEdit={() => edit(r)} onDelete={() => run(() => deleteItem('risks', r.id), 'Risk deleted.')} what="this risk" />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

function FormButtons({ busy, editing, onCancel, label = 'Save' }: { busy: boolean; editing: boolean; onCancel: () => void; label?: string }) {
  return (
    <div className="form-actions">
      <button type="submit" className="btn" disabled={busy}>
        {busy ? 'Saving…' : editing ? 'Save changes' : label}
      </button>
      {editing && (
        <button type="button" className="btn-o" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  );
}

function RowActions({ onEdit, onDelete, what }: { onEdit: () => void; onDelete: () => void; what: string }) {
  return (
    <td className="row-actions">
      <button type="button" className="link-btn" onClick={onEdit}>
        Edit
      </button>
      <button type="button" className="link-btn link-btn-bad" onClick={() => window.confirm(`Delete ${what}?`) && onDelete()}>
        Delete
      </button>
    </td>
  );
}

// ---- Donors ---------------------------------------------------------------

type DonorForm = {
  id?: string;
  name: string;
  type: FundingType;
  agreement: string;
  startYear: string;
  endYear: string;
  /** Project id → amount as typed ('' = funds it, amount not known). Absent = doesn't fund it. */
  amounts: Record<string, string>;
  reports: { name: string; due: string; submitted: boolean }[];
};
const emptyDonor = (): DonorForm => ({ name: '', type: 'bilateral', agreement: '', startYear: '', endYear: '', amounts: {}, reports: [{ name: '', due: '', submitted: false }] });

/** "1,250,000" or "$1.25m" → 1250000 */
function parseAmount(s: string): number | null {
  const t = s.replace(/[$,\s]/g, '').toLowerCase();
  if (!t) return null;
  const m = t.match(/^(\d+(?:\.\d+)?)(k|m)?$/);
  if (!m) return NaN;
  return Number(m[1]) * (m[2] === 'm' ? 1e6 : m[2] === 'k' ? 1e3 : 1);
}

const usd = (n: number | null) => (n == null ? 'amount not known' : `USD ${num(n)}`);

function DonorsTab({ ref_, manual, reload }: TabProps) {
  const [form, setForm] = useState<DonorForm>(emptyDonor);
  const { busy, run } = useSaver(reload);
  const toast = useToast();
  const set = (k: 'name' | 'type' | 'agreement' | 'startYear' | 'endYear') => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const setReport = (i: number, patch: Partial<DonorForm['reports'][number]>) =>
    setForm({ ...form, reports: form.reports.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const toggleProject = (id: string, on: boolean) => {
    const amounts = { ...form.amounts };
    if (on) amounts[id] = '';
    else delete amounts[id];
    setForm({ ...form, amounts });
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const projects = Object.entries(form.amounts).map(([projectId, a]) => ({ projectId, amount: parseAmount(a) }));
    if (projects.length === 0) return toast('Tick at least one project this donor funds.');
    if (projects.some((p) => Number.isNaN(p.amount))) return toast('Write amounts as numbers, e.g. 1,250,000 or 1.25m.');
    const reports = form.reports.filter((r) => r.name || r.due);
    if (reports.some((r) => !r.name || !r.due)) return toast('Each report needs a name and a due date.');
    const year = (s: string) => (s ? Number(s) : null);
    const ok = await run(
      () => saveDonor({ id: form.id, name: form.name, type: form.type, agreement: form.agreement, startYear: year(form.startYear), endYear: year(form.endYear), projects, reports }),
      form.id ? 'Donor updated.' : 'Donor added.',
    );
    if (ok) setForm(emptyDonor());
  }
  const edit = (d: ManualDonor) =>
    setForm({
      id: d.id,
      name: d.name,
      type: d.type,
      agreement: d.agreement ?? '',
      startYear: d.startYear?.toString() ?? '',
      endYear: d.endYear?.toString() ?? '',
      amounts: Object.fromEntries(d.projects.map((p) => [p.projectId, p.amount == null ? '' : num(p.amount)])),
      reports: [...d.reports, { name: '', due: '', submitted: false }],
    });

  return (
    <div className="grid-form">
      <Panel title={form.id ? 'Edit donor' : 'Add a donor'}>
        <form className="form" onSubmit={submit}>
          <Field label="Donor">
            <input required value={form.name} onChange={set('name')} placeholder="e.g. Republic of Korea" />
          </Field>
          <Field label="Type">
            <select value={form.type} onChange={set('type')}>
              <option value="bilateral">Bilateral</option>
              <option value="multilateral">Multilateral</option>
              <option value="core">UNDP core</option>
            </select>
          </Field>
          <Field label="Agreement number" hint="Optional, e.g. the Quantum award number">
            <input value={form.agreement} onChange={set('agreement')} />
          </Field>
          <Field label="From year">
            <input type="number" min={2000} max={2100} value={form.startYear} onChange={set('startYear')} placeholder="2026" />
          </Field>
          <Field label="To year">
            <input type="number" min={2000} max={2100} value={form.endYear} onChange={set('endYear')} placeholder="2027" />
          </Field>

          <fieldset className="field-wide form-group">
            <legend>Projects it funds, and how much (USD)</legend>
            {ref_.projects.map((p) => {
              const on = p.id in form.amounts;
              return (
                <div key={p.id} className="donor-project">
                  <label className="checkbox">
                    <input type="checkbox" checked={on} onChange={(e) => toggleProject(p.id, e.target.checked)} />
                    {p.name}
                  </label>
                  {on && (
                    <input
                      aria-label={`Amount for ${p.name}`}
                      value={form.amounts[p.id]}
                      onChange={(e) => setForm({ ...form, amounts: { ...form.amounts, [p.id]: e.target.value } })}
                      placeholder="e.g. 1,250,000 (leave empty if not known)"
                    />
                  )}
                </div>
              );
            })}
          </fieldset>

          <fieldset className="field-wide form-group">
            <legend>Reports owed to this donor</legend>
            {form.reports.map((r, i) => (
              <div key={i} className="donor-report">
                <input aria-label="Report" value={r.name} onChange={(e) => setReport(i, { name: e.target.value })} placeholder="e.g. Interim narrative report" />
                <input aria-label="Due date" type="date" value={r.due} onChange={(e) => setReport(i, { due: e.target.value })} />
                <label className="checkbox">
                  <input type="checkbox" checked={r.submitted} onChange={(e) => setReport(i, { submitted: e.target.checked })} />
                  Sent
                </label>
              </div>
            ))}
            <button type="button" className="link-btn" onClick={() => setForm({ ...form, reports: [...form.reports, { name: '', due: '', submitted: false }] })}>
              + Add another report
            </button>
          </fieldset>

          <FormButtons busy={busy} editing={!!form.id} onCancel={() => setForm(emptyDonor())} />
        </form>
      </Panel>
      <Panel title="Donors" aside={<span>{plural(manual.donors.length, 'donor')}</span>}>
        {manual.donors.length === 0 ? (
          <Empty>No donors added yet. They appear under Funding sources, and their report dates on the home page.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Donor</th>
                  <th>Projects</th>
                  <th>Next report</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {manual.donors.map((d) => {
                  const next = d.reports.find((r) => !r.submitted);
                  return (
                    <tr key={d.id}>
                      <td>
                        <Link to={`/funding-sources/${d.id}`}>{d.name}</Link>
                      </td>
                      <td className="cell-wrap">
                        {d.projects.map((p) => (
                          <div key={p.projectId}>
                            {projectName(ref_, p.projectId)}: {usd(p.amount)}
                          </div>
                        ))}
                      </td>
                      <td>{next ? `${next.name}, ${date(next.due)}` : '—'}</td>
                      <RowActions onEdit={() => edit(d)} onDelete={() => run(() => deleteItem('donors', d.id), 'Donor deleted.')} what={d.name} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

// ---- Map sites ------------------------------------------------------------

const emptySite = { id: undefined as string | undefined, name: '', countryId: '', projectId: '', outputId: '', location: '', peopleReached: '' };

/** "15.5, 32.5" (as copied from Google Maps) → [15.5, 32.5] */
function parseLocation(s: string): [number, number] | null {
  const n = s.match(/-?\d+(?:\.\d+)?/g)?.map(Number);
  if (!n || n.length !== 2 || Math.abs(n[0]) > 90 || Math.abs(n[1]) > 180) return null;
  return [n[0], n[1]];
}

function SitesTab({ ref_, manual, reload }: TabProps) {
  const toast = useToast();
  const [form, setForm] = useState(emptySite);
  const { busy, run } = useSaver(reload);
  const set = (k: keyof typeof emptySite) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const country = ref_.countries.find((c) => c.id === form.countryId);
  const projects = ref_.projects.filter((p) => !country || country.projectIds.includes(p.id));
  const outputs = ref_.outputs.filter((o) => o.projectId === form.projectId && o.byCountry.some((r) => r.countryId === form.countryId));
  const parsed = parseLocation(form.location);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!parsed) return toast('Paste the location as two numbers, e.g. 15.59, 32.53');
    const site = {
      id: form.id,
      name: form.name,
      countryId: form.countryId,
      projectId: form.projectId,
      outputId: form.outputId || undefined,
      lat: parsed[0],
      lng: parsed[1],
      peopleReached: form.peopleReached === '' ? null : Number(form.peopleReached),
    };
    if (await run(() => saveSite(site), form.id ? 'Site updated.' : 'Site added.')) setForm(emptySite);
  }
  const edit = (s: ManualSite) =>
    setForm({ id: s.id, name: s.name, countryId: s.countryId, projectId: s.projectId, outputId: s.outputId ?? '', location: `${s.lat}, ${s.lng}`, peopleReached: s.peopleReached?.toString() ?? '' });

  return (
    <>
      <div className="grid-form">
        <Panel title={form.id ? 'Edit site' : 'Add a site'}>
          <form className="form" onSubmit={submit}>
            <Field label="Site name" wide>
              <input required value={form.name} onChange={set('name')} placeholder="e.g. Water station, north district" />
            </Field>
            <Field label="Country">
              <select required value={form.countryId} onChange={(e) => setForm({ ...form, countryId: e.target.value, projectId: '', outputId: '' })}>
                <option value="">Choose…</option>
                {ref_.countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Project">
              <select required value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value, outputId: '' })}>
                <option value="">Choose…</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Output (optional)" wide>
              <select value={form.outputId} onChange={set('outputId')} disabled={outputs.length === 0}>
                <option value="">Not linked to one output</option>
                {outputs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.number != null ? `Output ${o.number}: ` : ''}
                    {o.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Location"
              hint={
                parsed ? (
                  `Latitude ${parsed[0]}, longitude ${parsed[1]}`
                ) : (
                  <>In Google Maps, right-click the place and click the numbers at the top of the menu to copy them. Paste them here.</>
                )
              }
            >
              <input required value={form.location} onChange={set('location')} placeholder="e.g. 13.18, 30.21" inputMode="decimal" />
            </Field>
            <Field label="People reached (optional)">
              <input type="number" min={0} value={form.peopleReached} onChange={set('peopleReached')} />
            </Field>
            <FormButtons busy={busy} editing={!!form.id} onCancel={() => setForm(emptySite)} />
          </form>
        </Panel>
        <Panel title="On the map">
          <MapPanel
            sizeLabel="people reached at site"
            points={[
              ...manual.sites.map((s) => ({ id: s.id, label: `${s.name} · ${projectName(ref_, s.projectId)}`, lat: s.lat, lng: s.lng, value: s.peopleReached, group: projectName(ref_, s.projectId) })),
              ...(parsed && !form.id ? [{ id: 'new', label: form.name || 'New site', lat: parsed[0], lng: parsed[1], value: null, group: 'New site' }] : []),
            ]}
          />
        </Panel>
      </div>
      <Panel title="Sites" aside={<span>{plural(manual.sites.length, 'site')}</span>}>
        {manual.sites.length === 0 ? (
          <Empty>No sites added yet. They appear on the maps on country and output pages.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Site</th>
                  <th>Country</th>
                  <th>Project</th>
                  <th className="num">People reached</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {manual.sites.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td>{countryName(ref_, s.countryId)}</td>
                    <td>{projectName(ref_, s.projectId)}</td>
                    <td className="num">{num(s.peopleReached)}</td>
                    <RowActions onEdit={() => edit(s)} onDelete={() => run(() => deleteItem('sites', s.id), 'Site deleted.')} what={s.name} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}

// ---- Contacts -------------------------------------------------------------

function ContactsTab({ ref_, manual, reload }: TabProps) {
  const blank = { name: '', title: '', email: '' };
  const [portfolio, setPortfolio] = useState(manual.contacts.portfolio ?? { ...blank, title: 'M&E focal point' });
  const [projects, setProjects] = useState<Manual['contacts']['projects']>(manual.contacts.projects);
  const { busy, run } = useSaver(reload);

  const row = (value: typeof blank, onChange: (v: typeof blank) => void) => (
    <>
      <Field label="Name">
        <input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
      </Field>
      <Field label="Role">
        <input value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} placeholder="e.g. M&E focal point" />
      </Field>
      <Field label="Email">
        <input type="email" value={value.email} onChange={(e) => onChange({ ...value, email: e.target.value })} placeholder="name@undp.org" />
      </Field>
    </>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => saveContacts({ portfolio, projects }), 'Contacts saved.');
      }}
    >
      <Panel title="Platform contact">
        <Note>Shown on the home page, for questions about the platform and its data.</Note>
        <div className="form form-3">{row(portfolio, setPortfolio)}</div>
      </Panel>
      {ref_.projects.map((p) => (
        <Panel key={p.id} title={p.name}>
          <Note>The project's M&amp;E focal point, shown on the project page.</Note>
          <div className="form form-3">{row(projects[p.id] ?? blank, (v) => setProjects({ ...projects, [p.id]: v }))}</div>
        </Panel>
      ))}
      <div className="form-actions">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Saving…' : 'Save contacts'}
        </button>
      </div>
    </form>
  );
}

// ---- Photos ---------------------------------------------------------------

const emptyPhoto = { id: undefined as string | undefined, caption: '', countryId: '', projectId: '', date: '' };

function PhotosTab({ ref_, manual, reload }: TabProps) {
  const toast = useToast();
  const [form, setForm] = useState(emptyPhoto);
  const [file, setFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const { busy, run } = useSaver(reload);
  const set = (k: keyof typeof emptyPhoto) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const country = ref_.countries.find((c) => c.id === form.countryId);
  const projects = ref_.projects.filter((p) => !country || country.projectIds.includes(p.id));

  function clear() {
    setForm(emptyPhoto);
    setFile(null);
    if (fileInput.current) fileInput.current.value = '';
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const details = { caption: form.caption, countryId: form.countryId, projectId: form.projectId, date: form.date };
    if (form.id) {
      if (await run(() => savePhotoDetails({ id: form.id!, ...details, countryId: details.countryId || null, projectId: details.projectId || null, date: details.date || null }), 'Photo updated.')) clear();
      return;
    }
    if (!file) return toast('Choose a photo first.');
    if (file.size > 15_000_000) return toast('This photo is larger than 15 MB. Use a smaller version.');
    if (await run(() => uploadPhoto(file, details), 'Photo added.')) clear();
  }
  const edit = (p: ManualPhoto) => {
    setFile(null);
    setForm({ id: p.id, caption: p.caption, countryId: p.countryId ?? '', projectId: p.projectId ?? '', date: p.date ?? '' });
  };

  return (
    <div className="grid-form">
      <Panel title={form.id ? 'Edit photo details' : 'Add a photo'}>
        <form className="form" onSubmit={submit}>
          {!form.id && (
            <Field label="Photo" wide hint="JPG or PNG, up to 15 MB. Make sure the people shown agreed to it being used.">
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </Field>
          )}
          {preview && <img src={preview} alt="" className="photo-preview" />}
          <Field label="Caption" wide>
            <input required value={form.caption} onChange={set('caption')} placeholder="What the photo shows, where" />
          </Field>
          <Field label="Country">
            <select required value={form.countryId} onChange={(e) => setForm({ ...form, countryId: e.target.value, projectId: '' })}>
              <option value="">Choose…</option>
              {ref_.countries.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Project">
            <select value={form.projectId} onChange={set('projectId')}>
              <option value="">Not linked to one project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date taken">
            <input type="date" value={form.date} onChange={set('date')} />
          </Field>
          <FormButtons busy={busy} editing={!!form.id} onCancel={clear} label="Add photo" />
        </form>
      </Panel>
      <Panel title="Photos" aside={<span>{plural(manual.photos.length, 'photo')}</span>}>
        {manual.photos.length === 0 ? (
          <Empty>No photos yet. They appear on the country and project pages.</Empty>
        ) : (
          <div className="photo-grid photo-grid-sm">
            {manual.photos.map((p) => (
              <figure key={p.id} className="photo">
                <img src={photoUrl(p)} alt={p.caption} loading="lazy" />
                <figcaption>
                  {p.caption}
                  <span className="muted">
                    {countryName(ref_, p.countryId)}
                    {p.projectId && ` · ${projectName(ref_, p.projectId)}`}
                    {p.date && ` · ${date(p.date)}`}
                  </span>
                  <span className="photo-actions">
                    <button type="button" className="link-btn" onClick={() => edit(p)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="link-btn link-btn-bad"
                      onClick={() => window.confirm('Delete this photo?') && run(() => deleteItem('photos', p.id), 'Photo deleted.')}
                    >
                      Delete
                    </button>
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
