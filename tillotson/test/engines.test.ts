import { describe, expect, it } from 'vitest';
import { CATEGORIES, type Difficulty, readinessOf } from '../shared/domain.ts';
import { DRILLS } from '../worker/content/drills.ts';
import { settle } from '../worker/engines/drills.ts';
import { CRITERIA, CRITERION, criteriaFor } from '../worker/content/methodology.ts';
import { EXERCISES, EXERCISE } from '../worker/content/exercises.ts';
import { SCENARIOS } from '../worker/content/scenarios.ts';
import { ARCHETYPES, buildPersona } from '../worker/engines/persona.ts';
import { applyRead, initialState, readyToBuy, type DirectorRead, type Signal, type SimState } from '../worker/engines/state.ts';
import { pieces } from '../worker/engines/voice.ts';
import { cleanSpeech, liveDirective, systemPrompt, takeSentences } from '../worker/engines/homeowner.ts';
import { evaluatorInput, buildReport, evaluatorSystem, score, verifyQuote, type Evaluation, type EvalTurn } from '../worker/engines/evaluation.ts';
import { pickExercise } from '../worker/engines/coaching.ts';
import { chunk, toMatch } from '../worker/engines/knowledge.ts';
import { DEFAULTS, SettingsSchema, can, checkPassword, hashPassword, type User } from '../worker/core.ts';
import { flagsFor } from '../worker/routes/team.ts';
import { trainingWeek } from '../worker/engines/week.ts';
import { CHARTS } from '../src/charts.tsx';
import seed from '../worker/content/seed.json';
import { monthly, termsOf, toMessages } from '../worker/routes/practice.ts';

const LEVELS: Difficulty[] = ['beginner', 'intermediate', 'advanced'];
const read = (signals: Signal[], over: Partial<DirectorRead> = {}): DirectorRead => ({ signals, stage: 'close', factsRevealed: [], objectionsRaised: [], objectionsResolved: [], priceStated: false, homeownerAgreedToSign: false, homeownerEndedVisit: false, datedNextStep: false, ...over });

describe('homeowner personas', () => {
  it('has ten archetypes and builds the same person from the same seed', () => { expect(ARCHETYPES).toHaveLength(10); expect(buildPersona(7, 'advanced')).toEqual(buildPersona(7, 'advanced')); });
  it('varies between seeds', () => { const names = new Set(Array.from({ length: 60 }, (_, i) => { const p = buildPersona(i * 7919, 'intermediate'); return `${p.name}|${p.archetype}|${p.budget}`; })); expect(names.size).toBeGreaterThan(55); });
  it('raises more objections and has less room in the budget as difficulty rises', () => {
    const avg = (d: Difficulty, f: (p: ReturnType<typeof buildPersona>) => number) => Array.from({ length: 80 }, (_, i) => f(buildPersona(i, d))).reduce((a, b) => a + b, 0) / 80;
    expect(avg('beginner', (p) => p.objections.length)).toBeLessThan(avg('intermediate', (p) => p.objections.length)); expect(avg('intermediate', (p) => p.objections.length)).toBeLessThan(avg('advanced', (p) => p.objections.length));
    expect(avg('beginner', (p) => p.budget / p.prices.better)).toBeGreaterThan(avg('advanced', (p) => p.budget / p.prices.better));
  });
  it('never puts private facts in the briefing the rep sees', () => { for (let i = 0; i < 100; i++) { const p = buildPersona(i, 'advanced'); const b = JSON.stringify(p.briefing); for (const h of p.hidden) expect(b).not.toContain(h); expect(b).not.toContain(p.archetypeLabel); } });
});

