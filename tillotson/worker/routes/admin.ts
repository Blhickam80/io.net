import { Hono } from 'hono';
import { z } from 'zod';
import { type App, HttpError, SettingsSchema, audit, body, can, getSettings, id, monthSpend, need, now, isTester } from '../core.ts';
import { ARCHETYPES } from '../engines/persona.ts';
import { reindex } from '../engines/knowledge.ts';
import { MODEL_CHOICES } from '../engines/llm.ts';
import { OPEN_CONTENT_GAPS } from '../content/methodology.ts';
import { createInvite } from './auth.ts';

const DAY = 86_400_000; const role = z.enum(['rep', 'manager', 'trainer', 'leader', 'admin']); const name = z.string().trim().min(1).max(80);
const kind = z.enum(['training', 'homeowner_behavior', 'rubric', 'product', 'policy']); const text = (n: number) => z.string().trim().min(1).max(n);
const lines = z.array(z.string().trim().min(1).max(400)).max(12);
const Scenario = z.object({ kind: z.enum(['appointment', 'objection']), title: text(120), summary: text(300), setup: z.string().trim().max(2000), openers: lines, realConcerns: lines, archetypes: z.array(z.enum(ARCHETYPES.map((a) => a.id) as [string, ...string[]])).max(20), isMoney: z.boolean(), active: z.boolean() });
const video = z.union([z.literal(''), z.url({ protocol: /^https$/ })]);
const Doc = z.object({ title: text(160), kind, body: text(400_000), note: z.string().trim().max(500) });
const Question = z.object({ prompt: text(400), options: z.array(text(300)).min(2).max(6), answer: z.number().int().min(0), why: text(500) }).refine((q) => q.answer < q.options.length, 'Pick which option is right.');

