import seed from './content/seed.json';
import { SCENARIOS } from './content/scenarios.ts';
import { now } from './core.ts';
import { reindex } from './engines/knowledge.ts';

/** First-run content. Skips anything that already exists, so it never overwrites an administrator's edits. */
export async function seedIfEmpty(db: D1Database) {
  const t = now(); const has = await db.prepare('SELECT (SELECT COUNT(*) FROM scenarios) AS s, (SELECT COUNT(*) FROM paths) AS p, (SELECT COUNT(*) FROM documents) AS d').first<{ s: number; p: number; d: number }>();
  if (!has!.s) await db.batch(SCENARIOS.map((s, i) => db.prepare('INSERT INTO scenarios (id, kind, title, summary, setup, openers, real_concerns, archetypes, is_money, sort, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(s.id, s.kind, s.title, s.summary, s.setup, JSON.stringify(s.openers), JSON.stringify(s.realConcerns), JSON.stringify(s.archetypes), s.isMoney ? 1 : 0, i, t)));
  if (!has!.p) for (const p of seed.paths) await db.batch([
    db.prepare('INSERT INTO paths (id, title, summary, sort, practice) VALUES (?,?,?,?,?)').bind(p.id, p.title, p.summary, p.sort, JSON.stringify(p.practice)),
    ...p.lessons.map((l) => db.prepare('INSERT INTO lessons (id, path_id, title, sort, body) VALUES (?,?,?,?,?)').bind(l.id, p.id, l.title, l.sort, l.body)),
    ...p.questions.map((q) => db.prepare('INSERT INTO quiz_questions (id, path_id, sort, prompt, options, answer, why) VALUES (?,?,?,?,?,?,?)').bind(q.id, p.id, q.sort, q.prompt, JSON.stringify(q.options), q.answer, q.why)),
  ]);
  if (!has!.d) for (const d of seed.documents) { await db.prepare('INSERT INTO documents (id, title, kind, status, body, note, updated_at) VALUES (?,?,?,?,?,?,?)').bind(d.id, d.title, d.kind, d.status, d.body, d.note, t).run(); await reindex(db, d.id, d.body); }
}
