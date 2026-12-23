/** A certification needs three things: every lesson read, the quiz passed, and the linked practice passed out loud. */
export async function certify(db: D1Database, userId: string, pathId: string, quizPass: number, now: number): Promise<boolean> {
  const r = await db.prepare(`SELECT p.practice,
    (SELECT COUNT(*) FROM lessons l WHERE l.path_id = p.id) AS lessons,
    (SELECT COUNT(*) FROM lessons l JOIN lesson_progress x ON x.lesson_id = l.id AND x.user_id = ?1 WHERE l.path_id = p.id) AS read,
    (SELECT COUNT(*) FROM quiz_questions q WHERE q.path_id = p.id) AS questions,
    (SELECT MAX(score) FROM quiz_attempts a WHERE a.path_id = p.id AND a.user_id = ?1) AS quiz FROM paths p WHERE p.id = ?2`).bind(userId, pathId).first<{ practice: string; lessons: number; read: number; questions: number; quiz: number | null }>();
  if (!r || r.lessons === 0 || r.read < r.lessons || (r.questions > 0 && (r.quiz ?? 0) < quizPass)) return false;
  const ex = (JSON.parse(r.practice) as { exercise?: string }).exercise;
  if (ex && !(await db.prepare("SELECT 1 AS ok FROM assignments WHERE user_id = ? AND exercise_id = ? AND status = 'done' LIMIT 1").bind(userId, ex).first())) return false;
  await db.prepare('INSERT INTO certifications (user_id, path_id, earned_at) VALUES (?,?,?) ON CONFLICT DO NOTHING').bind(userId, pathId, now).run(); return true;
}
