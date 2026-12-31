/** Language model adapter. Engines depend on `Llm`; only this file knows about a vendor. */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';

export type Effort = 'low' | 'medium' | 'high';
export interface Usage { model: string; input: number; output: number; cacheRead: number; cacheWrite: number; costUsd: number; ms: number }
export interface ChatMessage { role: 'user' | 'assistant' | 'system'; content: string }
export interface Llm {
  stream(o: { model: string; effort: Effort; system: string; messages: ChatMessage[]; maxTokens: number; signal?: AbortSignal }, onText: (delta: string) => void): Promise<{ text: string; usage: Usage }>;
  structured<T extends z.ZodType>(o: { model: string; effort: Effort; system: string; messages: ChatMessage[]; maxTokens: number; schema: T }): Promise<{ value: z.infer<T>; usage: Usage }>;
}
export class LlmError extends Error { constructor(public kind: 'not_configured' | 'auth' | 'busy' | 'refused' | 'bad_output' | 'unavailable', message: string) { super(message); } }

/** USD per million tokens: input, output, cache read, cache write. Checked 2026-12. Update when prices change. */
export const PRICES: Record<string, [number, number, number, number]> = {
  'claude-opus-5-6': [4, 20, 0.2, 5], 'claude-sonnet-5-6': [2, 10, 0.1, 2.5], 'claude-haiku-5-5': [0.1, 0.5, 0.01, 0.125],
};
export const MODEL_CHOICES = Object.keys(PRICES);

export function priceTokens(model: string, input: number, output: number, cacheRead: number, cacheWrite: number): number {
  const p = PRICES[model] ?? PRICES['claude-opus-5-6'];
  return (input * p[0] + output * p[1] + cacheRead * p[2] + cacheWrite * p[3]) / 1e6;
}

export function createLlm(env: { ANTHROPIC_API_KEY?: string; ANTHROPIC_BASE_URL?: string }): Llm {
  if (!env.ANTHROPIC_API_KEY) throw new LlmError('not_configured', 'The AI homeowner is not connected. An administrator needs to add the Claude API key.');
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 2, timeout: 120_000 });
  // Refused requests are retried server-side on a fallback model chosen by the API.
  const fallback = (model: string) => (model.startsWith('claude-haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const });
  const usageOf = (model: string, u: Anthropic.Beta.BetaUsage, t0: number): Usage => {
    const cr = u.cache_read_input_tokens ?? 0, cw = u.cache_creation_input_tokens ?? 0;
    return { model, input: u.input_tokens, output: u.output_tokens, cacheRead: cr, cacheWrite: cw, costUsd: priceTokens(model, u.input_tokens, u.output_tokens, cr, cw), ms: Date.now() - t0 };
  };
  const base = (o: { model: string; effort: Effort; system: string; messages: ChatMessage[]; maxTokens: number }) => ({
    model: o.model, max_tokens: o.maxTokens, thinking: { type: 'adaptive' as const }, ...fallback(o.model),
    system: [{ type: 'text' as const, text: o.system, cache_control: { type: 'ephemeral' as const } }],
    messages: withCachePoint(o.messages),
  });
  return {
    async stream(o, onText) {
      const t0 = Date.now();
      try {
        const s = client.beta.messages.stream({ ...base(o), output_config: { effort: o.effort } }, { signal: o.signal });
        s.on('text', (d) => onText(d));
        const m = await s.finalMessage();
        if (m.stop_reason === 'refusal') throw new LlmError('refused', 'The homeowner could not respond to that. Try saying it another way.');
        return { text: m.content.map((b) => (b.type === 'text' ? b.text : '')).join(''), usage: usageOf(o.model, m.usage, t0) };
      } catch (e) { throw translate(e); }
    },
    async structured(o) {
      const t0 = Date.now();
      try {
        // Streaming keeps long evaluations from hitting HTTP timeouts.
        const s = client.beta.messages.stream({ ...base(o), output_config: { effort: o.effort, format: betaZodOutputFormat(o.schema) } });
        const m = await s.finalMessage();
        if (m.stop_reason === 'refusal') throw new LlmError('refused', 'The AI declined to review this conversation.');
        if (m.stop_reason !== 'end_turn') throw new LlmError('bad_output', `The AI response was incomplete (${m.stop_reason}).`);
        const text = m.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
        const parsed = o.schema.safeParse(JSON.parse(text));
        if (!parsed.success) throw new LlmError('bad_output', 'The AI response did not match the expected shape.');
        return { value: parsed.data as never, usage: usageOf(o.model, m.usage, t0) };
      } catch (e) { throw translate(e); }
    },
  };
}

/** Cache everything up to the last assistant turn. What follows (new rep turn, live state) changes every time. */
function withCachePoint(messages: ChatMessage[]): Anthropic.Beta.BetaMessageParam[] {
  let last = -1; messages.forEach((m, i) => { if (m.role === 'assistant') last = i; });
  return messages.map((m, i) => (i === last ? { role: m.role, content: [{ type: 'text', text: m.content, cache_control: { type: 'ephemeral' } }] } : { role: m.role, content: m.content })) as Anthropic.Beta.BetaMessageParam[];
}

function translate(e: unknown): LlmError {
  if (e instanceof LlmError) return e;
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new LlmError('auth', 'The Claude API key was rejected. An administrator needs to check it.');
  if (e instanceof Anthropic.RateLimitError) return new LlmError('busy', 'The AI is busy. Wait a few seconds and try again.');
  if (e instanceof SyntaxError) return new LlmError('bad_output', 'The AI response could not be read.');
  if (e instanceof Anthropic.APIError) { console.error('llm_api_error', e.status, e.message); return new LlmError('unavailable', 'The AI service returned an error. Try again in a moment.'); }
  console.error('llm_error', e); return new LlmError('unavailable', 'Could not reach the AI service. Try again in a moment.');
}