describe('homeowner state', () => {
  const good: Signal[] = ['dug_deeper', 'listened', 'real_empathy', 'showed_evidence', 'tied_to_their_words', 'resolved_objection'];
  const run = (d: Difficulty, signals: Signal[], n: number) => { const p = buildPersona(3, d); let s = initialState(p, d, 'appointment'); s.inspected = true; for (let i = 0; i < n; i++) s = applyRead(s, read(signals, { priceStated: i === 1 }), d, p.hidden.length); return s; };
  it('will not buy at the start of any appointment', () => { for (const d of LEVELS) for (let i = 0; i < 50; i++) expect(readyToBuy(initialState(buildPersona(i, d), d, 'appointment'), d).ready).toBe(false); });
  it('can be won with good work, and takes longer when advanced', () => {
    const turns = LEVELS.map((d) => { for (let n = 1; n < 40; n++) if (readyToBuy(run(d, good, n), d).ready) return n; return 99; }); expect(turns[2]).toBeLessThan(40); expect(turns[0]).toBeLessThanOrEqual(turns[1]); expect(turns[1]).toBeLessThan(turns[2]);
  });
  it('rejects a signature the rep did not earn', () => { const p = buildPersona(3, 'advanced'); const s = applyRead(initialState(p, 'advanced', 'objection'), read(['asked_for_business'], { homeownerAgreedToSign: true }), 'advanced', 3); expect(s.outcome).toBeNull(); expect(s.asks).toBe(1); });
  it('replaces the opening objection once the real concern comes out', () => { const s0 = initialState(buildPersona(3, 'beginner'), 'beginner', 'objection'); expect(s0.openObjections).toHaveLength(1); const s1 = applyRead(s0, read([], { objectionsRaised: ['Has a lower bid'] }), 'beginner', 3); expect(s1.openObjections).toEqual(['Has a lower bid']); expect(applyRead(s1, read([], { objectionsResolved: ['Has a lower bid'] }), 'beginner', 3).openObjections).toEqual([]); expect(applyRead(s0, read(['canned_line']), 'beginner', 3).openObjections).toEqual(s0.openObjections); });
  it('accepts a signature that was earned', () => { const s0 = { ...run('beginner', good, 8), openObjections: [] }; expect(applyRead(s0, read(['asked_for_business'], { homeownerAgreedToSign: true }), 'beginner', 3).outcome).toBe('signed'); });
  it('walks out on sustained pressure', () => { expect(run('advanced', ['pressure', 'argued'], 6).outcome).toBe('walked'); });
  it('does not mutate the previous state', () => { const s = initialState(buildPersona(1, 'beginner'), 'beginner', 'objection'); const copy = structuredClone(s); applyRead(s, read(good, { objectionsRaised: ['x'] }), 'beginner', 3); expect(s).toEqual(copy); });
  it('tells the homeowner to refuse until the gate opens', () => { const d = 'intermediate', s = initialState(buildPersona(3, d), d, 'objection'); expect(liveDirective(s, d, false)).toContain('do not agree'); expect(liveDirective({ ...s, trust: 90, value: 90, openObjections: [] } as SimState, d, false)).toContain('say yes in your own way'); });
});

