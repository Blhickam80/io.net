import type { Context } from 'hono';
import { z } from 'zod';
import { CATEGORIES, type Role } from '../shared/domain.ts';
import { MODEL_CHOICES, type Effort, type Usage } from './engines/llm.ts';

export interface Env { DB: D1Database; ASSETS: Fetcher; ANTHROPIC_API_KEY?: string; ANTHROPIC_BASE_URL?: string; DEEPGRAM_API_KEY?: string; DEEPGRAM_BASE_URL?: string; SETUP_TOKEN?: string; TEST_CODE?: string }
export interface User { id: string; email: string; name: string; role: Role; team_id: string | null; status: string }
export type App = { Bindings: Env; Variables: { user: User; sessionHash: string } };
export type Ctx = Context<App>;

export class HttpError extends Error { constructor(public status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503, message: string) { super(message); } }
export const id = () => crypto.randomUUID();
export const now = () => Date.now();
export async function body<T extends z.ZodType>(c: Ctx, schema: T): Promise<z.infer<T>> {
  const raw = await c.req.json().catch(() => { throw new HttpError(400, 'That request could not be read.'); });
  const r = schema.safeParse(raw); if (!r.success) { const i = r.error.issues[0]; throw new HttpError(400, `${i.path.join('.') || 'Request'}: ${i.message}`); }
  return r.data;
}

// ---- crypto ----
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => new Uint8Array(s.match(/../g)!.map((x) => parseInt(x, 16)));
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const ITER = 100_000; // The most Workers' WebCrypto allows for PBKDF2.
async function derive(pw: string, salt: Uint8Array, iter: number) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter }, k, 256));
}
export async function hashPassword(pw: string) { const salt = crypto.getRandomValues(new Uint8Array(16)); return `pbkdf2$${ITER}$${hex(salt)}$${hex(await derive(pw, salt, ITER))}`; }
export function sameBytes(a: Uint8Array, b: Uint8Array) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }
export async function checkPassword(pw: string, stored: string | null) {
  const [, iter, salt, want] = (stored ?? `pbkdf2$${ITER}$${'00'.repeat(16)}$${'00'.repeat(32)}`).split('$'); // Same work for unknown accounts.
  return sameBytes(await derive(pw, unhex(salt), Number(iter)), unhex(want)) && !!stored;
}

/** People who came in through the test link. They have no password, and lose access when TEST_CODE is removed. */
export const TESTER_DOMAIN = '@tester.invalid';
export const isTester = (email: string) => email.endsWith(TESTER_DOMAIN);

// ---- permissions ----
export const can = {
  viewAll: (u: User) => u.role === 'admin' || u.role === 'leader' || u.role === 'trainer',
  viewTeam: (u: User) => can.viewAll(u) || u.role === 'manager',
  view: (u: User, t: { id: string; team_id: string | null }) => u.id === t.id || can.viewAll(u) || (u.role === 'manager' && !!u.team_id && u.team_id === t.team_id),
  assign: (u: User, t: { id: string; team_id: string | null }) => u.role !== 'leader' && u.role !== 'rep' && can.view(u, t),
  content: (u: User) => u.role === 'admin' || u.role === 'trainer',
  admin: (u: User) => u.role === 'admin',
};
export function need(ok: boolean) { if (!ok) throw new HttpError(403, 'You don’t have access to that.'); }
export async function targetUser(c: Ctx, userId: string) {
  const t = await c.env.DB.prepare('SELECT id, email, name, role, team_id, status FROM users WHERE id = ?').bind(userId).first<User>();
  // Same answer for missing and forbidden, so ids can't be probed.
  if (!t || !can.view(c.get('user'), t)) throw new HttpError(404, 'Not found.');
  return t;
}

// ---- rate limits, audit, usage ----
export async function rateLimit(db: D1Database, key: string, max: number, windowS: number, msg = 'Too many requests. Wait a minute and try again.') {
  const bucket = Math.floor(now() / 1000 / windowS);
  const r = await db.prepare('INSERT INTO rate_limits (key, bucket, count) VALUES (?,?,1) ON CONFLICT(key, bucket) DO UPDATE SET count = count + 1 RETURNING count').bind(`${key}:${windowS}`, bucket).first<{ count: number }>();
  if (r!.count === 1 && Math.random() < 0.05) await db.prepare('DELETE FROM rate_limits WHERE key = ? AND bucket < ?').bind(`${key}:${windowS}`, bucket - 2).run();
  if (r!.count > max) throw new HttpError(429, msg);
}
export const audit = (c: Ctx, action: string, target: string | null, detail: unknown = null) =>
  c.env.DB.prepare('INSERT INTO audit_log (actor_id, action, target, detail, created_at) VALUES (?,?,?,?,?)').bind(c.get('user')?.id ?? null, action, target, detail ? JSON.stringify(detail).slice(0, 2000) : null, now()).run();
