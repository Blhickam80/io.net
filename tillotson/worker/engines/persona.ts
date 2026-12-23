/**
 * Homeowner personality engine. Builds a complete hidden customer profile from a seed.
 * No model call: profiles are instant, varied, reproducible and testable.
 */
import type { Briefing, Difficulty, FieldNotes, RoofPhoto } from '../../shared/domain.ts';

export interface Archetype { id: string; label: string; personality: string; decides: string; speaks: string; trust: number; patience: number }
export const ARCHETYPES: Archetype[] = [
  { id: 'analytical', label: 'The analytical homeowner', personality: 'Methodical and precise. Notices when numbers or claims do not line up.', decides: 'Compares line by line. Wants reasons and proof.', speaks: 'Measured, asks "how do you know that?"', trust: 0, patience: 10 },
  { id: 'skeptical', label: 'The skeptical homeowner', personality: 'Assumes salespeople exaggerate. Has been burned.', decides: 'Looks for the catch, then goes with whoever was straight with them.', speaks: 'Dry, blunt, short sentences.', trust: -12, patience: -5 },
  { id: 'price', label: 'The price-sensitive homeowner', personality: 'Careful with every dollar and a little proud about it.', decides: 'Starts from price and has to be shown why more is worth it.', speaks: 'Keeps steering back to cost.', trust: -4, patience: 0 },
  { id: 'friendly', label: 'The friendly but indecisive homeowner', personality: 'Warm and chatty, hates disappointing people, avoids saying no.', decides: 'Puts it off. Agrees with everything, commits to nothing.', speaks: 'Rambles, tells stories, says "sounds good" without meaning yes.', trust: 10, patience: 15 },
  { id: 'informed', label: 'The highly informed homeowner', personality: 'Watched hours of roofing videos. Partly right, sometimes wrong.', decides: 'Tests whether the rep knows more than they do.', speaks: 'Uses roofing terms, corrects people.', trust: -5, patience: 0 },
  { id: 'impatient', label: 'The impatient homeowner', personality: 'Busy, direct, has somewhere to be.', decides: 'Fast, once the point is clear. Punishes rambling.', speaks: 'Clipped. "What’s the number?"', trust: -3, patience: -20 },
  { id: 'couple', label: 'The couple who disagree', personality: 'One partner cares about quality, the other about cost. They bicker mildly.', decides: 'Only together. Ignoring one of them loses both.', speaks: 'Speaks for both, not always accurately. Passes on what the other one mutters, disagrees with it, and sometimes gets overruled.', trust: 0, patience: 0 },
  { id: 'three_bids', label: 'The homeowner with three bids', personality: 'Organized shopper with estimates on the counter.', decides: 'Wants help seeing the difference but will default to the lowest.', speaks: 'Refers to "the other company" often.', trust: -4, patience: 0 },
  { id: 'cheapest', label: 'The homeowner who wants the cheapest option', personality: 'Sees a roof as a cost to get past.', decides: 'Lowest number wins unless something personal is at stake.', speaks: 'Shrugs things off. "It’s just a roof."', trust: -6, patience: -5 },
  { id: 'quality', label: 'The homeowner who values quality but worries about paying', personality: 'Wants it done right, quietly anxious about money.', decides: 'Will stretch if the payment is manageable and nobody makes them feel poor.', speaks: 'Thoughtful, hesitates around money.', trust: 5, patience: 5 },
];

