import { type CSSProperties, type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import type { SimView, StageAction, TurnView } from '../../shared/domain.ts';
import { api, apiAudio, clock, stream, usd, useLoad } from '../api.ts';
import { useMe } from '../app.tsx';
import { Dialog, Err, Icon, Page } from '../ui.tsx';
import { Mic, type MicError, Speaker, audioContext } from '../voice.ts';
import { level } from './home.tsx';

const MIC: Record<MicError, string> = { denied: 'The browser is blocking the microphone. Allow it in the address bar, then try again, or type instead.', missing: 'No microphone found. Plug one in, or type instead.', failed: 'The microphone would not start. Close other apps that use it, or type instead.' };
type Status = 'listening' | 'hearing' | 'reading' | 'thinking' | 'speaking' | 'paused';

export function Room({ id }: { id: string }) {
  const load = useLoad<SimView>(`/practice/${id}`);
  return <div className="room"><Page load={load}>{(v) => (v.status === 'active' ? <Live key={id} first={v} /> : v.status === 'too_short' ? <Done><h1>Not enough to score</h1><p>That session ended before there was enough conversation for an honest score. It’s saved, but it doesn’t count against you.</p><Link className="btn primary" href={v.assignmentId ? '/training' : '/practice'}>Try another</Link></Done> : <Scoring id={id} />)}</Page></div>;
}
const Done = ({ children }: { children: React.ReactNode }) => <main className="roomdone"><House />{children}</main>;

export function Scoring({ id }: { id: string }) {
  const [, go] = useLocation(), [err, setErr] = useState<string | null>(null), [short, setShort] = useState<{ need: number; had: number } | null>(null), on = useRef(false);
  const run = useCallback(async () => { if (on.current) return; on.current = true; setErr(null); let found = false; try { await stream(`/practice/${id}/score`, {}, (e, d) => { if (e === 'report') { found = true; go(`/reports/${d.id}`, { replace: true }); } if (e === 'too_short') { found = true; setShort(d); } }); if (!found) setErr('Scoring stopped early. Your conversation is saved.'); } catch (e) { setErr((e as Error).message); } finally { on.current = false; } }, [id, go]);
  useEffect(() => { void run(); }, [run]);
  if (short) return <Done><h1>Not enough to score</h1><p>You spoke {short.had} {short.had === 1 ? 'time' : 'times'}. This kind of practice needs at least {short.need} to score honestly. It’s saved, but it doesn’t count against you.</p><Link className="btn primary" href="/practice">Back to practice</Link></Done>;
  return <Done>{err ? <><h1>Scoring didn’t finish</h1><Err retry={run}>{err}</Err><Link className="btn" href="/">Score it later</Link></> : <><h1>Reviewing your conversation</h1><p role="status">Reading what you said, turn by turn. Keep this page open. Your report opens when it’s ready.</p><div className="sweep" aria-hidden="true" /></>}</Done>;
}

const House = () => <svg className="house" viewBox="0 0 520 330" aria-hidden="true">
  <defs><radialGradient id="glow"><stop offset="0" stopColor="#FFD98A" stopOpacity=".95" /><stop offset=".45" stopColor="#E8B53A" stopOpacity=".32" /><stop offset="1" stopColor="#E8B53A" stopOpacity="0" /></radialGradient><clipPath id="gable"><path d="M260 26 34 158H486Z" /></clipPath></defs>
  <path d="M74 150h372v166H74z" className="wall" /><g clipPath="url(#gable)"><path d="M260 26 34 158H486Z" className="slope" />{Array.from({ length: 8 }, (_, r) => <g key={r}><path className="course" d={`M20 ${42 + r * 16}H500`} />{Array.from({ length: 18 }, (_, c) => <path key={c} className="course" d={`M${20 + c * 28 + (r % 2) * 14} ${42 + r * 16}v16`} />)}</g>)}</g><path d="M22 165 260 26l238 139" className="ridge" />
  <circle cx="260" cy="232" r="190" fill="url(#glow)" className="glow" /><path d="M202 186h116v88H202z" className="pane" /><path d="M260 186v88M202 230h116M196 274h128M196 186h128" className="sash" /><path d="M0 316h520" className="ground" />
</svg>;

function Live({ first }: { first: SimView }) {
  const me = useMe(); const [v, setV] = useState(first), [started, setStarted] = useState(false), [status, setStatus] = useState<Status>('listening'), [turns, setTurns] = useState<TurnView[]>(first.turns), [draft, setDraft] = useState(''), [err, setErr] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(false), [micErr, setMicErr] = useState<string | null>(null), [handsFree, setHandsFree] = useState(true), [sound, setSound] = useState(true), [outcome, setOutcome] = useState(first.outcome), [closing, setClosing] = useState(false), [scoring, setScoring] = useState(false), [secs, setSecs] = useState(0), [panel, setPanel] = useState<'talk' | 'notes'>('talk'), [acting, setActing] = useState(false);
  const scene = useRef<HTMLDivElement>(null), mic = useRef<Mic | null>(null), speaker = useRef<Speaker | null>(null), turn = useRef(0), cut = useRef<number | undefined>(undefined), pend = useRef(0), st = useRef(status), soundRef = useRef(sound), logEnd = useRef<HTMLDivElement>(null), alive = useRef(true), t0 = useRef(0), paused = useRef(0);
  const name = v.briefing.name.split(' ')[0], solo = v.mode === 'delivery', canHear = v.voice === 'deepgram' && me.voice, over = outcome === 'walked' || outcome === 'declined', timed = v.timeLimit; st.current = status; soundRef.current = sound;
  const level_ = (k: string) => (n: number) => scene.current?.style.setProperty(k, n.toFixed(2));

  useEffect(() => { alive.current = true; speaker.current = new Speaker(level_('--voice'), first.gender); return () => { alive.current = false; turn.current++; speaker.current?.stop(); mic.current?.close(); mic.current = null; }; }, []);
  useEffect(() => { logEnd.current?.scrollIntoView({ block: 'nearest' }); }, [turns, panel]);
  useEffect(() => { if (!started || status === 'paused' || closing || scoring) return; const t = setInterval(() => setSecs(Math.floor((Date.now() - t0.current - paused.current) / 1000)), 500); return () => clearInterval(t); }, [started, status, closing, scoring]);
  useEffect(() => { if (timed && secs >= timed && !scoring) void finish(''); }, [secs]);
  const idle = () => { if (alive.current && st.current !== 'paused' && !pend.current) setStatus('listening'); if (mic.current) mic.current.guard = false; };

  /** Sends one rep turn and plays the reply as it arrives. */
  async function send(text: string, input: 'voice' | 'text', cutOff = false) {
    const mine = ++turn.current, sp = speaker.current!, heard = cut.current; cut.current = undefined; sp.stop(); setErr(null); setNote(null); setStatus(solo ? 'reading' : 'thinking'); pend.current++;
    const key = 10_000 + mine; setTurns((t) => [...t, { seq: key, speaker: 'rep', text, cutOff }]); const parts: string[] = []; let saved = false; const speakIt = soundRef.current && !solo, browserVoice = v.voice === 'browser'; let playing: Promise<unknown> = Promise.resolve();
    if (speakIt) { playing = sp.start(browserVoice); }
    try {
      await stream(`/practice/${v.id}/turn`, { text, input, wantAudio: speakIt && !browserVoice, cutOff: cutOff || undefined, heardSentences: heard }, (e, d) => {
        if (!alive.current) return; const live = mine === turn.current;
        if (e === 'text') { parts[d.i] = d.text; const said = parts.join(' '); setTurns((t) => [...t.filter((x) => x.seq !== key + 0.5), { seq: key + 0.5, speaker: 'homeowner', text: said, cutOff: false }]); if (live) { if (speakIt) sp.line(d.i, d.text); if (st.current !== 'paused') setStatus(speakIt ? 'speaking' : 'thinking'); if (mic.current) mic.current.guard = speakIt; } }
        else if (e === 'audio' && live) { if (d.end) sp.end(d.i); else sp.audio(d.i, d.data); } else if (e === 'done') { saved = true; pend.current--; if (live) { sp.finish(); if (speakIt) void playing.then(() => mine === turn.current && idle()); else idle(); } }
        else if (e === 'outcome') setOutcome(d.outcome); else if (e === 'notice') setNote(d.message);
      });
      if (mine === turn.current) sp.release();
    } catch (e) {
      if (!alive.current) return; if (!saved) { pend.current--; setTurns((t) => t.filter((x) => x.seq !== key && x.seq !== key + 0.5)); setDraft((d) => d || text); } sp.release(); sp.finish(); setErr((e as Error).message); idle();
    }
  }
  const hear = (wav: Blob) => api<{ text: string }>(`/practice/${v.id}/speech`, { raw: wav, type: 'audio/wav' }); const early = useRef<Promise<{ text: string } | null> | null>(null);
  async function openMic() {
    setMicErr(null); const m = new Mic({ onLevel: level_('--mic'), onLost: () => { setMicOn(false); setMicErr('The microphone disconnected. Reconnect it, or type instead.'); },
      onLull: (wav) => { early.current = hear(wav).catch(() => null); }, onResume: () => { early.current = null; },
      onStart: () => { early.current = null; m.guard = false; const sp = speaker.current!; if (sp.playing) { cut.current = sp.heard; sp.stop(); turn.current++; } setStatus('hearing'); },
      onUtterance: async (wav, cutOff) => {
        setStatus('reading'); m.guard = false; pend.current++; const got = early.current; early.current = null;
        try { const r = (await got) ?? (await hear(wav)); pend.current--; if (!alive.current || st.current === 'paused') return; if (r.text) void send(r.text, 'voice', cutOff); else { cut.current = undefined; setNote('Didn’t catch that. Say it again, a little closer to the mic.'); idle(); } }
        catch (e) { pend.current--; if (alive.current) { setErr((e as Error).message); idle(); } }
      } });
    m.limitMs = v.monologueLimit * 1000; m.handsFree = handsFree;
    try { await m.open(); if (!alive.current) return m.close(); m.pause(st.current === 'paused'); mic.current = m; setMicOn(true); } catch (e) { m.close(); setMicErr(MIC[e as MicError] ?? MIC.failed); }
  }
  const closeMic = () => { mic.current?.close(); mic.current = null; setMicOn(false); level_('--mic')(0); if (st.current === 'hearing') idle(); };
  async function begin(withMic: boolean) {
    setErr(null); try { await audioContext(); await api(`/practice/${v.id}/begin`, { json: {} }); } catch (e) { return setErr((e as Error).message); } t0.current = first.turns.some((t) => t.speaker === 'rep') ? first.startedAt : Date.now(); setStarted(true); if (withMic) await openMic();
    const open = first.turns.at(-1); if (open?.speaker === 'homeowner' && first.turns.length === 1 && soundRef.current) { const sp = speaker.current!, mine = ++turn.current; setStatus('speaking'); if (mic.current) mic.current.guard = true; const p = sp.start(v.voice === 'browser'); sp.line(0, open.text); if (v.voice === 'deepgram') apiAudio(`/practice/${v.id}/turns/${open.seq}/audio`).then(async (b) => { const r = b.getReader(); for (;;) { const x = await r.read(); if (mine !== turn.current) return void r.cancel(); if (x.value) sp.audio(0, x.value); if (x.done) return sp.end(0); } }).catch(() => sp.end(0)); sp.finish(); await p; if (mine === turn.current) idle(); }
  }
  const pauseAt = useRef(0);
  function pause() { if (status === 'paused') { paused.current += Date.now() - pauseAt.current; mic.current?.pause(false); st.current = 'listening'; setStatus('listening'); } else { pauseAt.current = Date.now(); speaker.current?.stop(); turn.current++; mic.current?.pause(true); setStatus('paused'); } }
  async function act(action: StageAction, photoId?: string) { setActing(true); setErr(null); speaker.current?.stop(); try { const n = await api<SimView>(`/practice/${v.id}/action`, { json: { action, photoId } }); setV(n); setTurns(n.turns); if (action !== 'show_photo') setPanel('notes'); } catch (e) { setErr((e as Error).message); } finally { setActing(false); idle(); } }
  async function finish(followupNote: string) { speaker.current?.stop(); turn.current++; closeMic(); try { await api(`/practice/${v.id}/end`, { json: { followupNote: followupNote || undefined } }); setClosing(false); setScoring(true); } catch (e) { setErr((e as Error).message); } }
  const typed = () => { const t = draft.trim(); if (!t || pend.current || over) return; setDraft(''); if (speaker.current?.playing) cut.current = speaker.current.heard; void send(t, 'text'); };
  useEffect(() => { if (mic.current) mic.current.handsFree = handsFree; }, [handsFree]);
  useEffect(() => { if (over) closeMic(); }, [over]);
  if (scoring) return <Scoring id={v.id} />;

  const say: Record<Status, string> = { listening: micOn ? (handsFree ? 'Listening. Go ahead.' : 'Hold the button while you talk.') : 'Your turn. Type what you’d say.', hearing: 'Hearing you', reading: 'Got it', thinking: `${name} is thinking`, speaking: `${name} is talking`, paused: 'Paused' };
  const last = turns.findLast((t) => t.speaker === 'homeowner'); const notes = v.fieldNotes || v.packages; const holdProps = { onPointerDown: () => { void audioContext(); mic.current?.hold(true); }, onPointerUp: () => mic.current?.hold(false), onPointerLeave: () => mic.current?.hold(false), onKeyDown: (e: KeyboardEvent) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); mic.current?.hold(true); } }, onKeyUp: () => mic.current?.hold(false) };

  if (!started) return <main className="brief"><Link href="/practice" className="back"><Icon name="back" width={16} height={16} />Practice</Link><House /><h1>{v.title}</h1><p className="lvl">{level(v.difficulty)} homeowner{timed ? `, ${timed / 60} minutes` : ''}</p>{v.instructions && <p className="ask">{v.instructions}</p>}{v.briefing.setup && <p>{v.briefing.setup}</p>}
    {!solo && <dl><div><dt>Homeowner</dt><dd>{v.briefing.name}</dd></div><div><dt>Address</dt><dd>{v.briefing.address}</dd></div><div><dt>Appointment</dt><dd>{v.briefing.appointment}</dd></div><div><dt>Lead</dt><dd>{v.briefing.leadSource}</dd></div><div className="full"><dt>What the office knows</dt><dd><ul className="plain">{v.briefing.knownFacts.map((f) => <li key={f}>{f}</li>)}</ul></dd></div></dl>}
    <Err>{err}</Err>{!canHear && <p className="note warn"><Icon name="warn" /><span>Speech isn’t connected, so you’ll type. {name}’s replies use your browser’s built-in voice.</span></p>}<div className="row">{canHear && <button className="btn primary big" onClick={() => begin(true)}><Icon name="mic" />{v.mode === 'appointment' && !turns.length ? 'Knock on the door' : 'Start talking'}</button>}<button className={`btn ${canHear ? '' : 'primary big'}`} onClick={() => begin(false)}>{canHear ? 'Type instead' : 'Start'}</button></div><p className="fine">This is an AI homeowner. Prices here are practice figures, not real quotes. Your words are saved so you and your manager can review them. Audio is not saved.</p></main>;

  return <main className="live" ref={scene} data-status={status} style={{ '--voice': 0, '--mic': 0 } as CSSProperties}>
    <header><div><b>{solo ? v.title : v.briefing.name}</b><span>{solo ? v.instructions : `${v.title}, ${level(v.difficulty).toLowerCase()}`}</span></div><time className={timed && timed - secs < 30 ? 'late' : ''} aria-label={timed ? 'Time left' : 'Time'}>{clock(timed ? Math.max(0, timed - secs) : secs)}</time>{!timed && <button className="btn dark" onClick={pause}><Icon name={status === 'paused' ? 'play' : 'pause'} />{status === 'paused' ? 'Resume' : 'Pause'}</button>}<button className="btn dark end" onClick={() => (v.mode === 'appointment' ? setClosing(true) : void finish(''))}>{solo ? 'Finish' : 'End visit'}</button></header>
    <section className="stagebox"><House /><p className="state" role="status">{say[status]}</p>{last && !solo && <p className="caption" aria-live="polite">{last.text}</p>}
      {outcome && <div className="banner" role="status">{outcome === 'signed' ? `${name} agreed to go ahead. Finish the visit the right way, then end it.` : outcome === 'next_step' ? 'You have a dated next step. Wrap up, or keep going.' : `${name} has ended the visit.`}{over && <button className="btn primary" onClick={() => (v.mode === 'appointment' ? setClosing(true) : void finish(''))}>See how you did</button>}</div>}<Err>{err}</Err>{micErr && <Err retry={openMic}>{micErr}</Err>}{note && <p className="hint" role="status">{note}</p>}</section>
    <aside><div className="tabs" role="group" aria-label="Side panel"><button aria-pressed={panel === 'talk'} onClick={() => setPanel('talk')}>Conversation</button>{!solo && <button aria-pressed={panel === 'notes'} onClick={() => setPanel('notes')}>Job file</button>}</div>
      {panel === 'talk' ? <div className="log" tabIndex={0} aria-label="Conversation so far">{turns.length ? turns.map((t) => <p key={t.seq} className={t.speaker}>{t.speaker !== 'event' && <b>{t.speaker === 'rep' ? 'You' : name}</b>}{t.text}</p>) : <p className="event">{solo ? 'Start when you’re ready.' : 'They’ve opened the door. You go first.'}</p>}<div ref={logEnd} /></div>
        : <div className="log file" tabIndex={0} aria-label="Job file"><h3>What the office knows</h3><ul className="plain">{v.briefing.knownFacts.map((f) => <li key={f}>{f}</li>)}</ul>{v.mode === 'appointment' && !v.stagesOpen.inspected && <button className="btn dark" disabled={acting} onClick={() => act('inspect')}>Go inspect the roof</button>}
          {v.fieldNotes && <><h3>Inspection notes</h3><p>{v.fieldNotes.squares} squares. {v.fieldNotes.roofAge}.</p><ul>{v.fieldNotes.findings.map((f) => <li key={f}>{f}</li>)}</ul><h3>Photos</h3>{v.fieldNotes.photos.map((p) => <div className={`photo ${p.severity}`} key={p.id}><div><b>{p.title}</b><span>{p.note}</span></div>{!solo && <button className="btn dark sm" disabled={acting} onClick={() => act('show_photo', p.id)}>Show {name}</button>}</div>)}</>}
          {v.mode === 'appointment' && v.stagesOpen.inspected && !v.stagesOpen.halftime && <button className="btn dark" disabled={acting} onClick={() => act('halftime')}>Step out and build options</button>}
          {v.packages && <><h3>Options</h3><p className="fine">Practice prices, not a real quote.</p>{v.packages.map((p) => <div className="pkg" key={p.tier}><b>{p.tier}</b><span>{p.contents}</span><b>{usd(p.price)}</b>{p.monthly && <small>or {usd(p.monthly)} a month</small>}</div>)}{v.terms.ezPay && <p className="fine">EZ Pay is {v.terms.ezPay}, with approval. The monthly figure pays it off in that time. {v.terms.ezPayAfter && <b>{v.terms.ezPayAfter} Tell them this when you quote it.</b>} If they ask for the rate or fees, say they’ll see the full terms in writing before they sign.</p>}{v.terms.workmanshipYears && <p className="fine">Workmanship warranty: {v.terms.workmanshipYears} years.</p>}{!v.terms.ezPay && <p className="fine">EZ Pay terms aren’t set up yet, so there is no monthly figure. Offer it, and say they’ll see the exact payment and terms before they sign.</p>}</>}{!notes && v.mode !== 'appointment' && <p>Nothing has been inspected yet.</p>}</div>}</aside>
    <footer><div className="tools">{canHear && <button className="icon" aria-label={micOn ? 'Turn the microphone off' : 'Turn the microphone on'} aria-pressed={micOn} disabled={over} onClick={() => (micOn ? closeMic() : void openMic())}><Icon name="mic" /></button>}{!solo && <button className="icon" aria-label={sound ? `Mute ${name}` : `Unmute ${name}`} aria-pressed={sound} onClick={() => { if (sound) { speaker.current?.stop(); idle(); } setSound(!sound); }}><Icon name={sound ? 'speaker' : 'mute'} /></button>}</div>
      {micOn && (handsFree ? <div className="level" aria-hidden="true"><i /></div> : <button className="btn primary hold" disabled={status === 'paused'} {...holdProps}>Hold to talk</button>)}
      <form onSubmit={(e) => { e.preventDefault(); typed(); }}><label className="sr" htmlFor="say">Type what you’d say</label><textarea id="say" rows={1} value={draft} disabled={over || status === 'paused'} placeholder={micOn ? 'Or type it' : 'Type what you’d say'} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); typed(); } }} maxLength={4000} /><button className="icon" aria-label="Send" disabled={!draft.trim() || over || status === 'thinking'}><Icon name="send" /></button></form>
      {micOn && <label className="hf"><input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} />Hands-free</label>}</footer>
    {closing && <Dialog title="End the visit" onClose={() => setClosing(false)}><Follow onDone={finish} name={name} signed={outcome === 'signed'} /></Dialog>}
  </main>;
}
function Follow({ onDone, name, signed }: { onDone: (n: string) => Promise<void>; name: string; signed: boolean }) {
  const [n, setN] = useState(''), [busy, setBusy] = useState(false);
  return <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onDone(n.trim()); setBusy(false); }}><div className="field"><label htmlFor="card">Your follow-up card</label><textarea id="card" rows={6} value={n} maxLength={2000} onChange={(e) => setN(e.target.value)} placeholder={`What did you learn about ${name}’s family, work, free time and reasons? ${signed ? 'What happens next, and who will you ask about for a referral?' : 'What is the next step, and what day?'}`} /><small>Write it the way you would in the truck. It counts toward your follow-up score.</small></div><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'End visit and score it'}</button></form>;
}
