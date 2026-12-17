import { GoogleGenAI, type Content, type Part } from '@google/genai';
import { z } from 'zod';
import type { ChatArgs, ChatEvent, ChatProvider, Credential } from '../types';
export class GeminiProvider implements ChatProvider {
  id = 'google' as const;
  client: GoogleGenAI;
  model: string;
  constructor({ key, model }: Credential) {
    this.model = model;
    this.client = new GoogleGenAI({ apiKey: key, httpOptions: { timeout: 30000 } });
  }
  async *stream(a: ChatArgs): AsyncGenerator<ChatEvent> {
    const contents: Content[] = [];
    for (const m of a.messages) {
      if (m.role === 'user') contents.push({ role: 'user', parts: [{ text: m.content }] });
      if (m.role === 'assistant') {
        const parts: Part[] = m.content ? [{ text: m.content }] : [];
        for (const c of m.toolCalls ?? [])
          parts.push({
            thoughtSignature: c.signature,
            functionCall: { id: c.id, name: c.name, args: c.input as Record<string, unknown> },
          });
        contents.push({ role: 'model', parts });
      }
      if (m.role === 'tool') {
        const result = {
          functionResponse: { name: m.name, id: m.toolCallId, response: { result: JSON.parse(m.content) } },
        };
        const last = contents.at(-1);
        if (last?.role === 'user') last.parts!.push(result);
        else contents.push({ role: 'user', parts: [result] });
      }
    }
    const stream = await this.client.models.generateContentStream({
      model: this.model,
      contents,
      config: {
        abortSignal: a.signal,
        systemInstruction: a.system,
        maxOutputTokens: a.maxOutputTokens,
        tools: a.tools.length
          ? [
              {
                functionDeclarations: a.tools.map((t) => ({
                  name: t.name,
                  description: t.description,
                  parametersJsonSchema: z.toJSONSchema(t.input),
                })),
              },
            ]
          : undefined,
      },
    });
    let input = 0,
      output = 0;
    for await (const chunk of stream) {
      for (const p of chunk.candidates?.[0].content?.parts ?? []) {
        if (p.text && !p.thought) yield { type: 'delta', text: p.text };
        const fn = p.functionCall;
        if (fn?.name)
          yield {
            type: 'call',
            call: {
              id: fn.id ?? crypto.randomUUID(),
              name: fn.name,
              input: fn.args ?? {},
              signature: p.thoughtSignature,
            },
          };
      }
      if (chunk.usageMetadata) {
        input = chunk.usageMetadata.promptTokenCount ?? 0;
        output = (chunk.usageMetadata.totalTokenCount ?? input) - input;
      }
    }
    yield { type: 'usage', input, output };
  }
}
