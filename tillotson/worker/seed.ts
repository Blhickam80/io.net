import seed from './content/seed.json';
import { SCENARIOS } from './content/scenarios.ts';
import { now } from './core.ts';
import { reindex } from './engines/knowledge.ts';

const VERSIONS: Record<string, string> = seed.versions;
/**
 * Brings the built-in courses and documents up to the version shipped with this worker, one part per call. Returns true when nothing is left to do.
 * It only adds and updates. Anything an administrator changed or deleted is left alone, and lesson ids never change, so progress stays put.
 */
export async function syncContent(db: D1Database): Promise<boolean> {
  const have = new Map((await db.prepare('SELECT key, value FROM content_state').all<{ key: string; value: string }>()).results.map((r) => [r.key, r.value]));
  const todo = Object.keys(VERSIONS).filter((k) => have.get(k) !== VERSIONS[k]); if (!todo.length) return true;
  // One worker at a time. The lock expires on its own if that worker stops halfway.
  const t = now(), part = todo[0]; const lock = await db.prepare("INSERT INTO content_state (key, value) VALUES ('lock', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1 WHERE CAST(value AS INTEGER) < ?2").bind(String(t), t - 60_000).run();
  if (!lock.meta.changes) return false;
  if (part === 'courses') await syncCourses(db); else await syncDocument(db, part.slice(4), t);
  await db.batch([db.prepare('INSERT INTO content_state (key, value) VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET value = ?2').bind(part, VERSIONS[part]), db.prepare("DELETE FROM content_state WHERE key = 'lock'")]);
  return todo.length === 1;
}
async function syncCourses(db: D1Database) {
  const J = JSON.stringify, lessons = seed.paths.flatMap((p) => p.lessons.map((l) => ({ ...l, path: p.id }))), questions = seed.paths.flatMap((p) => p.questions.map((q) => ({ ...q, path: p.id }))); const x = (k: string) => `json_extract(j.value, '$.${k}')`; const keep = `${x('id')} NOT IN (SELECT id FROM content_removed)`;
  await db.batch([
    db.prepare(`INSERT INTO paths (id, title, summary, sort) SELECT ${x('id')}, ${x('title')}, ${x('summary')}, ${x('sort')} FROM json_each(?) j WHERE true ON CONFLICT(id) DO UPDATE SET title = excluded.title, summary = excluded.summary, sort = excluded.sort, practice = '{}' WHERE edited = 0`).bind(J(seed.paths.map(({ id, title, summary, sort }) => ({ id, title, summary, sort })))),
    // The order and the end of course practice are the app's own, so they apply even to a course someone retitled.
    db.prepare(`UPDATE paths SET sort = j.sort, practice = '{}' FROM (SELECT ${x('id')} AS id, ${x('sort')} AS sort FROM json_each(?) j) j WHERE paths.id = j.id`).bind(J(seed.paths.map(({ id, sort }) => ({ id, sort })))),
    db.prepare(`INSERT INTO lessons (id, path_id, title, sort, body, video_url, poster_url, checks) SELECT ${x('id')}, ${x('path')}, ${x('title')}, ${x('sort')}, ${x('body')}, ${x('videoUrl')}, ${x('posterUrl')}, ${x('checks')} FROM json_each(?) j WHERE ${keep} ON CONFLICT(id) DO UPDATE SET title = excluded.title, sort = excluded.sort, body = excluded.body, video_url = excluded.video_url, poster_url = excluded.poster_url, checks = excluded.checks WHERE edited = 0`).bind(J(lessons)),
    db.prepare(`INSERT INTO quiz_questions (id, path_id, sort, prompt, options, answer, why) SELECT ${x('id')}, ${x('path')}, ${x('sort')}, ${x('prompt')}, ${x('options')}, ${x('answer')}, ${x('why')} FROM json_each(?) j WHERE ${keep} ON CONFLICT(id) DO UPDATE SET sort = excluded.sort, prompt = excluded.prompt, options = excluded.options, answer = excluded.answer, why = excluded.why WHERE edited = 0`).bind(J(questions)),
  ]);
}
async function syncDocument(db: D1Database, id: string, t: number) {
  const d = seed.documents.find((x) => x.id === id)!; const cur = await db.prepare('SELECT body, updated_by FROM documents WHERE id = ?').bind(id).first<{ body: string; updated_by: string | null }>();
  if (cur?.updated_by) return;
  if (!cur) await db.prepare('INSERT INTO documents (id, title, kind, status, body, note, updated_at) VALUES (?,?,?,?,?,?,?)').bind(d.id, d.title, d.kind, d.status, d.body, d.note, t).run();
  else if (cur.body !== d.body) await db.batch([ // The old text stays in the version history.
    db.prepare('INSERT INTO document_versions (document_id, version, title, body, updated_by, updated_at) SELECT id, version, title, body, updated_by, updated_at FROM documents WHERE id = ? ON CONFLICT DO NOTHING').bind(id),
    db.prepare('UPDATE documents SET title = ?, body = ?, note = ?, version = version + 1, updated_at = ? WHERE id = ?').bind(d.title, d.body, d.note, t, id)]);
  else return;
  await reindex(db, id, d.body);
}
/** First-run content. Skips anything that already exists, so it never overwrites an administrator's edits. */
export async function seedIfEmpty(db: D1Database) {
  if (!(await db.prepare('SELECT 1 AS x FROM scenarios LIMIT 1').first())) await db.batch(SCENARIOS.map((s, i) => db.prepare('INSERT INTO scenarios (id, kind, title, summary, setup, openers, real_concerns, archetypes, is_money, sort, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(s.id, s.kind, s.title, s.summary, s.setup, JSON.stringify(s.openers), JSON.stringify(s.realConcerns), JSON.stringify(s.archetypes), s.isMoney ? 1 : 0, i, now())));
  for (let i = 0; i < 8 && !(await syncContent(db)); i++) await new Promise((r) => setTimeout(r, i * 50));
}