describe('homeowner speech', () => {
  it('splits sentences without breaking on titles or losing words', () => { const t = 'Well, hi. Mr. Dean from next door said you were good. How much is it going to be? I’m'; const a = takeSentences(t); expect([...a.sentences, a.rest.trim()].join(' ')).toBe(t); expect(a.sentences.some((s) => s.endsWith('Mr.'))).toBe(false); });
  it('gives the same sentences however the text is chunked', () => { const t = 'I don’t know about that. We had a guy out last week. He said it was fine. So why are you telling me different? '; const whole = takeSentences(t, true).sentences; let buf = '', out: string[] = []; for (const ch of t) { const r = takeSentences(buf + ch); buf = r.rest; out = out.concat(r.sentences); } expect(out).toEqual(whole); });
  it('drops stage directions and anything out of character', () => { expect(cleanSpeech('*sighs* Homeowner: Fine. [crosses arms]')).not.toMatch(/sigh|cross/); expect(cleanSpeech('As an AI, I cannot say.')).toBe(''); });
  it('never reads a name label aloud, and leaves ordinary colons alone', () => {
    expect(cleanSpeech('Ron: Cheapest isn’t always best, Heather.', ['Heather Becker', 'Ron'])).toBe('Cheapest isn’t always best, Heather.');
    expect(cleanSpeech('I don’t know. Heather Becker: Well, maybe.', ['Heather Becker', 'Ron'])).toBe('I don’t know. Well, maybe.');
    expect(cleanSpeech('Here’s my question for Ron and me: why now?', ['Heather Becker', 'Ron'])).toBe('Here’s my question for Ron and me: why now?');
    for (let i = 0; i < 40; i++) expect(buildPersona(i, 'advanced').speech).not.toMatch(/colon/);
  });
  it('passes speech on in whole samples, without losing any', async () => {
    const src = Uint8Array.from({ length: 50_001 }, (_, i) => i % 251); const st = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < src.length; i += 777) c.enqueue(src.slice(i, i + 777)); c.close(); } });
    const got: number[] = [], sizes: number[] = []; for await (const x of pieces(st)) { sizes.push(x.length); got.push(...x); } expect(sizes.every((n) => n % 2 === 0)).toBe(true); expect(sizes[0]).toBeLessThan(6000); expect(got).toEqual([...src.slice(0, 50_000)]);
  });
  it('does not press for a monthly figure the rep has no way to give', () => { const p = buildPersona(5, 'beginner'), o = { mode: 'objection', setup: 's', behaviorNotes: '' }; expect(systemPrompt(p, 'beginner', { ...o, terms: { ezPay: null, ezPayAfter: null, workmanshipYears: null } })).toContain('cannot give you the exact figure'); expect(systemPrompt(p, 'beginner', { ...o, terms: { ezPay: '0% for 12 months', ezPayAfter: null, workmanshipYears: 10 } })).not.toContain('cannot give you the exact figure'); });
  it('tells scoring exactly which terms are approved', () => { const p = buildPersona(5, 'beginner'), o = { title: 't', difficulty: 'beginner', persona: p, state: initialState(p, 'beginner', 'objection'), turns: [], followupNote: null, reference: '' }; const on = evaluatorInput({ ...o, terms: termsOf(DEFAULTS) }), off = evaluatorInput({ ...o, terms: { ezPay: null, ezPayAfter: null, workmanshipYears: null } }); expect(on).toContain('0% for 12 months'); expect(on).toContain('warranty is 10 years'); expect(on).toContain('on the whole amount, back to the first day'); expect(on).not.toContain('No approved EZ Pay'); expect(off).toContain('No approved EZ Pay'); expect(off).not.toContain('10 years'); });
  it('builds different rules for each difficulty', () => { const p = buildPersona(5, 'beginner'); expect(new Set(LEVELS.map((d) => systemPrompt(p, d, { mode: 'objection', setup: 's', behaviorNotes: '', terms: { ezPay: '0% for 12 months', ezPayAfter: null, workmanshipYears: 10 } }))).size).toBe(3); });
  it('keeps user and assistant turns alternating', () => { const m = toMessages([{ speaker: 'homeowner', text: 'a' }, { speaker: 'rep', text: 'b' }, { speaker: 'event', text: 'c' }, { speaker: 'rep', text: 'd' }, { speaker: 'homeowner', text: 'e' }]); expect(m.map((x) => x.role)).toEqual(['user', 'assistant', 'user', 'assistant']); expect(m[2].content).toBe('b\n[c]\nd'); });
});

const turns: EvalTurn[] = [
  { seq: 1, speaker: 'homeowner', text: 'That’s too high.' }, { seq: 2, speaker: 'rep', text: 'I hear you. What were you expecting it to be, and where did that number come from?' },
  { seq: 3, speaker: 'homeowner', text: 'My neighbor paid twelve thousand four years ago.' }, { seq: 4, speaker: 'rep', text: 'That makes sense. Can we look at what his included?' }, { seq: 5, speaker: 'homeowner', text: 'Sure.' },
];
const criteria = criteriaFor('objection', true);
const evaluation = (rating: number | null, quote = 'What were you expecting it to be', over: Partial<Evaluation> = {}): Evaluation => ({ criteria: criteria.map((c) => ({ id: c.id, rating, note: 'n', evidence: quote ? [{ turn: 2, quote }] : [] })), stages: [], reasons: [], sealTheDeal: [], understanding: { verdict: 'mixed', note: '' }, strengths: [], misses: [], rewrites: [{ turn: 1, better: 'x', why: 'y' }, { turn: 2, better: 'x', why: 'y' }], compliance: [], executionNote: '', summary: '', ...over });
const state = initialState(buildPersona(2, 'intermediate'), 'intermediate', 'objection');
const run = (e: Evaluation, over = {}) => score({ criteria, evaluation: e, turns, state, weights: DEFAULTS.weights, mode: 'objection', followupNote: null, ...over });

