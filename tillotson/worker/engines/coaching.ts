/** Coaching assignment engine. Picks one exercise of five minutes or less for the weakest skill. */
import type { CriterionResult } from '../../shared/domain.ts';
import { CRITERION } from '../content/methodology.ts';
import { EXERCISE, type Exercise } from '../content/exercises.ts';
import { weakest } from './evaluation.ts';

export interface History { exerciseId: string; status: 'open' | 'done'; best: number | null; passScore: number; completedAt: number | null }
export interface Pick { exercise: Exercise; criterion: CriterionResult; baseline: number; why: string }

export function pickExercise(results: CriterionResult[], weights: Record<string, number>, history: History[], now = Date.now()): Pick | null {
  const recentlyPassed = new Set(history.filter((h) => h.status === 'done' && (h.best ?? 0) >= h.passScore && h.completedAt && now - h.completedAt < 3 * 86_400_000).map((h) => h.exerciseId));
  const ranked = weakest(results, weights);
  const options = ranked.flatMap((criterion) => CRITERION[criterion.id].exercises.map((id) => ({ criterion, exercise: EXERCISE[id] }))).filter((x) => x.exercise && x.exercise.minutes <= 5);
  // A skill still at 0 or 1 right after passing its exercise needs that exercise again.
  const chosen = options.find((x) => !recentlyPassed.has(x.exercise.id) || x.criterion.rating! <= 1) ?? null;
  if (!chosen) return null;
  const baseline = Math.round((chosen.criterion.rating! / 4) * 100); const cite = chosen.criterion.evidence[0];
  return { ...chosen, baseline, why: `${chosen.criterion.label}: ${chosen.criterion.note}${cite ? ` You said: “${cite.quote}”` : ''}` };
}
