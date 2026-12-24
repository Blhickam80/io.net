import { Hono } from 'hono';
import { z } from 'zod';
import { type App, HttpError, audit, body, can, getSettings, id, need, now, targetUser } from '../core.ts';
import { CATEGORIES, type TrainingWeek } from '../../shared/domain.ts';
import { weeks } from '../engines/week.ts';
import { EXERCISE, EXERCISES } from '../content/exercises.ts';
import { summary } from './progress.ts';

const DAY = 86_400_000;
export interface Member { id: string; name: string; teamId: string | null; team: string | null; lastPractice: number | null; sessions7: number; sessions30: number; recent: number | null; earlier: number | null; openAsg: number; overdue: number; doneAsg: number; certs: number; lessons: number; weakest: string | null; week: TrainingWeek; flags: string[] }
/** Plain, explainable rules. No prediction. */
export function flagsFor(m: Pick<Member, 'lastPractice' | 'overdue' | 'recent' | 'earlier'>, t: number): string[] {
  const f: string[] = [];
  if (!m.lastPractice) f.push('Has not practiced yet'); else if (t - m.lastPractice > 7 * DAY) f.push(`No practice in ${Math.floor((t - m.lastPractice) / DAY)} days`);
  if (m.overdue) f.push(`${m.overdue} overdue ${m.overdue === 1 ? 'assignment' : 'assignments'}`);
  if (m.recent !== null && m.earlier !== null && m.recent <= m.earlier - 8) f.push(`Scores down ${m.earlier - m.recent} points`);
  return f;
}
async function members(db: D1Database, teamId: string | null): Promise<Member[]> {
  const t = now(), where = `u.role = 'rep' AND u.status = 'active' ${teamId ? 'AND u.team_id = ?2' : ''}`; const args = teamId ? [t, teamId] : [t];
  const set = await getSettings(db), week = await weeks(db, t, set.training.daysPerWeek, set.certification.quizPass); const [rows, cats] = await db.batch<Record<string, unknown>>([
    db.prepare(`WITH r AS (SELECT user_id, overall, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at DESC) AS n FROM reports WHERE mode IN ('appointment','objection')) SELECT u.id, u.name, u.team_id AS teamId, t.name AS team,
      (SELECT MAX(started_at) FROM sims s WHERE s.user_id = u.id AND s.status = 'scored') AS lastPractice, (SELECT COUNT(*) FROM sims s WHERE s.user_id = u.id AND s.status = 'scored' AND s.started_at > ?1 - ${7 * DAY}) AS sessions7,
      (SELECT COUNT(*) FROM sims s WHERE s.user_id = u.id AND s.status = 'scored' AND s.started_at > ?1 - ${30 * DAY}) AS sessions30, (SELECT ROUND(AVG(overall)) FROM r WHERE r.user_id = u.id AND n <= 5) AS recent, (SELECT ROUND(AVG(overall)) FROM r WHERE r.user_id = u.id AND n BETWEEN 6 AND 10) AS earlier,
      (SELECT COUNT(*) FROM assignments a WHERE a.user_id = u.id AND a.status = 'open') AS openAsg, (SELECT COUNT(*) FROM assignments a WHERE a.user_id = u.id AND a.status = 'open' AND a.due_at < ?1) AS overdue, (SELECT COUNT(*) FROM assignments a WHERE a.user_id = u.id AND a.status = 'done') AS doneAsg,
      (SELECT COUNT(*) FROM certifications k WHERE k.user_id = u.id) AS certs, (SELECT COUNT(*) FROM lesson_progress k WHERE k.user_id = u.id) AS lessons FROM users u LEFT JOIN teams t ON t.id = u.team_id WHERE ${where} ORDER BY u.name`).bind(...args),
    db.prepare(`SELECT user_id, category, AVG(score) AS avg FROM (SELECT k.*, ROW_NUMBER() OVER (PARTITION BY user_id, category ORDER BY created_at DESC) AS n FROM category_scores k) WHERE n <= 5 GROUP BY user_id, category`),
  ]);
  return (rows.results as unknown as Member[]).map((m) => {
    const low = (cats.results as { user_id: string; category: string; avg: number }[]).filter((x) => x.user_id === m.id).sort((a, b) => a.avg - b.avg)[0]; return { ...m, weakest: low?.category ?? null, week: week(m.id), flags: flagsFor(m, t) };
  });
}

