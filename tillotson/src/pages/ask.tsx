import { useState } from 'react';
import { api, useAction } from '../api.ts';
import { useMe } from '../app.tsx';
import { Err, Head, Icon, Markdown } from '../ui.tsx';

interface Answer { q: string; covered: boolean; answer: string; sources: { title: string; heading: string; body: string }[] }
const TRY = ['How do I open the appointment?', 'They said they need to think about it. What now?', 'How should I explain a package drop?'];
export function Ask() {
  const me = useMe(); const [q, setQ] = useState(''), [log, setLog] = useState<Answer[]>([]); const a = useAction(async (question: string) => { const r = await api<Omit<Answer, 'q'>>('/academy/ask', { json: { question } }); setLog((l) => [{ q: question, ...r }, ...l]); setQ(''); });
  return <><Head title="Ask the playbook" sub="Answers come only from approved Tillotson material, with the source shown." /><form className="askbar" onSubmit={(e) => { e.preventDefault(); if (q.trim().length > 2) void a.run(q.trim()); }}><label className="sr" htmlFor="q">Your question</label><input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about a stage, an objection or what to say" maxLength={600} disabled={a.busy} /><button className="btn primary" disabled={a.busy || !me.ai || q.trim().length < 3}>{a.busy ? 'Looking…' : 'Ask'}</button></form><Err>{a.error}</Err>
    {!log.length && !a.busy && <div className="chips">{TRY.map((t) => <button key={t} className="chip" disabled={!me.ai} onClick={() => a.run(t)}>{t}</button>)}</div>}
    <div className="stack" aria-live="polite">{log.map((x, i) => <article key={log.length - i} className="answer"><h2>{x.q}</h2>{!x.covered && <p className="note warn"><Icon name="warn" /><span>Not covered in the approved material.</span></p>}<div className="prose"><Markdown text={x.answer} /></div>{x.sources.map((s, k) => <details key={k}><summary>{s.title}{s.heading && `, ${s.heading}`}</summary><div className="prose"><Markdown text={s.body} /></div></details>)}</article>)}</div></>;
}
