import { Hono } from 'hono';
import { z } from 'zod';
import { type App, type Ctx, type Settings, HttpError, body, checkBudget, effortOf, getSettings, id, monthSpend, now, rateLimit, recordUsage, withinBudget } from '../core.ts';
import type { Difficulty, Mode, PackageOption, ReportDetail, SimView, Terms, TurnView } from '../../shared/domain.ts';
import { EXERCISE } from '../content/exercises.ts';
import { criteriaFor, type Criterion } from '../content/methodology.ts';
import { buildPersona, rng, type Persona } from '../engines/persona.ts';
import { MONOLOGUE_LIMIT, SIGNALS, applyRead, initialState, type SimState } from '../engines/state.ts';
import { cleanSpeech, liveDirective, systemPrompt, takeSentences } from '../engines/homeowner.ts';
import { createLlm, type ChatMessage } from '../engines/llm.ts';
import { PCM_RATE, createVoice, pieces, voiceFor } from '../engines/voice.ts';
import { readExchange } from '../engines/director.ts';
import { MIN_REP_TURNS, buildReport, evaluate, evaluatorInput, exerciseCriteria, type EvalTurn } from '../engines/evaluation.ts';
import { pickExercise, type History } from '../engines/coaching.ts';
import { certify } from '../engines/certify.ts';
import { approvedText, forPrompt, search } from '../engines/knowledge.ts';

const DAY = 86_400_000; const enc = new TextEncoder();
interface SimRow { id: string; user_id: string; mode: Mode; scenario_id: string | null; scenario_title: string; difficulty: Difficulty; persona: string; state: string; status: SimView['status']; outcome: string | null; started_at: number; ended_at: number | null; seconds: number | null; assignment_id: string | null; followup_note: string | null; busy_until: number }
interface TurnRow { seq: number; speaker: TurnView['speaker']; text: string; cut_off: number; analysis: string | null }
interface Scenario { id: string; kind: 'appointment' | 'objection'; title: string; summary: string; setup: string; openers: string; real_concerns: string; archetypes: string; is_money: number; active: number }
interface StoredPersona extends Persona { setup: string; exerciseId?: string }

async function ownSim(c: Ctx): Promise<SimRow> {
  const s = await c.env.DB.prepare('SELECT * FROM sims WHERE id = ? AND user_id = ?').bind(c.req.param('id') ?? '', c.get('user').id).first<SimRow>();
  if (!s) throw new HttpError(404, 'That practice session was not found.'); return s;
}
const turnsOf = async (db: D1Database, simId: string) => (await db.prepare('SELECT seq, speaker, text, cut_off, analysis FROM turns WHERE sim_id = ? ORDER BY seq').bind(simId).all<TurnRow>()).results;
const timeLimit = (s: SimRow, p: StoredPersona) => (p.exerciseId && (s.mode === 'drill' || s.mode === 'delivery') ? EXERCISE[p.exerciseId].minutes * 60 : null);