export interface Persona {
  seed: number; name: string; partner: string | null; household: string; archetype: string; archetypeLabel: string; personality: string; decisionStyle: string; speech: string;
  gender: 'f' | 'm'; ownership: string; roofAge: number; roofCondition: string; reason: string; surfaceReason: string; motivation: string;
  budget: number; budgetReason: string; finance: string; hidden: string[]; objections: string[]; decisionMakers: string; competition: string; pastExperience: string;
  form: { family: string; occupation: string; recreation: string; motivation: string };
  briefing: Briefing; fieldNotes: FieldNotes; prices: { best: number; better: number; good: number };
  voice: number; moneyIssue: boolean;
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const F = ['Linda', 'Denise', 'Carol', 'Priya', 'Maria', 'Janet', 'Kim', 'Rosa', 'Heather', 'Angela', 'Tasha', 'Beth', 'Nora', 'Monique'];
const M = ['Gary', 'Walt', 'Frank', 'Tom', 'Ron', 'Alex', 'Luis', 'Darnell', 'Steve', 'Kevin', 'Marcus', 'Duane', 'Phil', 'Raj'];
const L = ['Becker', 'Novak', 'Hansen', 'Ortiz', 'Kowalski', 'Sorensen', 'Whitfield', 'Patel', 'Reyes', 'Lindgren', 'Dvorak', 'McCabe', 'Tran', 'Osborne'];
const STREETS = ['Larimore Ave', 'Pine Lake Rd', 'Maple St', 'Fowler Ave', 'Browning St', 'Calvert St', 'Avenue N', 'Hickory St', 'Prairie Ln', 'Wedgewood Dr'];
const TOWNS = ['Omaha', 'Lincoln', 'Kearney', 'Aurora'];

const REASONS = [
  { surface: 'It’s getting old and I figured someone should look at it.', real: 'There’s a stain spreading on a bedroom ceiling and you put a bucket in the attic during the last rain.', motive: 'You want to stop worrying every time it rains.' },
  { surface: 'The neighbors just had theirs done.', real: 'Your homeowner’s insurer sent a letter saying the roof’s age may affect renewal.', motive: 'You don’t want to lose coverage or be caught unprepared.' },
  { surface: 'We found some shingles in the yard.', real: 'You plan to sell in about two years and an agent said the roof will come up.', motive: 'You want the house to show well without over-spending.' },
  { surface: 'Just seeing what it would cost.', real: 'You had the roof patched three years ago and it leaked again last month.', motive: 'You never want to deal with this roof again.' },
  { surface: 'The gutters are full of that gritty stuff.', real: 'Your mother is moving in and her room will be under the worst part of the roof.', motive: 'You want the house safe and settled before she arrives.' },
  { surface: 'Somebody told us we should have it checked.', real: 'You refinanced and set money aside, but a car repair ate part of it.', motive: 'You want it done right, once, without wrecking the savings.' },
];
const PAST = ['A roofer took a deposit for a repair, did one slope and never came back.', 'A window company pressured you for three hours and you still resent it.', 'A contractor left nails in the driveway and you paid for a tire.', 'You’ve never hired a contractor for anything this big and feel out of your depth.', 'A good remodeler once told you not to do a job you wanted, and you’ve trusted them ever since.'];
const EXTRA = ['You are worried the crew will wreck the garden beds you spent years on.', 'You work nights and the noise worries you.', 'You have a nervous dog and don’t like strangers around the house.', 'A family event at the house is five weeks away and you want no mess by then.', 'You didn’t understand something in a previous estimate and felt stupid.', 'You looked up reviews last night and one bad one is bothering you.'];
const FAMILY = ['two kids in grade school', 'a daughter in college', 'grandkids who visit most weekends', 'a teenager who plays soccer', 'no kids, one spoiled Labrador', 'a newborn'];
const JOBS = ['a school nurse', 'an accountant', 'a lineman for the power district', 'a retired teacher', 'a long-haul dispatcher', 'an engineer', 'a hairdresser who owns the shop', 'a farm-equipment parts manager'];
const FUN = ['Husker football', 'fishing at the lake', 'gardening', 'woodworking in the garage', 'golf', 'quilting', 'smoking brisket', 'restoring an old pickup'];
const BUDGET_WHY = ['It’s what a neighbor paid a few years ago.', 'It’s what you have set aside.', 'It’s close to the lowest number you’ve heard so far.', 'You guessed from something you read online.'];

const PROBLEMS: Omit<RoofPhoto, 'id'>[] = [
  { title: 'Creased tabs on the south slope', note: 'Several tabs are creased and no longer sealed.', severity: 'problem' },
  { title: 'Granule loss in the valley', note: 'Bare asphalt is showing where water runs.', severity: 'problem' },
  { title: 'Cracked pipe boot', note: 'The rubber collar is split all the way round.', severity: 'problem' },
  { title: 'Exposed nail heads along the ridge', note: 'Fasteners have backed out and are rusting.', severity: 'problem' },
];
const SERIOUS: Omit<RoofPhoto, 'id'>[] = [
  { title: 'Water staining on the attic decking', note: 'Dark, active staining below the worst slope.', severity: 'serious' },
  { title: 'Soft decking near the chimney', note: 'The wood gives under light pressure beside failed flashing.', severity: 'serious' },
  { title: 'Wet insulation under the north valley', note: 'Insulation is matted and damp to the touch.', severity: 'serious' },
];

export function buildPersona(seed: number, difficulty: Difficulty, archetypeIds: string[] = [], scenario?: { objection?: string; realConcern?: string; setup?: string; isMoney?: boolean }): Persona {
  const r = rng(seed); const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const pool = archetypeIds.length ? ARCHETYPES.filter((a) => archetypeIds.includes(a.id)) : ARCHETYPES;
  const arch = pick(pool.length ? pool : ARCHETYPES);
  const gender = r() < 0.5 ? 'f' as const : 'm' as const;
  const first = pick(gender === 'f' ? F : M), last = pick(L);
  const couple = arch.id === 'couple' || r() < 0.45;
  const partner = couple ? pick((gender === 'f' ? M : F)) : null;
  const age = 14 + Math.floor(r() * 14), squares = 18 + Math.floor(r() * 20);
  const why = pick(REASONS);
  // Practice figures only. They exist so a rep can rehearse a price conversation and are labeled that way in the app.
  const base = Math.round((squares * (520 + r() * 90)) / 100) * 100;
  const prices = { best: Math.round(base * 1.24 / 50) * 50, better: Math.round(base * 1.1 / 50) * 50, good: base };
  const stretch = { beginner: 0.95, intermediate: 0.84, advanced: 0.76 }[difficulty];
  const budget = Math.round((prices.better * (stretch + r() * 0.06)) / 100) * 100;
  const partnerHome = arch.id === 'couple';
  const bids = arch.id === 'three_bids' ? 2 : difficulty === 'beginner' ? 0 : difficulty === 'intermediate' ? 1 : 2;
  const lowBid = Math.round((prices.better * (0.74 + r() * 0.1)) / 100) * 100;
  const hidden = [why.real, `Your real ceiling is about $${budget.toLocaleString('en-US')}. ${pick(BUDGET_WHY)}`];
  if (scenario?.realConcern) hidden.unshift(scenario.realConcern);
  if (difficulty !== 'beginner') hidden.push(pick(EXTRA));
  const finance = pick(['You have most of it in savings but would hate to empty the account.', 'You could pay cash if you felt sure.', 'A monthly payment would be easier but you would not bring it up.', 'You dislike debt because of a bad loan years ago.']);
  if (difficulty === 'advanced') hidden.push(finance);
  const allObjections = ['Your price is more than you expected.', 'You want to think about it.', bids ? 'Another company was cheaper.' : 'You were planning to get other bids.', partner && !partnerHome ? `You need to talk to ${partner}.` : 'You’re not sure it can’t wait a year.', 'You don’t see why you need a full replacement.', 'You’re not sure why the full GAF system matters.'];
  const count = { beginner: 2, intermediate: 3, advanced: 5 }[difficulty];
  const objections = allObjections.map((v) => ({ v, k: r() })).sort((a, b) => a.k - b.k).slice(0, count).map((x) => x.v);
  if (scenario?.objection) objections.unshift(scenario.objection);
  const bad = pick(PROBLEMS), worst = pick(SERIOUS);
  const photos: RoofPhoto[] = [
    { id: 'p1', ...bad }, { id: 'p2', title: 'Same detail in good condition', note: 'A healthy section of the same roof, for comparison.', severity: 'healthy' }, { id: 'p3', ...worst },
    { id: 'p4', title: 'Soffit intake vents', note: r() < 0.5 ? 'Partly blocked by paint and insulation.' : 'Clear and working.', severity: 'problem' },
  ];
  const form = { family: pick(FAMILY), occupation: pick(JOBS), recreation: pick(FUN), motivation: why.motive };
  return {
    seed, name: `${first} ${last}`, partner, gender, archetype: arch.id, archetypeLabel: arch.label, personality: arch.personality, decisionStyle: arch.decides, speech: arch.speaks,
    household: `${partner ? `Lives with ${partner}` : 'Lives alone or with kids'}; ${form.family}.`,
    ownership: `Owned the house ${3 + Math.floor(r() * 20)} years.`, roofAge: age, roofCondition: `${bad.title}; ${worst.title.toLowerCase()}. You have not seen the roof up close and do not know this unless shown.`,
    reason: why.real, surfaceReason: why.surface, motivation: why.motive, budget, budgetReason: '', finance, hidden, objections,
    decisionMakers: partner ? (partnerHome ? `You and ${partner} decide together and are both at the table.` : `${partner} has to agree to anything this big and is not home today.`) : 'You decide on your own.',
    competition: bids === 0 ? 'No other estimates yet.' : `${bids} other estimate${bids > 1 ? 's' : ''}. The lowest is about $${lowBid.toLocaleString('en-US')} and is a one-page quote with little detail. Admit it is thin only if asked what is in it.`,
    pastExperience: pick(PAST), form, voice: Math.floor(r() * 1000), moneyIssue: scenario?.isMoney ?? true, prices,
    briefing: {
      name: `${first} ${last}`, address: `${100 + Math.floor(r() * 8900)} ${pick(STREETS)}, ${pick(TOWNS)}, NE`,
      leadSource: pick(['Website form', 'Called the office', 'Neighbor referral', 'Yard sign', 'Google search']), appointment: pick(['Tuesday 4:30 PM', 'Wednesday 5:15 PM', 'Thursday 10:00 AM', 'Saturday 9:30 AM']),
      knownFacts: [`On the phone: “${why.surface}”`, `House built ${1955 + Math.floor(r() * 45)}, about ${squares} squares`, bids ? 'Mentioned talking to other companies' : 'Did not mention other companies'],
    },
    fieldNotes: { roofAge: `${age} years, original to the last re-roof`, squares, findings: [`${bad.title}. ${bad.note}`, `${worst.title}. ${worst.note}`, `Pliability: ${age > 20 ? 'tabs crack when lifted' : 'stiff, some cracking'}. Adhesion: ${age > 18 ? 'seal strips released on two slopes' : 'mixed'}. Repairability: ${age > 20 ? 'a clean repair is not realistic' : 'a small repair is possible but will not blend or last'}.`, 'Two layers of flashing at the chimney, one failed.'], photos },
  };
}
