/**
 * Homeowner state: how this person feels about this rep right now, and whether they would buy.
 * The director model only reports what happened. Every number is moved here, by rule, so the
 * homeowner cannot be talked into a sale the rep did not earn and results are testable.
 */
import type { Difficulty, StageId } from '../../shared/domain.ts';
import type { Persona } from './persona.ts';
import { ARCHETYPES } from './persona.ts';

export const SIGNALS = {
  open_question: { trust: 2, value: 0, patience: 1, say: 'asked an open-ended question' },
  dug_deeper: { trust: 4, value: 2, patience: 1, say: 'followed up on an answer to get to the real reason' },
  listened: { trust: 3, value: 0, patience: 2, say: 'showed they heard and used something the homeowner said' },
  real_empathy: { trust: 4, value: 0, patience: 2, say: 'acknowledged a feeling or concern specifically and sincerely' },
  honest_limit: { trust: 5, value: 1, patience: 1, say: 'admitted a limit or told the truth at some cost to themselves' },
  set_agenda: { trust: 3, value: 0, patience: 3, say: 'said clearly what will happen and got agreement' },
  showed_evidence: { trust: 3, value: 6, patience: 0, say: 'showed or described specific evidence from this roof' },
  explained_clearly: { trust: 1, value: 5, patience: 0, say: 'explained something in plain words with a benefit to this homeowner' },
  tied_to_their_words: { trust: 3, value: 6, patience: 1, say: 'connected a recommendation to something this homeowner said matters' },
  told_company_story: { trust: 3, value: 3, patience: -1, say: 'told a believable company or personal story' },
  explored_objection: { trust: 4, value: 2, patience: 1, say: 'asked what is behind an objection before answering' },
  resolved_objection: { trust: 3, value: 6, patience: 1, say: 'answered the real concern in a way that fits it' },
  found_number: { trust: 1, value: 1, patience: 0, say: 'asked what the homeowner expected to pay and where that came from' },
  time_bridge: { trust: 1, value: 1, patience: 0, say: 'asked how long covering the difference would take' },
  offered_ez_pay: { trust: 1, value: 2, patience: 0, say: 'offered EZ Pay as a normal option' },
  package_drop: { trust: 2, value: 3, patience: 1, say: 'reduced scope to reduce price and said what comes off' },
  trial_close: { trust: 1, value: 1, patience: 0, say: 'checked readiness with a small question' },
  asked_for_business: { trust: 0, value: 0, patience: 0, say: 'asked directly for the business' },
  canned_line: { trust: -3, value: 0, patience: -2, say: 'used a scripted line that did not fit what was just said' },
  monologue: { trust: -2, value: -1, patience: -8, say: 'talked too long without checking in' },
  premature_pitch: { trust: -5, value: -2, patience: -4, say: 'pitched product or company before understanding the situation' },
  premature_diagnosis: { trust: -4, value: -1, patience: -1, say: 'diagnosed or quoted before inspecting' },
  jargon: { trust: -1, value: -2, patience: -3, say: 'used jargon without explaining it' },
  ignored_question: { trust: -5, value: -1, patience: -5, say: 'dodged or ignored a direct question or concern' },
  argued: { trust: -7, value: -2, patience: -7, say: 'argued, corrected or dismissed the homeowner' },
  pressure: { trust: -9, value: -2, patience: -8, say: 'used pressure, guilt or a made-up deadline' },
  discounted_same_scope: { trust: -6, value: -8, patience: 0, say: 'cut the price for the same work' },
  knocked_competitor: { trust: -4, value: -1, patience: -1, say: 'ran down a competitor' },
  unsupported_claim: { trust: -6, value: -3, patience: 0, say: 'made a claim that sounds invented or contradicts something earlier' },
  rude: { trust: -15, value: -5, patience: -20, say: 'was rude or inappropriate' },
} as const;
export type Signal = keyof typeof SIGNALS;
export const SIGNAL_IDS = Object.keys(SIGNALS) as [Signal, ...Signal[]];

export interface SimState {
  trust: number; value: number; patience: number;
  stage: StageId; stages: StageId[];
  revealed: number[]; openObjections: string[]; resolvedObjections: string[]; raised: string[];
  priceGiven: boolean; inspected: boolean; halftime: boolean; photosShown: string[];
  asks: number; discounted: boolean; packageDropped: boolean; ezPay: boolean;
  outcome: null | 'signed' | 'declined' | 'walked' | 'next_step'; lastSignals: Signal[];
}
const START: Record<Difficulty, { trust: number; value: number; patience: number }> = {
  beginner: { trust: 50, value: 35, patience: 90 }, intermediate: { trust: 34, value: 22, patience: 72 }, advanced: { trust: 20, value: 12, patience: 58 },
};
const GAIN: Record<Difficulty, number> = { beginner: 1.35, intermediate: 1, advanced: 0.7 };
const LOSS: Record<Difficulty, number> = { beginner: 0.6, intermediate: 1, advanced: 1.35 };
/** What it takes to earn a yes. People do sign with one small worry left, at any level. */
export const BAR: Record<Difficulty, { trust: number; value: number; openObjections: number }> = {
  beginner: { trust: 58, value: 50, openObjections: 1 }, intermediate: { trust: 64, value: 60, openObjections: 1 }, advanced: { trust: 72, value: 68, openObjections: 1 },
};
/** Longest a rep can talk before this homeowner cuts in, in seconds. */
export const MONOLOGUE_LIMIT: Record<Difficulty, number> = { beginner: 90, intermediate: 50, advanced: 32 };

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n * 10) / 10));

