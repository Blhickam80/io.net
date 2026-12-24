import { Hono } from 'hono';
import { z } from 'zod';
import type { DrillResult, DrillView } from '../../shared/domain.ts';
import { type App, HttpError, body, checkBudget, getSettings, id, now, rateLimit, recordUsage } from '../core.ts';
import { drillFor } from '../content/drills.ts';
import { DrillSchema, drillSystem, settle } from '../engines/drills.ts';
import { createLlm } from '../engines/llm.ts';
import { termsOf } from './practice.ts';

export const drills = new Hono<App>()
  .get('/', async (c) => {
    const s = await getSettings(c.env.DB); const r = await c.env.DB.prepare(`SELECT s.id, s.title, s.openers,
      (SELECT MAX(r.overall) FROM reports r JOIN sims x ON x.id = r.sim_id WHERE x.scenario_id = s.id AND x.user_id = ?1) AS live,
      (SELECT COUNT(*) FROM drill_checks d WHERE d.scenario_id = s.id AND d.user_id = ?1) AS checks,
      (SELECT MAX(passed) FROM drill_checks d WHERE d.scenario_id = s.id AND d.user_id = ?1) AS typed
      FROM scenarios s WHERE s.kind = 'objection' AND s.active = 1 ORDER BY s.sort`).bind(c.get('user').id).all<{ id: string; title: string; openers: string; live: number | null; checks: number; typed: number | null }>();
    const list: DrillView[] = r.results.map((x) => { const g = drillFor(x.id, JSON.parse(x.openers) as string[], x.title); return { id: x.id, title: x.title, tag: g.tag, play: g.play, says: g.says, framework: g.framework, steps: g.steps, checks: x.checks, live: x.live, mastered: (x.live ?? 0) >= s.assignments.passScore ? 'live' : x.typed ? 'typed' : null }; });
    return c.json({ drills: list, passScore: s.assignments.passScore });
  })
  .get('/terms', async (c) => { const s = await getSettings(c.env.DB); return c.json({ ...termsOf(s), months: s.ezPay.months, aprPercent: s.ezPay.aprPercent }); })
  .post('/:id/check', async (c) => {
    const b = await body(c, z.object({ heard: z.string().trim().min(1).max(300), said: z.string().trim().min(12, 'Write a sentence or two first.').max(2500) })); const db = c.env.DB, u = c.get('user');
    const sc = await db.prepare("SELECT id, title, openers FROM scenarios WHERE id = ? AND kind = 'objection' AND active = 1").bind(c.req.param('id')).first<{ id: string; title: string; openers: string }>(); if (!sc) throw new HttpError(404, 'That drill was not found.');
    const s = await getSettings(db); await rateLimit(db, `drill:${u.id}`, 60, 86_400, 'You’ve reached today’s limit for checked answers.'); await checkBudget(db, s);
    const g = drillFor(sc.id, JSON.parse(sc.openers) as string[], sc.title); const heard = g.says.includes(b.heard) ? b.heard : sc.title;
    const { value, usage } = await createLlm(c.env).structured({ model: s.models.ask, effort: 'low', system: drillSystem(g, termsOf(s)), messages: [{ role: 'user', content: `<objection>${heard}</objection>\n\n<answer>\n${b.said}\n</answer>` }], maxTokens: 6000, schema: DrillSchema });
    await recordUsage(db, { userId: u.id, simId: null, engine: 'drill', ...usage });
    const out: DrillResult = settle(g, b.said, value);
    await db.prepare('INSERT INTO drill_checks (id, user_id, scenario_id, heard, said, result, hits, steps, passed, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(id(), u.id, sc.id, heard, b.said, JSON.stringify(out), out.steps.filter((x) => x.done).length, out.steps.length, out.passed ? 1 : 0, now()).run();
    return c.json(out);
  });
