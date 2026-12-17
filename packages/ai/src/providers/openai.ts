import OpenAI from 'openai';
import { z } from 'zod';
import type { ChatArgs, ChatEvent, ChatProvider, Credential } from '../types';
export class OpenAIProvider implements ChatProvider {
  id = 'openai' as const;
  client: OpenAI;
  model: string;
  constructor({ key, model }: Credential) {
    this.model = model;
    this.client = new OpenAI({ apiKey: key, maxRetries: 0, timeout: 30000 });
  }
  async *stream(a: ChatArgs): AsyncGenerator<ChatEvent> {
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: a.system },
    ];
    for (const m of a.messages) {
      if (m.role === 'tool') messages.push({ role: 'tool', content: m.content, tool_call_id: m.toolCallId! });
      else if (m.role === 'assistant')
        messages.push({
          role: 'assistant',
          content: m.content,
          tool_calls: m.toolCalls?.map((c) => ({
            id: c.id,
            type: 'function',
            function: { name: c.name, arguments: JSON.stringify(c.input) },
          })),
        });
      else messages.push({ role: 'user', content: m.content });
    }
    const stream = await this.client.chat.completions.create(
      {
        model: this.model,
        messages,
        stream: true,
        stream_options: { include_usage: true },
        max_completion_tokens: a.maxOutputTokens,
        tools: a.tools.length
          ? a.tools.map((t) => ({
              type: 'function',
              function: { name: t.name, description: t.description, parameters: z.toJSONSchema(t.input) },
            }))
          : undefined,
      },
      { signal: a.signal },
    );
    const calls = new Map<number, { id: string; name: string; args: string }>();
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;
      if (delta?.content) yield { type: 'delta', text: delta.content };
      for (const part of delta?.tool_calls ?? []) {
        const call = calls.get(part.index) ?? { id: '', name: '', args: '' };
        call.id += part.id ?? '';
        call.name += part.function?.name ?? '';
        call.args += part.function?.arguments ?? '';
        calls.set(part.index, call);
      }
      if (chunk.usage)
        yield { type: 'usage', input: chunk.usage.prompt_tokens, output: chunk.usage.completion_tokens };
    }
    for (const { id, name, args } of calls.values())
      yield { type: 'call', call: { id, name, input: JSON.parse(args || '{}') } };
  }
}