export const termsOf = (s: Settings): Terms => ({ ezPay: s.ezPay.months && s.ezPay.aprPercent !== null ? `${s.ezPay.aprPercent}% for ${s.ezPay.months} months` : null, ezPayAfter: s.ezPay.after || null, workmanshipYears: s.company.workmanshipYears });
export function monthly(price: number, ez: Pick<Settings['ezPay'], 'months' | 'aprPercent'>): number | null {
  if (!ez.months || ez.aprPercent === null) return null; const r = ez.aprPercent / 1200;
  return Math.round(r === 0 ? price / ez.months : (price * r) / (1 - (1 + r) ** -ez.months));
}
function packages(p: Persona, s: Settings): PackageOption[] {
  const mk = (tier: PackageOption['tier'], contents: string, price: number) => ({ tier, contents, price, monthly: monthly(price, s.ezPay) });
  return [mk('Best', 'Timberline UHDZ, full GAF system, premium add-on', p.prices.best), mk('Better', 'Timberline UHDZ, full GAF system', p.prices.better), mk('Good', 'Timberline HDZ, full GAF system', p.prices.good)];
}
/** Exercises set after the inspection, when the rep already has notes and photos in hand. */
const seenRoof = (mode: Mode, exerciseId?: string) => mode === 'objection' || (mode === 'drill' && !['three_questions', 'dig_deeper', 'decision_makers'].includes(exerciseId ?? ''));
async function view(c: Ctx, s: SimRow, settings: Settings): Promise<SimView> {
  const p = JSON.parse(s.persona) as StoredPersona, st = JSON.parse(s.state) as SimState; const ex = p.exerciseId ? EXERCISE[p.exerciseId] : null;
  const afterVisit = seenRoof(s.mode, ex?.id);
  // The hidden profile, trust and buying state never leave the server while a session is running.
  return {
    id: s.id, mode: s.mode, title: s.scenario_title, difficulty: s.difficulty, status: s.status, outcome: s.outcome, startedAt: s.started_at, gender: p.gender, assignmentId: s.assignment_id,
    briefing: { ...p.briefing, setup: s.mode === 'objection' ? 'You’ve finished the inspection and shown the photos. They’ve just seen the price for the Better package.' : undefined },
    stagesOpen: { inspected: st.inspected && s.mode === 'appointment', halftime: st.halftime && s.mode === 'appointment' },
    fieldNotes: (s.mode === 'appointment' && st.inspected) || afterVisit ? p.fieldNotes : null, packages: (s.mode === 'appointment' && st.halftime) || afterVisit ? packages(p, settings) : null, terms: termsOf(settings),
    turns: (await turnsOf(c.env.DB, s.id)).map((t) => ({ seq: t.seq, speaker: t.speaker, text: t.text, cutOff: !!t.cut_off })),
    timeLimit: timeLimit(s, p), instructions: ex?.instructions ?? null, monologueLimit: s.mode === 'delivery' ? 240 : MONOLOGUE_LIMIT[s.difficulty], voice: settings.voice === 'deepgram' && c.env.DEEPGRAM_API_KEY ? 'deepgram' : 'browser',
  };
}

export function toMessages(turns: { speaker: string; text: string; cut_off?: number }[]): ChatMessage[] {
  const out: ChatMessage[] = [{ role: 'user', content: '[The conversation begins.]' }];
  for (const t of turns) {
    const role = t.speaker === 'homeowner' ? 'assistant' : 'user'; const text = t.speaker === 'event' ? `[${t.text}]` : t.text;
    const last = out[out.length - 1]; if (last.role === role) last.content += `\n${text}`; else out.push({ role, content: text });
  }
  return out;
}

/** One exchange at a time per session. Waits briefly for the previous exchange to settle. */
async function lock(db: D1Database, simId: string, status: string, ms: number) {
  for (let i = 0; i < 48; i++) {
    const r = await db.prepare('UPDATE sims SET busy_until = ?1 WHERE id = ?2 AND status = ?3 AND busy_until < ?4 RETURNING id').bind(now() + ms, simId, status, now()).first(); if (r) return;
    const s = await db.prepare('SELECT status FROM sims WHERE id = ?').bind(simId).first<{ status: string }>(); if (s?.status !== status) throw new HttpError(409, 'This session has already ended.');
    await new Promise((f) => setTimeout(f, 250));
  }
  throw new HttpError(409, 'Still working on the last exchange. Try again in a moment.');
}
const unlock = (db: D1Database, simId: string) => db.prepare('UPDATE sims SET busy_until = 0 WHERE id = ?').bind(simId).run();

