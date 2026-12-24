/** A certification needs two things: every lesson finished and the quiz passed. */
export async function certify(db: D1Database, userId: string, pathId: string, quizPass: number, now: number): Promise<boolean> {
  const r = await db.prepare(`SELECT
    (SELECT COUNT(*) FROM lessons l WHERE l.path_id = ?2) AS lessons,
    (SELECT COUNT(*) FROM lessons l JOIN lesson_progress x ON x.lesson_id = l.id AND x.user_id = ?1 WHERE l.path_id = ?2) AS read,
    (SELECT COUNT(*) FROM quiz_questions q WHERE q.path_id = ?2) AS questions,
    (SELECT MAX(score) FROM quiz_attempts a WHERE a.path_id = ?2 AND a.user_id = ?1) AS quiz`).bind(userId, pathId).first<{ lessons: number; read: number; questions: number; quiz: number | null }>();
  if (!r || r.lessons === 0 || r.read < r.lessons || (r.questions > 0 && (r.quiz ?? 0) < quizPass)) return false;
  await db.prepare('INSERT INTO certifications (user_id, path_id, earned_at) VALUES (?,?,?) ON CONFLICT DO NOTHING').bind(userId, pathId, now).run(); return true;
}