export const team = new Hono<App>()
  .use('*', async (c, next) => { need(can.viewTeam(c.get('user'))); await next(); })
  .get('/', async (c) => {
    const u = c.get('user'), db = c.env.DB; const teamId = can.viewAll(u) ? c.req.query('team') || null : u.team_id;
    if (!can.viewAll(u) && !teamId) return c.json({ teams: [], teamId: null, members: [], categories: [] });
    const cats = await db.prepare(`SELECT category, ROUND(AVG(score)) AS score, COUNT(*) AS n FROM (SELECT k.category, k.score, ROW_NUMBER() OVER (PARTITION BY k.user_id, k.category ORDER BY k.created_at DESC) AS n FROM category_scores k JOIN users u ON u.id = k.user_id WHERE u.role = 'rep' AND u.status = 'active' ${teamId ? 'AND u.team_id = ?' : ''}) WHERE n <= 5 GROUP BY category`).bind(...(teamId ? [teamId] : [])).all<{ category: string; score: number; n: number }>();
    const teams = can.viewAll(u) ? (await db.prepare('SELECT id, name FROM teams ORDER BY name').all()).results : (await db.prepare('SELECT id, name FROM teams WHERE id = ?').bind(teamId).all()).results;
    return c.json({ teams, teamId, members: await members(db, teamId), categories: CATEGORIES.map((k) => ({ id: k.id, label: k.label, score: cats.results.find((x) => x.category === k.id)?.score ?? null })) });
  })
  .get('/exercises', (c) => c.json(EXERCISES.map((e) => ({ id: e.id, title: e.title, minutes: e.minutes, category: e.category }))))
  .get('/org', async (c) => {
    need(can.viewAll(c.get('user'))); const db = c.env.DB, t = now(); const all = await members(db, null);
    const week = 7 * DAY, start = t - 8 * week;
    const [weeks, outcomes, asg, certs] = await db.batch<Record<string, number | string>>([
      db.prepare(`SELECT CAST((r.created_at - ?1) / ${week} AS INTEGER) AS w, COUNT(*) AS sessions, ROUND(AVG(r.overall)) AS avg, COUNT(DISTINCT r.user_id) AS reps FROM reports r JOIN users u ON u.id = r.user_id AND u.role = 'rep' WHERE r.created_at >= ?1 AND r.mode IN ('appointment','objection') GROUP BY w`).bind(start),
      db.prepare(`SELECT COALESCE(s.outcome, 'undecided') AS outcome, COUNT(*) AS n FROM sims s JOIN users u ON u.id = s.user_id AND u.role = 'rep' WHERE s.status = 'scored' AND s.mode = 'appointment' AND s.started_at > ? GROUP BY 1`).bind(t - 30 * DAY),
      db.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(a.status = 'done'),0) AS done, COALESCE(SUM(a.status = 'open' AND a.due_at < ?1),0) AS overdue, ROUND(AVG(CASE WHEN a.status = 'done' AND baseline IS NOT NULL THEN best - baseline END)) AS gain FROM assignments a JOIN users u ON u.id = a.user_id AND u.role = 'rep' WHERE a.created_at > ?2`).bind(t, t - 30 * DAY),
      db.prepare("SELECT p.title, COUNT(u.id) AS n FROM paths p LEFT JOIN certifications k ON k.path_id = p.id LEFT JOIN users u ON u.id = k.user_id AND u.role = 'rep' AND u.status = 'active' WHERE p.active = 1 GROUP BY p.id ORDER BY p.sort"),
    ]);
    const groups = new Map<string, Member[]>(); for (const m of all) { const k = m.team ?? 'No team'; groups.set(k, [...(groups.get(k) ?? []), m]); }
    const mean = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
    return c.json({ reps: all.length, active7: all.filter((m) => m.sessions7 > 0).length, flagged: all.filter((m) => m.flags.length).length, avg: mean(all.flatMap((m) => (m.recent === null ? [] : [m.recent]))),
      weeks: Array.from({ length: 8 }, (_, i) => { const w = weeks.results.find((x) => x.w === i); return { start: start + i * week, sessions: w?.sessions ?? 0, avg: w?.avg ?? null, reps: w?.reps ?? 0 }; }),
      teams: [...groups].map(([name, m]) => ({ name, reps: m.length, active7: m.filter((x) => x.sessions7 > 0).length, avg: mean(m.flatMap((x) => (x.recent === null ? [] : [x.recent]))), overdue: m.reduce((a, x) => a + x.overdue, 0) })), outcomes: outcomes.results, assignments: asg.results[0], certifications: certs.results });
  })
  .delete('/assignments/:id', async (c) => {
    const a = await c.env.DB.prepare('SELECT user_id, status FROM assignments WHERE id = ?').bind(c.req.param('id')).first<{ user_id: string; status: string }>(); if (!a) throw new HttpError(404, 'Not found.');
    need(can.assign(c.get('user'), await targetUser(c, a.user_id))); if (a.status !== 'open') throw new HttpError(400, 'Finished assignments stay on the record.');
    await c.env.DB.prepare('DELETE FROM assignments WHERE id = ?').bind(c.req.param('id')).run(); await audit(c, 'assignment_removed', a.user_id); return c.json({ ok: true });
  })
  .get('/:id', async (c) => {
    const u = await targetUser(c, c.req.param('id')); const t = u.team_id ? await c.env.DB.prepare('SELECT name FROM teams WHERE id = ?').bind(u.team_id).first<{ name: string }>() : null;
    return c.json({ user: { id: u.id, name: u.name, role: u.role, team: t?.name ?? null }, canAssign: can.assign(c.get('user'), u), ...(await summary(c.env.DB, u.id)) });
  })
  .post('/:id/assign', async (c) => {
    const u = c.get('user'), t = await targetUser(c, c.req.param('id')); need(can.assign(u, t));
    const b = await body(c, z.object({ exerciseId: z.string(), note: z.string().trim().max(500), dueDays: z.number().int().min(1).max(30) })); const e = EXERCISE[b.exerciseId]; if (!e) throw new HttpError(400, 'Pick an exercise.');
    const open = await c.env.DB.prepare("SELECT id FROM assignments WHERE user_id = ? AND exercise_id = ? AND status = 'open'").bind(t.id, e.id).first<{ id: string }>(); const due = now() + b.dueDays * DAY, s = await getSettings(c.env.DB);
    if (open) await c.env.DB.prepare("UPDATE assignments SET source = 'manager', assigned_by = ?, why = ?, due_at = ? WHERE id = ?").bind(u.id, b.note, due, open.id).run();
    else await c.env.DB.prepare("INSERT INTO assignments (id, user_id, source, assigned_by, exercise_id, title, instructions, why, minutes, pass_score, due_at, created_at) VALUES (?,?,'manager',?,?,?,?,?,?,?,?,?)").bind(id(), t.id, u.id, e.id, e.title, e.instructions, b.note, e.minutes, s.assignments.passScore, due, now()).run();
    await audit(c, 'assigned', t.id, { exercise: e.id }); return c.json({ ok: true });
  });
