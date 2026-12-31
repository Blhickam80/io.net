import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { type App, type Ctx, type User, HttpError, TESTER_DOMAIN, audit, body, checkPassword, hashPassword, id, isTester, now, rateLimit, sameBytes, sha256, token } from '../core.ts';
import { seedIfEmpty } from '../seed.ts';

const DAY = 86_400_000, TTL = 14 * DAY; const COOKIE = 'tsid';
const password = z.string().min(12, 'Use at least 12 characters.').max(200);
const MAX_TESTERS = 15;
const matches = async (given: string, secret?: string) => { const e = new TextEncoder(); return !!secret && secret.length >= 12 && sameBytes(e.encode(await sha256(given)), e.encode(await sha256(secret))); };
const testLink = async (c: Ctx) => { await rateLimit(c.env.DB, `test:${ip(c)}`, 120, 900); if (!(await matches(c.req.param('code') ?? '', c.env.TEST_CODE))) throw new HttpError(404, 'This test link is not working. Ask the person who sent it for a new one.'); };
const ip = (c: Ctx) => c.req.header('cf-connecting-ip') ?? 'local';

export async function authenticate(c: Ctx, next: () => Promise<void>) {
  const t = getCookie(c, COOKIE); if (!t) throw new HttpError(401, 'Sign in to continue.');
  const h = await sha256(t);
  const u = await c.env.DB.prepare(`SELECT u.id, u.email, u.name, u.role, u.team_id, u.status, u.last_seen_at FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 'active'`).bind(h, now()).first<User & { last_seen_at: number | null }>();
  if (!u) throw new HttpError(401, 'Your session ended. Sign in again.');
  if (isTester(u.email) && !c.env.TEST_CODE) throw new HttpError(401, 'Testing has finished. Thank you for helping.');
  c.set('user', u); c.set('sessionHash', h);
  if (!u.last_seen_at || now() - u.last_seen_at > 600_000) c.executionCtx.waitUntil(c.env.DB.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(now(), u.id).run());
  await next();
}
async function startSession(c: Ctx, userId: string) {
  const t = token();
  await c.env.DB.batch([c.env.DB.prepare('DELETE FROM auth_sessions WHERE expires_at < ?').bind(now()), c.env.DB.prepare('INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)').bind(await sha256(t), userId, now(), now() + TTL)]);
  setCookie(c, COOKIE, t, { httpOnly: true, secure: new URL(c.req.url).protocol === 'https:', sameSite: 'Lax', path: '/', maxAge: TTL / 1000 });
}
export async function createInvite(db: D1Database, userId: string) {
  const t = token();
  await db.batch([db.prepare('DELETE FROM invites WHERE user_id = ?').bind(userId), db.prepare('INSERT INTO invites (token_hash, user_id, expires_at) VALUES (?,?,?)').bind(await sha256(t), userId, now() + 7 * DAY)]);
  return t;
}

