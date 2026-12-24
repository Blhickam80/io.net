import type { ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { type AssignmentView, type CategoryId, DIFFICULTIES, type DrillView, type Readiness } from '../../shared/domain.ts';
import { mins, useLoad, when } from '../api.ts';
import { useMe } from '../app.tsx';
import { Head, Icon, LineChart, Meter, Page, scorePoints } from '../ui.tsx';

export interface Summary {
  reports: { id: string; overall: number; mode: string; difficulty: string; createdAt: number; title: string; outcome: string | null }[]; categories: { id: CategoryId; label: string; latest: number | null; earlier: number | null; n: number }[]; assignments: AssignmentView[];
  certifications: { pathId: string; title: string; earnedAt: number }[]; activity: { sessions: number; seconds: number; week: number | null }; lessons: { done: number; total: number }; readiness: Readiness;
}
export const OUTCOME: Record<string, string> = { signed: 'They signed', declined: 'They said no', walked: 'They ended the visit', next_step: 'Next step booked', ended: 'No decision', undecided: 'No decision' };
export const level = (d: string) => DIFFICULTIES.find((x) => x.id === d)?.label ?? d;

export function Skills({ s }: { s: Summary['categories'] }) {
  const seen = s.filter((c) => c.latest !== null); if (!seen.length) return <p className="muted">Finish a scored practice to see your seven skills here.</p>;
  const low = [...seen].sort((a, b) => a.latest! - b.latest!)[0];
  return <><p>Lowest right now: <b>{low.label}</b>.</p><div className="meters">{s.map((c) => <Meter key={c.id} label={c.label} value={c.latest} note={c.latest === null ? 'Not scored yet' : c.earlier === null ? undefined : c.latest === c.earlier ? 'No change' : `${c.latest > c.earlier ? 'Up' : 'Down'} ${Math.abs(c.latest - c.earlier)} from before`} />)}</div></>;
}
export function Sessions({ r }: { r: Summary['reports'] }) { return <ul className="rows">{r.map((x) => <li key={x.id}><Link href={`/reports/${x.id}`}><span className="score">{x.overall}</span><span className="grow"><b>{x.title}</b><small>{level(x.difficulty)} · {OUTCOME[x.outcome ?? 'ended']} · {when(x.createdAt)}</small></span><Icon name="arrow" /></Link></li>)}</ul>; }

const Stat = ({ label, icon, value, children, href }: { label: string; icon: string; value: ReactNode; children: ReactNode; href: string }) => <Link href={href} className="panel stat"><span>{label}<Icon name={icon} /></span><strong>{value}</strong>{children}</Link>;
const Next = ({ href, title, children }: { href: string; title: string; children: ReactNode }) => <li><Link href={href}><b>{title}</b><span>{children}</span></Link></li>;
export function Home() {
  const me = useMe(), [, go] = useLocation(); const load = useLoad<Summary>('/progress'), drills = useLoad<{ drills: DrillView[] }>('/drills'); const first = me.name.split(' ')[0], s0 = load.data;
  return <><Head title={me.role === 'rep' ? 'Sales Rep Dashboard' : 'My Dashboard'} sub={!s0 ? 'Your practice, scores and next steps' : s0.reports.length ? `Ready for the next door, ${first}? ${s0.activity.week ?? 0} ${s0.activity.week === 1 ? 'session' : 'sessions'} in the last 7 days, ${mins(s0.activity.seconds)} in all.` : `Welcome, ${first}. Practice with a homeowner who can say no, then see exactly what to fix.`} />
    <Page load={load}>{(s) => { const r = s.readiness, open = s.assignments.filter((a) => a.status === 'open'), drill = drills.data?.drills.find((d) => !d.mastered);
      return <><div className="stats"><Stat href="/academy" label="Training Academy" icon="cap" value={`${r.certified}/${r.courses}`}><div className="bar"><i style={{ width: `${r.courses ? (r.certified / r.courses) * 100 : 0}%` }} /></div></Stat><Stat href="/practice" label="Recent practice average" icon="mic" value={r.practiceAvg ?? '–'}><small>{r.practices} scored {r.practices === 1 ? 'session' : 'sessions'}</small></Stat><Stat href="/drills" label="Objections mastered" icon="shield" value={`${r.mastered}/${r.objections}`}><small>In writing or live</small></Stat><Stat href="/training" label="Open 5-minute drills" icon="timer" value={r.openAssignments}><small>Picked from your last practice</small></Stat></div>
        <div className="split"><section className="panel"><div className="between row"><h2>Score trend</h2><Link href="/practice">Run a new practice</Link></div>{s.reports.length ? <LineChart title="Practice scores, oldest to newest" height={210} points={scorePoints(s.reports)} xLabels={s.reports.length > 1 ? ['Oldest', 'Latest'] : ['Latest']} onPick={(i) => go(`/reports/${[...s.reports].reverse()[i].id}`)} /> : <div className="empty mid">Finish your first practice to start your score trend.</div>}</section>
          <section className="panel"><h2>Do this next</h2><ul className="nexts">{open.slice(0, 2).map((a) => <Next key={a.id} href="/training" title={a.title}>{a.minutes} minutes. {a.source === 'manager' ? 'From your manager.' : a.source === 'academy' ? 'From your course.' : 'Picked from your last practice.'}</Next>)}{!s.reports.length && <Next href="/practice" title="Your first practice">Start with one objection at Beginner. You’ll get a scored report right after.</Next>}{drill && <Next href={`/drills/${drill.id}`} title={`Drill: “${drill.title}”`}>{drill.play}.</Next>}{r.certified < r.courses && <Next href="/academy" title={`Continue the Academy (${r.certified}/${r.courses})`}>{s.lessons.done} of {s.lessons.total} lessons read.</Next>}{s.reports.length > 0 && open.length < 2 && <Next href="/practice" title="Run a full appointment">Front door to follow-up, with a homeowner you’ve never met.</Next>}</ul></section></div>
        <div className="split"><section className="panel"><div className="between row"><h2>Recent practice</h2>{s.reports.length > 0 && <span className="muted">Select one to reopen its report</span>}</div>{s.reports.length ? <Sessions r={s.reports.slice(0, 6)} /> : <p className="muted">Nothing here yet.</p>}</section><section className="panel"><h2>Your seven skills</h2><Skills s={s.categories} /></section></div></>; }}</Page></>;
}
