import { Hono } from 'hono';
import { z } from 'zod';
import { type App, HttpError, body, can, getSettings, id, need, now, targetUser } from '../core.ts';
import { weeks } from '../engines/week.ts';
import { CATEGORIES, type Readiness, readinessOf } from '../../shared/domain.ts';

const SCORED = "mode IN ('appointment','objection')";
export async function readiness(db: D1Database, userId: string): Promise<Readiness> {
  const pass = (await getSettings(db)).assignments.passScore; const r = await db.prepare(`SELECT
    (SELECT COUNT(*) FROM paths WHERE active = 1) AS courses, (SELECT COUNT(*) FROM certifications c JOIN paths p ON p.id = c.path_id WHERE c.user_id = ?1 AND p.active = 1) AS certified,
    (SELECT COUNT(*) FROM scenarios WHERE kind = 'objection' AND active = 1) AS objections,
    (SELECT COUNT(*) FROM scenarios s WHERE s.kind = 'objection' AND s.active = 1 AND (EXISTS (SELECT 1 FROM drill_checks d WHERE d.user_id = ?1 AND d.scenario_id = s.id AND d.passed = 1) OR EXISTS (SELECT 1 FROM reports r JOIN sims x ON x.id = r.sim_id WHERE x.user_id = ?1 AND x.scenario_id = s.id AND r.overall >= ?2))) AS mastered,
    (SELECT ROUND(AVG(overall)) FROM (SELECT overall FROM reports WHERE user_id = ?1 AND ${SCORED} ORDER BY created_at DESC LIMIT 5)) AS practiceAvg,
    (SELECT COUNT(*) FROM reports WHERE user_id = ?1 AND ${SCORED}) AS practices, (SELECT COUNT(*) FROM assignments WHERE user_id = ?1 AND status = 'open') AS openAssignments`).bind(userId, pass).first<Omit<Readiness, 'score' | 'tier'>>();
  return readinessOf(r!);
}
export async function summary(db: D1Database, userId: string) {
  const set = await getSettings(db); const [[recent, cats, asg, certs, act, lessons, next], ready, week] = await Promise.all([db.batch<Record<string, unknown>>([
    db.prepare(`SELECT r.id, r.overall, r.mode, r.difficulty, r.created_at AS createdAt, s.scenario_title AS title, s.outcome FROM reports r JOIN sims s ON s.id = r.sim_id WHERE r.user_id = ? AND r.${SCORED} ORDER BY r.created_at DESC LIMIT 30`).bind(userId),
    db.prepare('SELECT category, score, created_at FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY category ORDER BY created_at DESC) AS n FROM category_scores WHERE user_id = ?) WHERE n <= 10').bind(userId),
    db.prepare('SELECT a.id, a.title, a.instructions, a.why, a.minutes, a.status, a.source, a.pass_score AS passScore, a.baseline, a.best, a.attempts, a.seconds, a.due_at AS dueAt, a.created_at AS createdAt, a.completed_at AS completedAt, a.source_report_id AS reportId, u.name AS assignedBy FROM assignments a LEFT JOIN users u ON u.id = a.assigned_by WHERE a.user_id = ? ORDER BY a.status DESC, a.due_at LIMIT 60').bind(userId),
    db.prepare('SELECT c.path_id AS pathId, p.title, c.earned_at AS earnedAt FROM certifications c JOIN paths p ON p.id = c.path_id WHERE c.user_id = ? ORDER BY c.earned_at DESC').bind(userId),
    db.prepare("SELECT COUNT(*) AS sessions, COALESCE(SUM(seconds),0) AS seconds, SUM(started_at > ?1) AS week FROM sims WHERE user_id = ?2 AND status = 'scored'").bind(now() - 7 * 86_400_000, userId),
    db.prepare('SELECT (SELECT COUNT(*) FROM lesson_progress lp JOIN lessons l ON l.id = lp.lesson_id JOIN paths p ON p.id = l.path_id WHERE lp.user_id = ? AND p.active = 1) AS done, (SELECT COUNT(*) FROM lessons l JOIN paths p ON p.id = l.path_id WHERE p.active = 1) AS total').bind(userId),
    db.prepare('SELECT l.title, p.id AS pathId, p.title AS course FROM lessons l JOIN paths p ON p.id = l.path_id WHERE p.active = 1 AND NOT EXISTS (SELECT 1 FROM lesson_progress x WHERE x.lesson_id = l.id AND x.user_id = ?) ORDER BY p.sort, l.sort LIMIT 1').bind(userId),
  ]), readiness(db, userId), weeks(db, now(), set.training.daysPerWeek, set.certification.quizPass, userId)]);
  const by = CATEGORIES.map((c) => { const v = (cats.results as { category: string; score: number }[]).filter((x) => x.category === c.id).map((x) => x.score); const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null); return { id: c.id, label: c.label, latest: avg(v.slice(0, 3)), earlier: avg(v.slice(3)), n: v.length }; });
  return { reports: recent.results, categories: by, assignments: asg.results, certifications: certs.results, activity: act.results[0], lessons: lessons.results[0], nextLesson: next.results[0] ?? null, week: week(userId), readiness: ready };
}

