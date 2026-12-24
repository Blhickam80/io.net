import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { DIFFICULTIES, type Difficulty } from '../../shared/domain.ts';
import { api, useAction, useLoad, when } from '../api.ts';
import { useMe } from '../app.tsx';
import { Err, Head, Icon, Page } from '../ui.tsx';

interface Options { scenarios: { id: string; kind: 'appointment' | 'objection'; title: string; summary: string; best: number | null; attempts: number }[]; unfinished: { id: string; title: string; mode: string; status: string; startedAt: number }[] }
export function Practice() {
  const me = useMe(), [, go] = useLocation(), load = useLoad<Options>('/practice/options'); const [d, setD] = useState<Difficulty>(() => (localStorage.getItem('level') as Difficulty) || 'beginner');
  const s = useAction(async (scenarioId: string) => { const r = await api<{ id: string }>('/practice', { json: { scenarioId, difficulty: d } }); go(`/practice/${r.id}`); });
  const card = (x: Options['scenarios'][number]) => <button key={x.id} className="scn" disabled={s.busy || !me.ai} onClick={() => s.run(x.id)}><b>{x.title}</b><span>{x.summary}</span><small>{x.attempts ? `${x.attempts} ${x.attempts === 1 ? 'try' : 'tries'}${x.best !== null ? `, best ${x.best}` : ''}` : 'Not tried yet'}</small></button>;
  return <><Head quiet title="Voice AI Role-Play" sub="A new homeowner every time. No hints while you’re talking." /><Page load={load}>{(o) => <>
    {o.unfinished.length > 0 && <section className="note"><div><b>Unfinished practice</b><ul className="plain">{o.unfinished.map((u) => <li key={u.id}><Link href={`/practice/${u.id}`}>{u.title}</Link>, {when(u.startedAt).toLowerCase()}{u.status === 'ended' ? ', ready to score' : ''}</li>)}</ul></div></section>}
    <section className="panel setup"><div><h2 className="eyebrow red">Hidden homeowner simulation</h2><span className="hidetag"><Icon name="hide" width={14} height={14} />Profile hidden until your report</span><p className="muted">They have reasons they won’t tell you unless you ask well.</p></div><fieldset className="levels"><legend>How tough is the homeowner?</legend><div className="seg">{DIFFICULTIES.map((x) => <label key={x.id}><input type="radio" name="d" checked={d === x.id} onChange={() => { setD(x.id); localStorage.setItem('level', x.id); }} />{x.label}</label>)}</div><p className="muted">{DIFFICULTIES.find((x) => x.id === d)!.blurb}</p></fieldset></section><Err>{s.error}</Err>
    <section><h2>Full appointments</h2><p className="muted">Front door to follow-up. These run long. You can pause, or leave and come back the same day.</p><div className="grid">{o.scenarios.filter((x) => x.kind === 'appointment').map(card)}</div></section><section><h2>One objection</h2><p className="muted">You’re at the table and they’ve seen the price. Short and repeatable. Want to write it out first? Use the <Link href="/drills">12 Objection Drills</Link>.</p><div className="grid">{o.scenarios.filter((x) => x.kind === 'objection').map(card)}</div></section></>}</Page></>;
}
