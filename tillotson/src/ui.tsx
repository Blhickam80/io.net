import { type ReactNode, type SVGProps, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'wouter';
import { STAGES, type ReportDetail } from '../shared/domain.ts';
import { day } from './api.ts';

const PATHS: Record<string, string> = {
  home: 'M3 11 12 4l9 7M6 9.5V20h12V9.5', mic: 'M12 4a2.5 2.5 0 0 0-2.5 2.5v5a2.5 2.5 0 0 0 5 0v-5A2.5 2.5 0 0 0 12 4ZM6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3', list: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 1.5-2M4 12l1 1 1.5-2M4 18l1 1 1.5-2', book: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4ZM5 17a3 3 0 0 1 3-3h10', ask: 'M4 5h16v11H11l-4 4v-4H4V5ZM9 10.5h6',
  team: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3.5 19a5.5 5.5 0 0 1 11 0M16 5.4a3 3 0 0 1 0 5.2M17 14.2a5.5 5.5 0 0 1 3.5 4.8', chart: 'M4 20V4M4 20h16M8 16v-4M12.5 16V8M17 16v-6', gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1', edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4', more: 'M5 12h.01M12 12h.01M19 12h.01', check: 'M5 12.5 10 17l9-10', x: 'M6 6l12 12M18 6 6 18', pause: 'M8 5v14M16 5v14', play: 'M7 5v14l12-7L7 5Z', speaker: 'M4 10v4h3l5 4V6L7 10H4ZM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11', mute: 'M4 10v4h3l5 4V6L7 10H4ZM16 9.5l5 5M21 9.5l-5 5', arrow: 'M5 12h14M13 6l6 6-6 6', back: 'M19 12H5M11 6l-6 6 6 6', warn: 'M12 4 2.5 20h19L12 4ZM12 10v4.5M12 17.2h.01', send: 'M4 12 20 5l-5 15-3.5-6L4 12Z', award: 'M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM9 13.5 8 21l4-2.5L16 21l-1-7.5',
};
export const Icon = ({ name, ...p }: { name: keyof typeof PATHS | string } & SVGProps<SVGSVGElement>) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true" {...p}><path d={PATHS[name]} /></svg>;

export const Err = ({ children, retry }: { children: ReactNode; retry?: () => void }) => (children ? <div className="note bad" role="alert"><Icon name="warn" /><div>{children}{retry && <> <button className="link" onClick={retry}>Try again</button></>}</div></div> : null);
export const Loading = () => <div className="loading" role="status"><span className="sr">Loading</span><i /><i /><i /></div>;
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty"><h3>{title}</h3>{children && <div>{children}</div>}</div>;
export function Page<T>({ load, children }: { load: { data: T | null; error: string | null; reload: () => void }; children: (d: T) => ReactNode }) { return load.error ? <Err retry={load.reload}>{load.error}</Err> : load.data ? <>{children(load.data)}</> : <Loading />; }
export const Head = ({ title, sub, children, back }: { title: ReactNode; sub?: ReactNode; children?: ReactNode; back?: [string, string] }) => <header className="head"><div>{back && <Link href={back[0]} className="back"><Icon name="back" width={16} height={16} />{back[1]}</Link>}<h1>{title}</h1>{sub && <p className="sub">{sub}</p>}</div>{children && <div className="row">{children}</div>}</header>;

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) { const id = useId(); return <div className="field"><label htmlFor={id}>{label}</label>{children(id)}{hint && <small>{hint}</small>}</div>; }
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const r = useRef<HTMLDialogElement>(null); const id = useId(); useEffect(() => { const d = r.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={r} aria-labelledby={id} className={wide ? 'wide' : ''} onCancel={(e) => { e.preventDefault(); onClose(); }}><div className="dhead"><h2 id={id}>{title}</h2><button className="icon" aria-label="Close" onClick={onClose}><Icon name="x" /></button></div>{children}</dialog>;
}
export function Tabs<T extends string>({ items, value, onChange, label }: { items: [T, string][]; value: T; onChange: (v: T) => void; label: string }) { return <div className="tabs" role="group" aria-label={label}>{items.map(([k, l]) => <button key={k} aria-pressed={k === value} onClick={() => onChange(k)}>{l}</button>)}</div>; }

/** Words carry the meaning; color only repeats it. */
export const band = (n: number) => (n >= 80 ? ['good', 'Strong'] : n >= 60 ? ['mid', 'Getting there'] : ['low', 'Needs work']) as [string, string];
export const Meter = ({ label, value, note, max = 100 }: { label: ReactNode; value: number | null; note?: ReactNode; max?: number }) => <div className="meter"><div><span>{label}</span><b>{value ?? '–'}</b></div><div className="bar"><i style={{ width: `${((value ?? 0) / max) * 100}%` }} /></div>{note && <small>{note}</small>}</div>;

const ROOF: [number, number][] = [[40, 128], [122, 92], [204, 56], [300, 22], [396, 56], [478, 92], [560, 128]];
const ST: Record<string, string> = { done: 'Done', partial: 'Partly done', missed: 'Missed', na: 'Not part of this one' };
/** The appointment drawn as a gable: up one side to halftime, down the other to follow-up. */
export function Roofline({ stages }: { stages: ReportDetail['stages'] }) {
  const [on, setOn] = useState<string | null>(null); const cur = stages.find((s) => s.id === on);
  return <figure className="roof"><svg viewBox="0 0 600 172" role="img" aria-label={`Appointment stages. ${stages.map((s, i) => `${STAGES[i].label}: ${ST[s.status]}`).join('. ')}`}>
    <path className="eave" d="M18 137.6 40 128M560 128l22 9.6" />
    {ROOF.slice(1).map((p, i) => { const s = stages[i + 1].status; return <path key={i} className={`edge ${s}`} d={`M${ROOF[i].join(' ')}L${p.join(' ')}`} />; })}
    {ROOF.map(([x, y], i) => { const s = stages[i]; return <g key={s.id} className={`stage ${s.status} ${on === s.id ? 'on' : ''}`} transform={`translate(${x} ${y})`} onClick={() => setOn(on === s.id ? null : s.id)}><circle r="26" className="hit" /><circle r="12" className="dot" />{s.status === 'done' ? <path d="M-5 0-1.5 4 5.5-4" /> : s.status === 'missed' ? <path d="M-4-4 4 4M4-4-4 4" /> : s.status === 'partial' ? <path d="M-5 0H5" /> : null}<text y={i === 3 ? 34 : 32}>{STAGES[i].short}</text>{s.outOfOrder && <text y="47" className="ooo">early</text>}</g>; })}
  </svg>
    <div className="stagebtns">{stages.map((s, i) => <button key={s.id} aria-pressed={on === s.id} className={s.status} onClick={() => setOn(on === s.id ? null : s.id)}><b>{STAGES[i].label}</b><span>{ST[s.status]}{s.outOfOrder ? ', out of order' : ''}</span></button>)}</div>
    {cur && <figcaption><b>{STAGES.find((s) => s.id === cur.id)!.label}.</b> {cur.note || ST[cur.status]}{cur.outOfOrder && ' You started this before finishing an earlier stage.'}</figcaption>}
  </figure>;
}

export interface Point { x: number; y: number | null; label: string; note?: string }
/** One series, one axis. Hover, touch or arrow keys to read a point; every value is also in the table. */
export function LineChart({ points, title, max = 100, format = String, xLabels, onPick, height = 190 }: { points: Point[]; title: string; max?: number; format?: (n: number) => string; xLabels: string[]; onPick?: (i: number) => void; height?: number }) {
  const [at, setAt] = useState<number | null>(null); const box = useRef<HTMLDivElement>(null); const [w, setW] = useState(640);
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.max(240, e.contentRect.width))); o.observe(box.current!); return () => o.disconnect(); }, []);
  const L = 34, R = 16, T = 14, B = 26, H = height; const x0 = points[0]?.x ?? 0, x1 = points.at(-1)?.x ?? 1; const X = (v: number) => (x1 === x0 ? L + (w - L - R) / 2 : L + ((v - x0) / (x1 - x0)) * (w - L - R)), Y = (v: number) => T + (1 - v / max) * (H - T - B);
  const real = points.map((p, i) => ({ ...p, i })).filter((p): p is Point & { y: number; i: number } => p.y !== null); const cur = at === null ? null : real[at]; const last = real.at(-1);
  const near = (cx: number) => { const r = box.current!.getBoundingClientRect(); let b = 0; real.forEach((p, i) => { if (Math.abs(X(p.x) - (cx - r.left)) < Math.abs(X(real[b].x) - (cx - r.left))) b = i; }); setAt(b); };
  return <figure className="chart"><div ref={box} className="plot" tabIndex={0} role="img" aria-label={`${title}. ${real.length} points${last ? `, latest ${format(last.y)}` : ''}. Use the arrow keys to read each one.`} onPointerMove={(e) => real.length && near(e.clientX)} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onClick={() => cur && onPick?.(cur.i)}
    onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); setAt((a) => Math.max(0, Math.min(real.length - 1, a === null ? real.length - 1 : a + d))); } if (e.key === 'Enter' && cur) onPick?.(cur.i); }}>
    <svg width={w} height={H} aria-hidden="true">{[0, 0.5, 1].map((k) => <g key={k}><line x1={L} x2={w - R} y1={Y(k * max)} y2={Y(k * max)} className="grid" /><text x={L - 8} y={Y(k * max) + 4} textAnchor="end">{format(k * max)}</text></g>)}
      <polyline className="series" points={real.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')} />{real.length < 25 && real.map((p) => <circle key={p.i} className="pt" cx={X(p.x)} cy={Y(p.y)} r="4" />)}
      {cur && <><line className="cross" x1={X(cur.x)} x2={X(cur.x)} y1={T} y2={H - B} /><circle className="pt big" cx={X(cur.x)} cy={Y(cur.y)} r="6" /></>}
      {xLabels.map((l, i) => <text key={i} x={xLabels.length === 1 ? L : L + (i / (xLabels.length - 1)) * (w - L - R)} y={H - 6} textAnchor={i === 0 ? 'start' : i === xLabels.length - 1 ? 'end' : 'middle'}>{l}</text>)}</svg>
    {cur && <div className="tip" style={{ left: Math.max(90, Math.min(w - 90, X(cur.x))), top: Y(cur.y) }} data-below={Y(cur.y) < 70 || undefined}><b>{format(cur.y)}</b> {cur.label}{cur.note && <span>{cur.note}</span>}</div>}</div>
    <details className="table"><summary>View as table</summary><table><tbody>{real.map((p) => <tr key={p.i}><td>{p.label}</td><td className="num">{format(p.y)}</td>{p.note !== undefined && <td>{p.note}</td>}</tr>)}</tbody></table></details></figure>;
}
export const scorePoints = (r: { overall: number; createdAt: number; title: string }[]) => [...r].reverse().map((x, i) => ({ x: i, y: x.overall, label: x.title, note: day(x.createdAt) }));