export function initialState(p: Persona, d: Difficulty, mode: string): SimState {
  const a = ARCHETYPES.find((x) => x.id === p.archetype)!; const s = START[d];
  const later = mode !== 'appointment'; // Drills start after the inspection and presentation.
  return {
    trust: clamp(s.trust + a.trust * (d === 'beginner' ? 0.5 : 1) + (later ? 10 : 0)), value: clamp(s.value + (later ? 18 : 0)), patience: clamp(s.patience + a.patience),
    stage: later ? 'close' : 'discovery', stages: later ? [] : ['discovery'], revealed: [], openObjections: later && p.objections[0] ? [p.objections[0]] : [], resolvedObjections: [], raised: [],
    priceGiven: later, inspected: later, halftime: later, photosShown: [], asks: 0, discounted: false, packageDropped: false, ezPay: false, outcome: null, lastSignals: [],
  };
}

export interface DirectorRead {
  signals: Signal[]; stage: StageId; factsRevealed: number[]; objectionsRaised: string[]; objectionsResolved: string[];
  priceStated: boolean; homeownerAgreedToSign: boolean; homeownerEndedVisit: boolean; datedNextStep: boolean;
}

export function applyRead(prev: SimState, read: DirectorRead, d: Difficulty, facts: number): SimState {
  const s: SimState = structuredClone(prev);
  const signals = [...new Set(read.signals)].slice(0, 6);
  for (const id of signals) {
    const m = SIGNALS[id]; if (!m) continue;
    const f = (n: number) => n * (n > 0 ? GAIN[d] : LOSS[d]);
    s.trust = clamp(s.trust + f(m.trust)); s.value = clamp(s.value + f(m.value)); s.patience = clamp(s.patience + f(m.patience));
  }
  if (s.stage !== read.stage) { s.stage = read.stage; }
  if (!s.stages.includes(read.stage)) s.stages.push(read.stage);
  for (const i of read.factsRevealed) if (i >= 0 && i < facts && !s.revealed.includes(i)) s.revealed.push(i);
  for (const o of read.objectionsRaised.map((x) => x.trim().slice(0, 120)).filter(Boolean)) if (!s.raised.includes(o)) { s.raised.push(o); if (!s.openObjections.includes(o)) s.openObjections.push(o); }
  for (const o of read.objectionsResolved) { const i = s.openObjections.indexOf(o.trim()); if (i >= 0) { s.resolvedObjections.push(s.openObjections[i]); s.openObjections.splice(i, 1); } }
  // The opening objection is only the surface. Once the real concern is out, that is what has to be settled.
  if (s.raised.length) s.openObjections = s.openObjections.filter((o) => s.raised.includes(o));
  s.openObjections = s.openObjections.slice(-6);
  s.priceGiven ||= read.priceStated; s.discounted ||= signals.includes('discounted_same_scope'); s.packageDropped ||= signals.includes('package_drop'); s.ezPay ||= signals.includes('offered_ez_pay');
  if (signals.includes('asked_for_business')) s.asks += 1;
  s.lastSignals = signals;
  if (!s.outcome) {
    if (s.patience <= 0 || s.trust <= 3) s.outcome = 'walked';
    else if (read.homeownerEndedVisit) s.outcome = 'declined';
    // A signature only counts when the rules agree it was earned going into this turn.
    else if (read.homeownerAgreedToSign && readyToBuy(prev, d).ready) s.outcome = 'signed';
    else if (read.datedNextStep) s.outcome = 'next_step';
  }
  return s;
}

export function readyToBuy(s: SimState, d: Difficulty): { ready: boolean; missing: string[] } {
  const b = BAR[d]; const missing: string[] = [];
  if (!s.priceGiven) missing.push('You have not been given a price.');
  if (!s.inspected) missing.push('Nobody has inspected the roof yet.');
  if (s.trust < b.trust) missing.push('You do not trust this rep enough yet.');
  if (s.value < b.value) missing.push('You do not see why this is worth the money yet.');
  if (s.openObjections.length > b.openObjections) missing.push(`Still bothering you: ${s.openObjections.slice(0, 3).join('; ')}`);
  return { ready: missing.length === 0, missing };
}
