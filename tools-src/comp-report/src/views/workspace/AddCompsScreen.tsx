// Add comps, the workspace's first step (design pass, docs/comp-report/design-pass/comps.md §3, 2026-11-18; the
// canvas's "Add comps · round 1", Option A): it left the New comp window. Top to bottom: the paste block with
// the drop zone right under it; the tally against about three of each status; the comps grouped by status,
// what's still reading first (each with its own 0–100%), each row with how it compares with the target and
// Hubert's flag when it doesn't fit the guidance; a failed read in red with TRY AGAIN. No Confirm here: comps
// are taken in and read here, and checked once, on Sort (§4). The footer: ← BACK to Client info, what's
// still reading, NEXT: SORT →. Dropping the export anywhere on the screen still works.
import { Fragment, useEffect, useMemo, useState } from 'react';
import type { CompOut } from '../../../engine/index.ts';
import { linksApi, type LinkReadView } from '../../api.ts';
import { hideableRow, type WorkspaceComp } from '../../../workspace/engine-input.ts';
import { PasteBlock, useDropTarget } from '../comp/AddBar.tsx';
import { CompForm } from '../comp/CompForm.tsx';
import { StepNotes } from '../newcomp/StepBodies.tsx';
import { readPercent } from '../newcomp/Window.tsx';
import { RowThumb } from '../sort/RowThumb.tsx';
import { monthYear, shortPrice } from '../sort/rows.ts';
import { ImportNotes, prefillFrom, readTitle } from './AddComps.tsx';
import { guidanceFlags, sourceOf, TALLY_AIM, versusLine, whereOf } from './check.ts';
import { compAddress, compPrice, compStatus, STATUS_LABEL, STATUS_ORDER } from './comps.tsx';
import type { Workspace } from './model.ts';
import { mayRetry, retryRead } from './reads.ts';
import { homeName } from './screens.ts';
import '../../styles/addcomps.css';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A second's tick, for the reading rows' counters. */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [on]);
  return now;
}

function CompRow({ ws, c, out }: { ws: Workspace; c: WorkspaceComp; out: CompOut | undefined }) {
  const [busy, setBusy] = useState(false);
  const f = c.record.facts;
  const home = homeName(ws.intake, ws.report.title);
  const where = whereOf(ws, c, out);
  const vs = versusLine(c, ws.intake, where);
  const flags = guidanceFlags(c, ws.intake, where, home, ws.propertyType, ws.today);
  const price = compPrice(c).value;
  const size = f.area_sqft ? `${f.area_sqft.value.toLocaleString('en-US')} sq ft` : null;
  const bb = [f.beds ? `${f.beds.value} bd` : null, f.baths ? `${f.baths.value} ba` : null].filter(Boolean).join(' · ');
  const line = [
    price ? `${shortPrice(price)} ${compStatus(c) === 'sold' ? 'sale' : 'ask'}` : null,
    ws.sf ? size : null,
    bb || null,
    f.status_date ? monthYear(f.status_date.value) : null,
    where.sameBuilding ? 'Same building' : where.miles !== null ? `${where.miles.toFixed(1)} mi` : null,
  ].filter(Boolean).join(' · ');
  const rc = c.judgment?.reportCompId ?? null;
  // A row that can't be sorted isn't a comp of the report: it comes out of the list instead (NS-3).
  const row = rc ? null : hideableRow(c);
  const address = compAddress(c);
  function remove() {
    if (ws.readOnly) return;
    if (row) {
      setBusy(true);
      hideWithUndo(ws, [row], `${address} is out of the list.`).catch(() => setBusy(false));
      return;
    }
    if (!rc) return;
    setBusy(true);
    ws.editComp(rc, { removed: true })
      .then(() => ws.toast(`${address} is out of the report.`, {
        label: 'Undo',
        run: () => void ws.editComp(rc, { removed: false }).catch((e: unknown) => ws.toast(`Not put back: ${message(e)}`)),
      }))
      .catch((e: unknown) => {
        ws.toast(`Not saved: ${message(e)}`);
        setBusy(false);
      });
  }
  return (
    <div className="ac-row">
      <RowThumb photo={c.judgment?.photos?.[0]} className="ac-thumb" />
      <span className="ac-text">
        <span className="ac-addr" title={address}>{address}</span>
        {line && <span className="ac-line">{line}</span>}
        {vs && <span className="ac-vs">vs {home}: {vs}</span>}
        {flags[0] && <span className="ac-flag" title={flags.map((x) => x.short).join(' · ')}>{flags.map((x) => x.short).join(' · ')}</span>}
        {c.unsortable && <span className="ac-flag">{c.unsortable}</span>}
      </span>
      <span className="ac-end">
        <span className="ac-src">{sourceOf(ws, c)}</span>
        {!ws.readOnly && (rc || row) && <button type="button" className="ac-x" aria-label={`Remove ${address}`} disabled={busy} onClick={remove}>×</button>}
      </span>
    </div>
  );
}

