import { Link, useLocation } from 'wouter';
import { type AssignmentView, type CategoryId, DIFFICULTIES } from '../../shared/domain.ts';
import { mins, useLoad, when } from '../api.ts';
import { useMe } from '../app.tsx';
import { Empty, Head, Icon, LineChart, Meter, Page, scorePoints } from '../ui.tsx';
import { AssignmentCard } from './training.tsx';

export interface Summary {
  reports: { id: string; overall: number; mode: string; difficulty: string; createdAt: number; title: string; outcome: string | null }[]; categories: { id: CategoryId; label: string; latest: number | null; earlier: number | null; n: number }[]; assignments: AssignmentView[];
  certifications: { pathId: string; title: string; earnedAt: number }[]; activity: { sessions: number; seconds: number; week: number | null }; lessons: { done: number; total: number };
}
export const OUTCOME: Record<string, string> = { signed: 'They signed', declined: 'They said no', walked: 'They ended the visit', next_step: 'Next step booked', ended: 'No decision', undecided: 'No decision' };
export const level = (d: string) => DIFFICULTIES.find((x) => x.id === d)?.label ?? d;

export function Skills({ s }: { s: Summary['categories'] }) {
  const seen = s.filter((c) => c.latest !== null); if (!seen.length) return <p className="muted">Finish a scored practice to see your seven skills here.</p>;
  const low = [...seen].sort((a, b) => a.latest! - b.latest!)[0];
  return <><p>Lowest right now: <b>{low.label}</b>.</p><div className="meters">{s.map((c) => <Meter key={c.id} label={c.label} value={c.latest} note={c.latest === null ? 'Not scored yet' : c.earlier === null ? undefined : c.latest === c.earlier ? 'No change' : `${c.latest > c.earlier ? 'Up' : 'Down'} ${Math.abs(c.latest - c.earlier)} from before`} />)}</div></>;
}
export function Sessions({ r }: { r: Summary['reports'] }) { return <ul className="rows">{r.map((x) => <li key={x.id}><Link href={`/reports/${x.id}`}><span className="score">{x.overall}</span><span className="grow"><b>{x.title}</b><small>{level(x.difficulty)} · {OUTCOME[x.outcome ?? 'ended']} · {when(x.createdAt)}</small></span><Icon name="arrow" /></Link></li>)}</ul>; }

export function Home() {
  const me = useMe(), [, go] = useLocation(); const load = useLoad<Summary>('/progress');
  return <Page load={load}>{(s) => { const open = s.assignments.filter((a) => a.status === 'open'); const first = me.name.split(' ')[0];
    return <><Head title={s.reports.length ? `Ready for the next door, ${first}?` : `Welcome, ${first}`} sub={s.activity.sessions ? `${s.activity.week ?? 0} ${s.activity.week === 1 ? 'session' : 'sessions'} in the last 7 days, ${mins(s.activity.seconds)} of practice in all.` : 'Practice with a homeowner who can say no, then see exactly what you did and what to fix.'}><Link href="/practice" className="btn primary"><Icon name="mic" />Start a practice</Link></Head>
      {open.length > 0 && <section><h2>Do this next</h2><div className="stack">{open.slice(0, 2).map((a) => <AssignmentCard key={a.id} a={a} />)}</div>{open.length > 2 && <Link href="/training">See all {open.length} assignments</Link>}</section>}
      {!s.reports.length ? <Empty title="Your first practice"><p>Start with one objection at Beginner. You’ll get a scored report and a short exercise right after.</p><Link className="btn" href="/practice">Pick an objection</Link></Empty> : <div className="two"><section><h2>Your scores</h2><LineChart title="Practice scores, oldest to newest" points={scorePoints(s.reports)} xLabels={s.reports.length > 1 ? ['Oldest', 'Latest'] : ['Latest']} onPick={(i) => go(`/reports/${[...s.reports].reverse()[i].id}`)} /><h2>Recent practice</h2><Sessions r={s.reports.slice(0, 5)} /></section><section><h2>Your seven skills</h2><Skills s={s.categories} /></section></div>}
      <section className="strip"><Link href="/academy"><b>{s.lessons.done} of {s.lessons.total}</b> lessons finished</Link><Link href="/academy"><b>{s.certifications.length}</b> {s.certifications.length === 1 ? 'certification' : 'certifications'} earned</Link></section></>; }}</Page>;
}
