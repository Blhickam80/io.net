import { useCallback, useEffect, useRef, useState } from 'react';

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
const OFFLINE = 'Can’t reach the server. Check your connection and try again.';
async function fail(r: Response): Promise<never> {
  const j = (await r.json().catch(() => null)) as { error?: string } | null; if (r.status === 401 && !location.pathname.startsWith('/invite')) window.dispatchEvent(new Event('signed-out'));
  throw new ApiError(r.status, j?.error ?? `The server returned an error (${r.status}). Try again.`);
}
export async function api<T>(path: string, o: { method?: string; json?: unknown; raw?: BodyInit; type?: string; signal?: AbortSignal } = {}): Promise<T> {
  const has = o.json !== undefined || o.raw !== undefined;
  const r = await fetch(`/api${path}`, { method: o.method ?? (has ? 'POST' : 'GET'), body: o.raw ?? (o.json !== undefined ? JSON.stringify(o.json) : undefined), headers: has ? { 'content-type': o.type ?? 'application/json' } : undefined, signal: o.signal }).catch((e) => { if (e?.name === 'AbortError') throw e; throw new ApiError(0, OFFLINE); });
  return r.ok ? ((await r.json()) as T) : fail(r);
}
export async function apiAudio(path: string): Promise<ReadableStream<Uint8Array>> { const r = await fetch(`/api${path}`).catch(() => { throw new ApiError(0, OFFLINE); }); return r.ok && r.body ? r.body : fail(r); }

/** POSTs and reads a server-sent event stream until it closes. */
export async function stream(path: string, json: unknown, on: (event: string, data: any) => void): Promise<void> {
  const r = await fetch(`/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(json) }).catch(() => { throw new ApiError(0, OFFLINE); });
  if (!r.ok || !r.body) return fail(r);
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '', err: string | null = null;
  for (;;) {
    const { done, value } = await reader.read().catch(() => { throw new ApiError(0, 'The connection dropped. Your conversation is saved.'); }); if (done) break; buf += value;
    for (let i; (i = buf.indexOf('\n\n')) >= 0; ) { const block = buf.slice(0, i); buf = buf.slice(i + 2); const ev = block.match(/^event: (.+)$/m)?.[1], data = block.match(/^data: (.+)$/m)?.[1]; if (ev && data) { const d = JSON.parse(data); if (ev === 'error') err = d.message; else on(ev, d); } }
  }
  if (err) throw new ApiError(503, err);
}

export function useLoad<T>(path: string | null) {
  const [s, set] = useState<{ data: T | null; error: string | null; path: string | null }>({ data: null, error: null, path: null }); const n = useRef(0);
  const reload = useCallback(async () => { if (!path) return; const k = ++n.current; try { const data = await api<T>(path); if (k === n.current) set({ data, error: null, path }); } catch (e) { if (k === n.current) set({ data: null, error: (e as Error).message, path }); } }, [path]);
  useEffect(() => { void reload(); return () => { n.current++; }; }, [reload]);
  return s.path === path ? { data: s.data, error: s.error, reload } : { data: null, error: null, reload };
}
export function useAction<A extends unknown[]>(fn: (...a: A) => Promise<void>) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const run = async (...a: A) => { setBusy(true); setError(null); try { await fn(...a); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return { run, busy, error, setError };
}
export const day = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export const when = (t: number) => { const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86_400_000); return d === 0 ? 'Today' : d === 1 ? 'Yesterday' : d > 0 && d < 7 ? `${d} days ago` : day(t); };
export const mins = (s: number) => (s < 60 ? `${s} sec` : `${Math.round(s / 60)} min`);
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const usd = (n: number, d = 0) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d });