/** Takes rows that can't be sorted out of the list, with Undo (NS-3). Rejects, after saying why, when it isn't saved. */
function hideWithUndo(ws: Workspace, ids: string[], said: string): Promise<void> {
  return ws.hideRows(ids, true)
    .then(() => ws.toast(said, {
      label: 'Undo',
      run: () => void ws.hideRows(ids, false).catch((e: unknown) => ws.toast(`Not put back: ${message(e)}`)),
    }))
    .catch((e: unknown) => {
      ws.toast(`Not saved: ${message(e)}`);
      throw e;
    });
}

/**
 * Each export dropped, with a way to take back everything it brought (Noble's walk, NS-4: he dropped the
 * CSV, then couldn't undo it). Its comps come out as Sort's remove does, with the Removed fold to put
 * one back; its rows that can't be sorted come out of the list. A comp another source also brought stays.
 */
function DroppedExports({ ws }: { ws: Workspace }) {
  const [busy, setBusy] = useState<string | null>(null);
  const list = ws.imports
    .map((imp) => {
      const rows = ws.comps.filter((c) => c.origin === 'export' && c.importId === imp.id);
      return { imp, rows };
    })
    .filter((x) => x.rows.length > 0);
  if (!list.length) return null;
  function removeAll(importId: string, rows: WorkspaceComp[]) {
    const rcs = rows.map((c) => c.judgment?.reportCompId ?? null).filter((id): id is string => id !== null);
    const hide = rows.map(hideableRow).filter((id): id is string => id !== null);
    setBusy(importId);
    void (async () => {
      let failed = 0;
      const out: string[] = [];
      for (const rc of rcs) {
        try {
          await ws.editComp(rc, { removed: true });
          out.push(rc);
        } catch {
          failed += 1;
        }
      }
      try {
        if (hide.length) await ws.hideRows(hide, true);
      } catch {
        failed += hide.length;
      }
      const done = rows.length - failed;
      ws.toast(`${done} row${done === 1 ? '' : 's'} from the export out of the report${failed ? `; ${failed} not saved` : ''}.`, {
        label: 'Undo',
        run: () => void (async () => {
          for (const rc of out) await ws.editComp(rc, { removed: false });
          if (hide.length) await ws.hideRows(hide, false);
        })().catch((e: unknown) => ws.toast(`Not all put back: ${message(e)}`)),
      });
      setBusy(null);
    })();
  }
  return (
    <ul className="ac-exports" aria-label="Exports dropped">
      {list.map(({ imp, rows }) => (
        <li key={imp.id}>
          <span className="ac-exports-name">{imp.filename ?? 'StreetEasy export'}</span>
          <span className="ac-exports-n">{rows.length} row{rows.length === 1 ? '' : 's'}</span>
          <button type="button" className="ac-x ac-exports-x" aria-label={`Remove the rows from ${imp.filename ?? 'this export'}`} title="Remove its rows" disabled={busy !== null} onClick={() => removeAll(imp.id, rows)}>×</button>
        </li>
      ))}
    </ul>
  );
}