export const auth = new Hono<App>()
  .get('/status', async (c) => { const r = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active'").first<{ n: number }>(); return c.json({ needsSetup: r!.n === 0 }); })
  .post('/setup', async (c) => {
    await rateLimit(c.env.DB, `setup:${ip(c)}`, 8, 900);
    const b = await body(c, z.object({ code: z.string(), name: z.string().trim().min(1).max(80), email: z.email().max(200), password }));
    const have = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active'").first<{ n: number }>();
    if (have!.n > 0) throw new HttpError(403, 'Setup is already finished.');
    if (!(await matches(b.code, c.env.SETUP_TOKEN))) throw new HttpError(403, 'That setup code is not right.');
    const uid = id();
    await c.env.DB.prepare("INSERT INTO users (id, email, name, role, status, password_hash, created_at) VALUES (?,?,?,'admin','active',?,?)").bind(uid, b.email, b.name, await hashPassword(b.password), now()).run();
    await seedIfEmpty(c.env.DB); await startSession(c, uid); await audit(c, 'setup', uid); return c.json({ ok: true });
  })
  .get('/test/:code', async (c) => { await testLink(c); return c.json({ ok: true }); })
  .post('/test/:code', async (c) => {
    await testLink(c); const b = await body(c, z.object({ name: z.string().trim().min(1, 'Type your name.').max(80) })); const db = c.env.DB, uid = id();
    await seedIfEmpty(db); await db.prepare("INSERT INTO teams (id, name, created_at) VALUES (?, 'Testers', ?) ON CONFLICT(name) DO NOTHING").bind(id(), now()).run();
    const r = await db.prepare(`INSERT INTO users (id, email, name, role, team_id, status, created_at) SELECT ?1, ?2, ?3, 'rep', (SELECT id FROM teams WHERE name = 'Testers'), 'active', ?4 WHERE (SELECT COUNT(*) FROM users WHERE email LIKE '%${TESTER_DOMAIN}') < ${MAX_TESTERS}`).bind(uid, uid + TESTER_DOMAIN, b.name, now()).run();
    if (!r.meta.changes) throw new HttpError(403, 'All the test spots are taken. Ask the person who sent you this link.');
    await startSession(c, uid); return c.json({ ok: true });
  })
  .post('/login', async (c) => {
    const b = await body(c, z.object({ email: z.string().max(200), password: z.string().max(200) }));
    await rateLimit(c.env.DB, `login-ip:${ip(c)}`, 30, 900, 'Too many sign-in attempts. Try again in 15 minutes.');
    await rateLimit(c.env.DB, `login:${b.email.toLowerCase()}`, 8, 900, 'Too many sign-in attempts. Try again in 15 minutes.');
    const u = await c.env.DB.prepare('SELECT id, password_hash, status FROM users WHERE email = ?').bind(b.email.trim()).first<{ id: string; password_hash: string | null; status: string }>();
    const ok = await checkPassword(b.password, u?.password_hash ?? null);
    if (!ok || u!.status !== 'active') throw new HttpError(401, 'That email and password don’t match.');
    await startSession(c, u!.id); return c.json({ ok: true });
  })
  .get('/invite/:token', async (c) => {
    const r = await c.env.DB.prepare('SELECT u.name, u.email FROM invites i JOIN users u ON u.id = i.user_id WHERE i.token_hash = ? AND i.used_at IS NULL AND i.expires_at > ?').bind(await sha256(c.req.param('token')), now()).first();
    if (!r) throw new HttpError(404, 'This link has expired or was already used. Ask your administrator for a new one.'); return c.json(r);
  })
  .post('/invite/:token', async (c) => {
    await rateLimit(c.env.DB, `invite:${ip(c)}`, 20, 900);
    const b = await body(c, z.object({ password })); const h = await sha256(c.req.param('token'));
    const r = await c.env.DB.prepare('UPDATE invites SET used_at = ?1 WHERE token_hash = ?2 AND used_at IS NULL AND expires_at > ?1 RETURNING user_id').bind(now(), h).first<{ user_id: string }>();
    if (!r) throw new HttpError(404, 'This link has expired or was already used. Ask your administrator for a new one.');
    await c.env.DB.batch([c.env.DB.prepare("UPDATE users SET password_hash = ?, status = 'active' WHERE id = ? AND status != 'disabled'").bind(await hashPassword(b.password), r.user_id), c.env.DB.prepare('DELETE FROM auth_sessions WHERE user_id = ?').bind(r.user_id)]);
    await startSession(c, r.user_id); return c.json({ ok: true });
  })
  .get('/me', authenticate, async (c) => {
    const u = c.get('user'); const t = u.team_id ? await c.env.DB.prepare('SELECT name FROM teams WHERE id = ?').bind(u.team_id).first<{ name: string }>() : null;
    return c.json({ id: u.id, name: u.name, email: u.email, role: u.role, teamId: u.team_id, team: t?.name ?? null, tester: isTester(u.email), ai: !!c.env.ANTHROPIC_API_KEY, voice: !!c.env.DEEPGRAM_API_KEY });
  })
  .post('/password', authenticate, async (c) => {
    const b = await body(c, z.object({ current: z.string().max(200), next: password })); const u = c.get('user');
    await rateLimit(c.env.DB, `pw:${u.id}`, 8, 900);
    const r = await c.env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(u.id).first<{ password_hash: string }>();
    if (!(await checkPassword(b.current, r!.password_hash))) throw new HttpError(400, 'Your current password is not right.');
    await c.env.DB.batch([c.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(b.next), u.id), c.env.DB.prepare('DELETE FROM auth_sessions WHERE user_id = ? AND token_hash != ?').bind(u.id, c.get('sessionHash'))]);
    return c.json({ ok: true });
  })
  .post('/logout', authenticate, async (c) => { await c.env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(c.get('sessionHash')).run(); deleteCookie(c, COOKIE, { path: '/' }); return c.json({ ok: true }); });
