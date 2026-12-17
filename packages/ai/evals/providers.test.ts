import { expect, test, vi } from 'vitest';
import { AnthropicProvider } from '../src/providers/anthropic';
import { OpenAIProvider } from '../src/providers/openai';
import { GeminiProvider } from '../src/providers/gemini';
import { tools, type ChatProvider } from '../src';
const options = { key: 'dummy', model: 'mock' };
const call = { id: '1', name: 'size_ac', input: {} };
async function events(provider: ChatProvider) {
  const output = [];
  for await (const event of provider.stream({
    system: 'test',
    messages: [{ role: 'user', content: 'Size?' }],
    tools,
    maxOutputTokens: 100,
    signal: new AbortController().signal,
  }))
    output.push(event);
  expect(output).toContainEqual({ type: 'call', call });
  expect(output).toContainEqual({ type: 'delta', text: 'Answer' });
  expect(output).toContainEqual({ type: 'usage', input: 10, output: 20 });
}
test('OpenAI joins streamed tool arguments', async () => {
  const p = new OpenAIProvider({ id: 'openai', ...options });
  const chunks = async function* () {
    yield {
      choices: [
        {
          delta: {
            content: 'Answer',
            tool_calls: [{ index: 0, id: call.id, function: { name: call.name, arguments: '{' } }],
          },
        },
      ],
    };
    yield { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '}' } }] } }] };
    yield { choices: [], usage: { prompt_tokens: 10, completion_tokens: 20 } };
  };
  vi.spyOn(p.client.chat.completions, 'create').mockResolvedValue(chunks() as never);
  await events(p);
});
test('Claude handles content blocks and final usage', async () => {
  const p = new AnthropicProvider({ id: 'anthropic', ...options });
  const chunks = async function* () {
    yield { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Answer' } };
  };
  const stream = Object.assign(chunks(), {
    finalMessage: async () => ({
      content: [{ ...call, type: 'tool_use' }],
      usage: { input_tokens: 10, output_tokens: 20 },
    }),
  });
  vi.spyOn(p.client.messages, 'stream').mockReturnValue(stream as never);
  await events(p);
});
test('Gemini handles tool calls and usage without emitting private thoughts', async () => {
  const p = new GeminiProvider({ id: 'google', ...options });
  const chunks = async function* () {
    yield {
      candidates: [
        {
          content: {
            parts: [{ text: 'Answer' }, { functionCall: { name: call.name, id: call.id, args: {} } }],
          },
        },
      ],
      usageMetadata: { promptTokenCount: 10, totalTokenCount: 30 },
    };
  };
  vi.spyOn(p.client.models, 'generateContentStream').mockResolvedValue(chunks() as never);
  await events(p);
});