function ReadingRow({ r, now }: { r: LinkReadView; now: number }) {
  const pct = readPercent(Math.max(0, now - (Date.parse(r.startedAt ?? r.createdAt) || now)));
  return (
    <div className="ac-row reading" aria-busy="true">
      <span className="ac-thumb reading" aria-hidden="true" />
      <span className="ac-text">
        <span className="ac-addr">{readTitle(r)}</span>
        <span className="ac-line">Reading its StreetEasy page…</span>
      </span>
      <span className="ac-end">
        <span className="ac-pct" aria-label={`Reading, ${pct}%`}>{pct}%</span>
        <span className="ac-src">From its link</span>
      </span>
    </div>
  );
}

function FailedRow({ ws, r }: { ws: Workspace; r: LinkReadView }) {
  const [typing, setTyping] = useState(false);
  const clear = () => ws.run('Clearing…', async () => ws.applyLinks(await linksApi.dismiss(ws.reportId, r.id)));
  return (
    <>
      <div className="ac-row bad">
        <span className="ac-thumb" aria-hidden="true" />
        <span className="ac-text">
          <span className="ac-addr">{readTitle(r)}</span>
          {/* The read's own message says why and what to do; a prefix said it twice (2026-12-04 walk, #24). */}
          <span className="ac-err">{r.errorMessage ?? 'StreetEasy didn’t let this page be read.'}</span>
          {!ws.readOnly && (
            <span className="ac-fix">
              {mayRetry(r) && (
                <button type="button" className="ac-bo small" disabled={Boolean(ws.busy)} onClick={() => void ws.run('Trying the link again…', () => retryRead(ws.reportId, r, ws.applyLinks))}>
                  TRY AGAIN
                </button>
              )}
              <button type="button" className="ac-lk" aria-expanded={typing} onClick={() => setTyping(!typing)}>Type it in</button>
            </span>
          )}
        </span>
        <span className="ac-end">
          <span className="ac-src">From its link</span>
          {!ws.readOnly && <button type="button" className="ac-x" aria-label="Clear" disabled={Boolean(ws.busy)} onClick={() => void clear()}>×</button>}
        </span>
      </div>
      {typing && (
        <div className="ac-row-form">
          <CompForm
            ws={ws}
            prefill={prefillFrom(r)}
            onCancel={() => setTyping(false)}
            onDone={() => {
              setTyping(false);
              void clear();
            }}
          />
        </div>
      )}
    </>
  );
}

