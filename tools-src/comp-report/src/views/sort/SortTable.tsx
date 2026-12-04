// Sort's table (the handoff, screen 6): a white card per status, its header
// sorting the columns, and a row per comp. A row takes the agent's tier: ★ ·
// 1st · 2nd · ✕ (Dispatch 15, NW-026). ★ is the main comp, one per report:
// starring a comp makes it 1st (moving the star from another), and 2nd or ✕
// takes the star off. A comp read from its page is confirmed or removed first.
// Opening a row shows the comp's card, and counts as reviewing it. What a row
// still needs is a link to the spot that gives it (NW-038).
import { useCallback, useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import type { CompOut, Tier } from '../../../engine/index.ts';
import { Info } from '../newcomp/Frame.tsx';
import type { Workspace } from '../workspace/model.ts';
import { CompCard, type CardStart } from './CompCard.tsx';
import { CheckCard } from './CheckCard.tsx';
import { RowThumb } from './RowThumb.tsx';
import { weakFlag } from '../../../workspace/review.ts';
import {
  GROUP_LABEL, monthYear, NEED_WORD, needText, nextSort, ppsfText, PRICE_LABEL, shortPrice, sizeText,
  type GroupId, type Row, type RowNeed, type SortKey, type SortState,
} from './rows.ts';

const TIERS: { tier: Tier; label: string; hint: string }[] = [
  { tier: 'primary', label: '1st', hint: '1st tier: counts. Only 1st-tier comps set the range.' },
  { tier: 'secondary', label: '2nd', hint: '2nd tier: context, shown but not counted.' },
  { tier: 'excluded', label: '✕', hint: 'Excluded' },
];
const TIER_NAME: Record<Tier, string> = { primary: '1st tier', secondary: '2nd tier', excluded: 'Excluded' };
const STAR_HINT = 'The main comp you’re comparing to. The email leads with it.';
const TIER_INFO = '1st: counts. Only 1st-tier comps set the range. 2nd: context, shown but not counted. ✕: out of every figure. ★: the main comp; the email leads with it.';

const stop = (e: MouseEvent) => e.stopPropagation();
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function SortGroup({ ws, id, rows, outById, sort, onSort, checking = null, onCheck, jump = 0 }: {
  ws: Workspace;
  id: GroupId;
  rows: Row[];
  outById: Map<string, CompOut>;
  sort: SortState;
  onSort: (next: SortState) => void;
  /** The comp whose check is open (comps.md §4), and how to open or close one, and move on once it's checked. */
  checking?: string | null;
  onCheck?: (id: string | null, after?: 'next') => void;
  /** Counts each move to the next check, which scrolls it into view. */
  jump?: number;
}) {
  const cols: { key: SortKey; label: string }[] = [
    { key: 'price', label: PRICE_LABEL[id] },
    ...(ws.sf ? [{ key: 'ppsf' as const, label: '$/ft' }, { key: 'size' as const, label: 'Size' }] : []),
    { key: 'date', label: 'Date' },
    { key: 'tier', label: 'Check, then tier' },
  ];
  return (
    <section className="so-group" aria-label={GROUP_LABEL[id]}>
      <div className={`so-ghead so-cols${ws.sf ? ' sf' : ''}`}>
        <span className={`so-sw ${id}`} aria-hidden="true" />
        <span className="so-gname">{GROUP_LABEL[id]} <span className="so-gn">{rows.length}</span></span>
        {cols.map((col) => {
          const on = sort.key === col.key;
          const button = (
            <button
              key={col.key}
              type="button"
              className={`so-colh${on ? ' on' : ''}`}
              aria-label={`Sort by ${col.label}${on ? (sort.dir === 1 ? ', ascending' : ', descending') : ''}`}
              onClick={() => onSort(nextSort(sort, col.key))}
            >
              {col.label} {on ? (sort.dir === 1 ? '↑' : '↓') : ''}
            </button>
          );
          return col.key === 'tier' ? (
            <span key={col.key} className="so-colh-tier">
              {button}
              <Info text={TIER_INFO} label="What the tiers mean" />
            </span>
          ) : button;
        })}
      </div>
      {rows.map((r) => <SortRow key={r.c.id} ws={ws} row={r} out={outById.get(r.c.id)} checkOpen={checking === r.c.id} onCheck={onCheck} jump={checking === r.c.id ? jump : 0} />)}
    </section>
  );
}

/** What the agent checks before confirming a sale Hubert found (Kimani, 2026-10-29). */
const FIND_CHECK = 'Hubert found this one on the web, and you approved it from his card after opening the link. It counts once you tier it.';

function SortRow({ ws, row, out, checkOpen = false, onCheck, jump = 0 }: {
  ws: Workspace;
  row: Row;
  out: CompOut | undefined;
  checkOpen?: boolean;
  jump?: number;
  onCheck?: (id: string | null, after?: 'next') => void;
}) {
  const cardId = useId();
  // The ★ comp's card starts open, as the handoff draws it.
  const [open, setOpen] = useState(() => row.anchor);
  const [editing, setEditing] = useState(false);
  const [collapseAsk, setCollapseAsk] = useState(0);
  const [start, setStart] = useState<CardStart | null>(null);
  const tierRef = useRef<HTMLSpanElement>(null);
  const [pendingTier, setPendingTier] = useState<Tier | null>(null);
  const [pendingAnchor, setPendingAnchor] = useState<boolean | null>(null);
  const [acting, setActing] = useState(false);
  const j = row.c.judgment;
  const rcId = row.rcId;
  const tier = pendingTier ?? row.tier;
  const anchor = pendingAnchor ?? row.anchor;
  const incomplete = row.needs.length > 0;
  const sortable = row.group !== 'unsortable' && rcId !== null;
  const onEditing = useCallback((on: boolean) => setEditing(on), []);
  const onCollapse = useCallback(() => {
    if (rcId) ws.looking('sort', rcId, false);
    setOpen(false);
    setStart(null);
    // The card unmounts with the row closing, so it can't report leaving edit mode itself.
    setEditing(false);
  }, []);

  // Leaving Sort closes the row as far as get_view goes: it shows closed when Sort mounts again.
  useEffect(() => {
    return () => {
      if (rcId) ws.looking('sort', rcId, false);
    };
  }, []);

  function reveal() {
    setOpen(true);
    // The row the agent opened last is the comp Hubert's get_view gives.
    if (rcId) ws.looking('sort', rcId, true);
    // Opening a row is reviewing it. Nothing waits on the mark; a failed one is made again next time.
    if (j && rcId && !j.reviewedAt && !ws.readOnly) ws.editComp(rcId, { reviewed: true }).catch(() => undefined);
  }

  function toggle() {
    // A comp still to check opens its check, side by side with the target (comps.md §4).
    if (toCheck) return onCheck?.(checkOpen ? null : row.c.id);
    // Editing, the card decides: it closes with nothing changed, and asks to save otherwise (NW-043).
    if (editing) return setCollapseAsk((n) => n + 1);
    if (open) onCollapse();
    else reveal();
  }

  // A trail entry's "Show" (Hubert changed this comp): the row opens, scrolls into view and marks itself,
  // at the field he changed. Only a fresh ask: Sort mounting again later doesn't replay an old one.
  const wrapRef = useRef<HTMLDivElement>(null);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    const f = ws.focus;
    if (!f || !rcId || f.reportCompId !== rcId || Date.now() - f.at > 3_000) return;
    if (f.field === 'tier' || f.field === 'anchor') {
      requestAnimationFrame(() => tierRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    } else {
      if (!open) reveal();
      if (f.field === 'note' || f.field === 'tags') setStart((s) => ({ what: f.field === 'note' ? 'note' : 'tag', n: (s?.n ?? 0) + 1 }));
      else requestAnimationFrame(() => wrapRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    }
    setFlash(false);
    requestAnimationFrame(() => setFlash(true));
    const t = window.setTimeout(() => setFlash(false), 2_500);
    return () => window.clearTimeout(t);
  }, [ws.focus?.n]);

  /** "Needs tier, note, tags": each word goes to its spot. */
  function goTo(need: RowNeed) {
    if (need === 'tier') {
      tierRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
      tierRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (need === 'confirm') return;
    if (!open) reveal();
    setStart((s) => ({ what: need, n: (s?.n ?? 0) + 1 }));
  }

  function pickTier(t: Tier) {
    if (!rcId || ws.readOnly || t === tier) return; // a tier can be changed, not cleared
    setPendingTier(t);
    // 2nd or ✕ takes the star off (the server does the same).
    if (t !== 'primary' && anchor) setPendingAnchor(false);
    ws.editComp(rcId, { tier: t })
      .catch((e: unknown) => ws.toast(`Not saved: ${message(e)}`))
      .finally(() => {
        setPendingTier(null);
        setPendingAnchor(null);
      });
  }

  function star() {
    if (!rcId || ws.readOnly) return;
    setPendingAnchor(!anchor);
    // ★ makes it 1st (NB-6).
    if (!anchor) setPendingTier('primary');
    ws.editComp(rcId, { anchor: !anchor })
      .catch((e: unknown) => ws.toast(`Not saved: ${message(e)}`))
      .finally(() => {
        setPendingAnchor(null);
        setPendingTier(null);
      });
  }

  function confirm() {
    if (!rcId || ws.readOnly) return;
    setActing(true);
    ws.editComp(rcId, { confirmed: true })
      .then(() => ws.toast('Confirmed.'))
      .catch((e: unknown) => {
        ws.toast(`Not saved: ${message(e)}`);
        setActing(false);
      });
  }

  function remove() {
    if (!rcId || ws.readOnly) return;
    setActing(true);
    ws.editComp(rcId, { removed: true })
      .then(() => ws.toast(`${row.address} is out of the report.`, {
        label: 'Undo',
        run: () => void ws.editComp(rcId, { removed: false }).catch((e: unknown) => ws.toast(`Not put back: ${message(e)}`)),
      }))
      .catch((e: unknown) => {
        ws.toast(`Not saved: ${message(e)}`);
        setActing(false);
      });
  }

  const toCheck = row.c.unconfirmed && sortable && !ws.readOnly;
  // The open check scrolls into view, so CHECK THE NEXT → lands on it.
  // Moving on to the next check brings it into view (not the first, which opens with Sort under the banner).
  useEffect(() => {
    if (checkOpen && jump > 0) requestAnimationFrame(() => wrapRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }, [jump]);
  const weak = weakFlag(j?.review, ws.level);
  // A sale Hubert found on the web (HB-8): until it's confirmed, the agent is asked to check its link.
  const hubertFind = rcId ? ws.reads.find((r) => r.reportCompId === rcId && r.foundBy === 'hubert') : undefined;
  const needLinks = row.needs.filter((n): n is Exclude<RowNeed, 'confirm'> => n !== 'confirm');

  // What the row still needs, under its tier picker (Kimani 2026-12-04): one yellow square, beside the control it asks for.
  const needsEl = incomplete && !toCheck ? (row.needs.includes('confirm') || ws.readOnly ? (
              <span className="so-need so-seg-needs"><span className="so-need-sq" aria-hidden="true" />{needText(row.needs)}</span>
            ) : (
              <span className="so-need so-seg-needs" onClick={stop}>
                <span className="so-need-sq" aria-hidden="true" />Needs{' '}
                {needLinks.map((n, i) => (
                  <span key={n}>
                    <button type="button" className="so-need-link" onClick={() => goTo(n)}>{NEED_WORD[n]}</button>
                    {i < needLinks.length - 1 ? ', ' : ''}
                  </span>
                ))}
              </span>
            )) : null;
  return (
    <div ref={wrapRef} className={`so-row-wrap${incomplete ? ' incomplete' : ''}${toCheck ? ' to-check' : ''}${checkOpen ? ' checking' : ''}${flash ? ' hb-focus' : ''}`}>
      <div className={`so-row so-cols${ws.sf ? ' sf' : ''}`} onClick={toggle}>
        <span className="so-caret" aria-hidden="true">{open || checkOpen ? '–' : '+'}</span>
        <div className="so-addr-cell">
          {!open && <RowThumb photo={j?.photos?.[0]} />}
          <span className="so-addr-line">
            <button
              type="button"
              className="so-addr"
              aria-expanded={toCheck ? checkOpen : open}
              aria-controls={open ? cardId : undefined}
              onClick={(e) => {
                stop(e);
                toggle();
              }}
            >
              {row.address}
            </button>
            {row.tags.map((t) => <span key={t} className="so-flag">{t}</span>)}
            {weak && <span className="so-weak" title={`Hubert: ${weak.reason}`}>Weak</span>}
            {hubertFind && (
              <a className="so-weak so-find" href={hubertFind.url} target="_blank" rel="noopener noreferrer" onClick={stop} title={FIND_CHECK}>
                Hubert’s find ↗
              </a>
            )}
            {row.group === 'unsortable' && <span className="so-unsortable">{row.c.unsortable ?? 'This comp can’t be sorted.'}</span>}
          </span>
        </div>
        {open ? (
          <>
            <span />
            {ws.sf && <><span /><span /></>}
            <span />
          </>
        ) : (
          <>
            <span className="so-price">{shortPrice(row.price)}</span>
            {ws.sf && <span>{ppsfText(row)}</span>}
            {ws.sf && (
              <span className="so-size">
                {sizeText(row)}
                {row.sizeEst && <span className="so-est" title="Approximate size" aria-label="approximate" />}
              </span>
            )}
            <span>{monthYear(row.date)}</span>
          </>
        )}
        {!sortable ? <span /> : row.c.unconfirmed ? (
          <span className="so-confirm" onClick={stop}>
            {ws.readOnly ? <span className="so-tier-ro">To check</span> : (
              <button
                type="button"
                className="so-check-btn"
                aria-expanded={checkOpen}
                disabled={acting}
                title={hubertFind ? FIND_CHECK : 'Check it against its page, side by side with the target: until then it counts in neither result'}
                onClick={() => onCheck?.(checkOpen ? null : row.c.id)}
              >
                CHECK
              </button>
            )}
          </span>
        ) : (
          <span className="so-tier-cell">
            <span className="so-seg" role="group" aria-label={`Tier for ${row.address}`} onClick={stop} ref={tierRef}>
              <button
                type="button"
                className={`star${anchor ? ' on' : ''}`}
                aria-pressed={anchor}
                aria-label="Main comp"
                title={STAR_HINT}
                disabled={ws.readOnly}
                onClick={star}
              >
                ★
              </button>
              {TIERS.map((t) => (
                <button
                  key={t.tier}
                  type="button"
                  className={`${t.tier}${tier === t.tier ? ' on' : ''}`}
                  aria-pressed={tier === t.tier}
                  aria-label={TIER_NAME[t.tier]}
                  title={t.hint}
                  disabled={ws.readOnly}
                  onClick={() => pickTier(t.tier)}
                >
                  {t.label}
                </button>
              ))}
            </span>
            {needsEl}
          </span>
        )}
      </div>
      {checkOpen && toCheck && (
        <CheckCard ws={ws} row={row} out={out} id={cardId} onChecked={() => onCheck?.(row.c.id, 'next')} onRemoved={() => onCheck?.(null)} />
      )}
      {open && !toCheck && <CompCard ws={ws} row={row} out={out} id={cardId} onEditing={onEditing} start={start} collapseAsk={collapseAsk} onCollapse={onCollapse} />}
    </div>
  );
}
