import { Component, createContext, lazy, type ReactNode, Suspense, useCallback, useContext, useEffect, useState } from 'react';
import { Link, Redirect, Route, Switch, useLocation } from 'wouter';
import { ROLE_LABEL, type Readiness, type Role } from '../shared/domain.ts';
import { ApiError, api } from './api.ts';
import logo from './assets/logo.jpg';
import { Err, Icon, Loading } from './ui.tsx';
import { AccountDialog, Invite, Setup, SignIn, TestLink } from './pages/auth.tsx';
import { Home } from './pages/home.tsx';
import { Practice } from './pages/practice.tsx';
import { Room } from './pages/room.tsx';
import { Report } from './pages/report.tsx';
import { Training } from './pages/training.tsx';
import { Academy, Course } from './pages/academy.tsx';
import { Ask } from './pages/ask.tsx';
import { Drills } from './pages/drills.tsx';
import { Guide } from './pages/guide.tsx';
const Team = lazy(() => import('./pages/team.tsx').then((m) => ({ default: m.Team }))), Member = lazy(() => import('./pages/team.tsx').then((m) => ({ default: m.Member }))), Overview = lazy(() => import('./pages/team.tsx').then((m) => ({ default: m.Overview }))), Admin = lazy(() => import('./pages/admin.tsx').then((m) => ({ default: m.Admin })));

export interface Me { id: string; name: string; email: string; role: Role; teamId: string | null; team: string | null; tester: boolean; ai: boolean; voice: boolean }
const MeCtx = createContext<Me>(null as never); export const useMe = () => useContext(MeCtx);
export const Logo = () => <img className="logo" src={logo} width={520} height={316} alt="Tillotson, Employee Owned" />;
/** Kept in the shell so the sidebar and pages show the same number. */
const ReadyCtx = createContext<{ data: Readiness | null; reload: () => Promise<void> }>({ data: null, reload: async () => {} }); export const useReadiness = () => useContext(ReadyCtx);

class Boundary extends Component<{ children: ReactNode }, { bad: boolean }> { state = { bad: false }; static getDerivedStateFromError() { return { bad: true }; } componentDidCatch(e: Error) { console.error(e); } render() { return this.state.bad ? <Err retry={() => location.reload()}>This page stopped working. Your saved practice is safe.</Err> : this.props.children; } }

export function App() {
  const [me, setMe] = useState<Me | null>(null), [phase, setPhase] = useState<'load' | 'in' | 'out' | 'setup' | 'error'>('load'), [err, setErr] = useState(''); const [loc] = useLocation();
  const boot = useCallback(async () => { try { setMe(await api<Me>('/auth/me')); setPhase('in'); } catch (e) { if (e instanceof ApiError && e.status === 401) { const s = await api<{ needsSetup: boolean }>('/auth/status').catch(() => ({ needsSetup: false })); setPhase(s.needsSetup ? 'setup' : 'out'); } else { setErr((e as Error).message); setPhase('error'); } } }, []);
  useEffect(() => { void boot(); const out = () => setPhase((p) => (p === 'in' ? 'out' : p)); window.addEventListener('signed-out', out); return () => window.removeEventListener('signed-out', out); }, [boot]);
  if (loc.startsWith('/invite/')) return <Invite token={loc.slice(8)} done={boot} />;
  if (phase === 'load') return <main className="page"><Loading /></main>;
  if (loc.startsWith('/try/')) return phase === 'in' ? <Redirect to="/" replace /> : <TestLink code={loc.slice(5)} done={boot} />;
  if (phase === 'error') return <main className="page"><Err retry={boot}>{err}</Err></main>;
  if (phase === 'setup') return <Setup done={boot} />; if (phase === 'out' || !me) return <SignIn done={boot} />;
  return <MeCtx.Provider value={me}><Shell /></MeCtx.Provider>;
}

