/** Browser audio: a microphone that notices when you start and stop talking, and a speaker that plays sentences in order. */
let ctx: AudioContext | null = null;
export async function audioContext() { ctx ??= new AudioContext(); if (ctx.state === 'suspended') await ctx.resume(); return ctx; }

export function toWav(chunks: Float32Array[], from: number, to = 16_000): Blob {
  const n = chunks.reduce((a, c) => a + c.length, 0), all = new Float32Array(n); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  const ratio = Math.max(1, from / to), rate = Math.round(from / ratio), len = Math.floor(n / ratio); const v = new DataView(new ArrayBuffer(44 + len * 2)); const s = (p: number, t: string) => [...t].forEach((ch, i) => v.setUint8(p + i, ch.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, len * 2, true);
  for (let i = 0; i < len; i++) { const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio)); let sum = 0; for (let k = a; k < b; k++) sum += all[k]; v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sum / (b - a))) * 0x7fff, true); }
  return new Blob([v.buffer], { type: 'audio/wav' });
}

/** Speech detection on loudness against a moving noise floor. Pure, so it can be tested without a microphone. */
export class Detector {
  floor = 0.004; talking = false; loud = 0; quiet = 0; spoken = 0;
  constructor(private o = { startMs: 140, stopMs: 1100 }) {}
  /** Returns 'start' or 'stop' at the edges of speech. `guard` raises the bar while the speaker is playing. */
  push(rms: number, ms: number, guard: boolean): 'start' | 'stop' | null {
    const bar = Math.max(this.floor * (guard ? 6 : 3), guard ? 0.035 : 0.011);
    if (!this.talking) {
      if (!guard) this.floor = Math.min(0.03, this.floor * 0.97 + Math.min(rms, this.floor * 3) * 0.03);
      this.loud = rms > bar ? this.loud + ms : 0; if (this.loud >= this.o.startMs * (guard ? 2 : 1)) { this.talking = true; this.quiet = 0; this.spoken = this.loud; return 'start'; } return null;
    }
    this.spoken += ms; this.quiet = rms > bar * 0.7 ? 0 : this.quiet + ms; if (this.quiet >= this.o.stopMs) { this.reset(); return 'stop'; } return null;
  }
  reset() { this.talking = false; this.loud = 0; this.quiet = 0; }
}

export type MicError = 'denied' | 'missing' | 'failed';
export interface MicEvents { onStart(): void; onUtterance(wav: Blob, cutOff: boolean): void; onLevel(level: number): void; onLost(): void }
/** Hands-free by default. In hold mode only what is said between `hold(true)` and `hold(false)` counts. */
export class Mic {
  private stream: MediaStream | null = null; private node: AudioWorkletNode | null = null; private src: MediaStreamAudioSourceNode | null = null;
  private det = new Detector(); private pre: Float32Array[] = []; private rec: Float32Array[] | null = null; private held = false;
  paused = true; guard = false; handsFree = true; limitMs = 90_000;
  constructor(private ev: MicEvents) {}
  async open() {
    if (this.stream) return; if (!navigator.mediaDevices?.getUserMedia) throw 'missing' satisfies MicError;
    const c = await audioContext();
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); }
    catch (e) { const n = (e as DOMException).name; throw (n === 'NotAllowedError' ? 'denied' : n === 'NotFoundError' ? 'missing' : 'failed') satisfies MicError; }
    this.stream.getAudioTracks()[0].addEventListener('ended', () => { this.close(); this.ev.onLost(); });
    await c.audioWorklet.addModule('/capture-worklet.js'); this.src = c.createMediaStreamSource(this.stream); this.node = new AudioWorkletNode(c, 'capture'); this.src.connect(this.node);
    this.node.port.onmessage = (e: MessageEvent<Float32Array>) => this.frame(e.data, c.sampleRate);
  }
  private frame(f: Float32Array, rate: number) {
    let sum = 0; for (const x of f) sum += x * x; const rms = Math.sqrt(sum / f.length), ms = (f.length / rate) * 1000; if (this.paused) { this.ev.onLevel(0); return; }
    this.ev.onLevel(Math.min(1, rms * 9));
    if (this.rec) { this.rec.push(f); if (this.rec.length * ms >= this.limitMs) { this.finish(rate, true); return; } } else { this.pre.push(f); while (this.pre.length * ms > 400) this.pre.shift(); }
    if (!this.handsFree) return; const e = this.det.push(rms, ms, this.guard); if (e === 'start') this.begin(); else if (e === 'stop') this.finish(rate, false);
  }
  private begin() { this.rec = [...this.pre]; this.pre = []; this.ev.onStart(); }
  private finish(rate: number, cutOff: boolean) { const r = this.rec; this.rec = null; this.det.reset(); if (r?.length) this.ev.onUtterance(toWav(r, rate), cutOff); }
  hold(on: boolean) { if (this.handsFree || this.paused || !ctx || on === this.held) return; this.held = on; if (on) this.begin(); else this.finish(ctx.sampleRate, false); }
  pause(p: boolean) { this.paused = p; this.held = false; this.rec = null; this.pre = []; this.det.reset(); }
  close() { this.node?.disconnect(); this.src?.disconnect(); this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.node = null; this.src = null; this.rec = null; }
}

