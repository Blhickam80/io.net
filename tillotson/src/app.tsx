import { Component, createContext, lazy, type ReactNode, Suspense, useCallback, useContext, useEffect, useState } from 'react';
import { Link, Redirect, Route, Switch, useLocation } from 'wouter';
import { ROLE_LABEL, type Role } from '../shared/domain.ts';
import { ApiError, api } from './api.ts';
import { Err, Icon, Loading } from './ui.tsx';
import { AccountDialog, Invite, Setup, SignIn, TestLink } from './pages/auth.tsx';
import { Home } from './pages/home.tsx';
import { Practice } from './pages/practice.tsx';
import { Room } from './pages/room.tsx';
import { Report } from './pages/report.tsx';
import { Training } from './pages/training.tsx';
import { Academy, Course } from './pages/academy.tsx';
import { Ask } from './pages/ask.tsx';
const Team = lazy(() => import('./pages/team.tsx').then((m) => ({ default: m.Team }))), Member = lazy(() => import('./pages/team.tsx').then((m) => ({ default: m.Member }))), Overview = lazy(() => import('./pages/team.tsx').then((m) => ({ default: m.Overview }))), Admin = lazy(() => import('./pages/admin.tsx').then((m) => ({ default: m.Admin })));

export interface Me { id: string; name: string; email: string; role: Role; teamId: string | null; team: string | null; tester: boolean; ai: boolean; voice: boolean }
const MeCtx = createContext<Me>(null as never); export const useMe = () => useContext(MeCtx);
export const Wordmark = ({ light }: { light?: boolean }) => <span className={`mark ${light ? 'light' : ''}`}><svg viewBox="0 0 26 14" width="26" height="14" aria-hidden="true"><path d="M2 12.5 13 3l11 9.5" fill="none" stroke="currentColor" strokeWidth="3.4" /></svg><b>Tillotson</b></span>;

class Boundary extends Component<{ children: ReactNode }, { bad: boolean }> { state = { bad: false }; static getDerivedStateFromError() { return { bad: true }; } componentDidCatch(e: Error) { console.error(e); } render() { return this.state.bad ? <main className="page"><Err retry={() => location.reload()}>This page stopped working. Your saved practice is safe.</Err></main> : this.props.children; } }

export function App() {
  const [me, setMe] = useState<Me | null>(null), [phase, setPhase] = useState<'load' | 'in' | 'out' | 'setup' | 'error'>('load'), [err, setErr] = useState(''); const [loc] = useLocation();
  const boot = useCallback(async () => { try { setMe(await api<Me>('/auth/me')); setPhase('in'); } catch (e) { if (e instanceof ApiError && e.status === 401) { const s = await api<{ needsSetup: boolean }>('/auth/status').catch(() => ({ needsSetup: false })); setPhase(s.needsSetup ? 'setup' : 'out'); } else { setErr((e as Error).message); setPhase('error'); } } }, []);
  useEffect(() => { void boot(); const out = () => setPhase((p) => (p === 'in' ? 'out' : p)); window.addEventListener('signed-out', out); return () => window.removeEventListener('signed-out', out); }, [boot]);
  if (loc.startsWith('/invite/')) return <Invite token={loc.slice(8)} done={boot} />;
  if (phase === 'load') return <main className="page"><Loading /></main>;
  if (loc.startsWith('/try/')) return phase === 'in' ? <Redirect to="/" replace /> : <TestLink code={loc.slice(5)} done={boot} />;
  if (phase === 'error') return <main className="page"><Err retry={boot}>{err}</Err></main>;
  if (phase === 'setup') return <Setup done={boot} />; if (phase === 'out' || !me) return <SignIn done={boot} />;
  return <MeCtx.Provider value={me}><Boundary key={loc.split('/')[1]}><Switch><Route path="/practice/:id">{(p) => <Room id={p.id} />}</Route><Route><Shell /></Route></Switch></Boundary></MeCtx.Provider>;
}

function Shell() {
  const me = useMe(); const [loc] = useLocation(), [more, setMore] = useState(false), [acct, setAcct] = useState(false); useEffect(() => { setMore(false); window.scrollTo(0, 0); }, [loc]);
  const all = me.role === 'admin' || me.role === 'leader' || me.role === 'trainer';
  const nav: [string, string, string][] = [['/', 'Home', 'home'], ['/practice', 'Practice', 'mic'], ['/training', 'Assignments', 'list'], ['/academy', 'Academy', 'book'], ['/ask', 'Ask the playbook', 'ask'], ...(me.role !== 'rep' ? [['/team', me.role === 'manager' ? 'My team' : 'Reps', 'team'] as [string, string, string]] : []), ...(all ? [['/overview', 'Company', 'chart'] as [string, string, string]] : []), ...(me.role === 'admin' || me.role === 'trainer' ? [['/admin', me.role === 'admin' ? 'Admin' : 'Content', 'gear'] as [string, string, string]] : [])];
  const active = (h: string) => (h === '/' ? loc === '/' : loc === h || loc.startsWith(h + '/')) || undefined; const item = ([h, l, i]: [string, string, string]) => <Link key={h} href={h} aria-current={active(h) ? 'page' : undefined}><Icon name={i} /><span>{l}</span></Link>;
  return <div className="shell"><a href="#main" className="skip">Skip to content</a>
    <nav className="side" aria-label="Main"><Link href="/" className="brand" aria-label="Tillotson, home"><Wordmark light /></Link>{nav.map(item)}<button className="who" onClick={() => setAcct(true)}><b>{me.name}</b><span>{ROLE_LABEL[me.role]}{me.team ? `, ${me.team}` : ''}</span></button></nav>
    <nav className="bottom" aria-label="Main">{nav.slice(0, 4).map(item)}<button aria-expanded={more} onClick={() => setMore(!more)}><Icon name="more" strokeWidth={3} /><span>More</span></button></nav>{more && <div className="moremenu">{nav.slice(4).map(item)}<button onClick={() => { setMore(false); setAcct(true); }}><Icon name="gear" /><span>Your account</span></button></div>}
    <main id="main" className="page">{!me.ai && <div className="note warn"><Icon name="warn" /><div><b>The AI homeowner is not connected.</b> {me.role === 'admin' ? 'Add the Claude API key to the server to turn on practice, scoring and Ask the playbook. Steps are in the README.' : 'Ask an administrator to add the Claude API key. Lessons and quizzes still work.'}</div></div>}
      <Suspense fallback={<Loading />}><Switch>
        <Route path="/" component={Home} /><Route path="/practice" component={Practice} /><Route path="/training" component={Training} /><Route path="/academy" component={Academy} /><Route path="/academy/:id">{(p) => <Course id={p.id} />}</Route><Route path="/ask" component={Ask} /><Route path="/reports/:id">{(p) => <Report id={p.id} />}</Route>
        {me.role !== 'rep' && <Route path="/team" component={Team} />}{me.role !== 'rep' && <Route path="/team/:id">{(p) => <Member id={p.id} />}</Route>}{all && <Route path="/overview" component={Overview} />}{(me.role === 'admin' || me.role === 'trainer') && <Route path="/admin/:tab?">{(p) => <Admin tab={p.tab} />}</Route>}<Route><Redirect to="/" /></Route>
      </Switch></Suspense></main>{acct && <AccountDialog onClose={() => setAcct(false)} />}</div>;
}