export const recordUsage = (db: D1Database, u: { userId: string; simId: string | null; engine: string; ok?: boolean } & Partial<Usage> & { units?: number }) =>
  db.prepare('INSERT INTO ai_usage (user_id, sim_id, engine, model, input_tokens, output_tokens, cache_read, cache_write, units, cost_usd, ms, ok, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(u.userId, u.simId, u.engine, u.model ?? '', u.input ?? 0, u.output ?? 0, u.cacheRead ?? 0, u.cacheWrite ?? 0, u.units ?? 0, u.costUsd ?? 0, u.ms ?? 0, u.ok === false ? 0 : 1, now()).run();

// ---- settings ----
const model = z.enum(MODEL_CHOICES as [string, ...string[]]); const effort = z.enum(['low', 'medium', 'high']);
const weights = z.object(Object.fromEntries(CATEGORIES.map((c) => [c.id, z.number().min(0).max(100)])) as Record<(typeof CATEGORIES)[number]['id'], z.ZodNumber>);
export const SettingsSchema = z.object({
  weights: weights.refine((w) => Math.abs(Object.values(w).reduce((a, b) => a + b, 0) - 100) < 0.01, 'Scoring weights must add up to 100.'),
  models: z.object({ homeowner: model, homeownerEffort: effort, director: model, directorEffort: effort, evaluator: model, evaluatorEffort: effort, ask: model }),
  voice: z.enum(['deepgram', 'browser']),
  budget: z.object({ monthlyUsd: z.number().min(0).max(100_000), simsPerDay: z.number().int().min(1).max(200) }),
  assignments: z.object({ passScore: z.number().int().min(40).max(100), dueDays: z.number().int().min(1).max(30), maxOpen: z.number().int().min(1).max(10) }),
  certification: z.object({ quizPass: z.number().int().min(50).max(100) }),
  training: z.object({ daysPerWeek: z.number().int().min(1).max(7) }).default({ daysPerWeek: 4 }),
  ezPay: z.object({ months: z.number().int().min(1).max(360).nullable(), aprPercent: z.number().min(0).max(40).nullable(), after: z.string().trim().max(200).nullable() }),
  company: z.object({ workmanshipYears: z.number().int().min(1).max(100).nullable() }),
});
export type Settings = z.infer<typeof SettingsSchema>;
export const DEFAULTS: Settings = {
  weights: Object.fromEntries(CATEGORIES.map((c) => [c.id, c.weight])) as Settings['weights'],
  // The homeowner answers aloud, so speed counts: Sonnet replies about twice as fast as Opus and stays in character.
  models: { homeowner: 'claude-sonnet-5-6', homeownerEffort: 'low', director: 'claude-opus-5-6', directorEffort: 'low', evaluator: 'claude-opus-5-6', evaluatorEffort: 'high', ask: 'claude-opus-5-6' },
  voice: 'deepgram', budget: { monthlyUsd: 300, simsPerDay: 20 }, assignments: { passScore: 70, dueDays: 3, maxOpen: 3 }, certification: { quizPass: 80 }, training: { daysPerWeek: 4 }, ezPay: { months: 12, aprPercent: 0, after: 'If it isn’t paid in full within the 12 months, interest is charged on the whole amount, back to the first day.' }, company: { workmanshipYears: 10 },
};
export async function getSettings(db: D1Database): Promise<Settings> {
  const r = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  const merged = { ...DEFAULTS, ...Object.fromEntries(r.results.map((x) => [x.key, JSON.parse(x.value)])) };
  const p = SettingsSchema.safeParse(merged); return p.success ? p.data : DEFAULTS;
}
export const effortOf = (e: string) => e as Effort;
export async function monthSpend(db: D1Database) {
  const d = new Date(); const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  return (await db.prepare('SELECT COALESCE(SUM(cost_usd),0) AS n FROM ai_usage WHERE created_at >= ?').bind(start).first<{ n: number }>())!.n;
}
export const checkBudget = async (db: D1Database, s: Settings) => withinBudget(s, await monthSpend(db));
export function withinBudget(s: Settings, spent: number) {
  if (spent >= s.budget.monthlyUsd) throw new HttpError(503, 'This month’s AI budget has been used. An administrator can raise it in Settings.');
}