function sse(c: Ctx, run: (send: (event: string, data: unknown) => void) => Promise<void>) {
  const ts = new TransformStream<Uint8Array, Uint8Array>(undefined, { highWaterMark: 256 }); const w = ts.writable.getWriter(); let open = true;
  const send = (event: string, data: unknown) => { if (open) w.write(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)).catch(() => { open = false; }); };
  const job = run(send).catch((e) => { if (!(e instanceof HttpError)) console.error('stream_failed', e); send('error', { message: e?.message && (e.kind || e instanceof HttpError) ? e.message : 'Something went wrong. Try again.' }); }).finally(() => { open = false; w.close().catch(() => {}); });
  c.executionCtx.waitUntil(job); // Finish saving even if the browser drops the connection.
  return new Response(ts.readable, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
}
const b64 = (a: Uint8Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');

export const practice = new Hono<App>()
  .get('/options', async (c) => {
    const r = await c.env.DB.prepare('SELECT s.id, s.kind, s.title, s.summary, (SELECT MAX(r.overall) FROM reports r JOIN sims x ON x.id = r.sim_id WHERE x.scenario_id = s.id AND x.user_id = ?1) AS best, (SELECT COUNT(*) FROM sims x WHERE x.scenario_id = s.id AND x.user_id = ?1) AS attempts FROM scenarios s WHERE s.active = 1 ORDER BY s.sort').bind(c.get('user').id).all();
    const open = await c.env.DB.prepare("SELECT id, scenario_title AS title, mode, status, started_at AS startedAt FROM sims WHERE user_id = ? AND status IN ('active','ended') AND started_at > ? ORDER BY started_at DESC LIMIT 5").bind(c.get('user').id, now() - DAY).all();
    return c.json({ scenarios: r.results, unfinished: open.results });
  })
  .post('/', async (c) => {
    const b = await body(c, z.union([z.object({ scenarioId: z.string(), difficulty: z.enum(['beginner', 'intermediate', 'advanced']) }), z.object({ assignmentId: z.string() })]));
    const u = c.get('user'), db = c.env.DB, s = await getSettings(db);
    createLlm(c.env); await checkBudget(db, s);
    await rateLimit(db, `sims:${u.id}`, s.budget.simsPerDay, 86_400, `You’ve reached today’s limit of ${s.budget.simsPerDay} practice sessions.`);
    const seed = crypto.getRandomValues(new Uint32Array(1))[0], r = rng(seed ^ 0x9e3779b9), pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
    let mode: Mode, title: string, scenarioId: string | null = null, assignmentId: string | null = null, difficulty: Difficulty, persona: StoredPersona, opener = '';
    if ('assignmentId' in b) {
      const a = await db.prepare('SELECT id, exercise_id, title FROM assignments WHERE id = ? AND user_id = ?').bind(b.assignmentId, u.id).first<{ id: string; exercise_id: string; title: string }>(); if (!a) throw new HttpError(404, 'That assignment was not found.');
      const ex = EXERCISE[a.exercise_id]; if (!ex) throw new HttpError(404, 'That exercise is no longer available.');
      mode = ex.kind; title = ex.title; assignmentId = a.id; difficulty = ex.difficulty ?? 'intermediate'; opener = ex.openers.length ? pick(ex.openers) : '';
      persona = { ...buildPersona(seed, difficulty, [], { isMoney: ex.money }), setup: ex.situation, exerciseId: ex.id };
      if (ex.kind === 'drill') { persona.objections = opener ? [opener] : []; }
    } else {
      const sc = await db.prepare('SELECT * FROM scenarios WHERE id = ? AND active = 1').bind(b.scenarioId).first<Scenario>(); if (!sc) throw new HttpError(404, 'That scenario is not available.');
      mode = sc.kind; title = sc.title; scenarioId = sc.id; difficulty = b.difficulty;
      const openers = JSON.parse(sc.openers) as string[], concerns = JSON.parse(sc.real_concerns) as string[]; opener = openers.length ? pick(openers) : '';
      const base = buildPersona(seed, difficulty, JSON.parse(sc.archetypes), { objection: sc.kind === 'objection' ? opener || sc.title : undefined, realConcern: concerns.length ? pick(concerns) : undefined, isMoney: !!sc.is_money });
      persona = { ...base, setup: sc.setup + (sc.kind === 'objection' ? ` The price you were shown is $${base.prices.better.toLocaleString('en-US')}.` : '') };
      if (sc.kind === 'objection' && !opener) opener = sc.title;
    }
    const simId = id(), state = initialState(persona, difficulty, mode);
    const stmts = [db.prepare('INSERT INTO sims (id, user_id, mode, scenario_id, scenario_title, difficulty, persona, state, started_at, assignment_id) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(simId, u.id, mode, scenarioId, title, difficulty, JSON.stringify(persona), JSON.stringify(state), now(), assignmentId)];
    if (opener && mode !== 'delivery') stmts.push(db.prepare("INSERT INTO turns (sim_id, seq, speaker, text, input, created_at) VALUES (?,1,'homeowner',?,'script',?)").bind(simId, opener, now()));
    await db.batch(stmts); return c.json({ id: simId });
  })
  .get('/:id', async (c) => c.json(await view(c, await ownSim(c), await getSettings(c.env.DB))))

  // The clock starts when the rep knocks, not while they read the briefing.
  .post('/:id/begin', async (c) => {
    const s = await ownSim(c); await c.env.DB.prepare("UPDATE sims SET started_at = ? WHERE id = ? AND status = 'active' AND NOT EXISTS (SELECT 1 FROM turns WHERE sim_id = sims.id AND speaker = 'rep')").bind(now(), s.id).run(); return c.json({ ok: true });
  })
  .post('/:id/speech', async (c) => {
    const s = await ownSim(c); if (s.status !== 'active') throw new HttpError(409, 'This session has already ended.');
    const type = (c.req.header('content-type') ?? '').split(';')[0]; if (!['audio/wav', 'audio/webm', 'audio/mp4', 'audio/ogg'].includes(type)) throw new HttpError(400, 'That audio format is not supported.');
    const voice = createVoice(c.env); if (!voice) throw new HttpError(503, 'Speech recognition is not connected. You can type instead.');
    const u = c.get('user'); await rateLimit(c.env.DB, `stt:${u.id}`, 60, 60);
    const r = await voice.transcribe(await c.req.arrayBuffer(), type);
    c.executionCtx.waitUntil(recordUsage(c.env.DB, { userId: u.id, simId: s.id, engine: 'speech_in', model: 'nova-3', units: r.seconds, costUsd: r.costUsd, ms: r.ms }));
    return c.json({ text: r.text, confidence: r.confidence });
  })
  .get('/:id/turns/:seq/audio', async (c) => {
    const s = await ownSim(c), u = c.get('user'); await rateLimit(c.env.DB, `tts:${u.id}`, 40, 60);
    const t = await c.env.DB.prepare("SELECT text FROM turns WHERE sim_id = ? AND seq = ? AND speaker = 'homeowner'").bind(s.id, Number(c.req.param('seq'))).first<{ text: string }>(); if (!t) throw new HttpError(404, 'Not found.');
    const voice = createVoice(c.env); if (!voice) throw new HttpError(503, 'The homeowner’s voice is not connected.'); const p = JSON.parse(s.persona) as StoredPersona, v = voiceFor(p.gender, p.voice);
    const r = await voice.speak(t.text, v); c.executionCtx.waitUntil(recordUsage(c.env.DB, { userId: u.id, simId: s.id, engine: 'speech_out', model: v, units: t.text.length, costUsd: r.costUsd, ms: r.ms }));
    return new Response(r.audio, { headers: { 'content-type': `audio/pcm;rate=${PCM_RATE}` } });
  })

  .post('/:id/action', async (c) => {
    const s = await ownSim(c); const b = await body(c, z.object({ action: z.enum(['inspect', 'halftime', 'show_photo']), photoId: z.string().optional() }));
    const after = seenRoof(s.mode, (JSON.parse(s.persona) as StoredPersona).exerciseId); if (s.mode !== 'appointment' && !(after && b.action === 'show_photo')) throw new HttpError(400, 'That is only available in a full appointment.');
    await lock(c.env.DB, s.id, 'active', 15_000);
    try {
      const f = await ownSim(c), p = JSON.parse(f.persona) as StoredPersona, st = JSON.parse(f.state) as SimState; let text: string;
      if (b.action === 'inspect') { if (st.inspected) throw new HttpError(400, 'You’ve already done the inspection.'); st.inspected = true; st.stage = 'inspection'; text = 'The rep spends about twenty minutes on the roof and in the attic, then comes back inside.'; }
      else if (b.action === 'halftime') { if (!st.inspected) throw new HttpError(400, 'Inspect the roof before you build options.'); if (st.halftime) throw new HttpError(400, 'You’ve already stepped out.'); st.halftime = true; st.stage = 'halftime'; text = 'The rep steps out to their truck for a few minutes to put options together, then comes back in with an iPad and some samples.'; }
      else { const ph = p.fieldNotes.photos.find((x) => x.id === b.photoId); if (!(st.inspected || after) || !ph) throw new HttpError(400, 'That photo is not available.'); st.photosShown.push(ph.id); text = `The rep turns the iPad toward you and shows a photo of your roof: ${ph.title}. ${ph.note}`; }
      if (!st.stages.includes(st.stage)) st.stages.push(st.stage);
      const seq = ((await c.env.DB.prepare('SELECT MAX(seq) AS n FROM turns WHERE sim_id = ?').bind(s.id).first<{ n: number | null }>())!.n ?? 0) + 1;
      await c.env.DB.batch([c.env.DB.prepare("INSERT INTO turns (sim_id, seq, speaker, text, input, created_at) VALUES (?,?,'event',?,'action',?)").bind(s.id, seq, text, now()), c.env.DB.prepare('UPDATE sims SET state = ? WHERE id = ?').bind(JSON.stringify(st), s.id)]);
    } finally { await unlock(c.env.DB, s.id); }
    return c.json(await view(c, await ownSim(c), await getSettings(c.env.DB)));
  })

  .post('/:id/turn', async (c) => {
    const b = await body(c, z.object({ text: z.string().trim().min(1).max(4000), input: z.enum(['voice', 'text']), wantAudio: z.boolean(), cutOff: z.boolean().optional(), heardSentences: z.number().int().min(0).max(50).optional() }));
    // The rep is waiting to hear a reply, so everything that can happen at once does.
    const db = c.env.DB, u = c.get('user'); const [first, settings, spent] = await Promise.all([ownSim(c), getSettings(db), monthSpend(db), rateLimit(db, `turn:${u.id}`, 40, 60)]); withinBudget(settings, spent);
    const limit = timeLimit(first, JSON.parse(first.persona)); if (limit && now() - first.started_at > (limit + 60) * 1000) throw new HttpError(409, 'Time is up. End the exercise to see your score.');
    const llm = first.mode === 'delivery' ? null : createLlm(c.env); await lock(db, first.id, 'active', 90_000);
    return sse(c, async (send) => {
      try {
        const [row, turns, behaviorNotes] = await Promise.all([db.prepare('SELECT * FROM sims WHERE id = ?').bind(first.id).first<SimRow>(), turnsOf(db, first.id), approvedText(db, 'homeowner_behavior', 4000)]);
        const sim = row!, p = JSON.parse(sim.persona) as StoredPersona, st = JSON.parse(sim.state) as SimState;
        const writes: D1PreparedStatement[] = []; const prev = turns.findLast((t) => t.speaker === 'homeowner');
        // If the rep talked over the homeowner, remember only what they let them say.
        if (b.heardSentences !== undefined && prev && turns[turns.length - 1] === prev) {
          const all = takeSentences(prev.text + ' ', true).sentences; if (b.heardSentences < all.length) { prev.text = (all.slice(0, b.heardSentences).join(' ') + ' —').trim(); prev.cut_off = 1; writes.push(db.prepare('UPDATE turns SET text = ?, cut_off = 1 WHERE sim_id = ? AND seq = ?').bind(prev.text, sim.id, prev.seq)); }
        }
        const repSeq = (turns.at(-1)?.seq ?? 0) + 1; const rep: TurnRow = { seq: repSeq, speaker: 'rep', text: b.text + (b.cutOff ? ' —' : ''), cut_off: b.cutOff ? 1 : 0, analysis: null };
        const insert = (t: { seq: number; speaker: string; text: string; cut?: number; input: string }) => db.prepare('INSERT INTO turns (sim_id, seq, speaker, text, input, cut_off, created_at) VALUES (?,?,?,?,?,?,?)').bind(sim.id, t.seq, t.speaker, t.text, t.input, t.cut ?? 0, now());
        if (!llm) { await db.batch([...writes, insert({ ...rep, input: b.input, cut: rep.cut_off })]); send('done', { repSeq, seq: null }); return; }

        const voice = b.wantAudio && settings.voice === 'deepgram' ? createVoice(c.env) : null, voiceId = voiceFor(p.gender, p.voice);
        const system = systemPrompt(p, sim.difficulty, { mode: sim.mode, setup: p.setup, behaviorNotes, terms: termsOf(settings) });
        const messages: ChatMessage[] = [...toMessages([...turns, rep]), { role: 'system', content: liveDirective(st, sim.difficulty, !!b.cutOff) }];
        let buf = ''; const spoken: string[] = []; const audio: Promise<unknown>[] = []; let voiceDown = false;
        const say = (raw: string) => {
          const text = cleanSpeech(raw, [p.name, p.partner ?? '']); if (!text) return; const i = spoken.push(text) - 1; send('text', { i, text }); if (!voice) return;
          audio.push(voice.speak(text, voiceId).then(async (r) => { try { for await (const x of pieces(r.audio)) send('audio', { i, data: b64(x) }); } finally { send('audio', { i, end: true }); } return recordUsage(db, { userId: u.id, simId: sim.id, engine: 'speech_out', model: voiceId, units: text.length, costUsd: r.costUsd, ms: r.ms }); }).catch((e) => { console.error('tts_failed', e); send('audio', { i, end: true }); if (!voiceDown) { voiceDown = true; send('notice', { message: 'The homeowner’s voice dropped out. Using your browser’s voice for now.' }); } }));
        };
        let r: Awaited<ReturnType<typeof llm.stream>>;
        try { r = await llm.stream({ model: settings.models.homeowner, effort: effortOf(settings.models.homeownerEffort), system, messages, maxTokens: 4000 }, (d) => { buf += d; const x = takeSentences(buf); buf = x.rest; x.sentences.forEach(say); }); }
        catch (e) { await recordUsage(db, { userId: u.id, simId: sim.id, engine: 'homeowner', model: settings.models.homeowner, ok: false }); throw e; }
        if (buf.trim()) say(buf); if (!spoken.length) say('Sorry, say that again?');
        const reply = spoken.join(' '), seq = repSeq + 1;
        await db.batch([...writes, insert({ ...rep, input: b.input, cut: rep.cut_off }), insert({ seq, speaker: 'homeowner', text: reply, input: 'ai' })]);
        send('done', { repSeq, seq }); await recordUsage(db, { userId: u.id, simId: sim.id, engine: 'homeowner', ...r.usage });

        // Read the exchange and move the homeowner's state while their reply is still being heard.
        try {
          const recent = [...turns.slice(-8), rep, { speaker: 'homeowner', text: reply }].map((t) => ({ speaker: t.speaker, text: t.text }));
          const d = await readExchange(llm, { model: settings.models.director, effort: effortOf(settings.models.directorEffort), persona: p, state: st, recent }); await recordUsage(db, { userId: u.id, simId: sim.id, engine: 'director', ...d.usage });
          const next = applyRead(st, d.read, sim.difficulty, p.hidden.length);
          await db.batch([db.prepare('UPDATE sims SET state = ?, outcome = ? WHERE id = ?').bind(JSON.stringify(next), next.outcome, sim.id), db.prepare('UPDATE turns SET analysis = ? WHERE sim_id = ? AND seq = ?').bind(JSON.stringify({ trust: next.trust, value: next.value, patience: next.patience, signals: next.lastSignals }), sim.id, repSeq)]);
          if (next.outcome && next.outcome !== st.outcome) send('outcome', { outcome: next.outcome });
        } catch (e) { console.error('director_failed', e); } // The conversation goes on with the last known state.
        await Promise.all(audio);
      } finally { await unlock(db, first.id); }
    });
  })

  .post('/:id/end', async (c) => {
    const s = await ownSim(c); const b = await body(c, z.object({ followupNote: z.string().trim().max(2000).optional() }));
    if (s.status === 'scored' || s.status === 'too_short') return c.json({ status: s.status });
    if (s.status === 'active') await lock(c.env.DB, s.id, 'active', 5_000);
    const t = now(); await c.env.DB.prepare("UPDATE sims SET status = 'ended', ended_at = COALESCE(ended_at, ?1), seconds = COALESCE(seconds, ?2), followup_note = COALESCE(?3, followup_note), busy_until = 0 WHERE id = ?4").bind(t, Math.min(7200, Math.round((t - s.started_at) / 1000)), b.followupNote || null, s.id).run();
    return c.json({ status: 'ended' });
  })
  .post('/:id/score', async (c) => {
    const s0 = await ownSim(c), db = c.env.DB, u = c.get('user');
    const existing = await db.prepare('SELECT id FROM reports WHERE sim_id = ?').bind(s0.id).first<{ id: string }>(); if (existing) return sse(c, async (send) => send('report', { id: existing.id }));
    const settings = await getSettings(db), llm = createLlm(c.env); await rateLimit(db, `score:${u.id}`, 10, 300); await lock(db, s0.id, 'ended', 240_000);
    return sse(c, async (send) => {
      const beat = setInterval(() => send('progress', {}), 5000);
      try {
        const sim = (await db.prepare('SELECT * FROM sims WHERE id = ?').bind(s0.id).first<SimRow>())!; const p = JSON.parse(sim.persona) as StoredPersona, st = JSON.parse(sim.state) as SimState; const rows = await turnsOf(db, sim.id);
        const turns: EvalTurn[] = rows.map((t) => ({ seq: t.seq, speaker: t.speaker, text: t.text })), repTurns = turns.filter((t) => t.speaker === 'rep').length;
        if (repTurns < MIN_REP_TURNS[sim.mode]) { await db.prepare("UPDATE sims SET status = 'too_short' WHERE id = ?").bind(sim.id).run(); send('too_short', { need: MIN_REP_TURNS[sim.mode], had: repTurns }); return; }
        const ex = p.exerciseId ? EXERCISE[p.exerciseId] : null; const criteria: Criterion[] = ex ? exerciseCriteria(ex.focus) : criteriaFor(sim.mode, p.moneyIssue);
        const passages = await search(db, `${sim.scenario_title} ${criteria.map((x) => x.label).join(' ')}`, ['training', 'product', 'policy'], 7); const rubric = await approvedText(db, 'rubric', 5000);
        const input = evaluatorInput({ title: sim.scenario_title, difficulty: sim.difficulty, persona: p, state: st, turns, followupNote: sim.followup_note, reference: [rubric, forPrompt(passages)].filter(Boolean).join('\n\n'), instructions: ex?.instructions, terms: termsOf(settings) });
        const { evaluation, usage } = await evaluate(llm, { model: settings.models.evaluator, effort: effortOf(settings.models.evaluatorEffort), criteria, mode: sim.mode, input }); await recordUsage(db, { userId: u.id, simId: sim.id, engine: 'evaluator', ...usage });
        const curve: ReportDetail['curve'] = rows.flatMap((t) => { if (!t.analysis) return []; const a = JSON.parse(t.analysis) as { trust: number; signals: (keyof typeof SIGNALS)[] }; const top = [...a.signals].sort((x, y) => Math.abs(SIGNALS[y].trust) - Math.abs(SIGNALS[x].trust))[0]; return [{ turn: t.seq, trust: a.trust, label: top ? `You ${SIGNALS[top].say.replace('the homeowner', 'them').replace('this homeowner', 'them')}` : '' }]; });
        const { detail, overall } = buildReport({ criteria, evaluation, turns, state: st, weights: settings.weights, mode: sim.mode, followupNote: sim.followup_note, title: sim.scenario_title, seconds: sim.seconds ?? 0, curve, persona: p, model: settings.models.evaluator });
        const reportId = id(), t = now(); const writes: D1PreparedStatement[] = [];
        if (sim.assignment_id) {
          const a = await db.prepare('SELECT pass_score, best, baseline FROM assignments WHERE id = ?').bind(sim.assignment_id).first<{ pass_score: number; best: number | null; baseline: number | null }>();
          if (a) { const done = overall >= a.pass_score; writes.push(db.prepare('INSERT INTO assignment_attempts (id, assignment_id, sim_id, score, seconds, detail, created_at) VALUES (?,?,?,?,?,?,?)').bind(id(), sim.assignment_id, sim.id, overall, sim.seconds ?? 0, evaluation.summary, t), db.prepare("UPDATE assignments SET attempts = attempts + 1, seconds = seconds + ?1, best = MAX(COALESCE(best, 0), ?2), status = CASE WHEN ?3 = 1 THEN 'done' ELSE status END, completed_at = CASE WHEN ?3 = 1 THEN COALESCE(completed_at, ?4) ELSE completed_at END WHERE id = ?5").bind(sim.seconds ?? 0, overall, done ? 1 : 0, t, sim.assignment_id)); }
        } else {
          const hist = await db.prepare('SELECT id, exercise_id AS exerciseId, status, best, pass_score AS passScore, completed_at AS completedAt, attempts, source, created_at FROM assignments WHERE user_id = ? ORDER BY created_at DESC LIMIT 60').bind(u.id).all<History & { id: string; attempts: number; source: string }>();
          const pick = pickExercise(detail.criteria, settings.weights, hist.results, t);
          if (pick) {
            const open = hist.results.find((h) => h.status === 'open' && h.exerciseId === pick.exercise.id); const aid = open?.id ?? id(); const e = pick.exercise; const due = t + settings.assignments.dueDays * DAY;
            if (open) writes.push(db.prepare("UPDATE assignments SET why = CASE WHEN source = 'auto' THEN ? ELSE why END, due_at = MAX(COALESCE(due_at, 0), ?) WHERE id = ?").bind(pick.why, due, aid));
            else writes.push(db.prepare("INSERT INTO assignments (id, user_id, source, source_report_id, exercise_id, title, instructions, why, minutes, pass_score, baseline, due_at, created_at) VALUES (?,?,'auto',?,?,?,?,?,?,?,?,?,?)").bind(aid, u.id, reportId, e.id, e.title, e.instructions, pick.why, e.minutes, settings.assignments.passScore, pick.baseline, due, t));
            // Keep the list short: the oldest untouched automatic assignments give way to newer needs.
            const stale = hist.results.filter((h) => h.status === 'open' && h.source === 'auto' && h.attempts === 0 && h.id !== aid).slice(Math.max(0, settings.assignments.maxOpen - 1)); stale.forEach((h) => writes.push(db.prepare('DELETE FROM assignments WHERE id = ?').bind(h.id)));
            detail.next = { title: e.title, reason: pick.why, assignmentId: aid };
          }
          detail.categories.forEach((k) => { if (k.score !== null) writes.push(db.prepare('INSERT INTO category_scores (report_id, user_id, category, score, created_at) VALUES (?,?,?,?,?)').bind(reportId, u.id, k.id, k.score, t)); });
        }
        await db.batch([db.prepare('INSERT INTO reports (id, sim_id, user_id, mode, difficulty, overall, detail, created_at) VALUES (?,?,?,?,?,?,?,?)').bind(reportId, sim.id, u.id, sim.mode, sim.difficulty, overall, JSON.stringify(detail), t), ...writes, db.prepare("UPDATE sims SET status = 'scored' WHERE id = ?").bind(sim.id)]);
        if (ex) { const linked = await db.prepare("SELECT id FROM paths WHERE active = 1 AND json_extract(practice, '$.exercise') = ?").bind(ex.id).all<{ id: string }>(); for (const l of linked.results) await certify(db, u.id, l.id, settings.certification.quizPass, t); }
        send('report', { id: reportId });
      } finally { clearInterval(beat); await unlock(db, s0.id); }
    });
  });
