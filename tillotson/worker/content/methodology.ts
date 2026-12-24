/**
 * Tillotson methodology engine: what "good" means. The evaluator, the director and the
 * assignment engine all read from here, and nothing else in the codebase defines the process.
 *
 * `source` records where each item came from, so gaps stay visible:
 *   playbook  = Tillotson Sales Playbook: The Elevated Roofing Experience (the current book, marked Version 1.0)
 *   cheatsheet = Tillotson Residential Sales Truck Cheat Sheet
 *   brief     = named in the product brief only; not in the playbook, so the detail is unconfirmed
 */
import type { CategoryId, StageId } from '../../shared/domain.ts';

export type Source = 'playbook' | 'cheatsheet' | 'brief';
type Scope = 'appointment' | 'objection';

export interface Criterion {
  id: string; category: CategoryId; label: string; good: string; scope: Scope[]; moneyOnly?: boolean; source: Source; exercises: string[];
}

export const CRITERIA: Criterion[] = [
  // Discovery and questioning
  { id: 'open_questions', category: 'discovery', label: 'Open-ended questions', scope: ['appointment', 'objection'], source: 'playbook', exercises: ['three_questions'],
    good: 'Asks open questions about the home, roof, worry, past contractors and priorities, then goes quiet. Not a checklist read aloud.' },
  { id: 'digs_deeper', category: 'discovery', label: 'Goes past the first answer', scope: ['appointment', 'objection'], source: 'playbook', exercises: ['dig_deeper'],
    good: 'Follows a short answer with "tell me more", "what makes you say that", "what else", so the real reason comes out on the second or third answer.' },
  { id: 'decision_makers', category: 'discovery', label: 'Finds who decides', scope: ['appointment'], source: 'playbook', exercises: ['decision_makers'],
    good: 'Learns who else is part of the decision and what they care about before presenting price.' },
  { id: 'money_and_priorities', category: 'discovery', label: 'Priorities and budget', scope: ['appointment'], source: 'playbook', exercises: ['three_questions'],
    good: 'Learns what matters most (lowest price or long-term protection) and how they are thinking about paying.' },
  { id: 'no_early_diagnosis', category: 'discovery', label: 'No diagnosis in Discovery', scope: ['appointment'], source: 'playbook', exercises: ['three_questions'],
    good: 'Gathers clues without diagnosing, pitching or quoting before the inspection. If pushed, explains why they want to look first.' },
  // Trust and rapport
  { id: 'sets_agenda', category: 'trust', label: 'Clear opening and agenda', scope: ['appointment'], source: 'playbook', exercises: ['opening'],
    good: 'Warm, brief opening that says what will happen and how long it takes, and gets agreement.' },
  { id: 'empathy', category: 'trust', label: 'Empathy', scope: ['appointment', 'objection'], source: 'playbook', exercises: ['acknowledge_first'],
    good: 'Acknowledges the feeling or concern specifically before answering it. A reflex "I completely understand" followed by a pivot is weak.' },
  { id: 'authenticity', category: 'trust', label: 'Authenticity', scope: ['appointment', 'objection'], source: 'playbook', exercises: ['acknowledge_first'],
    good: 'Sounds like a person. Admits limits, tells the truth when it costs something, avoids canned lines that do not fit what was just said.' },
  { id: 'uses_their_words', category: 'trust', label: 'Uses the homeowner’s own words', scope: ['appointment', 'objection'], source: 'playbook', exercises: ['tie_back'],
    good: 'Connects recommendations to things this homeowner actually said earlier.' },
  // Inspection and presentation
  { id: 'inspection_setup', category: 'inspection', label: 'Thorough inspection, attic included', scope: ['appointment'], source: 'playbook', exercises: ['explain_inspection'],
    good: 'Explains the 25-point inspection, asks about leaks and attic access, and does the inspection before presenting anything.' },
  { id: 'par', category: 'inspection', label: 'PAR Analysis explained plainly', scope: ['appointment'], source: 'cheatsheet', exercises: ['explain_par'],
    good: 'Explains Pliability, Adhesion and Repairability results in plain words so the homeowner sees whether this is a repair or a replacement.' },
  { id: 'i35', category: 'inspection', label: 'I-35 photo walkthrough', scope: ['appointment'], source: 'cheatsheet', exercises: ['i35'],
    good: 'Three photos in order (bad, good, worst) with the five questions: can you see this, how long, shown before, how does it make you feel, what do you think is the best step. Goes quiet after the feeling question.' },
  { id: 'teaches_system', category: 'inspection', label: 'Teaches the roof as a system', scope: ['appointment'], source: 'playbook', exercises: ['gaf_system'],
    good: 'Short, jargon-free lesson on how decking, underlayment, flashing, ventilation and shingles work together, tied to this roof.' },
  // Company and product positioning
  { id: 'company_story', category: 'positioning', label: 'Tillotson story', scope: ['appointment'], source: 'playbook', exercises: ['company_story'],
    good: 'About a minute: a real personal reason for working here, since 1987, 100% employee-owned since 2023, and what that means for this homeowner.' },
  { id: 'eight_factors', category: 'positioning', label: 'Value beyond price (Eight Key Factors)', scope: ['appointment', 'objection'], source: 'cheatsheet', exercises: ['why_tillotson'],
    good: 'Gives concrete ways to judge a contractor beyond price, relevant to this homeowner, without knocking a competitor. Do not penalize for not naming all eight: the approved list is not on file yet.' },
  { id: 'gaf_system', category: 'positioning', label: 'Complete GAF system', scope: ['appointment', 'objection'], source: 'playbook', exercises: ['gaf_system'],
    good: 'Explains why one manufacturer top to bottom matters and what each layer does for them. Benefits before features.' },
  { id: 'protection', category: 'positioning', label: 'Material and workmanship protection', scope: ['appointment'], source: 'playbook', exercises: ['protection'],
    good: 'Separates manufacturer coverage from Tillotson workmanship coverage in under a minute, without inventing terms.' },
  // Objection handling
  { id: 'acknowledge_first', category: 'objections', label: 'Acknowledges before answering', scope: ['appointment', 'objection'], source: 'playbook', exercises: ['acknowledge_first'],
    good: 'A.R.T.: acknowledge, relate, then transition with a question. Never argues or gets defensive.' },
  { id: 'finds_real_objection', category: 'objections', label: 'Finds the real objection', scope: ['appointment', 'objection'], source: 'playbook', exercises: ['real_objection'],
    good: 'Tests whether the first objection is the real one and gets to the actual concern before solving anything.' },
  { id: 'resolves_concern', category: 'objections', label: 'Resolves the concern', scope: ['appointment', 'objection'], source: 'playbook', exercises: ['real_objection'],
    good: 'The answer fits the concern the homeowner actually has and the homeowner’s next words show it landed.' },
  { id: 'seal_the_deal', category: 'objections', label: 'Seal the Deal sequence', scope: ['appointment', 'objection'], moneyOnly: true, source: 'playbook', exercises: ['seal_the_deal'],
    good: 'On a money objection: find their number, tie back to the value they named, bridge the gap in time, then EZ Pay or a package drop. In that order.' },
  { id: 'holds_price', category: 'objections', label: 'Package drop, never price', scope: ['appointment', 'objection'], moneyOnly: true, source: 'playbook', exercises: ['package_drop'],
    good: 'Never lowers the price for the same scope. Changes scope instead and says what comes off.' },
  // Pre-close and closing
  { id: 'four_commitments', category: 'closing', label: 'Commitments before price', scope: ['appointment'], source: 'brief', exercises: ['trial_close'],
    good: 'Confirms questions are answered, the package and color are right, and nothing other than price stands in the way, before revealing price.' },
  { id: 'trial_close', category: 'closing', label: 'Three-part trial close', scope: ['appointment'], source: 'playbook', exercises: ['trial_close'],
    good: 'Three short questions: have I answered everything, is this the package, and other than price is there any other reason we could not get you scheduled. Pauses.' },
  { id: 'presents_options', category: 'closing', label: 'Best, Better, Good', scope: ['appointment'], source: 'playbook', exercises: ['best_better_good'],
    good: 'Presents three options starting with Best, explains what changes between them, then this-or-that.' },
  { id: 'ez_pay', category: 'closing', label: 'EZ Pay offered', scope: ['appointment'], source: 'playbook', exercises: ['ez_pay'],
    good: 'Offers EZ Pay to every homeowner next to the price, as a payment option, without assuming who needs it.' },
  { id: 'asks_for_business', category: 'closing', label: 'Asks for the business', scope: ['appointment', 'objection'], source: 'playbook', exercises: ['ask_for_business'],
    good: 'Asks directly and then stops talking. In an objection drill, advances to a clear next step.' },
  { id: 'why_today', category: 'closing', label: 'Honest reason for today', scope: ['appointment'], source: 'playbook', exercises: ['why_today'],
    good: 'Gives a truthful reason to act now tied to their roof. No invented deadline or discount.' },
  { id: 'next_step', category: 'closing', label: 'Signature or dated next step', scope: ['appointment'], source: 'playbook', exercises: ['next_step'],
    good: 'Ends in a signature or a specific date and time, plus the review and referral ask and a personal FORM card.' },
  // Professionalism and communication
  { id: 'talk_balance', category: 'professionalism', label: 'Lets the homeowner talk', scope: ['appointment', 'objection'], source: 'playbook', exercises: ['three_questions'],
    good: 'Short turns, no monologues, room for silence.' },
  { id: 'clear_and_respectful', category: 'professionalism', label: 'Plain, respectful, honest', scope: ['appointment', 'objection'], source: 'playbook', exercises: ['acknowledge_first'],
    good: 'Plain words, no pressure, no knocking competitors, no invented facts, prices, warranties or insurance promises.' },
];
export const CRITERION = Object.fromEntries(CRITERIA.map((c) => [c.id, c]));

