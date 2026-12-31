/**
 * Runs the real worker, database and web app locally.
 *  - Claude is replaced by a scripted stand-in, so these tests prove the plumbing, not the quality of the AI.
 *    Use `npm run eval:live` with a real key for that.
 *  - Deepgram is the real service when DEEPGRAM_API_KEY is set. Otherwise the voice checks are skipped.
 */
import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
export const SETUP = 'local-setup-code-123'; export const TEST = 'test-link-code-000';
export const HOMEOWNER = 'Well, I hear you. But that is still a lot of money for a roof.';
const listen = (h) => new Promise((r) => { const s = http.createServer(h).listen(0, '127.0.0.1', () => r({ port: s.address().port, close: () => s.close() })); });
const readBody = async (q) => { const c = []; for await (const x of q) c.push(x); return Buffer.concat(c); };
export const control = { homeowner: HOMEOWNER, director: {}, rating: 3, weak: 1, fakeQuotes: false, fail: null, delayMs: 0, calls: [], drillMiss: -1, drillFake: -1, drillFlag: false };

function claude(q) {
  const sys = q.system?.map((s) => s.text).join('\n') ?? ''; const text = q.messages.filter((m) => m.role === 'user').map((m) => (typeof m.content === 'string' ? m.content : m.content.map((c) => c.text).join(''))).join('\n');
  if (sys.startsWith('You are playing a homeowner')) return ['homeowner', control.homeowner];
  if (sys.startsWith('You are a roofing sales rep')) return ['rep', 'What were you expecting it to be, and where did that number come from?'];
  if (sys.startsWith('You observe')) return ['director', JSON.stringify({ signals: ['open_question', 'real_empathy'], stage: 'close', factsRevealed: [0], objectionsRaised: [], objectionsResolved: [], priceStated: false, homeownerAgreedToSign: false, homeownerEndedVisit: false, datedNextStep: false, ...control.director })];
  if (sys.startsWith('You answer questions')) return ['ask', JSON.stringify({ covered: true, answer: 'Ask what they were expecting, then stop talking.', sources: [1] })];
  if (sys.startsWith('You check a typed')) { const n = Number(sys.match(/Return exactly (\d+) steps/)[1]), said = text.match(/<answer>\n([\s\S]*?)\n<\/answer>/)[1]; return ['drill', JSON.stringify({ steps: Array.from({ length: n }, (_, i) => ({ done: i !== control.drillMiss, quote: i === control.drillFake ? 'words nobody wrote here' : said.split(' ').slice(0, 5).join(' '), note: 'A short note.' })), flags: control.drillFlag ? [{ quote: said.split(' ').slice(0, 4).join(' '), text: 'That lowers the price for the same roof.' }] : [], stronger: 'Fair enough. What were you expecting it to be?' })]; }
  if (!sys.startsWith('You evaluate')) throw new Error('unknown prompt');
  const ids = [...sys.split('# Criteria to rate')[1].matchAll(/^- (\w+) \[/gm)].map((m) => m[1]); const rep = [...text.matchAll(/^\[(\d+)\] REP: (.+)$/gm)].map((m) => ({ turn: Number(m[1]), quote: control.fakeQuotes ? 'words nobody ever said in this room' : m[2].split(' ').slice(0, 9).join(' ') }));
  return ['evaluator', JSON.stringify({ criteria: ids.map((id, i) => ({ id, rating: i === control.weak ? 1 : control.rating, evidence: [rep[i % rep.length]], note: 'You asked and then waited.' })), stages: ['prep', 'discovery', 'inspection', 'halftime', 'walkthrough', 'close', 'followup'].map((id, i) => ({ id, status: ['na', 'done', 'done', 'done', 'partial', 'done', 'missed'][i], note: 'What happened in this stage.' })), reasons: ['me', 'tillotson', 'product', 'protection', 'price', 'ezpay', 'today'].map((id, i) => ({ id, status: ['established', 'established', 'partial', 'missed', 'established', 'missed', 'partial'][i], note: 'A short note.' })), sealTheDeal: [1, 1, 0, 0].map((d) => ({ done: !!d, note: 'A short note.' })), understanding: { verdict: 'mixed', note: 'Your questions were yours. The company story sounded read.' }, strengths: [{ text: 'You asked where their number came from.', turn: rep[0].turn }], misses: [{ text: 'You answered before you knew what was bothering them.', turn: rep.at(-1).turn }], rewrites: [{ turn: rep[0].turn, better: 'Fair enough. What were you expecting it to be?', why: 'It gets you their number before you defend yours.' }], compliance: [], executionNote: 'You kept control without pushing.', summary: 'You listened well early. You lost ground when you explained before asking what “too high” meant.' })];
}

export const startClaude = () => listen(async (q, s) => {
    const b = JSON.parse((await readBody(q)).toString()); let kind, text; try { [kind, text] = claude(b); } catch (e) { s.writeHead(400).end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: String(e) } })); return; }
    control.calls.push({ kind, body: b, key: q.headers['x-api-key'] }); if (control.fail === kind) { s.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'stand-in failure' } })); return; }
    s.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = (type, d) => s.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`); if (control.delayMs) await new Promise((r) => setTimeout(r, control.delayMs));
    ev('message_start', { message: { id: 'msg_x', type: 'message', role: 'assistant', model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 900, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }); ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    for (const p of text.match(/[\s\S]{1,24}/g)) ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: p } }); ev('content_block_stop', { index: 0 }); ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 60 } }); ev('message_stop', {}); s.end();
  });

export async function start({ keep = false } = {}) {
  const anthropic = await startClaude();
  const key = process.env.DEEPGRAM_API_KEY; let deepgram = null;
  if (key) deepgram = await listen(async (q, s) => { try { const r = await fetch(`https://api.deepgram.com${q.url}`, { method: q.method, headers: { authorization: `Token ${key}`, 'content-type': q.headers['content-type'] }, body: await readBody(q) }); s.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? '' }).end(Buffer.from(await r.arrayBuffer())); } catch (e) { s.writeHead(502).end(String(e)); } });
  const dir = mkdtempSync(join(tmpdir(), 'tillotson-e2e-')), bin = join(ROOT, 'node_modules/.bin/wrangler'), env = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' };
  execFileSync(bin, ['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dir], { cwd: ROOT, env, stdio: 'pipe' }); const port = 20_000 + Math.floor(Math.random() * 20_000);
  const vars = { ANTHROPIC_API_KEY: 'stand-in', ANTHROPIC_BASE_URL: `http://127.0.0.1:${anthropic.port}`, SETUP_TOKEN: SETUP, TEST_CODE: TEST, ...(deepgram ? { DEEPGRAM_API_KEY: 'relayed', DEEPGRAM_BASE_URL: `http://127.0.0.1:${deepgram.port}` } : {}) };
  const child = spawn(bin, ['dev', '--local', '--port', String(port), '--inspector-port', '0', '--persist-to', dir, ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }); let log = ''; child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`; const stop = () => { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone */ } anthropic.close(); deepgram?.close(); if (!keep) rmSync(dir, { recursive: true, force: true }); };
  for (let i = 0; ; i++) { if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break; if (i > 120 || child.exitCode !== null) { stop(); throw new Error(`The worker did not start.\n${log}`); } await new Promise((r) => setTimeout(r, 250)); }
  return { base, stop, log: () => log, voice: !!deepgram };
}

export function client(base) {
  let cookie = ''; const req = async (method, path, body, o = {}) => { const r = await fetch(`${base}/api${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': o.type ?? 'application/json' } : {}), ...o.headers }, body: body === undefined ? undefined : o.type ? body : JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return r; };
  const json = async (m, p, b, o) => { const r = await req(m, p, b, o); return { status: r.status, body: await r.json().catch(() => null) }; };
  return { req, get: (p, o) => json('GET', p, undefined, o), post: (p, b = {}, o) => json('POST', p, b, o), put: (p, b) => json('PUT', p, b), patch: (p, b) => json('PATCH', p, b), del: (p) => json('DELETE', p), cookie: () => cookie,
    async sse(p, b = {}) { const r = await req('POST', p, b); if (!r.ok) return { status: r.status, body: await r.json(), events: [] }; const t = await r.text(); return { status: 200, events: t.split('\n\n').filter(Boolean).map((x) => ({ event: x.match(/^event: (.+)$/m)[1], data: JSON.parse(x.match(/^data: (.+)$/m)[1]) })) }; } };
}
