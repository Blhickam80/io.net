import { flushSync } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { api, day, useAction, useLoad } from '../api.ts';
import { CHARTS } from '../charts.tsx';
import { Err, Field, Head, Icon, Markdown, Page } from '../ui.tsx';

interface PathRow { id: string; title: string; summary: string; lessons: number; done: number; quiz: number | null; certifiedAt: number | null }
/** Where each course sits in the seven steps. */
const STEP: Record<string, string> = { culture: 'Foundations', first90: 'Foundations', mindset: 'Foundations', fundamentals: 'Critical Path', tools: 'Foundations', prospecting: 'Every week', discovery: 'Step 2', inspection: 'Step 3', par: 'Step 3', i35: 'Step 5', gaf: 'Step 5', sat: 'Step 5', eight: 'Steps 4–5', objections: 'Step 6', closing: 'Step 6', ezpay: 'Step 6', followup: 'Step 7', dome: 'Step 7', referrals: 'Step 7', storm: 'Storm lane', numbers: 'Every week', standards: 'All steps' };
const progressOf = (p: PathRow) => (p.certifiedAt ? 'Certified' : p.done === 0 ? `${p.lessons} ${p.lessons === 1 ? 'lesson' : 'lessons'}` : `${p.done} of ${p.lessons} done${p.quiz !== null ? `, quiz ${p.quiz}` : ''}`);
export function Academy() {
  const load = useLoad<PathRow[]>('/academy');
  return <><Head title="Training Academy" sub="Lessons, quick checks and certifications" /><Page load={load}>{(l) => { const n = l.filter((p) => p.certifiedAt).length, left = l.reduce((a, p) => a + p.lessons - p.done, 0); return <><section className="panel between row"><div className="grow"><h2>{l.length} learning paths</h2><p className="muted">Answer two quick questions to finish each lesson. Finish every lesson and pass the quiz to earn the certification.{left === 0 && ' You’ve finished every lesson. Now passing any quiz again counts as your lesson for the day.'}</p></div><div className="certs"><span className="eyebrow">Certified</span><b>{n} / {l.length}</b><div className="bar"><i style={{ width: `${l.length ? (n / l.length) * 100 : 0}%` }} /></div></div></section>
    <ul className="courses">{l.map((p, i) => <li key={p.id} className="panel"><p className="top2"><span>{i + 1}.{STEP[p.id] ? ` ${STEP[p.id]}` : ''}</span><small className={p.certifiedAt ? 'ok' : ''}>{p.certifiedAt && <Icon name="award" width={14} height={14} />}{progressOf(p)}</small></p><h3>{p.title}</h3><p>{p.summary}</p><div className="duo"><Link className="btn dark" href={`/academy/${p.id}`} aria-label={`Lessons and quiz: ${p.title}`}>{p.certifiedAt ? 'Review' : p.done ? 'Continue' : 'Start'}</Link></div></li>)}</ul></>; }}</Page></>;
}

