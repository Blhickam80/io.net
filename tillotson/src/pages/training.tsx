import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import type { AssignmentView } from '../../shared/domain.ts';
import { api, clock, mins, useAction, useLoad, when } from '../api.ts';
import { Empty, Err, Head, Icon, Page, Tabs } from '../ui.tsx';
import type { Summary } from './home.tsx';

export function AssignmentCard({ a, canStart = true }: { a: AssignmentView; canStart?: boolean }) {
  const [, go] = useLocation(); const s = useAction(async () => { const r = await api<{ id: string }>('/practice', { json: { assignmentId: a.id } }); go(`/practice/${r.id}`); }); const late = a.status === 'open' && a.dueAt && a.dueAt < Date.now();
  return <article className="assign"><div className="grow"><h3>{a.title}</h3><p>{a.instructions}</p>{a.why && <p className="why">{a.source === 'manager' ? <b>{a.assignedBy ?? 'Your manager'}: </b> : a.source === 'auto' ? <b>Why this one: </b> : null}{a.why}</p>}
    <p className="facts"><span>{a.minutes} minutes</span>{a.status === 'open' ? <>{a.dueAt && <span className={late ? 'late' : ''}>{late ? 'Was due' : 'Due'} {when(a.dueAt)}</span>}<span>Pass at {a.passScore}</span></> : <span className="ok"><Icon name="check" width={15} height={15} /> Passed {a.completedAt ? when(a.completedAt).toLowerCase() : ''}</span>}{a.attempts > 0 && <span>{a.attempts} {a.attempts === 1 ? 'try' : 'tries'}, {mins(a.seconds)}</span>}{a.best !== null && <span>Best {a.best}{a.baseline !== null ? `, started at ${a.baseline}` : ''}</span>}</p><Err>{s.error}</Err></div>
    <div className="side-actions">{canStart && <button className={`btn ${a.status === 'open' ? 'primary' : ''}`} disabled={s.busy} onClick={() => s.run()}>{a.status === 'done' ? 'Practice again' : a.attempts ? 'Try again' : 'Start exercise'}</button>}{a.reportId && <Link href={`/reports/${a.reportId}`}>See the report</Link>}</div></article>;
}
/** A five-minute clock for rehearsing before you start. Each exercise keeps its own time once it begins. */
function Timer() {
  const [left, setLeft] = useState(300), [on, setOn] = useState(false), end = useRef(0);
  useEffect(() => { if (!on) return; const t = setInterval(() => { const l = Math.max(0, Math.ceil((end.current - Date.now()) / 1000)); setLeft(l); if (!l) setOn(false); }, 250); return () => clearInterval(t); }, [on]);
  return <div className="timer" role="group" aria-label="Five-minute timer"><Icon name="timer" /><time>{`0${clock(left)}`.slice(-5)}</time><button onClick={() => { if (on) return setOn(false); const l = left || 300; end.current = Date.now() + l * 1000; setLeft(l); setOn(true); }}>{on ? 'Pause' : 'Start'}</button><button onClick={() => { setOn(false); setLeft(300); }}>Reset</button><span className="sr" role="status">{left === 0 ? 'Time is up' : ''}</span></div>;
}
/** A rehearsal draft. It stays on this device and is never scored or shared. */
function Draft({ id }: { id: string }) {
  const key = `draft:${id}`, [t, setT] = useState(() => localStorage.getItem(key) ?? ''); const put = (v: string) => { setT(v); if (v) localStorage.setItem(key, v); else localStorage.removeItem(key); };
  return <details className="draft" open={!!t}><summary>Plan what you’ll say</summary><label className="sr" htmlFor={key}>Your plan</label><textarea id={key} rows={3} value={t} maxLength={2000} onChange={(e) => put(e.target.value)} placeholder="Draft it here, then say it out loud. Saved on this device only, not scored." /></details>;
}
export function Training() {
  const load = useLoad<Summary>('/progress'); const [t, setT] = useState<'open' | 'done'>('open');
  return <><Head title="5-Minute Coaching" sub="Short exercises picked from what your last practice showed" /><section className="panel between row"><div className="grow"><h2>Your improvement assignments</h2><p className="muted">Every scored practice adds one exercise for your weakest skill. Each takes five minutes or less.</p></div><Timer /></section>
    <Page load={load}>{(s) => { const l = s.assignments.filter((a) => a.status === t); return <><Tabs label="Show" value={t} onChange={setT} items={[['open', `To do (${s.assignments.filter((a) => a.status === 'open').length})`], ['done', 'Finished']]} />{l.length ? <div className="coach">{l.map((a) => <div className="panel" key={a.id}><AssignmentCard a={a} />{a.status === 'open' && <Draft id={a.id} />}</div>)}</div> : <Empty title={t === 'open' ? 'Nothing to do right now' : 'No finished exercises yet'}><p>{t === 'open' ? 'Finish a practice and a new exercise shows up here.' : 'Exercises land here once you reach the passing score.'}</p>{t === 'open' && <Link className="btn" href="/practice">Start a practice</Link>}</Empty>}</>; }}</Page></>;
}
