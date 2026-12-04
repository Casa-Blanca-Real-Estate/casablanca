// Hubert's conversation (§8; the handoff's drawer): what he said before anyone
// asked, the messages, two preset questions and the input. CR-1's turn
// endpoint: one model call per request, the server owns the transcript (§8.3
// rule 6). The conversation is the report's, the same on every screen.
import seLogo from '../assets/streeteasy-logo.svg';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, chatApi, streamTurn, type HubertEmailEdit, type HubertHomeEdit, type HubertView, type ShownMessage, type TrailEntry, type TrailSource } from '../api.ts';
import type { Chip } from './hubert/copy.ts';
import { askPlaceholder, pastStep, type Guide } from './hubert/guides.ts';
import type { GuideStep } from '../../workspace/state.ts';
import { HubertNote, HubertText } from './hubert/markdown.tsx';
import { CARDS_PER_SEARCH, isListingPage } from '../../server/web-search.ts';

interface Live {
  text: string;
  progress: string[];
  tools: string[];
  /** What his last tools changed: they ran as this request started (server/api/turn.ts). */
  changes: TrailEntry[];
  note: string | null;
}

const empty: Live = { text: '', progress: [], tools: [], changes: [], note: null };

/** What Hubert looked at, in words: his tools read the report, its numbers, the screen, the email and the web; the rest change things. */
const TOOL_WORDS: Record<string, string> = {
  get_numbers: 'the numbers', get_view: 'your screen', get_report: 'the report', get_email: 'the email', web_search: 'the web', read_page: 'a web page',
};
const CHANGES = new Set(['edit_email', 'edit_comp', 'set_home_fact', 'set_client_fact', 'show_comp_link']);

/** What he's doing, in words, while he does it, with the dots moving (Kimani, 2026-11-06: not a static box). */
function Working({ text }: { text: string }) {
  return (
    <p className="hb-progress hb-working">
      {text}
      <span className="hb-dots" aria-hidden="true"><i /><i /><i /></span>
    </p>
  );
}

/** "60 Collister Street #4A in Tribeca, Manhattan | StreetEasy" → the address, and where. */
export function cardWords(title: string, url: string): { address: string; where: string | null } {
  const plain = title.replace(/\s*[|·–-]\s*StreetEasy\s*$/i, '').trim();
  const m = /^(.+?)\s+in\s+(.+)$/i.exec(plain);
  if (m) return { address: m[1]!, where: m[2]! };
  if (plain && !/^https?:/i.test(plain)) return { address: plain, where: null };
  const parts = new URL(url).pathname.split('/').filter(Boolean).slice(1);
  return { address: parts.map((p) => p.replace(/-new_york$/, '').replace(/-/g, ' ')).join(' #').replace(/\b\w/g, (c) => c.toUpperCase()), where: null };
}

const thumbKey = (url: string) => `cr-thumb:${url}`;

/** A listing card: its photo (fetched once, then kept in this browser), the address, and the link. */
function ListingCard({ reportId, source }: { reportId: string; source: TrailSource }) {
  const cached = (() => {
    try {
      return localStorage.getItem(thumbKey(source.url));
    } catch {
      return null;
    }
  })();
  const [image, setImage] = useState<string | null | undefined>(cached === null ? undefined : cached || null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    if (image !== undefined) return;
    let live = true;
    chatApi.thumb(reportId, source.url).then(
      (r) => {
        if (!live) return;
        setImage(r.image);
        try {
          localStorage.setItem(thumbKey(source.url), r.image ?? '');
        } catch {
          /* private mode: fetched again next time */
        }
      },
      () => live && setImage(null),
    );
    return () => {
      live = false;
    };
  }, [reportId, source.url]);
  const { address, where } = cardWords(source.title, source.url);
  return (
    <a className="hb-card" href={source.url} target="_blank" rel="noopener noreferrer nofollow">
      <span className={`hb-card-img${image === undefined ? ' loading' : ''}`}>
        {image && !broken ? <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : image !== undefined && <span className="hb-card-none" aria-hidden="true">⌂</span>}
      </span>
      <span className="hb-card-text">
        <span className="hb-card-addr">{address}</span>
        {where && <span className="hb-card-where">{where}</span>}
        <span className="hb-card-go">StreetEasy ↗</span>
      </span>
    </a>
  );
}
const looked = (tools: string[]) => [...new Set(tools.filter((t) => !CHANGES.has(t)).map((t) => TOOL_WORDS[t] ?? t))].join(' and ');

