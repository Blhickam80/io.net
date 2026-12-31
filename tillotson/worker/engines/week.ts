import type { TrainingWeek } from '../../shared/domain.ts';

/** Every Tillotson branch is on Central time, so a training day ends at midnight there, not in London. */
const ZONE = 'America/Chicago'; const DAY = 86_400_000;
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
export const localDate = (t: number) => fmt.format(t);
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** A training day is one lesson and one scored role-play on the same date. More of either on that date still counts once. Weeks start Monday. */
export function trainingWeek(lessons: number[], plays: number[], now: number, goal: number): TrainingWeek {
  const L = new Set(lessons.map(localDate)), P = new Set(plays.map(localDate)), today = localDate(now); const monday = shift(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const span = (from: string) => Array.from({ length: 7 }, (_, i) => { const date = shift(from, i); return { date, lesson: L.has(date), play: P.has(date), when: date < today ? 'past' as const : date === today ? 'today' as const : 'ahead' as const }; });
  const both = (d: { lesson: boolean; play: boolean }[]) => d.filter((x) => x.lesson && x.play).length; const days = span(monday);
  return { goal, done: both(days), last: both(span(shift(monday, -7))), today: { lesson: L.has(today), play: P.has(today) }, days };
}

/** Lessons finished and Voice AI Role-Plays scored since last Monday. Once every lesson is done, passing a course quiz again counts as the lesson. */
export async function weeks(db: D1Database, now: number, goal: number, quizPass: number, userId: string | null = null): Promise<(userId: string) => TrainingWeek> {
  const who = userId ? 'AND e.user_id = ?3' : '', from = now - 15 * DAY;
  const r = await db.prepare(`SELECT e.user_id AS u, 'lesson' AS k, e.completed_at AS t FROM lesson_progress e WHERE e.completed_at > ?1 ${who}
    UNION ALL SELECT e.user_id, 'play', e.created_at FROM reports e WHERE e.created_at > ?1 AND e.mode IN ('appointment','objection') ${who}
    UNION ALL SELECT e.user_id, 'lesson', e.created_at FROM quiz_attempts e WHERE e.created_at > ?1 AND e.score >= ?2 ${who} AND NOT EXISTS (SELECT 1 FROM lessons l JOIN paths p ON p.id = l.path_id AND p.active = 1 WHERE NOT EXISTS (SELECT 1 FROM lesson_progress x WHERE x.lesson_id = l.id AND x.user_id = e.user_id AND x.completed_at < e.created_at))`)
    .bind(...(userId ? [from, quizPass, userId] : [from, quizPass])).all<{ u: string; k: string; t: number }>();
  const by = new Map<string, { lesson: number[]; play: number[] }>(); for (const x of r.results) { const e = by.get(x.u) ?? { lesson: [], play: [] }; e[x.k as 'lesson' | 'play'].push(x.t); by.set(x.u, e); }
  return (u) => trainingWeek(by.get(u)?.lesson ?? [], by.get(u)?.play ?? [], now, goal);
}