const people = new Hono<App>()
  .use('*', async (c, next) => { need(can.admin(c.get('user'))); await next(); })
  .get('/', async (c) => { const [u, t] = await c.env.DB.batch([c.env.DB.prepare('SELECT u.id, u.name, u.email, u.role, u.status, u.team_id AS teamId, u.last_seen_at AS lastSeen FROM users u ORDER BY u.status, u.name'), c.env.DB.prepare('SELECT t.id, t.name, (SELECT COUNT(*) FROM users u WHERE u.team_id = t.id) AS n FROM teams t ORDER BY t.name')]); return c.json({ users: u.results, teams: t.results }); })
  .post('/', async (c) => {
    const b = await body(c, z.object({ name, email: z.email().max(200), role, teamId: z.string().nullable() })); if (await c.env.DB.prepare('SELECT 1 AS x FROM users WHERE email = ?').bind(b.email).first()) throw new HttpError(409, 'Someone already uses that email.');
    const uid = id(); await c.env.DB.prepare("INSERT INTO users (id, email, name, role, team_id, status, created_at) VALUES (?,?,?,?,?,'invited',?)").bind(uid, b.email, b.name, b.role, b.teamId, now()).run();
    await audit(c, 'user_added', uid, { role: b.role }); return c.json({ id: uid, invite: await createInvite(c.env.DB, uid) });
  })
  .patch('/:id', async (c) => {
    const uid = c.req.param('id'), b = await body(c, z.object({ name, role, teamId: z.string().nullable(), disabled: z.boolean() })); const u = await c.env.DB.prepare('SELECT email, role, status, password_hash FROM users WHERE id = ?').bind(uid).first<{ email: string; role: string; status: string; password_hash: string | null }>(); if (!u) throw new HttpError(404, 'Not found.');
    if (uid === c.get('user').id && (b.disabled || b.role !== 'admin')) throw new HttpError(400, 'You can’t remove your own administrator access. Ask another administrator.');
    const status = b.disabled ? 'disabled' : u.password_hash || isTester(u.email) ? 'active' : 'invited';
    await c.env.DB.batch([c.env.DB.prepare('UPDATE users SET name = ?, role = ?, team_id = ?, status = ? WHERE id = ?').bind(b.name, b.role, b.teamId, status, uid), ...(b.disabled ? [c.env.DB.prepare('DELETE FROM auth_sessions WHERE user_id = ?').bind(uid), c.env.DB.prepare('DELETE FROM invites WHERE user_id = ?').bind(uid)] : [])]);
    await audit(c, 'user_changed', uid, { role: b.role, status, from: { role: u.role, status: u.status } }); return c.json({ ok: true });
  })
  .post('/:id/invite', async (c) => { const u = await c.env.DB.prepare("SELECT id FROM users WHERE id = ? AND status != 'disabled'").bind(c.req.param('id')).first<{ id: string }>(); if (!u) throw new HttpError(404, 'Not found.'); await audit(c, 'invite_link', u.id); return c.json({ invite: await createInvite(c.env.DB, u.id) }); })
  .post('/teams', async (c) => { const b = await body(c, z.object({ name })); const t = id(); const r = await c.env.DB.prepare('INSERT INTO teams (id, name, created_at) VALUES (?,?,?) ON CONFLICT(name) DO NOTHING').bind(t, b.name, now()).run(); if (!r.meta.changes) throw new HttpError(409, 'There is already a team with that name.'); await audit(c, 'team_added', t); return c.json({ id: t }); })
  .patch('/teams/:id', async (c) => { const b = await body(c, z.object({ name })); if (await c.env.DB.prepare('SELECT 1 AS x FROM teams WHERE name = ? AND id != ?').bind(b.name, c.req.param('id')).first()) throw new HttpError(409, 'There is already a team with that name.'); await c.env.DB.prepare('UPDATE teams SET name = ? WHERE id = ?').bind(b.name, c.req.param('id')).run(); return c.json({ ok: true }); })
  .delete('/teams/:id', async (c) => { const n = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE team_id = ?').bind(c.req.param('id')).first<{ n: number }>(); if (n!.n) throw new HttpError(400, 'Move everyone off this team first.'); await c.env.DB.prepare('DELETE FROM teams WHERE id = ?').bind(c.req.param('id')).run(); await audit(c, 'team_removed', c.req.param('id')); return c.json({ ok: true }); });

const content = new Hono<App>()
  .use('*', async (c, next) => { need(can.content(c.get('user'))); await next(); })
  .get('/scenarios', async (c) => { const r = await c.env.DB.prepare('SELECT * FROM scenarios ORDER BY sort, title').all<Record<string, string | number>>(); return c.json({ archetypes: ARCHETYPES.map((a) => ({ id: a.id, label: a.label })), scenarios: r.results.map((s) => ({ id: s.id, kind: s.kind, title: s.title, summary: s.summary, setup: s.setup, openers: JSON.parse(s.openers as string), realConcerns: JSON.parse(s.real_concerns as string), archetypes: JSON.parse(s.archetypes as string), isMoney: !!s.is_money, active: !!s.active })) }); })
  .put('/scenarios/:id', async (c) => {
    const b = await body(c, Scenario); const sid = c.req.param('id') === 'new' ? id() : c.req.param('id'); if (b.kind === 'objection' && !b.openers.length) throw new HttpError(400, 'Add at least one opening line for the homeowner.');
    await c.env.DB.prepare('INSERT INTO scenarios (id, kind, title, summary, setup, openers, real_concerns, archetypes, is_money, active, updated_by, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12) ON CONFLICT(id) DO UPDATE SET kind=?2, title=?3, summary=?4, setup=?5, openers=?6, real_concerns=?7, archetypes=?8, is_money=?9, active=?10, updated_by=?11, updated_at=?12')
      .bind(sid, b.kind, b.title, b.summary, b.setup, JSON.stringify(b.openers), JSON.stringify(b.realConcerns), JSON.stringify(b.archetypes), b.isMoney ? 1 : 0, b.active ? 1 : 0, c.get('user').id, now()).run(); await audit(c, 'scenario_saved', sid); return c.json({ id: sid });
  })
  .get('/documents', async (c) => c.json({ gaps: OPEN_CONTENT_GAPS, documents: (await c.env.DB.prepare('SELECT id, title, kind, status, note, version, LENGTH(body) AS size, updated_at AS updatedAt FROM documents ORDER BY status, title').all()).results }))
  .get('/documents/:id', async (c) => { const d = await c.env.DB.prepare('SELECT id, title, kind, status, body, note, version, updated_at AS updatedAt FROM documents WHERE id = ?').bind(c.req.param('id')).first(); if (!d) throw new HttpError(404, 'Not found.'); const v = await c.env.DB.prepare('SELECT v.version, v.title, v.updated_at AS updatedAt, u.name AS by FROM document_versions v LEFT JOIN users u ON u.id = v.updated_by WHERE v.document_id = ? ORDER BY v.version DESC').bind(c.req.param('id')).all(); return c.json({ ...d, versions: v.results }); })
  .get('/documents/:id/versions/:v', async (c) => { const d = await c.env.DB.prepare('SELECT title, body FROM document_versions WHERE document_id = ? AND version = ?').bind(c.req.param('id'), Number(c.req.param('v'))).first(); if (!d) throw new HttpError(404, 'Not found.'); return c.json(d); })
  .post('/documents', async (c) => { const b = await body(c, Doc), d = id(); await c.env.DB.prepare('INSERT INTO documents (id, title, kind, body, note, updated_by, updated_at) VALUES (?,?,?,?,?,?,?)').bind(d, b.title, b.kind, b.body, b.note, c.get('user').id, now()).run(); await reindex(c.env.DB, d, b.body); await audit(c, 'document_added', d, { title: b.title }); return c.json({ id: d }); })
  .put('/documents/:id', async (c) => {
    const b = await body(c, Doc.extend({ version: z.number().int() })), d = c.req.param('id'), db = c.env.DB;
    // The version check stops two editors from overwriting each other. Editing sends the document back to draft for a fresh approval.
    const [, r] = await db.batch([
      db.prepare('INSERT INTO document_versions (document_id, version, title, body, updated_by, updated_at) SELECT id, version, title, body, updated_by, updated_at FROM documents WHERE id = ? AND version = ? ON CONFLICT DO NOTHING').bind(d, b.version),
      db.prepare("UPDATE documents SET title = ?, kind = ?, body = ?, note = ?, version = version + 1, status = 'draft', updated_by = ?, updated_at = ? WHERE id = ? AND version = ?").bind(b.title, b.kind, b.body, b.note, c.get('user').id, now(), d, b.version)]);
    if (!r.meta.changes) throw new HttpError(409, 'Someone else changed this document. Reload it before saving.'); await reindex(db, d, b.body); await audit(c, 'document_edited', d); return c.json({ ok: true });
  })
  .post('/documents/:id/status', async (c) => { const b = await body(c, z.object({ status: z.enum(['draft', 'approved', 'archived']) })); const r = await c.env.DB.prepare('UPDATE documents SET status = ? WHERE id = ?').bind(b.status, c.req.param('id')).run(); if (!r.meta.changes) throw new HttpError(404, 'Not found.'); await audit(c, `document_${b.status}`, c.req.param('id')); return c.json({ ok: true }); })
  .get('/academy', async (c) => { const [p, l, q] = await c.env.DB.batch<Record<string, unknown>>([c.env.DB.prepare('SELECT id, title, summary, active FROM paths ORDER BY sort'), c.env.DB.prepare('SELECT id, path_id AS pathId, title, body, checks, video_url AS videoUrl, poster_url AS posterUrl FROM lessons ORDER BY sort'), c.env.DB.prepare('SELECT id, path_id AS pathId, prompt, options, answer, why FROM quiz_questions ORDER BY sort')]);
    return c.json(p.results.map((x) => ({ ...x, active: !!x.active, lessons: l.results.filter((y) => y.pathId === x.id).map((y) => ({ ...y, checks: JSON.parse(y.checks as string) })), questions: q.results.filter((y) => y.pathId === x.id).map((y) => ({ ...y, options: JSON.parse(y.options as string) })) }))); })
  .put('/academy/:id', async (c) => { const b = await body(c, z.object({ title: text(120), summary: text(400), active: z.boolean() })); await c.env.DB.prepare('UPDATE paths SET title = ?, summary = ?, active = ?, edited = 1 WHERE id = ?').bind(b.title, b.summary, b.active ? 1 : 0, c.req.param('id')).run(); await audit(c, 'course_saved', c.req.param('id')); return c.json({ ok: true }); })
  .put('/academy/:path/lessons/:id', async (c) => { const b = await body(c, z.object({ title: text(160), body: text(60_000), videoUrl: video, posterUrl: video, checks: z.array(Question).max(4) })), p = c.req.param('path'), l = c.req.param('id') === 'new' ? id() : c.req.param('id'); if (!(await c.env.DB.prepare('SELECT 1 AS x FROM paths WHERE id = ?').bind(p).first())) throw new HttpError(404, 'Not found.');
    await c.env.DB.prepare('INSERT INTO lessons (id, path_id, title, sort, body, video_url, checks, poster_url, edited) VALUES (?1,?2,?3,(SELECT COALESCE(MAX(sort),0)+1 FROM lessons WHERE path_id = ?2),?4,?5,?6,?7,1) ON CONFLICT(id) DO UPDATE SET title=?3, body=?4, video_url=?5, checks=?6, poster_url=?7, edited=1').bind(l, p, b.title, b.body, b.videoUrl, JSON.stringify(b.checks), b.posterUrl).run(); await audit(c, 'lesson_saved', l); return c.json({ id: l }); })
  .put('/academy/:path/questions/:id', async (c) => { const b = await body(c, Question), p = c.req.param('path'), q = c.req.param('id') === 'new' ? id() : c.req.param('id'); if (!(await c.env.DB.prepare('SELECT 1 AS x FROM paths WHERE id = ?').bind(p).first())) throw new HttpError(404, 'Not found.');
    await c.env.DB.prepare('INSERT INTO quiz_questions (id, path_id, sort, prompt, options, answer, why) VALUES (?1,?2,(SELECT COALESCE(MAX(sort),0)+1 FROM quiz_questions WHERE path_id = ?2),?3,?4,?5,?6) ON CONFLICT(id) DO UPDATE SET prompt=?3, options=?4, answer=?5, why=?6, edited=1').bind(q, p, b.prompt, JSON.stringify(b.options), b.answer, b.why).run(); await audit(c, 'question_saved', q); return c.json({ id: q }); })
  .delete('/lessons/:id', async (c) => { await c.env.DB.batch([c.env.DB.prepare('INSERT INTO content_removed (id) VALUES (?) ON CONFLICT DO NOTHING').bind(c.req.param('id')), c.env.DB.prepare('DELETE FROM lessons WHERE id = ?').bind(c.req.param('id'))]); await audit(c, 'lesson_removed', c.req.param('id')); return c.json({ ok: true }); })
  .delete('/questions/:id', async (c) => { await c.env.DB.batch([c.env.DB.prepare('INSERT INTO content_removed (id) VALUES (?) ON CONFLICT DO NOTHING').bind(c.req.param('id')), c.env.DB.prepare('DELETE FROM quiz_questions WHERE id = ?').bind(c.req.param('id'))]); await audit(c, 'question_removed', c.req.param('id')); return c.json({ ok: true }); });

const system = new Hono<App>()
  .use('*', async (c, next) => { need(can.admin(c.get('user'))); await next(); })
  .get('/settings', async (c) => c.json({ settings: await getSettings(c.env.DB), models: MODEL_CHOICES, connected: { claude: !!c.env.ANTHROPIC_API_KEY, deepgram: !!c.env.DEEPGRAM_API_KEY }, spent: await monthSpend(c.env.DB) }))
  .put('/settings', async (c) => { const s = await body(c, SettingsSchema), before = await getSettings(c.env.DB); const changed = (Object.keys(s) as (keyof typeof s)[]).filter((k) => JSON.stringify(s[k]) !== JSON.stringify(before[k])); if (changed.length) await c.env.DB.batch(changed.map((k) => c.env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?1,?2,?3,?4) ON CONFLICT(key) DO UPDATE SET value=?2, updated_by=?3, updated_at=?4').bind(k, JSON.stringify(s[k]), c.get('user').id, now()))); await audit(c, 'settings_changed', null, Object.fromEntries(changed.map((k) => [k, { from: before[k], to: s[k] }]))); return c.json({ ok: true }); })
  .get('/usage', async (c) => {
    const since = now() - 30 * DAY; const [e, d, u] = await c.env.DB.batch([c.env.DB.prepare('SELECT engine, COUNT(*) AS calls, SUM(cost_usd) AS cost, SUM(ok = 0) AS failed, ROUND(AVG(CASE WHEN ok = 1 THEN ms END)) AS ms FROM ai_usage WHERE created_at > ? GROUP BY engine ORDER BY cost DESC').bind(since),
      c.env.DB.prepare(`SELECT CAST((created_at - ?1) / ${DAY} AS INTEGER) AS d, SUM(cost_usd) AS cost FROM ai_usage WHERE created_at > ?1 GROUP BY d`).bind(since), c.env.DB.prepare('SELECT u.name, SUM(a.cost_usd) AS cost, COUNT(DISTINCT a.sim_id) AS sessions FROM ai_usage a JOIN users u ON u.id = a.user_id WHERE a.created_at > ? GROUP BY u.id ORDER BY cost DESC LIMIT 20').bind(since)]);
    return c.json({ since, engines: e.results, days: Array.from({ length: 30 }, (_, i) => ({ day: since + (i + 1) * DAY, cost: (d.results as { d: number; cost: number }[]).find((x) => x.d === i)?.cost ?? 0 })), people: u.results, spent: await monthSpend(c.env.DB) });
  })
  .get('/audit', async (c) => c.json((await c.env.DB.prepare('SELECT a.id, u.name AS actor, a.action, COALESCE(t.name, a.target) AS target, a.detail, a.created_at AS at FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id LEFT JOIN users t ON t.id = a.target ORDER BY a.id DESC LIMIT 200').all()).results));

export const admin = new Hono<App>().route('/people', people).route('/content', content).route('/system', system);