describe('scoring', () => {
  it('uses the brief’s weights', () => { expect(CATEGORIES.map((c) => c.weight)).toEqual([20, 15, 15, 15, 15, 15, 5]); expect(SettingsSchema.safeParse(DEFAULTS).success).toBe(true); });
  it('refuses weights that do not total 100', () => { expect(SettingsSchema.safeParse({ ...DEFAULTS, weights: { ...DEFAULTS.weights, trust: 40 } }).success).toBe(false); });
  it('matches a quote only when the rep really said it', () => { expect(verifyQuote(turns, 2, 'what were you expecting it to be')).toBe(2); expect(verifyQuote(turns, 4, 'What were you expecting it to be')).toBe(2); expect(verifyQuote(turns, 2, 'I offered you EZ Pay today')).toBeNull(); expect(verifyQuote(turns, 3, 'My neighbor paid twelve thousand')).toBeNull(); });
  it('lowers ratings backed by invented quotes', () => { const real = run(evaluation(4)), fake = run(evaluation(4, 'I never said this sentence at all')); expect(real.overall).toBeGreaterThan(80); expect(fake.overall).toBeLessThan(45); expect(fake.results.some((r) => r.capped)).toBe(true); });
  it('scores 0 for all misses and leaves unobserved categories out', () => { expect(run(evaluation(0, '')).overall).toBe(0); expect(run(evaluation(3)).categories.find((c) => c.id === 'inspection')!.score).toBeNull(); });
  it('punishes cutting price for the same scope', () => { const r = run(evaluation(4), { state: { ...state, discounted: true } }); expect(r.categories.find((c) => c.id === 'objections')!.score).toBeLessThanOrEqual(40); });
  it('does not reward a sale or punish a refusal', () => { const a = run(evaluation(3), { state: { ...state, outcome: 'signed' } }), b = run(evaluation(3), { state: { ...state, outcome: 'declined' } }); expect(a.overall).toBe(b.overall); });
  it('treats a criterion the evaluator skipped as a miss', () => { const e = evaluation(4); e.criteria = e.criteria.slice(1); expect(run(e).results[0].rating).toBe(0); });
  it('only rewrites things the rep said', () => { const { detail } = buildReport({ criteria, evaluation: evaluation(3), turns, state, weights: DEFAULTS.weights, mode: 'objection', followupNote: null, title: 't', seconds: 60, curve: [], persona: buildPersona(2, 'intermediate'), model: 'm' }); expect(detail.rewrites.map((r) => r.turn)).toEqual([2]); });
  it('puts every criterion in the evaluator prompt', () => { const p = evaluatorSystem(CRITERIA, 'appointment'); for (const c of CRITERIA) expect(p).toContain(c.id); });
});

describe('assignments', () => {
  it('keeps every exercise at five minutes or less and scored on real criteria', () => { for (const e of EXERCISES) { expect(e.minutes).toBeLessThanOrEqual(5); expect(e.focus.length).toBeGreaterThan(0); for (const f of e.focus) expect(CRITERION[f], f).toBeTruthy(); if (e.kind === 'drill') expect(e.openers.length, e.id).toBeGreaterThan(0); } });
  it('links every criterion to an exercise that exists', () => { for (const c of CRITERIA) { expect(c.exercises.length, c.id).toBeGreaterThan(0); for (const x of c.exercises) expect(EXERCISE[x], x).toBeTruthy(); } });
  it('targets the weakest skill and rotates after a recent pass', () => {
    const e = evaluation(3); e.criteria.find((x) => x.id === 'finds_real_objection')!.rating = 1; const r = run(e).results; const first = pickExercise(r, DEFAULTS.weights, [])!; expect(first.criterion.id).toBe('finds_real_objection');
    const e2 = evaluation(3); e2.criteria.find((x) => x.id === 'finds_real_objection')!.rating = 2; const next = pickExercise(run(e2).results, DEFAULTS.weights, [{ exerciseId: first.exercise.id, status: 'done', best: 90, passScore: 70, completedAt: Date.now() }])!; expect(next.exercise.id).not.toBe(first.exercise.id);
  });
});

describe('content', () => {
  it('covers the twelve objections in the brief', () => { const o = SCENARIOS.filter((s) => s.kind === 'objection'); expect(o).toHaveLength(12); for (const s of o) { expect(s.openers.length).toBeGreaterThanOrEqual(3); expect(s.realConcerns.length).toBeGreaterThanOrEqual(2); } });
  it('splits documents under their headings and makes safe search queries', () => { const c = chunk('# A\n\none\n\n## B\n\ntwo\n\n' + 'x '.repeat(2000)); expect(c[0].heading).toBe('A'); expect(c.every((x) => x.body.length <= 2900)).toBe(true); expect(toMatch('what about "NEAR(" OR price*?')).toBe('"near" OR "or" OR "price"'.replace(' OR "or"', '')); });
  it('shows a monthly figure only when financing terms are set', () => { expect(monthly(20000, { months: null, aprPercent: null })).toBeNull(); expect(monthly(12000, { months: 12, aprPercent: 0 })).toBe(1000); expect(monthly(20000, { months: 120, aprPercent: 9.99 })).toBe(264); });
});

