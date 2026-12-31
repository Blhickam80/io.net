import { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { DIFFICULTIES, type Difficulty, type DrillResult, type DrillView } from '../../shared/domain.ts';
import { api, useAction, useLoad } from '../api.ts';
import { useMe, useReadiness } from '../app.tsx';
import { Err, Head, Icon, Page } from '../ui.tsx';

export const savedLevel = () => (localStorage.getItem('level') as Difficulty) || 'beginner';
interface List { drills: DrillView[]; passScore: number }
export function Drills({ id }: { id?: string }) {
  const load = useLoad<List>('/drills');
  return <><Head title="12 Objection Drills" sub="Work out the answer in writing, then say it to the AI homeowner" /><Page load={load}>{(d) => <Board d={d} id={id} reload={load.reload} />}</Page></>;
}
function Board({ d, id, reload }: { d: List; id?: string; reload: () => Promise<void> }) {
  const [, go] = useLocation(); const cur = d.drills.find((x) => x.id === id) ?? d.drills[0], done = d.drills.filter((x) => x.mastered).length; const [n, setN] = useState(0);
  useEffect(() => { setN(0); }, [cur?.id]); if (!cur) return <p>No objections are turned on. An administrator can add them under Scenarios.</p>;
  const other = () => setN((k) => (k + 1 + Math.floor(Math.random() * Math.max(1, cur.says.length - 1))) % cur.says.length);
  return <><section className="panel between row"><div><h2>{d.drills.length} objections, one at a time</h2><p className="muted">The homeowner’s wording changes, so you learn the idea and not a script.</p></div><div className="row"><button className="btn" onClick={other} disabled={cur.says.length < 2}><Icon name="shuffle" />Random variant</button><span className="count" aria-label={`${done} of ${d.drills.length} mastered`}>{done}/{d.drills.length}</span></div></section>
    <div className="drill"><nav className="panel picks" aria-label="Objections"><ol>{d.drills.map((x, i) => <li key={x.id}><Link href={`/drills/${x.id}`} aria-current={x.id === cur.id ? 'true' : undefined}><b>{i + 1}.</b><span>{x.title}</span>{x.mastered && <Icon name="check" aria-hidden={undefined} role="img" aria-label="Mastered" />}</Link></li>)}</ol><label className="sr" htmlFor="pick">Objection</label><select id="pick" value={cur.id} onChange={(e) => go(`/drills/${e.target.value}`)}>{d.drills.map((x, i) => <option key={x.id} value={x.id}>{i + 1}. {x.title}{x.mastered ? ' (mastered)' : ''}</option>)}</select></nav>
      <One key={`${cur.id}`} x={cur} heard={cur.says[n % cur.says.length]} passScore={d.passScore} reload={reload} /></div></>;
}
function One({ x, heard, passScore, reload }: { x: DrillView; heard: string; passScore: number; reload: () => Promise<void> }) {
  const me = useMe(), ready = useReadiness(), [, go] = useLocation(); const [said, setSaid] = useState(''), [r, setR] = useState<DrillResult | null>(null), [show, setShow] = useState(false);
  const live = useAction(async () => { const s = await api<{ id: string }>('/practice', { json: { scenarioId: x.id, difficulty: savedLevel() } }); go(`/practice/${s.id}`); });
  const check = useAction(async () => { setR(null); const v = await api<DrillResult>(`/drills/${x.id}/check`, { json: { heard, said } }); setR(v); if (v.passed) { await reload(); void ready.reload(); } });
  return <article className="panel work"><div className="between row"><span className="flagtag">{x.tag}</span><div className="row">{x.mastered && <span className="cert"><Icon name="check" width={16} height={16} />Mastered {x.mastered === 'live' ? 'live' : 'in writing'}</span>}<button className="btn dark" disabled={live.busy || !me.ai} onClick={() => live.run()}><Icon name="mic" />Drill live</button></div></div>
    <h2 className="ttl">{x.title}</h2><blockquote className="heard"><span className="eyebrow">The homeowner says</span><p>“{heard}”</p></blockquote><Err>{live.error}</Err>
    <form onSubmit={(e) => { e.preventDefault(); if (said.trim()) void check.run(); }}><div className="field"><label htmlFor="said">What you’d say</label><textarea id="said" rows={6} maxLength={2500} value={said} onChange={(e) => setSaid(e.target.value)} placeholder="Write it the way you’d say it at the table, start to finish." /></div><Err>{check.error}</Err>
      <div className="row"><button className="btn primary" disabled={check.busy || said.trim().length < 12 || !me.ai}>{check.busy ? 'Checking…' : 'Evaluate my response'}</button><button type="button" className="btn" aria-expanded={show} onClick={() => setShow(!show)}>{show ? 'Hide framework' : 'Reveal framework'}</button></div></form>
    {show && <section className="reveal"><h3>{x.play}</h3><p>{x.framework}</p><ol className="steps">{x.steps.map((s) => <li key={s}>{s}</li>)}</ol></section>}
    <div aria-live="polite">{r && <section className="checked"><h3>{r.passed ? 'You hit every step. Mastered.' : `${r.steps.filter((s) => s.done).length} of ${r.steps.length} steps`}</h3><ul className="points">{r.steps.map((s) => <li key={s.label} className={s.done ? 'ok' : 'no'}><Icon name={s.done ? 'check' : 'x'} /><div><b>{s.label}<span className="sr">{s.done ? ': done' : ': missing'}</span></b><p>{s.note}</p></div></li>)}</ul>{r.flags.map((f, i) => <p key={i} className="note bad"><Icon name="warn" /><span><b>“{f.quote}”</b> {f.text}</span></p>)}<div className="note good"><div><b>One stronger way to say it</b><p>{r.stronger}</p></div></div></section>}</div>
    <p className="fine">You master an objection by hitting every step here with no red flags, or by scoring {passScore} or better live. Live runs at {DIFFICULTIES.find((l) => l.id === savedLevel())!.label} level. Change that under Voice AI Role-Play.{x.live !== null && ` Your best live score is ${x.live}.`}</p></article>;
}
