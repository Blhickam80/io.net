import { describe, expect, it } from 'vitest';
import { Detector, toWav } from '../src/voice.ts';

const run = (d: Detector, rms: number, ms: number, guard = false) => { const out: string[] = []; for (let t = 0; t < ms; t += 20) { const e = d.push(rms, 20, guard); if (e) out.push(e); } return out; };
describe('speech detection', () => {
  it('starts on speech and stops after a real pause, not a breath', () => { const d = new Detector(); expect(run(d, 0.003, 1000)).toEqual([]); expect(run(d, 0.08, 600)).toEqual(['start']); expect(run(d, 0.003, 700)).toEqual([]); expect(run(d, 0.08, 400)).toEqual([]); expect(run(d, 0.003, 1300)).toEqual(['stop']); });
  it('ignores clicks and steady background noise', () => { const d = new Detector(); expect(run(d, 0.2, 60)).toEqual([]); run(d, 0.003, 200); expect(run(d, 0.009, 4000)).toEqual([]); });
  it('needs a clearer voice to interrupt while the homeowner is talking', () => { const d = new Detector(); expect(run(d, 0.025, 800, true)).toEqual([]); expect(run(d, 0.09, 400, true)).toEqual(['start']); });
  it('writes a 16 kHz mono WAV', async () => { const b = await toWav([new Float32Array(48_000).fill(0.5)], 48_000).arrayBuffer(); const v = new DataView(b); expect(v.getUint32(24, true)).toBe(16_000); expect(b.byteLength).toBe(44 + 32_000); expect(v.getInt16(1000, true)).toBeCloseTo(0.5 * 0x7fff, -1); });
});
