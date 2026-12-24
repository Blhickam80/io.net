/** Vocabulary shared by the worker and the browser. Pure data: no engine logic here. */
export type Role = 'rep' | 'manager' | 'trainer' | 'leader' | 'admin';
export const ROLE_LABEL: Record<Role, string> = { rep: 'Sales representative', manager: 'Sales manager', trainer: 'Trainer', leader: 'Leadership', admin: 'Administrator' };

export type Difficulty = 'beginner' | 'intermediate' | 'advanced';
export const DIFFICULTIES: { id: Difficulty; label: string; blurb: string }[] = [
  { id: 'beginner', label: 'Beginner', blurb: 'Cooperative. Answers questions, raises one or two plain objections.' },
  { id: 'intermediate', label: 'Intermediate', blurb: 'Guarded. Has other estimates, watches the money, changes the subject.' },
  { id: 'advanced', label: 'Advanced', blurb: 'Skeptical. Cuts in, challenges your value, and will send you home.' },
];

export type Mode = 'appointment' | 'objection' | 'drill' | 'delivery';

export type CategoryId = 'discovery' | 'trust' | 'inspection' | 'positioning' | 'objections' | 'closing' | 'professionalism';
export const CATEGORIES: { id: CategoryId; label: string; weight: number }[] = [
  { id: 'discovery', label: 'Discovery and questioning', weight: 20 },
  { id: 'trust', label: 'Trust and rapport', weight: 15 },
  { id: 'inspection', label: 'Inspection and presentation', weight: 15 },
  { id: 'positioning', label: 'Company and product positioning', weight: 15 },
  { id: 'objections', label: 'Objection handling', weight: 15 },
  { id: 'closing', label: 'Pre-close and closing', weight: 15 },
  { id: 'professionalism', label: 'Professionalism and communication', weight: 5 },
];
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label])) as Record<CategoryId, string>;

export type StageId = 'prep' | 'discovery' | 'inspection' | 'halftime' | 'walkthrough' | 'close' | 'followup';
export const STAGES: { id: StageId; label: string; short: string }[] = [
  { id: 'prep', label: 'Intake & Preparation', short: 'Prep' },
  { id: 'discovery', label: 'Discovery', short: 'Discovery' },
  { id: 'inspection', label: 'Inspection', short: 'Inspect' },
  { id: 'halftime', label: 'Halftime & Preparation', short: 'Halftime' },
  { id: 'walkthrough', label: 'Walkthrough', short: 'Walkthrough' },
  { id: 'close', label: 'Close', short: 'Close' },
  { id: 'followup', label: 'Follow-Up & 1→2+', short: 'Follow-up' },
];

export const REASONS = [
  { id: 'me', label: 'Why me?' }, { id: 'tillotson', label: 'Why Tillotson?' }, { id: 'product', label: 'Why this product?' },
  { id: 'protection', label: 'Why this protection?' }, { id: 'price', label: 'Why this price?' }, { id: 'ezpay', label: 'Why EZ Pay?' }, { id: 'today', label: 'Why today?' },
] as const;
export type ReasonId = (typeof REASONS)[number]['id'];

/** Actions a rep takes with their hands rather than their voice during a full appointment. */
export type StageAction = 'inspect' | 'halftime' | 'show_photo';

export interface Briefing { name: string; address: string; leadSource: string; appointment: string; knownFacts: string[]; setup?: string }
export interface RoofPhoto { id: string; title: string; note: string; severity: 'healthy' | 'problem' | 'serious' }
export interface FieldNotes { roofAge: string; squares: number; findings: string[]; photos: RoofPhoto[] }
/** Facts a rep may state in practice. Null means the company has not supplied it. */
export interface Terms { ezPay: string | null; ezPayAfter: string | null; workmanshipYears: number | null }
export interface PackageOption { tier: 'Best' | 'Better' | 'Good'; contents: string; price: number; monthly: number | null }

export interface TurnView { seq: number; speaker: 'rep' | 'homeowner' | 'event'; text: string; cutOff: boolean }
export interface SimView {
  id: string; mode: Mode; title: string; difficulty: Difficulty; status: 'active' | 'ended' | 'scored' | 'too_short';
  briefing: Briefing; stagesOpen: { inspected: boolean; halftime: boolean }; fieldNotes: FieldNotes | null; packages: PackageOption[] | null; terms: Terms;
  turns: TurnView[]; startedAt: number; outcome: string | null; timeLimit: number | null; instructions: string | null; monologueLimit: number; voice: 'deepgram' | 'browser'; gender: 'f' | 'm'; assignmentId: string | null;
}

export interface CriterionResult { id: string; label: string; category: CategoryId; rating: number | null; note: string; evidence: { turn: number; quote: string }[]; capped?: string }
export interface ReportDetail {
  title: string; outcome: string; executionNote: string; summary: string;
  categories: { id: CategoryId; score: number | null; weight: number; caps: string[] }[];
  criteria: CriterionResult[];
  stages: { id: StageId; status: 'done' | 'partial' | 'missed' | 'na'; note: string; outOfOrder: boolean }[];
  reasons: { id: ReasonId; status: 'established' | 'partial' | 'missed' | 'na'; note: string }[];
  sealTheDeal: { applies: boolean; steps: { label: string; done: boolean; note: string }[] };
  understanding: { verdict: 'understood' | 'mixed' | 'memorized' | 'not_shown'; note: string };
  strengths: { text: string; turn: number | null }[];
  misses: { text: string; turn: number | null }[];
  rewrites: { turn: number; said: string; better: string; why: string }[];
  uncovered: { fact: string; found: boolean }[];
  complianceFlags: { turn: number; text: string }[];
  curve: { turn: number; trust: number; label: string }[];
  stats: { repTurns: number; repTalkShare: number; questions: number; longestTurnWords: number; seconds: number };
  followupNote: string | null; next: { title: string; reason: string; assignmentId: string | null } | null;
  model: string;
}
export interface AssignmentView {
  id: string; title: string; instructions: string; why: string; minutes: number; status: 'open' | 'done'; source: 'auto' | 'manager' | 'academy';
  passScore: number; baseline: number | null; best: number | null; attempts: number; seconds: number; dueAt: number | null; createdAt: number; completedAt: number | null; assignedBy: string | null; reportId: string | null;
}

export interface DrillView { id: string; title: string; tag: string; play: string; says: string[]; framework: string; steps: string[]; checks: number; live: number | null; mastered: 'live' | 'typed' | null }
export interface DrillResult { steps: { label: string; done: boolean; quote: string; note: string }[]; flags: { quote: string; text: string }[]; stronger: string; passed: boolean }
/** One lesson plus one scored role-play on the same date is a training day. `last` is the week before. */
export interface TrainingWeek { goal: number; done: number; last: number; today: { lesson: boolean; play: boolean }; days: { date: string; lesson: boolean; play: boolean; when: 'past' | 'today' | 'ahead' }[] }
/** Readiness: 40% certifications, 20% objections mastered, 40% average of the last five scored practices. */
export interface Readiness { score: number; tier: string; certified: number; courses: number; mastered: number; objections: number; practiceAvg: number | null; practices: number; openAssignments: number }
export const readinessOf = (r: Omit<Readiness, 'score' | 'tier'>): Readiness => { const part = (a: number, b: number) => (b ? a / b : 0); const score = Math.round(part(r.certified, r.courses) * 40 + part(r.mastered, r.objections) * 20 + ((r.practiceAvg ?? 0) / 100) * 40); return { ...r, score, tier: score >= 80 ? 'Field ready' : score >= 55 ? 'Solid' : score >= 25 ? 'Developing' : 'Onboarding' }; };