/** Lesson text. A small, safe subset of Markdown rendered as elements, never as HTML. */
export function Markdown({ text }: { text: string }) {
  const inline = (s: string): ReactNode[] => s.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|_[^_\s][^_]*_(?!\w)|`[^`]+`)/g).map((p, i) => (/^\*\*.+\*\*$/.test(p) ? <strong key={i}>{p.slice(2, -2)}</strong> : /^(\*.+\*|_.+_)$/.test(p) ? <em key={i}>{p.slice(1, -1)}</em> : /^`.+`$/.test(p) ? <code key={i}>{p.slice(1, -1)}</code> : p));
  const cells = (l: string) => l.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((x) => x.trim()); const out: ReactNode[] = []; const L = text.replace(/\r/g, '').split('\n'); let i = 0, k = 0;
  while (i < L.length) {
    const l = L[i]; if (!l.trim()) { i++; continue; } const h = l.match(/^(#{1,4}) (.+)/);
    if (h) { const T = (h[1].length <= 2 ? 'h3' : 'h4') as 'h3'; out.push(<T key={k++}>{inline(h[2])}</T>); i++; }
    else if (/^-{3,}$/.test(l.trim())) { out.push(<hr key={k++} />); i++; }
    else if (/^\s*>/.test(l)) { const b: string[] = []; while (i < L.length && /^\s*>/.test(L[i])) b.push(L[i++].replace(/^\s*> ?/, '')); out.push(<blockquote key={k++}><Markdown text={b.join('\n')} /></blockquote>); }
    else if (/^\s*\|/.test(l)) { const rows: string[][] = []; while (i < L.length && /^\s*\|/.test(L[i])) { if (!/^[\s|:-]+$/.test(L[i])) rows.push(cells(L[i])); i++; } out.push(<div className="scroll" tabIndex={0} key={k++}><table><thead><tr>{rows[0]?.map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead><tbody>{rows.slice(1).map((r, j) => <tr key={j}>{r.map((c, m) => <td key={m}>{inline(c)}</td>)}</tr>)}</tbody></table></div>); }
    else if (/^\s*([-*]|\d+[.)]) /.test(l)) { const ol = /^\s*\d/.test(l), items: string[] = []; while (i < L.length && (/^\s*([-*]|\d+[.)]) /.test(L[i]) || (/^\s{2,}\S/.test(L[i]) && items.length))) { if (/^\s*([-*]|\d+[.)]) /.test(L[i])) items.push(L[i].replace(/^\s*([-*]|\d+[.)]) /, '')); else items[items.length - 1] += ' ' + L[i].trim(); i++; } const T = ol ? 'ol' : 'ul'; out.push(<T key={k++}>{items.map((x, j) => <li key={j}>{inline(x)}</li>)}</T>); }
    else { const b = [l]; i++; while (i < L.length && L[i].trim() && !/^(#{1,4} |\s*>|\s*\||\s*[-*] |\s*\d+[.)] )/.test(L[i])) b.push(L[i++]); out.push(<p key={k++}>{b.flatMap((x, j) => (j ? [<br key={`b${j}`} />, ...inline(x)] : inline(x)))}</p>); }
  }
  return <>{out}</>;
}
