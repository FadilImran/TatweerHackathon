import type { ChatProvider, ChatEvent, ChatTurn, ToolCall, ToolContext } from './types';
import { tools } from './tools';
import { systemPrompt } from './prompts/system';

export async function* agent(
  provider: ChatProvider,
  question: string,
  ctx: ToolContext,
  maxOutputTokens: number,
  signal: AbortSignal,
): AsyncGenerator<ChatEvent> {
  const messages: ChatTurn[] = [{ role: 'user', content: question }];
  let remaining = maxOutputTokens;
  for (let round = 0; round <= 6 && remaining > 0; round++) {
    const calls: ToolCall[] = [];
    let content = '';
    for await (const event of provider.stream({
      system: systemPrompt,
      messages,
      tools: round === 6 ? [] : tools,
      maxOutputTokens: remaining,
      signal,
    })) {
      signal.throwIfAborted();
      if (event.type === 'call') {
        if (calls.length >= 8 || round === 6) throw Error('Too many tools');
        calls.push(event.call);
      }
      if (event.type === 'delta') {
        content += event.text;
        yield event;
      }
      if (event.type === 'usage') {
        remaining -= event.output;
        yield event;
      }
    }
    if (!calls.length) {
      yield { type: 'done', provider: provider.id };
      return;
    }
    messages.push({ role: 'assistant', content, toolCalls: calls });
    for (const call of calls) {
      const spec = tools.find((t) => t.name === call.name);
      let result: unknown;
      try {
        if (!spec) throw Error();
        result = await spec.run(call.input, ctx);
      } catch {
        result = { error: 'Invalid arguments or unavailable data' };
      }
      messages.push({ role: 'tool', name: call.name, content: JSON.stringify(result), toolCallId: call.id });
      yield { type: 'tool', name: call.name, result };
    }
  }
  yield { type: 'done', provider: provider.id };
}