describe('access', () => {
  const u = (role: User['role'], id: string = role, team_id: string | null = 'a'): User => ({ id, role, team_id, name: '', email: '', status: 'active' }); const rep = { id: 'r1', team_id: 'a' };
  it('keeps reps out of other people’s records', () => { expect(can.view(u('rep'), rep)).toBe(false); expect(can.view(u('rep', 'r1'), rep)).toBe(true); expect(can.viewTeam(u('rep'))).toBe(false); expect(can.admin(u('rep'))).toBe(false); expect(can.content(u('rep'))).toBe(false); });
  it('limits managers to their own team', () => { expect(can.view(u('manager'), rep)).toBe(true); expect(can.view(u('manager', 'm', 'b'), rep)).toBe(false); expect(can.view(u('manager', 'm', null), { id: 'x', team_id: null })).toBe(false); expect(can.admin(u('manager'))).toBe(false); });
  it('lets leaders look but not assign', () => { expect(can.view(u('leader', 'l', null), rep)).toBe(true); expect(can.assign(u('leader', 'l', null), rep)).toBe(false); });
  it('stores passwords as salted hashes', async () => { const h = await hashPassword('correct horse battery'); expect(h).not.toContain('correct'); expect(await checkPassword('correct horse battery', h)).toBe(true); expect(await checkPassword('wrong', h)).toBe(false); expect(await checkPassword('x', null)).toBe(false); });
  it('flags reps by plain rules', () => { const t = Date.now(); expect(flagsFor({ lastPractice: t, overdue: 0, recent: 70, earlier: 72 }, t)).toEqual([]); expect(flagsFor({ lastPractice: t - 9 * 86_400_000, overdue: 1, recent: 60, earlier: 72 }, t)).toHaveLength(3); });
});

describe('objection drills', () => {
  it('has one drill for every built-in objection, with four steps and three wordings', () => {
    const ids = SCENARIOS.filter((s) => s.kind === 'objection').map((s) => s.id); expect(Object.keys(DRILLS).sort()).toEqual([...ids].sort());
    for (const d of Object.values(DRILLS)) { expect(d.steps).toHaveLength(4); expect(d.says).toHaveLength(3); }
  });
  it('ignores steps and flags whose quotes are not in the answer', () => {
    const g = DRILLS.price_high, said = 'Fair enough. What were you expecting it to cost?'; const step = (quote: string) => ({ done: true, quote, note: 'ok' });
    const r = settle(g, said, { steps: [step('What were you expecting'), step('you told me about the leak'), step(''), step('Fair')], flags: [{ quote: 'I can knock off two thousand', text: 'x' }], stronger: 'x' });
    expect(r.steps.map((s) => s.done)).toEqual([true, false, false, false]); expect(r.flags).toEqual([]); expect(r.passed).toBe(false);
  });
  it('weighs readiness 40 / 20 / 40', () => {
    const r = { certified: 0, courses: 16, mastered: 0, objections: 12, practiceAvg: null, practices: 0, openAssignments: 0 }; expect(readinessOf(r)).toMatchObject({ score: 0, tier: 'Onboarding' });
    expect(readinessOf({ ...r, certified: 16, mastered: 12, practiceAvg: 100 })).toMatchObject({ score: 100, tier: 'Field ready' }); expect(readinessOf({ ...r, certified: 8, mastered: 6, practiceAvg: 50 }).score).toBe(50);
  });
});

