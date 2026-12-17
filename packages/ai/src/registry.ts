import { AnthropicProvider } from './providers/anthropic';
import { OpenAIProvider } from './providers/openai';
import { GeminiProvider } from './providers/gemini';
import type { Credential, ProviderId, ChatProvider } from './types';
export function provider(c: Credential): ChatProvider {
  const adapters = { anthropic: AnthropicProvider, google: GeminiProvider, openai: OpenAIProvider };
  return new adapters[c.id](c);
}
export function selectProviders(keys: Credential[], order: ProviderId[], preferred: ProviderId | 'auto') {
  const ids = [...new Set(preferred === 'auto' ? order : [preferred, ...order])];
  const configured = ids.flatMap((id) => keys.filter((k) => k.id === id).slice(0, 1));
  if (preferred !== 'auto' && configured[0]?.id !== preferred) return [];
  return configured.slice(0, 2).map(provider);
}
export async function verify(c: Credential) {
  for await (const event of provider(c).stream({
    system: 'Reply OK',
    messages: [{ role: 'user', content: 'Test' }],
    tools: [],
    maxOutputTokens: 64,
    signal: AbortSignal.timeout(12000),
  })) {
    if (event.type === 'delta' || event.type === 'usage') return true;
  }
  return false;
}