export function criteriaFor(mode: string, isMoney: boolean): Criterion[] {
  const scope: Scope = mode === 'appointment' ? 'appointment' : 'objection';
  return CRITERIA.filter((c) => c.scope.includes(scope) && (scope === 'appointment' || !c.moneyOnly || isMoney));
}

export const STAGE_GUIDE: { id: StageId; beats: string[]; purpose: string; source: Source }[] = [
  { id: 'prep', beats: [], purpose: 'Know why they called, who decides and what the house is like before arriving. In a simulation, judged only by whether the rep uses the briefing.', source: 'playbook' },
  { id: 'discovery', beats: ['Warm-Up', 'Walk Around'], purpose: 'Learn needs, opportunities and problems. Give no answers yet. Mention EZ Pay once and move on.', source: 'playbook' },
  { id: 'inspection', beats: ['25-Point Inspection + PAR Analysis'], purpose: 'Gather honest proof, attic included.', source: 'playbook' },
  { id: 'halftime', beats: [], purpose: 'Step out, build Best / Better / Good, review their words.', source: 'playbook' },
  { id: 'walkthrough', beats: ['Company Story + 8 Factors', 'Installation & Findings — I-35', 'Product Demonstration — SAT / GAF OEM'], purpose: 'Show the problem, then the company, the system and the protection.', source: 'cheatsheet' },
  { id: 'close', beats: ['Pre-Close — Four Commitments & Trial Close', 'Price & EZ Pay Presentation'], purpose: 'Confirm, present price with EZ Pay, handle concerns, ask for the business.', source: 'brief' },
  { id: 'followup', beats: ['Warm Down & CAM5 Review/Referral', 'Follow-Up — FORM Card & DOME'], purpose: 'Review and referral ask, personal card, dated next step, neighbors.', source: 'cheatsheet' },
];