/** Undo on a comp or home entry of the trail: whether it still applies, and doing it (the agent's own edit). */
export interface TrailUndo {
  can: (entry: TrailEntry) => boolean;
  run: (entry: TrailEntry) => Promise<void>;
}

/** A sale Hubert found on the web (HB-8): the agent approves it from his card, and only then is it added. */
export interface TrailFinds {
  /** Already in the report's reads: added, or being read. */
  added: (url: string) => boolean;
  approve: (url: string) => Promise<void>;
}

/**
 * His card for a find (Kimani, 2026-10-29; restyled for Add comps, comps.md §3, 2026-11-18): the address, the
 * StreetEasy ↗ link in the card's corner, then Not this one and + ADD. Added, it's read and lands marked
 * "Hubert's find", and is checked on Sort against its page like any other comp before it counts: that check is
 * the double-check Kimani asked for (2026-10-29), so + ADD no longer waits for the link to be opened.
 */
function FindCard({ entry, finds }: { entry: TrailEntry; finds?: TrailFinds }) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed' | 'skipped'>('idle');
  const url = entry.url ?? entry.after ?? '';
  const added = finds?.added(url) ?? false;
  let words: { address: string; where: string | null };
  try {
    words = cardWords('', url);
  } catch {
    words = { address: url, where: null };
  }
  if (state === 'skipped') return <p className="hb-find-done">Left out: {words.address}</p>;
  return (
    <div className="hb-find hb-sug">
      <div className="hb-sug-top">
        <span className="hb-sug-text">
          <span className="hb-sug-addr">{words.address}</span>
          <span className="hb-sug-line">{added ? 'Hubert’s find · added: you check it on Sort' : 'Hubert’s find · check it on Sort once added'}</span>
        </span>
        <a className="hb-selink" href={url} target="_blank" rel="noopener noreferrer nofollow" aria-label="Open on StreetEasy">
          <img src={seLogo} alt="" aria-hidden="true" />↗
        </a>
      </div>
      {!added && finds && (
        <span className="hb-sug-acts">
          <button type="button" className="hb-mini" onClick={() => setState('skipped')}>Not this one</button>
          <button
            type="button"
            className="hb-find-ok"
            disabled={state === 'busy'}
            title="Add it: it's read, and you check it against its page on Sort"
            onClick={() => {
              setState('busy');
              finds.approve(url).then(() => setState('idle'), () => setState('failed'));
            }}
          >
            {state === 'busy' ? 'Adding…' : state === 'failed' ? 'Not added. Retry' : '+ ADD'}
          </button>
        </span>
      )}
    </div>
  );
}

/** One entry's Undo: offered while the comp or the home reads as Hubert left it; "Undone" once the agent has used it here. */
function UndoButton({ entry, undo }: { entry: TrailEntry; undo: TrailUndo }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle');
  if (state === 'done') return <span className="hb-trail-undone">Undone</span>;
  if (state === 'idle' && !undo.can(entry)) return null;
  return (
    <button
      type="button"
      className="hb-trail-go"
      disabled={state === 'busy'}
      title={state === 'failed' ? `Not undone. Try again, or change it ${entry.kind === 'home' ? 'in the details' : 'on Sort'}.` : `Put the ${entry.label.toLowerCase()} back`}
      onClick={() => {
        setState('busy');
        undo.run(entry).then(() => setState('done'), () => setState('failed'));
      }}
    >
      {state === 'busy' ? 'Undoing…' : state === 'failed' ? 'Retry undo' : 'Undo'}
    </button>
  );
}

/**
 * Hubert's trail (Kimani, 2026-10-28): each change he made, where he made it,
 * with "Show" to the field: a comp's row on Sort, the email on Send, or the
 * home's details; and, on a comp's or the home's change, Undo while it still stands.
 */
