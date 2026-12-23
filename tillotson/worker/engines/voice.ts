/** Voice adapter. Speech in, speech out. Swap vendors by implementing `Voice`. */
export interface Voice {
  transcribe(audio: ArrayBuffer, type: string): Promise<{ text: string; confidence: number; seconds: number; costUsd: number; ms: number }>;
  speak(text: string, voiceId: string): Promise<{ audio: ArrayBuffer; costUsd: number; ms: number }>;
}
export class VoiceError extends Error {}

const FEMALE = ['aura-2-thalia-en', 'aura-2-helena-en', 'aura-2-andromeda-en', 'aura-2-cora-en'];
const MALE = ['aura-2-arcas-en', 'aura-2-apollo-en', 'aura-2-aries-en', 'aura-2-orion-en'];
export const voiceFor = (gender: 'f' | 'm', n: number) => { const l = gender === 'f' ? FEMALE : MALE; return l[n % l.length]; };

/** Tillotson and roofing vocabulary the recognizer would otherwise mangle. */
const KEYTERMS = ['Tillotson', 'GAF', 'Timberline', 'EZ Pay', 'I-35', 'CAM5', 'drip edge', 'pipe boot', 'soffit', 'ice and water shield', 'pliability', 'adhesion', 'repairability', 'underlayment', 'employee-owned'];
const STT_PER_MIN = 0.0077, TTS_PER_1K = 0.03;

export function createVoice(env: { DEEPGRAM_API_KEY?: string; DEEPGRAM_BASE_URL?: string }): Voice | null {
  if (!env.DEEPGRAM_API_KEY) return null;
  const base = env.DEEPGRAM_BASE_URL || 'https://api.deepgram.com'; const auth = { authorization: `Token ${env.DEEPGRAM_API_KEY}` };
  return {
    async transcribe(audio, type) {
      const t0 = Date.now();
      const q = new URLSearchParams({ model: 'nova-3', language: 'en-US', smart_format: 'true' }); KEYTERMS.forEach((k) => q.append('keyterm', k));
      const r = await fetch(`${base}/v1/listen?${q}`, { method: 'POST', headers: { ...auth, 'content-type': type }, body: audio, signal: AbortSignal.timeout(15_000) });
      if (!r.ok) { console.error('stt_error', r.status, (await r.text()).slice(0, 300)); throw new VoiceError('Speech recognition is unavailable. You can type instead.'); }
      const j = (await r.json()) as { metadata?: { duration?: number }; results?: { channels?: { alternatives?: { transcript: string; confidence: number }[] }[] } };
      const alt = j.results?.channels?.[0]?.alternatives?.[0]; const seconds = j.metadata?.duration ?? 0;
      return { text: alt?.transcript?.trim() ?? '', confidence: alt?.confidence ?? 0, seconds, costUsd: (seconds / 60) * STT_PER_MIN, ms: Date.now() - t0 };
    },
    async speak(text, voiceId) {
      const t0 = Date.now();
      const r = await fetch(`${base}/v1/speak?model=${encodeURIComponent(voiceId)}&encoding=mp3`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(15_000) });
      if (!r.ok) { console.error('tts_error', r.status, (await r.text()).slice(0, 300)); throw new VoiceError('The homeowner’s voice is unavailable.'); }
      return { audio: await r.arrayBuffer(), costUsd: (text.length / 1000) * TTS_PER_1K, ms: Date.now() - t0 };
    },
  };
}
