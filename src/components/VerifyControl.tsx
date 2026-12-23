import { useState } from 'react';
import type { Indicator, VerificationLevel } from '../data/types';
import { deleteItem, saveVerification } from '../data/updates';
import { verificationHelp, verificationLabel } from '../lib/format';
import { useToast } from './ui';

type Verification = NonNullable<Indicator['verification']>;

/**
 * Set how a country's figure was verified (owner's five levels). Shown under each
 * indicator on the country output page when the platform can save changes.
 */
export function VerifyControl({ indicatorId, current, onSaved }: { indicatorId: string; current: Verification | null; onSaved: (v: Verification | null) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState<VerificationLevel | ''>(current?.level ?? '');
  const [note, setNote] = useState(current?.note ?? '');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      if (!level) {
        if (current?.id) await deleteItem('verifications', current.id);
        onSaved(null);
      } else {
        const by = localStorage.getItem('cbme:name') ?? undefined;
        const v = await saveVerification({ indicatorId, level, note, by });
        onSaved({ id: v.id, level: v.level, note: v.note, by: v.by ?? null, at: v.at });
      }
      toast('Verification saved.');
      setOpen(false);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <div className="verify-line">
        {current?.note && <span className="muted">Verification note: {current.note} </span>}
        <button type="button" className="link-btn" onClick={() => setOpen(true)}>
          {current ? 'Change verification' : 'Set verification'}
        </button>
      </div>
    );

  return (
    <div className="issue-form verify-form">
      <fieldset className="issue-figures">
        <legend>How was this figure verified?</legend>
        {(Object.keys(verificationLabel) as VerificationLevel[]).map((l) => (
          <label key={l} className="checkbox">
            <input type="radio" name={`verify-${indicatorId}`} checked={level === l} onChange={() => setLevel(l)} />
            <span>
              <strong>{verificationLabel[l]}</strong>: {verificationHelp[l]}
            </span>
          </label>
        ))}
        <label className="checkbox">
          <input type="radio" name={`verify-${indicatorId}`} checked={level === ''} onChange={() => setLevel('')} />
          <span>
            <strong>Not verified yet</strong>: as reported by the country office.
          </span>
        </label>
      </fieldset>
      <label className="field field-grow">
        <span>Note (optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Spot check by CO team, 12 Dec; distribution lists on SharePoint" />
      </label>
      <div className="issue-form-buttons">
        <button type="button" className="btn" disabled={busy} onClick={save}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn-o" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
