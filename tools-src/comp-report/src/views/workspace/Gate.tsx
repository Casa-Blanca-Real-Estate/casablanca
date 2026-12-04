// The Gate (Dispatch 14, item 8; the handoff, screen 7): "What do you think
// it’s worth?" Low, High and Why, before Findings shows the numbers (D-1). A
// new (practice) agent gives all three, with a why of 100+ characters, and
// can't skip; a graduated (full) agent can skip, and the why is optional. The
// server holds the same rule (gate_required, gate_why), so this never sends a
// call it would refuse. A call already given shows here, ready to change, as
// Findings' "Change it" always allowed.
import { useState } from 'react';
import { MoneyInput } from '../findings/MoneyInput.tsx';
import type { StepProps } from './model.ts';
import { homeName } from './screens.ts';
import { countWord } from '../../../workspace/format.ts';
import '../../styles/findings.css';

/** The why a new agent writes, at least (server/api/workspace.ts, PRACTICE_WHY_MIN). */
export const WHY_MIN = 100;
/** The server's cap on the why. */
const WHY_MAX = 2000;

export function Gate({ ws }: StepProps) {
  const call = ws.call;
  const [low, setLow] = useState<number | null>(call && !call.skipped ? call.low ?? null : null);
  const [high, setHigh] = useState<number | null>(call && !call.skipped ? call.high ?? null : null);
  const [why, setWhy] = useState(call?.note ?? '');
  const practice = ws.level === 'practice';
  const whyLen = why.trim().length;
  const whyOk = !practice || whyLen >= WHY_MIN;
  const rangeOk = low !== null && high !== null && low <= high;
  const ok = rangeOk && whyOk;
  const off = ws.readOnly;
  // The design pass: the question names the home, and one line says what the number is for.
  const home = homeName(ws.intake, ws.report.title);
  // The first-tier comps that count (the walk of 2026-11-10): not one taken out, waiting to be confirmed,
  // unreadable, or of the other type (property_type_mismatch), which the engine keeps out of every figure.
  const otherType = new Set((ws.output?.warnings ?? []).filter((w) => w.code === 'property_type_mismatch').flatMap((w) => w.comp_ids ?? []));
  const firsts = ws.comps.filter((c) => c.judgment?.tier === 'primary' && !c.judgment.removedAt && !c.unconfirmed && !c.unsortable && !otherType.has(c.id)).length;
  const lead = firsts
    ? `Commit a number before you see what your ${countWord(firsts)} first-tier comp${firsts === 1 ? '' : 's'} say${firsts === 1 ? 's' : ''}.`
    : 'Commit a number before you see what your comps say.';

  const show = () => {
    if (!ok || off) return;
    const note = why.trim();
    const same = call && !call.skipped && call.low === low && call.high === high && (call.note ?? '') === note;
    if (!same) ws.setCall({ low: low!, high: high!, ...(note ? { note } : {}), at: new Date().toISOString() });
    ws.go('findings');
  };
  const skip = () => {
    if (practice || off) return;
    const note = why.trim();
    if (!call?.skipped || (call.note ?? '') !== note) ws.setCall({ skipped: true, ...(note ? { note } : {}), at: new Date().toISOString() });
    ws.go('findings');
  };

  // An admin or a guest walking the report through: the sample's number and why (and its target and
  // terms, as Findings' fill does), then on to the comps.
  const fillWithSample = async () => {
    if (await ws.fillSample('findings')) ws.go('findings');
  };

  if (off && !ws.revealed) {
    return (
      <div className="gt-root">
        <div className="gt-card">
          <h2 className="gt-title">What do you think it’s worth?</h2>
          <p className="gt-quiet">The agent hasn’t given their number yet, so the range stays hidden.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="gt-root">
      <form className="gt-card" onSubmit={(e) => { e.preventDefault(); show(); }} noValidate>
        <div className="gt-head">
          <h2 className="gt-title">What do you think {home} is worth?</h2>
          <p className="gt-lead">{lead}</p>
        </div>
        {call?.skipped && !off && <p className="gt-quiet">You skipped this. Give your number now, or go on to the comps.</p>}
        <div className="gt-range">
          <label className="gt-field" htmlFor="gt-low">
            <span className="gt-label">Your low</span>
            <MoneyInput id="gt-low" className="gt-money" value={low} onChange={setLow} placeholder="$" disabled={off} />
          </label>
          <span className="gt-dash" aria-hidden="true">–</span>
          <label className="gt-field" htmlFor="gt-high">
            <span className="gt-label">Your high</span>
            <MoneyInput id="gt-high" className="gt-money" value={high} onChange={setHigh} placeholder="$" disabled={off} />
          </label>
          {/* In the gap under the fields, so fixing it doesn't move Lock it in from under the pointer (2026-12-04 walk, #18). */}
          {low !== null && high !== null && low > high && <p className="gt-error" role="alert">The low is above the high.</p>}
        </div>
        <div className="gt-why">
          <label className="gt-label" htmlFor="gt-why-text">{practice ? 'Why: which comps, and how you weighed them' : 'Why · optional'}</label>
          <textarea
            id="gt-why-text"
            className="gt-textarea"
            rows={2}
            maxLength={WHY_MAX}
            value={why}
            disabled={off}
            onChange={(e) => setWhy(e.target.value)}
            placeholder="I leaned on … because … I discounted … because …"
          />
          {practice && (
            <div className={`gt-count${whyLen >= WHY_MIN ? ' gt-count-done' : ''}`} aria-live="polite">
              {/* The design pass: a bar that fills to the minimum, yellow until it's met. */}
              <span className="gt-meter" aria-hidden="true"><span style={{ width: `${Math.min(100, (whyLen / WHY_MIN) * 100)}%` }} /></span>
              {whyLen >= WHY_MIN ? `${whyLen} characters` : `${whyLen} / ${WHY_MIN} minimum`}
            </div>
          )}
        </div>
        <div className="gt-actions">
          {practice && <span className="gt-req">All three required until you graduate</span>}
          <div className="gt-go">
            {ws.canSample && (
              <button type="button" className="btn gt-sample" disabled={Boolean(ws.busy)} onClick={() => void fillWithSample()}>
                Fill with sample
              </button>
            )}
            {!practice && !off && <button type="button" className="gt-skip" onClick={skip}>Skip</button>}
            {off
              ? <button type="button" className="btn primary" onClick={() => ws.go('findings')}>Show the comps</button>
              : <button type="submit" className="btn primary" disabled={!ok}>Lock it in · Show the range →</button>}
          </div>
        </div>
      </form>
      {ws.isAdmin && !off && (
        <p className="gt-admin">
          {ws.viewAsNewAgent
            ? <>Viewing as a new agent: all three required, no skip. <button type="button" className="link" onClick={() => ws.setViewAsNewAgent(false)}>Switch back</button></>
            : <button type="button" className="link" onClick={() => ws.setViewAsNewAgent(true)}>View as a new agent</button>}
        </p>
      )}
    </div>
  );
}
