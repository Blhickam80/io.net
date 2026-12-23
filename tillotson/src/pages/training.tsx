import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import type { AssignmentView } from '../../shared/domain.ts';
import { api, mins, useAction, useLoad, when } from '../api.ts';
import { Empty, Err, Head, Icon, Page, Tabs } from '../ui.tsx';
import type { Summary } from './home.tsx';

export function AssignmentCard({ a, canStart = true }: { a: AssignmentView; canStart?: boolean }) {
  const [, go] = useLocation(); const s = useAction(async () => { const r = await api<{ id: string }>('/practice', { json: { assignmentId: a.id } }); go(`/practice/${r.id}`); }); const late = a.status === 'open' && a.dueAt && a.dueAt < Date.now();
  return <article className="assign"><div className="grow"><h3>{a.title}</h3><p>{a.instructions}</p>{a.why && <p className="why">{a.source === 'manager' ? <b>{a.assignedBy ?? 'Your manager'}: </b> : a.source === 'auto' ? <b>Why this one: </b> : null}{a.why}</p>}
    <p className="facts"><span>{a.minutes} minutes</span>{a.status === 'open' ? <>{a.dueAt && <span className={late ? 'late' : ''}>{late ? 'Was due' : 'Due'} {when(a.dueAt)}</span>}<span>Pass at {a.passScore}</span></> : <span className="ok"><Icon name="check" width={15} height={15} /> Passed {a.completedAt ? when(a.completedAt).toLowerCase() : ''}</span>}{a.attempts > 0 && <span>{a.attempts} {a.attempts === 1 ? 'try' : 'tries'}, {mins(a.seconds)}</span>}{a.best !== null && <span>Best {a.best}{a.baseline !== null ? `, started at ${a.baseline}` : ''}</span>}</p><Err>{s.error}</Err></div>
    <div className="side-actions">{canStart && <button className={`btn ${a.status === 'open' ? 'primary' : ''}`} disabled={s.busy} onClick={() => s.run()}>{a.status === 'done' ? 'Practice again' : a.attempts ? 'Try again' : 'Start exercise'}</button>}{a.reportId && <Link href={`/reports/${a.reportId}`}>See the report</Link>}</div></article>;
}
export function Training() {
  const load = useLoad<Summary>('/progress'); const [t, setT] = useState<'open' | 'done'>('open');
  return <><Head title="Assignments" sub="Short exercises picked from what your last practice showed. Each takes five minutes or less." /><Page load={load}>{(s) => { const l = s.assignments.filter((a) => a.status === t); return <><Tabs label="Show" value={t} onChange={setT} items={[['open', `To do (${s.assignments.filter((a) => a.status === 'open').length})`], ['done', 'Finished']]} />{l.length ? <div className="stack">{l.map((a) => <AssignmentCard key={a.id} a={a} />)}</div> : <Empty title={t === 'open' ? 'Nothing to do right now' : 'No finished exercises yet'}><p>{t === 'open' ? 'Finish a practice and a new exercise shows up here.' : 'Exercises land here once you reach the passing score.'}</p>{t === 'open' && <Link className="btn" href="/practice">Start a practice</Link>}</Empty>}</>; }}</Page></>;
}