type Item = [href: string, label: string, icon: string, badge?: ReactNode];
function useTheme(): [boolean, () => void] { const [dark, set] = useState(() => document.documentElement.dataset.theme === 'dark'); return [dark, () => { const n = !dark; set(n); document.documentElement.dataset.theme = n ? 'dark' : 'light'; localStorage.setItem('theme', n ? 'dark' : 'light'); }]; }
function Shell() {
  const me = useMe(); const [loc] = useLocation(), [more, setMore] = useState(false), [acct, setAcct] = useState(false), [ready, setReady] = useState<Readiness | null>(null), [dark, flip] = useTheme(); const inRoom = /^\/practice\/.+/.test(loc);
  const reload = useCallback(async () => { try { setReady(await api<Readiness>('/progress/readiness')); } catch { /* The number is a bonus. Pages show their own errors. */ } }, []);
  useEffect(() => { setMore(false); window.scrollTo(0, 0); if (!inRoom) void reload(); }, [loc, inRoom, reload]);
  const all = me.role === 'admin' || me.role === 'leader' || me.role === 'trainer', open = ready?.openAssignments ?? 0;
  const loop: Item[] = [['/', 'Dashboard', 'home'], ['/practice', 'Voice AI Role-Play', 'mic', <span className="livetag" key="l">Live</span>], ['/drills', '12 Objection Drills', 'shield'], ['/training', '5-Min Coaching', 'timer', open > 0 && <span className="num2" key="n">{open}<span className="sr"> to do</span></span>]];
  const know: Item[] = [['/academy', 'Training Academy', 'cap'], ['/guide', '7-Step & 10-Beat Guide', 'guide'], ['/ask', 'Ask the Playbook', 'ask'], ...(me.role === 'admin' || me.role === 'trainer' ? [['/admin', me.role === 'admin' ? 'Admin Console' : 'Content', 'sliders'] as Item] : [])];
  const lead: Item[] = [...(me.role !== 'rep' ? [['/team', me.role === 'manager' ? 'My Team' : 'Reps', 'team'] as Item] : []), ...(all ? [['/overview', 'Company', 'chart'] as Item] : [])];
  const active = (h: string) => (h === '/' ? loc === '/' || loc.startsWith('/reports/') : loc === h || loc.startsWith(h + '/')) || undefined; const item = ([h, l, i, b]: Item) => <Link key={h} href={h} aria-current={active(h) ? 'page' : undefined}><Icon name={i} /><span>{l}</span>{b}</Link>;
  const theme = <button onClick={flip} aria-pressed={dark}><Icon name="moon" /><span>Dark mode</span><i className="dot2" /></button>, short = (x: Item, l: string): Item => [x[0], l, x[2], x[3]];
  return <ReadyCtx.Provider value={{ data: ready, reload }}><div className={`shell ${inRoom ? 'inroom' : ''}`}><a href="#main" className="skip">Skip to content</a>
    <aside className="side"><Link href="/" className="brand" aria-label="Tillotson, dashboard"><Logo /></Link><p className="os"><b>Elevated Sales OS</b>Est. 1987 · 100% Employee-Owned</p>
      <div className="ready"><div><span>Readiness score</span></div><div><strong>{ready ? ready.score : '–'}</strong>{ready && <span className="tier">{ready.tier}</span>}</div><div className="bar"><i style={{ width: `${ready?.score ?? 0}%` }} /></div></div>
      <nav aria-label="Main"><h2>Performance loop</h2>{loop.map(item)}<h2>Knowledge & system</h2>{know.map(item)}{lead.length > 0 && <><h2>Team</h2>{lead.map(item)}</>}</nav>
      <div className="foot">{theme}<button className="who" onClick={() => setAcct(true)}><b>{me.name}</b><span>{ROLE_LABEL[me.role]}{me.team ? `, ${me.team}` : ''}</span></button></div></aside>
    <div className="mtop"><Link href="/" aria-label="Tillotson, dashboard"><Logo /></Link>{ready && <span><b>{ready.score}</b> Readiness<i>{ready.tier}</i></span>}</div>
    <nav className="bottom" aria-label="Main">{item(short(loop[0], 'Home'))}{item(short([loop[1][0], '', 'mic'], 'Role-play'))}{item(short(loop[2], 'Drills'))}{item(short(loop[3], 'Coaching'))}<button aria-expanded={more} onClick={() => setMore(!more)}><Icon name="more" strokeWidth={3} /><span>More</span></button></nav>{more && <div className="moremenu">{[...know, ...lead].map(item)}{theme}<button onClick={() => { setMore(false); setAcct(true); }}><Icon name="gear" /><span>Your account</span></button></div>}
    <main id="main" className="page">{!me.ai && <div className="note warn"><Icon name="warn" /><div><b>The AI homeowner is not connected.</b> {me.role === 'admin' ? 'Add the Claude API key to the server to turn on practice, scoring and Ask the playbook. Steps are in the README.' : 'Ask an administrator to add the Claude API key. Lessons and quizzes still work.'}</div></div>}
      <Boundary key={loc.split('/')[1]}><Suspense fallback={<Loading />}><Switch>
        <Route path="/" component={Home} /><Route path="/practice" component={Practice} /><Route path="/practice/:id">{(p) => <Room id={p.id} />}</Route><Route path="/drills/:id?">{(p) => <Drills id={p.id} />}</Route><Route path="/training" component={Training} /><Route path="/academy" component={Academy} /><Route path="/academy/:id">{(p) => <Course id={p.id} />}</Route><Route path="/guide/:tab?">{(p) => <Guide tab={p.tab} />}</Route><Route path="/ask" component={Ask} /><Route path="/reports/:id">{(p) => <Report id={p.id} />}</Route>
        {me.role !== 'rep' && <Route path="/team" component={Team} />}{me.role !== 'rep' && <Route path="/team/:id">{(p) => <Member id={p.id} />}</Route>}{all && <Route path="/overview" component={Overview} />}{(me.role === 'admin' || me.role === 'trainer') && <Route path="/admin/:tab?">{(p) => <Admin tab={p.tab} />}</Route>}<Route><Redirect to="/" /></Route>
      </Switch></Suspense></Boundary></main>{acct && <AccountDialog onClose={() => setAcct(false)} />}</div></ReadyCtx.Provider>;
}