function Trail({ reportId, changes, sources, onJump, undo, finds }: { reportId: string; changes: TrailEntry[]; sources: TrailSource[]; onJump?: (entry: TrailEntry) => void; undo?: TrailUndo; finds?: TrailFinds }) {
  if (!changes.length && !sources.length) return null;
  // A search's StreetEasy listings: the first three as cards (Kimani, 2026-11-06), the rest as links.
  const cards = sources.filter((s) => s.kind === 'search' && isListingPage(s.url)).slice(0, CARDS_PER_SEARCH);
  const links = sources.filter((s) => !cards.includes(s));
  return (
    <>
      {changes.length > 0 && (
        <ul className="hb-trail" aria-label="What Hubert changed">
          {changes.map((c, i) => c.kind === 'find' ? (
            <li key={i} className="hb-trail-item hb-trail-find">
              <span className="hb-trail-mark" aria-hidden="true">⌕</span>
              <span className="hb-trail-what">
                <span className="hb-trail-target">{c.target}</span>
                <span className="hb-trail-field">{c.label}</span>
                <FindCard entry={c} finds={finds} />
              </span>
            </li>
          ) : (
            <li key={i} className="hb-trail-item">
              <span className="hb-trail-mark" aria-hidden="true">✎</span>
              <span className="hb-trail-what">
                <span className="hb-trail-target">{c.target}</span>
                <span className="hb-trail-field">{c.label}</span>
                <span className="hb-trail-change">
                  {c.before !== null && <><s>{c.before}</s>{' → '}</>}
                  {c.after ?? <em>cleared</em>}
                </span>
              </span>
              <span className="hb-trail-acts">
                {onJump && <button type="button" className="hb-trail-go" onClick={() => onJump(c)}>Show</button>}
                {undo && c.undo && <UndoButton entry={c} undo={undo} />}
              </span>
            </li>
          ))}
        </ul>
      )}
      {cards.length > 0 && (
        <div className="hb-cards">
          {cards.map((s) => <ListingCard key={s.url} reportId={reportId} source={s} />)}
          <p className="hb-cards-check">From the web: open each one and check it on StreetEasy before you use it.</p>
        </div>
      )}
      {links.length > 0 && (
        <p className="hb-sources">
          {cards.length ? 'More from the web:' : 'From the web:'}{' '}
          {links.map((s, i) => (
            <span key={s.url}>
              {i > 0 && ' · '}
              <a className="hb-md-link" href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title}</a>
            </span>
          ))}
        </p>
      )}
    </>
  );
}

const MAX_INPUT_PX = 120;

/**
 * "Failed to fetch" (Chrome), "Load failed" (Safari), "NetworkError…" (Firefox): the browser never reached
 * the site at all, which is the connection, not Hubert (the 2026-11-06 walkthrough, on the office Wi-Fi).
 */
export function friendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : '';
  if (err instanceof TypeError || /failed to fetch|load failed|networkerror|network error/i.test(raw)) {
    return 'Couldn’t reach Hubert: the connection dropped before the message got through. Check your internet and send it again.';
  }
  return raw || 'Hubert couldn’t be reached.';
}

/**
 * A step guide (hubert/guides.ts): a new section of the chat, with Hubert's preset note for the step. Once the
 * agent is past its step, the note folds to its title (Kimani, 2026-12-04); the title opens it again.
 */
function GuideNote({ guide, past }: { guide: Guide; past: boolean }) {
  const [open, setOpen] = useState(!past);
  useEffect(() => {
    setOpen(!past);
  }, [past]);
  return (
    <div className={`hb-guide${open ? '' : ' folded'}`} role="note">
      <button type="button" className="hb-guide-rule" aria-expanded={open} onClick={() => setOpen(!open)} title={open ? 'Fold this step’s note' : 'Show this step’s note'}>
        <span>{guide.title} <span className="hb-guide-caret" aria-hidden="true">{open ? '▾' : '▸'}</span></span>
      </button>
      {open && <div className="hb-bubble hb-guide-text">{guide.text}</div>}
    </div>
  );
}

