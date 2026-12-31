import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { type App, HttpError } from './core.ts';
import { LlmError } from './engines/llm.ts';
import { VoiceError } from './engines/voice.ts';
import { syncContent } from './seed.ts';
import { auth, authenticate } from './routes/auth.ts';
import { practice } from './routes/practice.ts';
import { progress } from './routes/progress.ts';
import { academy } from './routes/academy.ts';
import { drills } from './routes/drills.ts';
import { team } from './routes/team.ts';
import { admin } from './routes/admin.ts';

const app = new Hono<App>();
app.use('/api/*', async (c, next) => {
  // Cookies are SameSite=Lax; this also rejects any cross-site write outright.
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const origin = c.req.header('origin'); const site = c.req.header('sec-fetch-site');
    if ((origin && new URL(origin).host !== new URL(c.req.url).host && new URL(origin).host !== c.req.header('host')) || site === 'cross-site') throw new HttpError(403, 'Cross-site requests are not allowed.');
  }
  await next(); c.header('cache-control', 'no-store'); c.header('x-content-type-options', 'nosniff'); c.header('referrer-policy', 'no-referrer');
});
// After an update, load any changed lessons behind the first few requests, so nobody waits for it.
let current = false;
app.use('/api/*', async (c, next) => {
  await next(); if (current) return;
  c.executionCtx.waitUntil((async () => { try { if (await c.env.DB.prepare('SELECT 1 AS x FROM paths LIMIT 1').first()) current = await syncContent(c.env.DB); } catch (e) { console.error('content update', e); } })());
});
app.use('/api/*', bodyLimit({ maxSize: 6 * 1024 * 1024, onError: () => { throw new HttpError(413, 'That is too large to send.'); } }));
app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/api/auth', auth);
app.use('/api/*', authenticate);
app.route('/api/practice', practice);
app.route('/api/progress', progress);
app.route('/api/academy', academy);
app.route('/api/drills', drills);
app.route('/api/team', team);
app.route('/api/admin', admin);
app.all('/api/*', () => { throw new HttpError(404, 'Not found.'); });
app.onError((e, c) => {
  if (e instanceof HttpError) return c.json({ error: e.message }, e.status);
  if (e instanceof LlmError) return c.json({ error: e.message, kind: e.kind }, 503);
  if (e instanceof VoiceError) return c.json({ error: e.message }, 503);
  console.error('unhandled', c.req.method, c.req.path, e); return c.json({ error: 'Something went wrong on our side. Try again.' }, 500);
});
export default app;