interface Line { text: string; audio: Promise<AudioBuffer | null>; give: (b: AudioBuffer | null) => void }
/** Plays a reply sentence by sentence and reports how much was heard if it gets interrupted. */
export class Speaker {
  private lines: Line[] = []; private total: number | null = null; private wake: (() => void) | null = null; private run = 0; private cur: AudioBufferSourceNode | null = null; private an: AnalyserNode | null = null; private raf = 0;
  heard = 0; playing = false; 
  constructor(private onLevel: (n: number) => void, private gender: 'f' | 'm') {}
  /** Starts a reply. Resolves when it has all been spoken, or false if it was interrupted. */
  async start(useBrowserVoice: boolean): Promise<boolean> {
    this.stop(); const me = ++this.run; this.lines = []; this.total = null; this.heard = 0; this.playing = true;
    for (let i = 0; ; i++) {
      while (i >= this.lines.length && this.total === null && me === this.run) await new Promise<void>((r) => { this.wake = r; });
      if (me !== this.run) return false; if (i >= this.lines.length) break;
      const buf = useBrowserVoice ? null : await this.lines[i].audio; if (me !== this.run) return false; this.heard = i + 1;
      await (buf ? this.play(buf) : this.say(this.lines[i].text)); if (me !== this.run) return false;
    }
    this.playing = false; this.onLevel(0); return true;
  }
  line(i: number, text: string) { let give!: Line['give']; const audio = new Promise<AudioBuffer | null>((r) => { give = r; }); this.lines[i] = { text, audio, give }; this.wake?.(); }
  async audio(i: number, data: string | ArrayBuffer | null) { const l = this.lines[i]; if (!l) return; if (!data) return l.give(null); try { const c = await audioContext(); l.give(await c.decodeAudioData(typeof data === 'string' ? Uint8Array.from(atob(data), (x) => x.charCodeAt(0)).buffer : data)); } catch { l.give(null); } }
  finish() { this.total = this.lines.length; this.wake?.(); }
  /** Lets waiting sentences fall back to the browser voice when no more audio is coming. */
  release() { this.lines.forEach((l) => l.give(null)); }
  private async play(b: AudioBuffer) {
    const c = await audioContext(); if (!this.an) { this.an = c.createAnalyser(); this.an.fftSize = 512; this.an.connect(c.destination); } const an = this.an, s = c.createBufferSource(); s.buffer = b; s.connect(an); this.cur = s; const d = new Float32Array(an.fftSize);
    const tick = () => { an.getFloatTimeDomainData(d); let x = 0; for (const v of d) x += v * v; this.onLevel(Math.min(1, Math.sqrt(x / d.length) * 6)); this.raf = requestAnimationFrame(tick); }; tick();
    await new Promise<void>((r) => { s.onended = () => r(); s.start(); }); cancelAnimationFrame(this.raf); this.onLevel(0);
  }
  private say(text: string) { return new Promise<void>((r) => { if (!('speechSynthesis' in window)) return r(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; const v = speechSynthesis.getVoices().filter((x) => x.lang.startsWith('en')); u.voice = v.find((x) => (this.gender === 'f' ? /samantha|zira|aria|female/i : /alex|david|guy|male/i).test(x.name)) ?? v[0] ?? null; const guard = setTimeout(r, 2500 + text.length * 110); u.onend = u.onerror = () => { clearTimeout(guard); this.onLevel(0); r(); }; u.onboundary = () => this.onLevel(0.3 + Math.random() * 0.4); speechSynthesis.speak(u); }); }
  stop() { this.run++; this.wake?.(); try { this.cur?.stop(); } catch { /* already ended */ } this.cur = null; if ('speechSynthesis' in window) speechSynthesis.cancel(); cancelAnimationFrame(this.raf); this.playing = false; this.onLevel(0); }
}