export const progress = new Hono<App>()
  .get('/', async (c) => c.json(await summary(c.env.DB, c.get('user').id)))
  .get('/readiness', async (c) => c.json(await readiness(c.env.DB, c.get('user').id)))
  .get('/reports/:id', async (c) => {
    const r = await c.env.DB.prepare('SELECT r.*, s.scenario_id, s.assignment_id, s.started_at, u.name AS user_name FROM reports r JOIN sims s ON s.id = r.sim_id JOIN users u ON u.id = r.user_id WHERE r.id = ?').bind(c.req.param('id')).first<Record<string, string | number | null>>();
    if (!r) throw new HttpError(404, 'That report was not found.'); await targetUser(c, r.user_id as string);
    const [turns, notes, prior] = await c.env.DB.batch<Record<string, unknown>>([
      c.env.DB.prepare('SELECT seq, speaker, text, cut_off AS cutOff FROM turns WHERE sim_id = ? ORDER BY seq').bind(r.sim_id), c.env.DB.prepare('SELECT id, author_name AS author, body, created_at AS createdAt FROM coach_notes WHERE report_id = ? ORDER BY created_at').bind(r.id),
      c.env.DB.prepare('SELECT r.id, r.overall, r.created_at AS createdAt FROM reports r JOIN sims s ON s.id = r.sim_id WHERE r.user_id = ?1 AND r.created_at < ?2 AND ((?3 IS NOT NULL AND s.assignment_id = ?3) OR (?3 IS NULL AND s.scenario_id = ?4 AND r.difficulty = ?5)) ORDER BY r.created_at DESC LIMIT 1').bind(r.user_id, r.created_at, r.assignment_id, r.scenario_id, r.difficulty)]);
    return c.json({ id: r.id, userId: r.user_id, userName: r.user_name, mine: r.user_id === c.get('user').id, canNote: c.get('user').role !== 'rep' && c.get('user').role !== 'leader' && r.user_id !== c.get('user').id, mode: r.mode, difficulty: r.difficulty, overall: r.overall, createdAt: r.created_at, scenarioId: r.scenario_id, assignmentId: r.assignment_id, detail: JSON.parse(r.detail as string), turns: turns.results, notes: notes.results, previous: prior.results[0] ?? null });
  })
  .post('/reports/:id/notes', async (c) => {
    const b = await body(c, z.object({ body: z.string().trim().min(1).max(2000) })); const u = c.get('user');
    const r = await c.env.DB.prepare('SELECT user_id FROM reports WHERE id = ?').bind(c.req.param('id')).first<{ user_id: string }>(); if (!r) throw new HttpError(404, 'That report was not found.');
    need(can.assign(u, await targetUser(c, r.user_id)));
    await c.env.DB.prepare('INSERT INTO coach_notes (id, report_id, author_id, author_name, body, created_at) VALUES (?,?,?,?,?,?)').bind(id(), c.req.param('id'), u.id, u.name, b.body, now()).run(); return c.json({ ok: true });
  });
