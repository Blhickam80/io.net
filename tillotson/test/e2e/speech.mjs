/** Test speech from the real service, as a WAV with quiet on both sides. */
export async function speech(text, { before = 0, after = 0 } = {}) {
  const r = await fetch('https://api.deepgram.com/v1/speak?model=aura-2-orion-en&encoding=linear16&sample_rate=16000&container=none', { method: 'POST', headers: { authorization: `Token ${process.env.DEEPGRAM_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ text }) }); if (!r.ok) throw new Error(`speech ${r.status}`);
  const pcm = Buffer.concat([Buffer.alloc(before * 32_000), Buffer.from(await r.arrayBuffer()), Buffer.alloc(after * 32_000)]), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(16_000, 24); h.writeUInt32LE(32_000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40); return Buffer.concat([h, pcm]);
}
