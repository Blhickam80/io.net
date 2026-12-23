import { describe, expect, it } from 'vitest';
import { Detector, Resampler, toWav } from '../src/voice.ts';

const run = (d: Detector, rms: number, ms: number, guard = false) => { const out: string[] = []; for (let t = 0; t < ms; t += 20) { const e = d.push(rms, 20, guard); if (e) out.push(e); } return out; };
describe('speech detection', () => {
  it('starts on speech and stops after a real pause, not a breath', () => { const d = new Detector(); expect(run(d, 0.003, 1000)).toEqual([]); expect(run(d, 0.08, 600)).toEqual(['start']); expect(run(d, 0.003, 700)).toEqual([]); expect(run(d, 0.08, 400)).toEqual([]); expect(run(d, 0.003, 1300)).toEqual(['stop']); });
  it('ignores clicks and steady background noise', () => { const d = new Detector(); expect(run(d, 0.2, 60)).toEqual([]); run(d, 0.003, 200); expect(run(d, 0.009, 4000)).toEqual([]); });
  it('needs a clearer voice to interrupt while the homeowner is talking', () => { const d = new Detector(); expect(run(d, 0.025, 800, true)).toEqual([]); expect(run(d, 0.09, 400, true)).toEqual(['start']); });
  it('writes a 16 kHz mono WAV', async () => { const b = await toWav([new Float32Array(48_000).fill(0.5)], 48_000).arrayBuffer(); const v = new DataView(b); expect(v.getUint32(24, true)).toBe(16_000); expect(b.byteLength).toBe(44 + 32_000); expect(v.getInt16(1000, true)).toBeCloseTo(0.5 * 0x7fff, -1); });
  it('converts speech to the speaker’s rate with no break where pieces join', () => {
    const n = 4800, b = new Uint8Array(n * 2), v = new DataView(b.buffer); for (let i = 0; i < n; i++) v.setInt16(i * 2, Math.sin(i / 20) * 20_000, true);
    for (const rate of [44_100, 48_000, 16_000]) { const whole = new Resampler(rate).push(b), r = new Resampler(rate), parts: number[] = []; for (let i = 0; i < b.length; i += 1001) parts.push(...r.push(b.subarray(i, i + 1001))); expect(Math.abs(whole.length - (n * rate) / 24_000)).toBeLessThanOrEqual(2); expect(Math.abs(parts.length - whole.length)).toBeLessThanOrEqual(2); for (let i = 0; i < Math.min(parts.length, whole.length); i++) expect(parts[i]).toBeCloseTo(whole[i], 3); }
  });
});