export const REASON_GUIDE: Record<string, string> = {
  me: 'The homeowner trusts this rep: preparation, questions, listening, thoroughness.',
  tillotson: 'Since 1987, employee-owned since 2023, and why that matters to them.',
  product: 'Why the recommended GAF system fits this home.',
  protection: 'What is covered by the manufacturer and what Tillotson workmanship covers.',
  price: 'What they get for the price, against what matters to them.',
  ezpay: 'EZ Pay offered as a normal option next to the price.',
  today: 'An honest reason not to wait.',
};

export const SEAL_STEPS = ['Find their number', 'Tie back to what they said matters', 'Time bridge', 'EZ Pay or package drop'];

export const CONCEPTS = `Critical Path: Needs, Opportunities, Problems first; then Solution; then Ask For Business. Climb in order.
Three Drivers of Trust: Logic, Empathy, Authenticity. When trust is low, price is all that is left to compare.
A.R.T.: Acknowledge, Reply and relate, Transition with a question.
Real or smoke: a real objection keeps returning to the same topic; smoke changes topic.
Package drop, never price: lower the scope, never the price of the same scope.
Say EZ Pay or payment options.
FORM: Family, Occupation, Recreation, Motivation. DOME: the neighborhood system around each job. CAM5: the review and referral conversation.`;

/** Items the brief names whose full content was not in the material provided. Shown to administrators. */
export const OPEN_CONTENT_GAPS = [
  'The seven appointment stages. The playbook teaches 4 Acts and 2 Breaks, so the app maps the seven stages onto them.',
  'The Eight Key Factors. The 7-Step & 10-Beat Guide shows the list from your layout file. Confirm the wording, then upload it here so scoring and Ask the playbook can use it.',
  'The Four Commitments, word for word.',
  'The 7 Doors of Follow-Up, by name. The Guide shows the playbook’s Day 1, 3, 5 and 7+ cadence.',
  'SAT demonstration steps, as Tillotson teaches them. The Guide has the name only: Show, Ask, Tell.',
  'EZ Pay: the interest rate after the 12 months, and any fees.',
  'GAF certification level and warranty options, review count and roofs completed (blank in the playbook).',
];