export function AddCompsScreen({ ws }: { ws: Workspace }) {
  const [note, setNote] = useState<string | null>(null);
  const drop = useDropTarget(ws, setNote);
  const outById = useMemo(() => new Map<string, CompOut>((ws.output?.comps ?? []).map((c) => [c.id, c])), [ws.output]);
  const compReads = ws.reads.filter((r) => r.purpose === 'comp');
  const reading = compReads.filter((r) => r.status === 'queued' || r.status === 'running');
  const failed = compReads.filter((r) => r.status === 'failed');
  const now = useNow(reading.length > 0);
  const groups = STATUS_ORDER.map((s) => ({ s, list: ws.comps.filter((c) => compStatus(c) === s) }));
  const unknown = ws.comps.filter((c) => !compStatus(c));
  const hideable = unknown.map(hideableRow).filter((id): id is string => id !== null);
  const [clearing, setClearing] = useState(false);
  const any = ws.comps.length > 0 || reading.length > 0 || failed.length > 0;
  // Rows that can't be sorted aren't comps yet: the count leaves them out (Noble's walk, NS-3).
  const counted = ws.comps.length - unknown.length;

  return (
    <div className="ac" {...drop.handlers}>
      {drop.veil}
      {ws.readOnly ? <p className="ac-note">Read only: this is another agent’s report.</p> : (
        <PasteBlock ws={ws} note={note} onNote={setNote} compact={ws.comps.length > 0} />
      )}

      <div className="ac-tally" aria-label="Comps by status">
        {groups.map((g) => (
          <div key={g.s}>
            <span className="ac-tally-top">
              <span className="ac-k">{STATUS_LABEL[g.s]}</span>
              <span className="ac-tally-n">{g.list.length}<span className="ac-tally-of"> / {TALLY_AIM}</span></span>
            </span>
            <b><i style={{ width: `${Math.min(100, (g.list.length / TALLY_AIM) * 100)}%` }} /></b>
          </div>
        ))}
      </div>

      {ws.homeLeftOut.length > 0 && (
        <p className="ac-note" role="status">
          {ws.homeLeftOut.map((n) => `Left out ${n}: it’s the home.`).join(' ')}
        </p>
      )}
      {any && (
        <div className="ac-list">
          {reading.length > 0 && (
            <section className="ac-group" aria-label="Reading">
              <h3 className="ac-group-h">Reading <span>{reading.length}</span></h3>
              {reading.map((r) => <ReadingRow key={r.id} r={r} now={now} />)}
            </section>
          )}
          {failed.length > 0 && (
            <section className="ac-group" aria-label="Couldn’t read">
              <h3 className="ac-group-h">Couldn’t read <span>{failed.length}</span></h3>
              {failed.map((r) => <FailedRow key={r.id} ws={ws} r={r} />)}
            </section>
          )}
          {groups.filter((g) => g.list.length).map((g) => (
            <section key={g.s} className="ac-group" aria-label={STATUS_LABEL[g.s]}>
              <h3 className="ac-group-h">{STATUS_LABEL[g.s]} <span>{g.list.length}</span></h3>
              {g.list.map((c) => <Fragment key={c.id}><CompRow ws={ws} c={c} out={outById.get(c.id)} /></Fragment>)}
            </section>
          ))}
          {unknown.length > 0 && (
            <section className="ac-group" aria-label="Can’t be sorted">
              <h3 className="ac-group-h">
                Can’t be sorted <span>{unknown.length}</span>
                {!ws.readOnly && hideable.length > 0 && (
                  <button
                    type="button"
                    className="ac-lk ac-group-act"
                    disabled={clearing}
                    onClick={() => {
                      setClearing(true);
                      void hideWithUndo(ws, hideable, `${hideable.length} row${hideable.length === 1 ? '' : 's'} that can’t be sorted ${hideable.length === 1 ? 'is' : 'are'} out of the list.`)
                        .catch(() => undefined).finally(() => setClearing(false));
                    }}
                  >
                    Remove all that can’t be sorted
                  </button>
                )}
              </h3>
              {unknown.map((c) => <CompRow key={c.id} ws={ws} c={c} out={outById.get(c.id)} />)}
            </section>
          )}
        </div>
      )}
      {!ws.readOnly && <DroppedExports ws={ws} />}
      <ImportNotes ws={ws} />
      <div className="ac-notes">
        <StepNotes ws={ws} where="notesComps" hint="about the comps you picked" placeholder="e.g. Found these on a Saturday tour" />
      </div>

      <div className="ac-foot">
        {!ws.readOnly && <button type="button" className="ac-bo" onClick={() => ws.openStart('client')}>← BACK</button>}
        <span className="ac-foot-gap" />
        <span className="ac-foot-status" aria-live="polite">
          {reading.length ? `${reading.length} still reading: they keep going and land on Sort` : counted ? `${counted} comp${counted === 1 ? '' : 's'} in · ✓ Saved as you go` : '✓ Saved as you go'}
        </span>
        <button type="button" className="ac-bp ac-next" disabled={!ws.comps.length} onClick={() => ws.go('sort')}>NEXT: SORT →</button>
      </div>
    </div>
  );
}