export function Chat({ reportId, readOnly = false, onCount, intro, chips = [], onAction, beforeAsk, onAsk, onEmailEdit, onHomeEdit, onCompsChanged, onJump, undo, finds, view, guides = [], step, queued, onQueuedTaken }: {
  reportId: string;
  readOnly?: boolean;
  /** How many messages the agent has sent, after each load. */
  onCount?: (n: number) => void;
  /** What Hubert says before anyone asks: above the conversation. */
  intro?: ReactNode;
  /** The screen's two preset questions (an action chip runs `onAction` instead of asking). */
  chips?: Chip[];
  onAction?: (chip: Chip) => void;
  /** Before each request: the screen's unsaved edits are saved, so Hubert reads what the agent sees. */
  beforeAsk?: () => Promise<void>;
  /** What the agent asked, as they send it (Add comps reads the StreetEasy links in it, as if pasted). */
  onAsk?: (text: string) => void;
  /** An edit Hubert made to the email: Send applies it. */
  onEmailEdit?: (edit: HubertEmailEdit) => void;
  /** An edit Hubert made to the home's details: the workspace writes it into the intake. */
  onHomeEdit?: (edit: HubertHomeEdit) => void;
  /** Hubert changed a comp on the server: the screen reloads the comps. */
  onCompsChanged?: () => void;
  /** A trail entry's "Show": to the field he changed. */
  onJump?: (entry: TrailEntry) => void;
  /** Undo on his comp and home changes. Left out (a reader who isn't the owner), there's none. */
  undo?: TrailUndo;
  /** Approving his web finds. Left out (a reader who isn't the owner), the card has the link alone. */
  finds?: TrailFinds;
  /** What the agent has on screen, sent with each request for get_view. */
  view?: () => HubertView;
  /** The step guides reached, oldest first: each sits among the messages at the time the agent reached its step. */
  guides?: (Guide & { at: string })[];
  /** The step the agent is on: the guides of steps before it fold. */
  step?: GuideStep | null;
  /** A question another screen asked him (Send's "Ask Hubert to review"): asked once he's free, then taken. */
  queued?: string | null;
  onQueuedTaken?: () => void;
}) {
  const [messages, setMessages] = useState<ShownMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState<string | null>(null);
  // What the last turn ended with (declined, stopped, failed), kept until the next message.
  const [notice, setNotice] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  // A reply still being written — sent from another tab, or before a reload. The server
  // refuses a new message until it lands (server/api/turn.ts), so this waits for it.
  const [waiting, setWaiting] = useState(false);
  // Stop (Kimani, 2026-11-06): the request in flight, so a message sent by mistake can be taken back.
  const inFlight = useRef<{ text: string; abort: AbortController } | null>(null);
  const [stopping, setStopping] = useState(false);

  async function load() {
    const m = await api<{ messages: ShownMessage[] }>(`/api/comp-report/messages?report=${reportId}`);
    setMessages(m.messages);
    const last = m.messages.at(-1);
    setWaiting(Boolean(last && last.role === 'user' && Date.now() - Date.parse(last.createdAt) < 90_000));
    onCount?.(m.messages.filter((x) => x.role === 'user' && !x.toolResultsOnly).length);
  }

  useEffect(() => {
    if (!waiting || live) return;
    const t = setTimeout(() => void load().catch(() => undefined), 2000);
    return () => clearTimeout(t);
  }, [waiting, live, messages]);

  useEffect(() => {
    load().catch((e) => setError(String(e.message ?? e)));
  }, [reportId]);

  // A block body, not an expression: an effect's return value is its cleanup (src/effects.test.ts).
  // The drawer's own scroll, not scrollIntoView, so the page under it never moves.
  useEffect(() => {
    const el = body.current;
    if (el && (messages.length || live)) el.scrollTop = el.scrollHeight;
  }, [messages, live]);

  function fit(el: HTMLTextAreaElement | null) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, MAX_INPUT_PX)}px`;
  }

  // One model call per request (§8.3 rule 6): after a tool call, ask again.
  async function ask(raw: string) {
    const text = raw.trim();
    if (!text || live || waiting || readOnly) return;
    setDraft('');
    requestAnimationFrame(() => fit(input.current));
    setError(null);
    setNotice(null);
    setMessages((prev) => [...prev, { seq: -1, role: 'user', text, progress: [], tools: [], toolResultsOnly: false, stopReason: null, inContext: true, createdAt: new Date().toISOString() }]);
    onAsk?.(text);
    let message: string | undefined = text;
    let lastNote: string | null = null;
    const abort = new AbortController();
    inFlight.current = { text, abort };
    try {
      for (let round = 0; round < 6; round++) {
        let current: Live = { ...empty };
        setLive(current);
        let again = false;
        await beforeAsk?.().catch(() => undefined);
        if (abort.signal.aborted) break;
        for await (const ev of streamTurn(reportId, message, view?.(), abort.signal)) {
          if (ev.type === 'email_edit') onEmailEdit?.(ev.edit);
          else if (ev.type === 'home_edit') onHomeEdit?.(ev.edit);
          else if (ev.type === 'change') current = { ...current, changes: [...current.changes, ev.entry] };
          else if (ev.type === 'comps_changed') onCompsChanged?.();
          else if (ev.type === 'text') current = { ...current, text: current.text + ev.text };
          else if (ev.type === 'progress') current = { ...current, progress: [...current.progress, ev.text] };
          else if (ev.type === 'tool') current = { ...current, tools: [...current.tools, ev.name] };
          else if (ev.type === 'done') again = ev.stopReason === 'tool_use';
          else if (ev.type === 'refused') current = { ...current, note: 'Hubert declined that request.' };
          else if (ev.type === 'interrupted') current = { ...current, note: 'That reply ran past the time limit and was stopped. Ask for a shorter answer.' };
          else if (ev.type === 'error') current = { ...current, note: ev.code === 'rate_limited' ? 'Hubert is busy. Try again in a minute.' : 'Hubert hit an error.' };
          setLive(current);
        }
        if (current.note) lastNote = current.note;
        message = undefined;
        if (!again || abort.signal.aborted) break;
      }
    } catch (err) {
      if (abort.signal.aborted) return;
      setError(friendlyError(err));
      // It never got through: keep what they typed, so sending again is one tap.
      if (err instanceof TypeError && message !== undefined) setDraft(text);
      // Refused before it started (another reply still being written): keep what they typed.
      if (err instanceof ApiError && err.code === 'turn_in_progress' && message !== undefined) setDraft(text);
    } finally {
      if (inFlight.current?.abort === abort) inFlight.current = null;
      if (!abort.signal.aborted) {
        setLive(null);
        setNotice(lastNote);
        await load().catch(() => undefined);
      }
    }
  }

  // Stop: the reply stops here at once; the message is taken back on the server (Hubert's reply, if it
  // was still being written, stops there too) and comes back to the box to fix and send again.
  async function stop() {
    const now = inFlight.current;
    if (!now) return;
    inFlight.current = null;
    now.abort.abort();
    setStopping(true);
    setLive(null);
    let taken = false;
    // Pressed as it was sent, the message may not be in yet: a few tries.
    for (let i = 0; i < 4 && !taken; i++) {
      try {
        await chatApi.stop(reportId, now.text);
        taken = true;
      } catch (e) {
        if (!(e instanceof ApiError) || (e.code !== 'nothing_to_stop' && e.code !== 'busy')) break;
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
    await load().catch(() => undefined);
    setStopping(false);
    setWaiting(false);
    if (taken) {
      setDraft(now.text);
      setNotice('Stopped. Your message is back in the box to edit.');
      requestAnimationFrame(() => {
        fit(input.current);
        input.current?.focus();
      });
    } else {
      setNotice('Couldn’t take that one back: Hubert’s reply will still come in.');
    }
  }

  // A question asked from the screen: once nothing else is under way, it goes as if typed.
  useEffect(() => {
    if (!queued || live || waiting || readOnly) return;
    onQueuedTaken?.();
    void ask(queued);
  }, [queued, live, waiting]);

  function submit(e: FormEvent) {
    e.preventDefault();
    void ask(draft);
  }

  // One message, as the chat shows it: Hubert's notes, what he checked and changed, and the text.
  const message = (m: ShownMessage) => (
    <div key={`${m.seq}-${m.createdAt}`} className={`hb-msg ${m.role}${m.inContext ? '' : ' dim'}`}>
      {m.progress.map((p, i) => <HubertNote key={i} text={p} />)}
      {m.role === 'assistant' && looked(m.tools) && <p className="hb-progress">Checked {looked(m.tools)}.</p>}
      {m.role === 'assistant' && m.tools.includes('edit_email') && !m.changes?.length && <p className="hb-progress">Changed the email on Send.</p>}
      {m.role === 'assistant' && <Trail reportId={reportId} changes={m.changes ?? []} sources={m.sources ?? []} onJump={onJump} undo={readOnly ? undefined : undo} finds={readOnly ? undefined : finds} />}
      {m.text && (m.role === 'assistant' ? <HubertText text={m.text} /> : <p className="hb-text">{m.text}</p>)}
      {!m.inContext && m.role === 'assistant' && (
        <p className="hb-progress">{m.stopReason === 'refusal' ? 'Declined: not part of the conversation.' : 'Stopped before it finished: not part of the conversation.'}</p>
      )}
    </div>
  );

  const busy = Boolean(live) || waiting;

  return (
    <>
      <div className="hb-body" ref={body}>
        {intro}
        {error && <p className="hb-notice" role="alert">{error}</p>}
        {(() => {
          // Each guide goes before the first message after it; the rest follow the conversation.
          const shown = messages.filter((m) => !m.toolResultsOnly);
          let g = 0;
          const out: ReactNode[] = [];
          const guide = () => {
            const it = guides[g++]!;
            out.push(<GuideNote key={`g-${it.step}`} guide={it} past={pastStep(it.step, step)} />);
          };
          for (const m of shown) {
            while (g < guides.length && guides[g]!.at <= m.createdAt) guide();
            out.push(message(m));
          }
          while (g < guides.length) guide();
          return out;
        })()}
        {live && (
          <div className="hb-msg assistant" aria-live="polite">
            {live.progress.map((p, i) => <HubertNote key={i} text={p} />)}
            {live.tools.includes('web_search') && !live.text && <Working text="Searching the web" />}
            {looked(live.tools.filter((t) => t !== 'web_search')) && !live.text && <Working text={`Checking ${looked(live.tools.filter((t) => t !== 'web_search'))}`} />}
            {live.tools.includes('edit_email') && <p className="hb-progress">Changing the email…</p>}
            {live.tools.includes('edit_comp') && <p className="hb-progress">Changing the comp…</p>}
            {live.tools.includes('show_comp_link') && <p className="hb-progress">Adding the comp from StreetEasy…</p>}
            <Trail reportId={reportId} changes={live.changes} sources={[]} onJump={onJump} undo={readOnly ? undefined : undo} finds={readOnly ? undefined : finds} />
            {live.text ? <HubertText text={live.text} /> : !live.note && !live.tools.length && <Working text="Thinking" />}
            {live.note && <p className="hb-text">{live.note}</p>}
          </div>
        )}
        {stopping && <Working text="Stopping" />}
        {waiting && !live && !stopping && <p className="hb-hint" aria-live="polite">Still answering the last message…</p>}
        {notice && <p className="hb-notice">{notice}</p>}
      </div>

      {!readOnly && chips.length > 0 && (
        <div className="hb-chips">
          {chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className="hb-chip"
              disabled={chip.kind === 'ask' && busy}
              onClick={() => (chip.kind === 'ask' ? void ask(chip.label) : onAction?.(chip))}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}
      {readOnly ? <p className="hb-readonly">Only the report’s owner can talk to Hubert here.</p> : (
        <form className="hb-input" onSubmit={submit}>
          <textarea
            ref={input}
            aria-label="Ask Hubert"
            placeholder={askPlaceholder(step)}
            rows={1}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              fit(e.target);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                (e.currentTarget.form as HTMLFormElement).requestSubmit();
              }
            }}
          />
          {live && inFlight.current ? (
            <button type="button" className="hb-send hb-stop" aria-label="Stop and take the message back" title="Stop, and take the message back to edit" onClick={() => void stop()}>
              <span className="hb-stop-sq" aria-hidden="true" />
            </button>
          ) : (
            <button type="submit" className="hb-send" aria-label="Send" disabled={busy || stopping || !draft.trim()}>→</button>
          )}
        </form>
      )}
    </>
  );
}
