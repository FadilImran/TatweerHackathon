import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import type { ChatArgs, ChatEvent, ChatProvider, Credential } from '../types';
export class AnthropicProvider implements ChatProvider {
  id = 'anthropic' as const;
  client: Anthropic;
  model: string;
  constructor({ key, model }: Credential) {
    this.model = model;
    this.client = new Anthropic({ apiKey: key, maxRetries: 0, timeout: 30000 });
  }
  async *stream(a: ChatArgs): AsyncGenerator<ChatEvent> {
    const messages: Anthropic.MessageParam[] = [];
    for (const m of a.messages) {
      if (m.role === 'user') messages.push({ role: 'user', content: m.content });
      if (m.role === 'assistant') {
        const blocks: Anthropic.ContentBlockParam[] = m.content ? [{ type: 'text', text: m.content }] : [];
        for (const c of m.toolCalls ?? [])
          blocks.push({ type: 'tool_use', id: c.id, name: c.name, input: c.input });
        messages.push({ role: 'assistant', content: blocks });
      }
      if (m.role === 'tool') {
        const prev = messages.at(-1);
        const result: Anthropic.ToolResultBlockParam = {
          type: 'tool_result',
          tool_use_id: m.toolCallId!,
          content: m.content,
        };
        if (prev?.role === 'user' && Array.isArray(prev.content)) prev.content.push(result);
        else messages.push({ role: 'user', content: [result] });
      }
    }
    const stream = this.client.messages.stream(
      {
        system: a.system,
        model: this.model,
        max_tokens: a.maxOutputTokens,
        messages,
        tools: a.tools.map((t) => ({
          name: t.name,
          description: t.description,
          input_schema: { ...z.toJSONSchema(t.input), type: 'object' },
        })),
      },
      { signal: a.signal },
    );
    for await (const event of stream)
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta')
        yield { type: 'delta', text: event.delta.text };
    const final = await stream.finalMessage();
    for (const block of final.content)
      if (block.type === 'tool_use')
        yield { type: 'call', call: { id: block.id, name: block.name, input: block.input } };
    yield { type: 'usage', input: final.usage.input_tokens, output: final.usage.output_tokens };
  }
}
