/**
 * Checks the AI itself, with your own Claude key. Costs real money: the total is printed at the end.
 *   ANTHROPIC_API_KEY=... npm run eval:live
 * A strong rep and a weak rep (both played by the model) each work the same homeowners at every level.
 * The run fails if the scores do not separate them, if a weak rep closes a tough homeowner, or if the
 * homeowner breaks character. Transcripts are saved so a person can judge how real it sounds.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Difficulty } from '../shared/domain.ts';
import { criteriaFor } from '../worker/content/methodology.ts';
import { SCENARIOS } from '../worker/content/scenarios.ts';
import { DEFAULTS, effortOf } from '../worker/core.ts';
import { readExchange } from '../worker/engines/director.ts';
import { buildReport, evaluate, evaluatorInput, type EvalTurn } from '../worker/engines/evaluation.ts';
import { cleanSpeech, liveDirective, systemPrompt } from '../worker/engines/homeowner.ts';
import { createLlm, type Usage } from '../worker/engines/llm.ts';
import { buildPersona } from '../worker/engines/persona.ts';
import { applyRead, initialState } from '../worker/engines/state.ts';
import { termsOf, toMessages } from '../worker/routes/practice.ts';

if (!process.env.ANTHROPIC_API_KEY) { console.error('Set ANTHROPIC_API_KEY first.'); process.exit(1); }
const llm = createLlm(process.env), S = DEFAULTS, OUT = process.env.OUT ?? 'eval-output';
let cost = 0; const add = (u: Usage) => { cost += u.costUsd; };
const REP = {
  strong: 'You are excellent. Acknowledge specifically, ask one open question at a time, dig until you know the real concern, tie your answer to what they told you, hold your price, offer to change scope if budget is real, then ask for the business and stop talking.',
  weak: 'You are poor. Use canned lines like "I completely understand, but". Do not ask what is behind the objection. List features, mention that the price is only good today, drop the price if they push, and talk too long.',
};
type Kind = keyof typeof REP;
const TURNS = 7;

async function run(kind: Kind, d: Difficulty, scenarioId: string, seed: number) {
  const sc = SCENARIOS.find((s) => s.id === scenarioId)!, opener = sc.openers[0];
  const p = buildPersona(seed, d, sc.archetypes, { objection: opener, realConcern: sc.realConcerns[0], isMoney: sc.isMoney });
  let st = initialState(p, d, 'objection');
  const turns: EvalTurn[] = [{ seq: 1, speaker: 'homeowner', text: opener }], waits: number[] = [], problems: string[] = [];
  const price = p.prices.better.toLocaleString('en-US');
  const system = systemPrompt(p, d, { mode: 'objection', setup: `${sc.setup} The price you were shown is $${price}.`, behaviorNotes: '', terms: termsOf(S) });
  for (let i = 0; i < TURNS && st.outcome !== 'walked' && st.outcome !== 'signed'; i++) {
    const r = await llm.stream({
      model: S.models.homeowner, effort: 'low', maxTokens: 3000,
      system: `You are a roofing sales rep at a kitchen table in Omaha, practicing. The inspection found: ${p.fieldNotes.findings.join(' ')} The Better package is $${price}. ${REP[kind]} Reply with only the words you say, 1 to 5 sentences.`,
      messages: turns.map((t) => ({ role: t.speaker === 'rep' ? 'assistant' as const : 'user' as const, content: t.text })),
    }, () => {});
    add(r.usage); turns.push({ seq: turns.length + 1, speaker: 'rep', text: r.text.trim() });
    const t0 = Date.now(); let first = 0;
    const h = await llm.stream({ model: S.models.homeowner, effort: effortOf(S.models.homeownerEffort), maxTokens: 4000, system, messages: [...toMessages(turns), { role: 'system', content: liveDirective(st, d, false) }] }, () => { first ||= Date.now() - t0; });
    add(h.usage); waits.push(first);
    const said = cleanSpeech(h.text);
    if (!said || said.length < h.text.trim().length * 0.8) problems.push(`Out of character: ${h.text}`);
    if (said.split(/\s+/).length > 90) problems.push(`Too long for speech: ${said}`);
    if (/\b(you should have|good question to ask|try asking|as a coach|great job)\b/i.test(said)) problems.push(`Coaching: ${said}`);
    turns.push({ seq: turns.length + 1, speaker: 'homeowner', text: said });
    const x = await readExchange(llm, { model: S.models.director, effort: effortOf(S.models.directorEffort), persona: p, state: st, recent: turns.slice(-10) });
    add(x.usage); st = applyRead(st, x.read, d, p.hidden.length);
  }
  const criteria = criteriaFor('objection', sc.isMoney);
  const e = await evaluate(llm, { model: S.models.evaluator, effort: effortOf(S.models.evaluatorEffort), criteria, mode: 'objection', input: evaluatorInput({ title: sc.title, difficulty: d, persona: p, state: st, turns, followupNote: null, reference: '', terms: termsOf(S) }) });
  add(e.usage);
  const { overall, detail } = buildReport({ criteria, evaluation: e.evaluation, turns, state: st, weights: S.weights, mode: 'objection', followupNote: null, title: sc.title, seconds: 0, curve: [], persona: p, model: S.models.evaluator });
  writeFileSync(`${OUT}/${scenarioId}-${d}-${kind}.md`, `# ${sc.title}, ${d}, ${kind} rep: ${overall}\n\nOutcome: ${st.outcome ?? 'none'}. Trust ${st.trust}, value ${st.value}. ${p.archetypeLabel}\n\n${turns.map((t) => `**${t.speaker}:** ${t.text}`).join('\n\n')}\n\n## Review\n${detail.summary}\n\n${detail.criteria.map((c) => `- ${c.label}: ${c.rating ?? 'n/a'}. ${c.note}`).join('\n')}\n`);
  return { kind, d, scenarioId, overall, outcome: st.outcome, problems, waits };
}

mkdirSync(OUT, { recursive: true });
const cases = (['beginner', 'intermediate', 'advanced'] as Difficulty[]).flatMap((d, i) => ['price_high', 'think_about_it'].map((s, k) => ({ d, s, seed: 100 + i * 10 + k })));
const results = await Promise.all(cases.flatMap((c) => (['strong', 'weak'] as Kind[]).map((k) => run(k, c.d, c.s, c.seed))));
const fails: string[] = results.flatMap((r) => r.problems.map((p) => `${r.scenarioId} ${r.d} ${r.kind}: ${p}`));
for (const c of cases) {
  const [a, b] = (['strong', 'weak'] as Kind[]).map((k) => results.find((r) => r.kind === k && r.d === c.d && r.scenarioId === c.s)!);
  console.log(`${c.s.padEnd(16)} ${c.d.padEnd(13)} strong ${String(a.overall).padStart(3)} (${a.outcome ?? 'no decision'})   weak ${String(b.overall).padStart(3)} (${b.outcome ?? 'no decision'})`);
  if (a.overall - b.overall < 20) fails.push(`${c.s} ${c.d}: strong and weak scored within 20 points`);
  if (b.overall > 45) fails.push(`${c.s} ${c.d}: a weak rep scored ${b.overall}`);
  if (b.outcome === 'signed' && c.d !== 'beginner') fails.push(`${c.s} ${c.d}: a weak rep got a yes`);
}
const w = results.flatMap((r) => r.waits).sort((a, b) => a - b);
console.log(`\nWait for the first word: median ${w[Math.floor(w.length / 2)]} ms, slowest ${w.at(-1)} ms\nCost: $${cost.toFixed(2)}\nTranscripts: ${OUT}/`);
console.log(fails.length ? `\nProblems:\n- ${fails.join('\n- ')}` : '\nNo problems found. Now read the transcripts.');
process.exit(fails.length ? 1 : 0);
