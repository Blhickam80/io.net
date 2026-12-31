import { type CSSProperties, type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { STAGES, type SimView, type StageAction, type TurnView } from '../../shared/domain.ts';
import { api, apiAudio, clock, stream, usd, useLoad } from '../api.ts';
import { useMe } from '../app.tsx';
import { Dialog, Err, Head, Icon, Page } from '../ui.tsx';
import { Mic, type MicError, Speaker, audioContext } from '../voice.ts';
import { level } from './home.tsx';

const MIC: Record<MicError, string> = { denied: 'The browser is blocking the microphone. Allow it in the address bar, then try again, or type instead.', missing: 'No microphone found. Plug one in, or type instead.', failed: 'The microphone would not start. Close other apps that use it, or type instead.' };
type Status = 'listening' | 'hearing' | 'reading' | 'thinking' | 'speaking' | 'paused';

export function Room({ id }: { id: string }) {
  const load = useLoad<SimView>(`/practice/${id}`);
  return <Page load={load}>{(v) => (v.status === 'active' ? <Live key={id} first={v} /> : v.status === 'too_short' ? <Done><h1>Not enough to score</h1><p>That session ended before there was enough conversation for an honest score. It’s saved, but it doesn’t count against you.</p><Link className="btn primary" href={v.assignmentId ? '/training' : '/practice'}>Try another</Link></Done> : <Scoring id={id} />)}</Page>;
}
const Done = ({ children }: { children: React.ReactNode }) => <div className="roomdone panel"><span className="tile"><Icon name="mic" width={26} height={26} /></span>{children}</div>;

export function Scoring({ id }: { id: string }) {
  const [, go] = useLocation(), [err, setErr] = useState<string | null>(null), [short, setShort] = useState<{ need: number; had: number } | null>(null), on = useRef(false);
  const run = useCallback(async () => { if (on.current) return; on.current = true; setErr(null); let found = false; try { await stream(`/practice/${id}/score`, {}, (e, d) => { if (e === 'report') { found = true; go(`/reports/${d.id}`, { replace: true }); } if (e === 'too_short') { found = true; setShort(d); } }); if (!found) setErr('Scoring stopped early. Your conversation is saved.'); } catch (e) { setErr((e as Error).message); } finally { on.current = false; } }, [id, go]);
  useEffect(() => { void run(); }, [run]);
  if (short) return <Done><h1>Not enough to score</h1><p>You spoke {short.had} {short.had === 1 ? 'time' : 'times'}. This kind of practice needs at least {short.need} to score honestly. It’s saved, but it doesn’t count against you.</p><Link className="btn primary" href="/practice">Back to practice</Link></Done>;
  return <Done>{err ? <><h1>Scoring didn’t finish</h1><Err retry={run}>{err}</Err><Link className="btn" href="/">Score it later</Link></> : <><h1>Reviewing your conversation</h1><p role="status">Reading what you said, turn by turn. Keep this page open. Your report opens when it’s ready.</p><div className="sweep" aria-hidden="true" /></>}</Done>;
}

const Wave = () => <span className="wave" aria-hidden="true"><i /><i /><i /><i /><i /></span>;
/** Which steps are behind the rep, from what they have physically done. The app never says how it is going. */
function Steps({ v, over }: { v: SimView; over: boolean }) {
  const [done, now] = over ? [6, [6]] : v.stagesOpen.halftime ? [4, [4, 5]] : v.stagesOpen.inspected ? [3, [3]] : [1, [1, 2]];
  return <ol className="chips7" tabIndex={0} aria-label="Appointment steps">{STAGES.map((x, i) => <li key={x.id} className={now.includes(i) ? 'now' : i < done ? 'done' : ''} aria-current={now.includes(i) ? 'step' : undefined}>{i + 1}. {x.short}</li>)}</ol>;
}
function Live({ first }: { first: SimView }) {
  const me = useMe(); const [v, setV] = useState(first), [started, setStarted] = useState(false), [status, setStatus] = useState<Status>('listening'), [turns, setTurns] = useState<TurnView[]>(first.turns), [draft, setDraft] = useState(''), [err, setErr] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(false), [micErr, setMicErr] = useState<string | null>(null), [handsFree, setHandsFree] = useState(true), [sound, setSound] = useState(true), [outcome, setOutcome] = useState(first.outcome), [closing, setClosing] = useState(false), [scoring, setScoring] = useState(false), [secs, setSecs] = useState(0), [panel, setPanel] = useState<'talk' | 'notes'>('talk'), [acting, setActing] = useState(false), [learned, setLearnedRaw] = useState(() => sessionStorage.getItem(`notes:${first.id}`) ?? '');
  const setLearned = (t: string) => { setLearnedRaw(t); sessionStorage.setItem(`notes:${first.id}`, t); };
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

  const top = <><Head quiet back={['/practice', 'Role-play']} title={v.title} sub={`${level(v.difficulty)} homeowner${timed ? `, ${timed / 60} minutes` : ''}`}>{!solo && <span className="hidetag"><Icon name="hide" width={14} height={14} />Profile hidden until your report</span>}</Head>{v.mode === 'appointment' && <Steps v={v} over={!!outcome} />}</>;
  const knows = <><h3>What the office knows</h3><ul className="plain facts2">{v.briefing.knownFacts.map((f) => <li key={f}>{f}</li>)}</ul></>;

  if (!started) return <>{top}<div className="live before"><section className="arena"><header className="strip"><Wave /><div><b>{canHear ? 'Voice ready' : 'Ready'}</b><span>{solo ? 'One minute, out loud' : v.briefing.name}</span></div></header>
    <div className="readybox"><span className="tile"><Icon name="mic" width={26} height={26} /></span><h2>Ready when you are</h2>{v.instructions && <p className="ask">{v.instructions}</p>}{v.briefing.setup && <p>{v.briefing.setup}</p>}{!v.instructions && !v.briefing.setup && <p>Nothing starts until you press the button. They’ll open the door, and you go first.</p>}
      <Err>{err}</Err>{!canHear && <p className="note warn"><Icon name="warn" /><span>Speech isn’t connected, so you’ll type. {name}’s replies use your browser’s built-in voice.</span></p>}<div className="row">{canHear && <button className="btn primary big" onClick={() => begin(true)}><Icon name="mic" />{v.mode === 'appointment' && !turns.length ? 'Knock on the door' : 'Start talking'}</button>}<button className={`btn ${canHear ? '' : 'primary big'}`} onClick={() => begin(false)}>{canHear ? 'Type instead' : 'Start'}</button></div>
      <p className="fine">This is an AI homeowner. Prices here are practice figures, not real quotes. Your words are saved so you and your manager can review them. Audio is not saved.</p></div></section>
    {!solo && <aside><section className="panel"><h2 className="eyebrow">Briefing</h2><dl><div><dt>Homeowner</dt><dd>{v.briefing.name}</dd></div><div><dt>Address</dt><dd>{v.briefing.address}</dd></div><div><dt>Appointment</dt><dd>{v.briefing.appointment}</dd></div><div><dt>Lead</dt><dd>{v.briefing.leadSource}</dd></div></dl>{knows}</section></aside>}</div></>;

  const reps = turns.filter((t) => t.speaker === 'rep'), asked = reps.reduce((n, t) => n + (t.text.match(/\?/g)?.length ?? 0), 0);
  return <>{top}<div className="live" ref={scene} data-status={status} data-panel={panel} style={{ '--voice': 0, '--mic': 0 } as CSSProperties}>
    <section className="arena"><header className="strip"><Wave /><div><b className="state" role="status">{say[status]}</b><span>{solo ? v.title : v.briefing.name}</span></div>
      {!solo && <button className="btn dark sq" aria-label={sound ? `Mute ${name}` : `Unmute ${name}`} aria-pressed={sound} onClick={() => { if (sound) { speaker.current?.stop(); idle(); } setSound(!sound); }}><Icon name={sound ? 'speaker' : 'mute'} /><span className="wide">{sound ? 'Voice on' : 'Voice off'}</span></button>}
      {!timed && <button className="btn dark sq" aria-label={status === 'paused' ? 'Resume' : 'Pause'} onClick={pause}><Icon name={status === 'paused' ? 'play' : 'pause'} /><span className="wide">{status === 'paused' ? 'Resume' : 'Pause'}</span></button>}
      <time className={timed && timed - secs < 30 ? 'late' : ''} aria-label={timed ? 'Time left' : 'Time'}>{clock(timed ? Math.max(0, timed - secs) : secs)}</time><button className="btn primary end" onClick={() => (v.mode === 'appointment' ? setClosing(true) : void finish(''))}>{solo ? 'Finish' : 'End & score'}</button></header>
      {!solo && <div className="tabs flip" role="group" aria-label="Show"><button aria-pressed={panel === 'talk'} onClick={() => setPanel('talk')}>Conversation</button><button aria-pressed={panel === 'notes'} onClick={() => setPanel('notes')}>Job file</button></div>}
      <div className="log chat" tabIndex={0} aria-label="Conversation so far">{solo && v.instructions && <p className="event">{v.instructions}</p>}{turns.length ? turns.map((t) => <p key={t.seq} className={`${t.speaker} ${t === last ? 'latest' : ''}`} aria-live={t === last ? 'polite' : undefined}>{t.speaker !== 'event' && <b>{t.speaker === 'rep' ? 'You' : name}</b>}{t.text}</p>) : <p className="event">{solo ? 'Start when you’re ready.' : 'They’ve opened the door. You go first.'}</p>}
        {outcome && <div className="banner" role="status">{outcome === 'signed' ? `${name} agreed to go ahead. Finish the visit the right way, then end it.` : outcome === 'next_step' ? 'You have a dated next step. Wrap up, or keep going.' : `${name} has ended the visit.`}{over && <button className="btn primary" onClick={() => (v.mode === 'appointment' ? setClosing(true) : void finish(''))}>See how you did</button>}</div>}<Err>{err}</Err>{micErr && <Err retry={openMic}>{micErr}</Err>}{note && <p className="hint" role="status">{note}</p>}<div ref={logEnd} /></div>
      <footer>{canHear && <button className="micbtn" aria-label={micOn ? 'Turn the microphone off' : 'Turn the microphone on'} aria-pressed={micOn} disabled={over} onClick={() => (micOn ? closeMic() : void openMic())}><Icon name="mic" width={24} height={24} /></button>}
        <form onSubmit={(e) => { e.preventDefault(); typed(); }}><label className="sr" htmlFor="say">Type what you’d say</label><textarea id="say" rows={1} value={draft} disabled={over || status === 'paused'} placeholder={micOn ? 'Talk, or type it here' : 'Type what you’d say'} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); typed(); } }} maxLength={4000} /><button className="btn primary send" aria-label="Send" disabled={!draft.trim() || over || status === 'thinking'}><Icon name="send" /><span className="wide">Send</span></button></form>
        {micOn && <div className="microw">{handsFree ? <div className="level" aria-hidden="true"><i /></div> : <button className="btn primary hold" disabled={status === 'paused'} {...holdProps}>Hold to talk</button>}<label className="hf"><input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} />Hands-free</label></div>}</footer></section>
    <aside aria-label={solo ? 'Session' : 'Session and job file'}><section className="panel"><div className="between row"><h2 className="eyebrow">Session status</h2><span className="flagtag plain2">{level(v.difficulty)}</span></div><div className="pair"><div><span>Your turns</span><b>{reps.length}</b></div><div><span>Questions asked</span><b>{asked}</b></div></div></section>
      {!solo && <><section className="panel file"><h2 className="eyebrow">Job file</h2>{knows}{v.mode === 'appointment' && !v.stagesOpen.inspected && <button className="btn dark" disabled={acting} onClick={() => act('inspect')}>Go inspect the roof</button>}
          {v.fieldNotes && <><h3>Inspection notes</h3><p>{v.fieldNotes.squares} squares. {v.fieldNotes.roofAge}.</p><ul>{v.fieldNotes.findings.map((f) => <li key={f}>{f}</li>)}</ul><h3>Photos</h3>{v.fieldNotes.photos.map((p) => <div className={`photo ${p.severity}`} key={p.id}><div><b>{p.title}</b><span>{p.note}</span></div><button className="btn sm" disabled={acting} onClick={() => act('show_photo', p.id)}>Show {name}</button></div>)}</>}
          {v.mode === 'appointment' && v.stagesOpen.inspected && !v.stagesOpen.halftime && <button className="btn dark" disabled={acting} onClick={() => act('halftime')}>Step out and build options</button>}
          {v.packages && <><h3>Options</h3><p className="fine">Practice prices, not a real quote.</p>{v.packages.map((p) => <div className="pkg" key={p.tier}><b>{p.tier}</b><span>{p.contents}</span><b>{usd(p.price)}</b>{p.monthly && <small>or {usd(p.monthly)} a month</small>}</div>)}{v.terms.ezPay && <p className="fine">EZ Pay is {v.terms.ezPay}, with approval. The monthly figure pays it off in that time. {v.terms.ezPayAfter && <b>{v.terms.ezPayAfter} Tell them this when you quote it.</b>} If they ask for the rate or fees, say they’ll see the full terms in writing before they sign.</p>}{v.terms.workmanshipYears && <p className="fine">Workmanship warranty: {v.terms.workmanshipYears} years.</p>}{!v.terms.ezPay && <p className="fine">EZ Pay terms aren’t set up yet, so there is no monthly figure. Offer it, and say they’ll see the exact payment and terms before they sign.</p>}</>}{!notes && v.mode !== 'appointment' && <p>Nothing has been inspected yet.</p>}</section>
        <details className="panel"><summary className="eyebrow">Money objection guardrail</summary><ol className="steps"><li>Find their number</li><li>Tie back to the Eight Key Factors</li><li>Time bridge</li><li>EZ Pay or a <b>package drop</b>. Never discount the same scope.</li></ol></details>
        <section className="panel"><h2 className="eyebrow"><label htmlFor="learned">What you’ve learned</label></h2><textarea id="learned" rows={4} maxLength={1500} value={learned} onChange={(e) => setLearned(e.target.value)} placeholder="Family, work, worries, their exact words. You’ll see this again when you write your follow-up card." /></section></>}</aside>
    {closing && <Dialog title="End the visit" onClose={() => setClosing(false)}>{learned.trim() && <blockquote className="mine"><b>Your notes</b><p>{learned}</p></blockquote>}<Follow onDone={finish} name={name} signed={outcome === 'signed'} /></Dialog>}
  </div></>;
}
function Follow({ onDone, name, signed }: { onDone: (n: string) => Promise<void>; name: string; signed: boolean }) {
  const [n, setN] = useState(''), [busy, setBusy] = useState(false);
  return <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onDone(n.trim()); setBusy(false); }}><div className="field"><label htmlFor="card">Your follow-up card</label><textarea id="card" rows={6} value={n} maxLength={2000} onChange={(e) => setN(e.target.value)} placeholder={`What did you learn about ${name}’s family, work, free time and reasons? ${signed ? 'What happens next, and who will you ask about for a referral?' : 'What is the next step, and what day?'}`} /><small>Write it the way you would in the truck. It counts toward your follow-up score.</small></div><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'End visit and score it'}</button></form>;
}