interface Ask { prompt: string; options: string[] }
interface Lesson { id: string; title: string; body: string; videoUrl: string; posterUrl: string; completedAt: number | null; checks: Ask[]; answers: Record<string, string> }
interface C { id: string; title: string; summary: string; quizPass: number; lessons: Lesson[]; questions: (Ask & { id: string })[]; quiz: { best: number | null; attempts: number }; certifiedAt: number | null }
export function Course({ id }: { id: string }) { const load = useLoad<C>(`/academy/${id}`); return <Page load={load}>{(c) => <Inside key={c.id} c={c} reload={load.reload} />}</Page>; }
/** For a video with no poster set. Cloudinary makes a still from any video it hosts, so those get the frame at 3 seconds. Other videos show their first frame. */
const posterOf = (url: string) => (/^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\//.test(url) ? url.replace(/\/upload\/(v\d+\/)?/, '/upload/so_3/').replace(/\.(mp4|webm)(\?.*)?$/i, '.jpg') : undefined);
function Inside({ c, reload }: { c: C; reload: () => Promise<void> }) {
  const [at, setAt] = useState<string>(() => c.lessons.find((l) => !l.completedAt)?.id ?? (c.questions.length ? 'quiz' : c.lessons[0]?.id)); const l = c.lessons.find((x) => x.id === at); const order = [...c.lessons.map((x) => x.id), ...(c.questions.length ? ['quiz'] : [])]; const next = order[order.indexOf(at) + 1];
  const [wrote, setWrote] = useState(() => Object.fromEntries(c.lessons.map((x) => [x.id, x.answers])));
  // On a phone the list of steps sits above the lesson, so picking one goes straight to it.
  const pane = useRef<HTMLElement>(null); const show = (k: string) => { flushSync(() => setAt(k)); if (matchMedia('(max-width:900px)').matches) pane.current?.scrollIntoView(); else window.scrollTo(0, 0); pane.current?.focus({ preventScroll: true }); }; const quizOk = (c.quiz.best ?? 0) >= c.quizPass;
  const step = (k: string, t: string, ok: boolean) => <button key={k} aria-current={at === k ? 'step' : undefined} className={ok ? 'ok' : ''} onClick={() => show(k)}><span className="tick">{ok && <Icon name="check" width={14} height={14} />}</span>{t}{ok && <span className="sr">, finished</span>}</button>;
  return <><Head back={['/academy', 'Training Academy']} title={c.title} sub={c.summary}>{c.certifiedAt && <span className="cert"><Icon name="award" />Certified {day(c.certifiedAt)}</span>}</Head><div className="course"><nav aria-label="Course steps">{c.lessons.map((x) => step(x.id, x.title, !!x.completedAt))}{c.questions.length > 0 && step('quiz', 'Quiz', quizOk)}</nav>
    <section ref={pane} tabIndex={-1} aria-label={l?.title ?? 'Quiz'}>{l ? <article key={l.id}><h2>{l.title}</h2>{l.videoUrl && (/\.(mp4|webm)(\?|$)/i.test(l.videoUrl) ? <video className="lessonvideo" controls playsInline preload="metadata" poster={l.posterUrl || posterOf(l.videoUrl)} aria-label={`Video: ${l.title}`} src={l.videoUrl}><a href={l.videoUrl}>Watch the video</a></video> : <p><a className="btn" href={l.videoUrl} target="_blank" rel="noreferrer">Watch the video</a></p>)}<Body l={l} answers={wrote[l.id] ?? l.answers} onWrite={(a) => setWrote((w) => ({ ...w, [l.id]: a }))} /><Finish l={l} next={next ? { label: next === 'quiz' ? 'Next: the quiz' : 'Next lesson', go: () => show(next) } : null} reload={reload} /></article>
      : <Quiz c={c} reload={reload} />}</section></div></>;
}

/** Lesson text with its charts and answer boxes. What a rep writes saves as they go. */
function Body({ l, answers, onWrite }: { l: Lesson; answers: Record<string, string>; onWrite: (a: Record<string, string>) => void }) {
  const [state, setState] = useState<'' | 'saving' | 'saved' | 'failed'>(''); const dirty = useRef<Record<string, string>>({}), timer = useRef(0), alive = useRef(true);
  const send = async () => { clearTimeout(timer.current); const batch = dirty.current; if (!Object.keys(batch).length) return; dirty.current = {}; if (alive.current) setState('saving');
    try { await api(`/academy/lessons/${l.id}/answers`, { method: 'PUT', json: { answers: batch } }); if (alive.current && !Object.keys(dirty.current).length) setState('saved'); } catch { dirty.current = { ...batch, ...dirty.current }; if (alive.current) setState('failed'); } };
  const later = useRef(send); later.current = send;
  useEffect(() => { alive.current = true; const hide = () => { if (document.visibilityState === 'hidden') void later.current(); }; document.addEventListener('visibilitychange', hide); return () => { alive.current = false; document.removeEventListener('visibilitychange', hide); void later.current(); }; }, []);
  const set = (k: string, v: string) => { dirty.current[k] = v; onWrite({ ...answers, [k]: v }); setState('saving'); clearTimeout(timer.current); timer.current = window.setTimeout(() => void later.current(), 700); };
  const box = (k: string, label: string, hint = '') => <input aria-label={label} placeholder={hint} maxLength={300} value={answers[k] ?? ''} onChange={(e) => set(k, e.target.value)} />;
  const block = (kind: string, arg: string, rows: string[][]) => {
    if (kind === 'chart') { const X = CHARTS[arg]; return X ? <X /> : null; } if (kind === 'print') return <p className="noprint"><button type="button" className="btn" onClick={() => window.print()}>{arg}</button></p>;
    if (kind === 'grid') { const [head = [], ...rest] = rows; return <table className="fillin"><thead><tr>{head.map((h, i) => <th key={i}>{h || <span className="sr">Item</span>}</th>)}</tr></thead><tbody>{rest.map((r, y) => <tr key={y}>{r.map((cell, x) => { const k = `${arg}.${y}.${x}`, label = `${head[x]}${r[0] && x ? `, ${r[0]}` : `, row ${y + 1}`}`; return <td key={x} data-label={x || !r[0] ? head[x] : undefined} className={x === 0 && cell ? 'name' : ''}>{cell === '☐' ? <input type="checkbox" aria-label={label} checked={answers[k] === '1'} onChange={(e) => set(k, e.target.checked ? '1' : '')} /> : cell === '' ? (x === 0 && !head[0] ? null : box(k, label)) : cell === '$' ? box(k, label, '$') : cell}</td>; })}</tr>)}</tbody></table>; }
    const [k, label = ''] = arg.split(' | '); return kind === 'line' ? <Field label={label}>{(i) => <input id={i} maxLength={300} value={answers[k] ?? ''} onChange={(e) => set(k, e.target.value)} />}</Field> : kind === 'area' ? <Field label={label}>{(i) => <textarea id={i} rows={3} maxLength={3000} value={answers[k] ?? ''} onChange={(e) => set(k, e.target.value)} />}</Field> : null;
  };
  const writes = /^::(line|area|grid) /m.test(l.body);
  return <>{writes && <p className="note"><Icon name="edit" /><span>This lesson has boxes to fill in. They save as you type, and managers can’t see them in the app.</span></p>}<div className="prose"><Markdown text={l.body} block={block} /></div>{writes && <p className={`saved ${state === 'failed' ? 'late' : ''}`} role="status">{state === 'saving' ? 'Saving' : state === 'saved' ? 'Saved' : state === 'failed' ? <>Not saved. Check your connection. <button className="link" onClick={() => void send()}>Try again</button></> : ''}</p>}</>;
}

const Pick = ({ q, name, value, onChange, off, result }: { q: Ask; name: string; value: number | undefined; onChange: (i: number) => void; off: boolean; result?: { correct: boolean; why: string } }) => <fieldset className={`q ${result ? (result.correct ? 'right' : 'wrong') : ''}`} disabled={off}><legend>{q.prompt}</legend>{q.options.map((o, i) => <label key={i}><input type="radio" name={name} required checked={value === i} onChange={() => onChange(i)} />{o}</label>)}{result && <p><b>{result.correct ? 'Right.' : 'Not this one.'}</b> {result.why}</p>}</fieldset>;

interface Done { completed: boolean; certified: boolean; results: { correct: boolean; why: string }[] }
/** The two questions that finish a lesson. */
function Finish({ l, next, reload }: { l: Lesson; next: { label: string; go: () => void } | null; reload: () => Promise<void> }) {
  const [a, setA] = useState<Record<number, number>>({}), [r, setR] = useState<Done | null>(null); const [was] = useState(!!l.completedAt);
  const s = useAction(async () => { const d = await api<Done>(`/academy/lessons/${l.id}/complete`, { json: { answers: l.checks.map((_, i) => a[i]) } }); setR(d); if (d.completed) await reload(); });
  const more = next && <button type="button" className="btn primary" onClick={next.go}>{next.label}</button>;
  if (was) return <div className="finish"><div className="row"><span className="ok"><Icon name="check" width={16} height={16} /> You finished this lesson.</span>{more}</div></div>;
  return <form className="finish" onSubmit={(e) => { e.preventDefault(); void s.run(); }}>{l.checks.length > 0 && <><h3>Quick check</h3>{l.checks.map((q, i) => <Pick key={i} q={q} name={`${l.id}-${i}`} value={a[i]} onChange={(v) => setA({ ...a, [i]: v })} off={!!r} result={r?.results[i]} />)}</>}<Err>{s.error}</Err>
    {!r ? <button className="btn primary" disabled={s.busy}>{l.checks.length ? 'Check and finish lesson' : 'Finish lesson'}</button> : r.completed ? <div className="note good" role="status"><div><b>Lesson finished.</b> {r.certified ? 'You’ve earned this certification.' : ''} A scored role-play today makes this a training day.<div className="row">{more}<Link className="btn" href="/practice">Go to role-play</Link></div></div></div> : <div className="note warn" role="status"><div><b>Not yet.</b> Both answers need to be right to finish.<div className="row"><button type="button" className="btn" onClick={() => { const keep = Object.fromEntries(Object.entries(a).filter(([i]) => r.results[Number(i)].correct)); setA(keep); setR(null); }}>Try again</button></div></div></div>}</form>;
}

interface Q { score: number; passed: boolean; certified: boolean; results: { id: string; correct: boolean; why: string }[] }
function Quiz({ c, reload }: { c: C; reload: () => Promise<void> }) {
  const [a, setA] = useState<Record<string, number>>({}), [r, setR] = useState<Q | null>(null); const s = useAction(async () => { setR(await api<Q>(`/academy/${c.id}/quiz`, { json: { answers: a } })); await reload(); }); const left = c.lessons.filter((l) => !l.completedAt).length;
  return <form onSubmit={(e) => { e.preventDefault(); void s.run(); }}><h2>Quiz</h2><p className="muted">Pass at {c.quizPass}.{c.quiz.best !== null ? ` Your best is ${c.quiz.best}.` : ''}</p>{c.questions.map((q) => <Pick key={q.id} q={q} name={q.id} value={a[q.id]} onChange={(v) => setA({ ...a, [q.id]: v })} off={!!r} result={r?.results.find((y) => y.id === q.id)} />)}<Err>{s.error}</Err>
    {r ? <div className={`note ${r.passed ? 'good' : 'warn'}`} role="status"><div><b>{r.score}. {r.passed ? 'You passed.' : 'Not yet.'}</b> {r.certified ? 'You’ve earned this certification.' : r.passed ? `Finish the other ${left === 1 ? 'lesson' : `${left} lessons`} to earn the certification.` : 'Reread the lessons and try again.'}<div className="row">{r.passed ? <Link className="btn" href="/academy">Back to all courses</Link> : <button type="button" className="btn" onClick={() => { setR(null); setA({}); }}>Try again</button>}</div></div></div> : <button className="btn primary" disabled={s.busy}>Check answers</button>}</form>;
}