describe('weekly training days', () => {
  const at = (iso: string) => Date.parse(iso); const NOW = at('2026-12-24T18:00:00Z'); // Thursday noon in Omaha
  it('needs a lesson and a role-play on the same day, and counts a day once', () => {
    const w = trainingWeek([at('2026-12-21T15:00:00Z'), at('2026-12-21T16:00:00Z'), at('2026-12-22T15:00:00Z')], [at('2026-12-21T20:00:00Z'), at('2026-12-21T21:00:00Z'), at('2026-12-23T20:00:00Z')], NOW, 4);
    expect(w).toMatchObject({ goal: 4, done: 1, last: 0, today: { lesson: false, play: false } }); expect(w.days.map((d) => d.date)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']); expect(w.days.map((d) => d.when)).toEqual(['past', 'past', 'past', 'today', 'ahead', 'ahead', 'ahead']);
  });
  it('ends the day and the week at midnight Central, not UTC', () => {
    const late = at('2026-12-21T05:30:00Z'); // 11:30 PM Sunday in Omaha
    expect(trainingWeek([late], [late], NOW, 4)).toMatchObject({ done: 0, last: 1 }); expect(trainingWeek([late + 3_600_000], [late + 3_600_000], NOW, 4)).toMatchObject({ done: 1, last: 0 });
    expect(trainingWeek([late], [late], late, 4)).toMatchObject({ done: 1, today: { lesson: true, play: true } });
  });
  it('holds across a clock change', () => { const t = at('2026-11-01T18:00:00Z'); expect(trainingWeek([at('2026-10-26T14:00:00Z'), t], [at('2026-10-27T04:30:00Z'), t], t, 4)).toMatchObject({ done: 2 }); });
});
describe('academy content', () => {
  const lessons = seed.paths.flatMap((p) => p.lessons);
  it('has 22 courses and 61 lessons, each with two answerable questions', () => { expect(seed.paths).toHaveLength(22); expect(lessons).toHaveLength(61); for (const l of lessons) { expect(l.checks, l.id).toHaveLength(2); for (const q of l.checks) { expect(new Set(q.options).size, q.prompt).toBe(3); expect(q.options[q.answer]).toBeTruthy(); } } for (const p of seed.paths) for (const q of p.questions) expect(q.options[q.answer], q.prompt).toBeTruthy(); });
  it('spreads the right answers around', () => { const n = [0, 0, 0]; for (const l of lessons) for (const q of l.checks) n[q.answer]++; for (const x of n) expect(x).toBeGreaterThan(25); });
  it('puts each video and its poster on the right lesson', () => { expect(lessons.filter((l) => l.videoUrl).map((l) => [l.id, l.videoUrl.split('/').pop(), l.posterUrl.split('/upload/')[1]])).toEqual([['culture-1', 'tillotson-who-we-are.mp4', 'so_3/tillotson-training/tillotson-who-we-are.jpg'], ['culture-2', 'tillotson-60-second-story.mp4', 'so_35/tillotson-training/tillotson-60-second-story.jpg'], ['culture-3', 'tillotson-three-lanes.mp4', 'so_60/tillotson-training/tillotson-three-lanes.jpg'], ['first90-1', 'tillotson-90-day-plan.mp4', 'so_59.6/v1798655671/tillotson-training/tillotson-90-day-plan.jpg'], ['first90-2', 'tillotson-protect-your-calendar.mp4', 'so_53/tillotson-training/tillotson-protect-your-calendar.jpg'], ['mindset-1', 'tillotson-wb-01-affirmations-blue-cards.mp4', 'so_95/v1798659256/tillotson-training/tillotson-wb-01-affirmations-blue-cards.jpg'], ['mindset-2', 'tillotson-wb-02-self-discipline.mp4', 'so_39/v1798659994/tillotson-training/tillotson-wb-02-self-discipline.jpg'], ['mindset-3', 'tillotson-wb-03-responsibility.mp4', 'so_18/v1798660503/tillotson-training/tillotson-wb-03-responsibility.jpg'], ['mindset-4', 'tillotson-wb-04-expectations.mp4', 'so_37/v1798661057/tillotson-training/tillotson-wb-04-expectations.jpg'], ['mindset-5', 'tillotson-wb-05-belief.mp4', 'so_62.5/v1798661618/tillotson-training/tillotson-wb-05-belief.jpg']]); });
  it('draws every chart a lesson asks for, and uses all of them', () => { const used = new Set(lessons.flatMap((l) => [...l.body.matchAll(/^::chart (.+)$/gm)].map((m) => m[1]))); expect([...used].sort()).toEqual(Object.keys(CHARTS).sort()); });
  it('carries the owner’s four corrections and no chapter numbers', () => {
    const all = lessons.map((l) => l.body).join('\n'); expect(all).not.toMatch(/Chapter \d|Fewer than 5 inspections|more than 5 days|\[\$_|Use pen/); expect(all).toMatch(/Fewer than 4 inspections this week/); expect(all).toMatch(/No open deal goes more than 3 days without a touch/); expect(all.match(/\$250/g)).toHaveLength(1); expect(all).toMatch(/\$250 total \(paid at completion\)/); expect(all).toMatch(/30–50 doors/); for (const r of ['Appointments set | 5 |', 'Inspections completed | 4 |', 'Proposals submitted | 3 |', 'Contracts signed | 1 |']) expect(all).toContain(r); expect(all.match(/for new reps, your first 3 months/g)).toHaveLength(2); expect(all).toContain('Inspections / week | 4 | 8–12 | 12–16 | 16–20+ |');
  });
});
