import { endpoint } from '../../lib/api';
import { flush, useSync } from '../../lib/sync';
import type { LocalProject, LocalRoom } from '../../lib/db';

export type CloudReply = { text: string; tools: { name: string; result: unknown }[]; provider?: string };

export async function cloudReply(
  question: string,
  room: LocalRoom['plan'],
  state: LocalProject,
  signal: AbortSignal,
  onUpdate: (reply: CloudReply) => void,
) {
  await flush();
  const binding = useSync.getState().binding;
  const current = state.rooms.find((entry) => entry.plan === room);
  if (!navigator.onLine || !binding || !current?.id || signal.aborted) return false;
  const output: CloudReply = { text: '', tools: [] };
  try {
    const response = await fetch(endpoint('/chat'), {
      method: 'POST',
      signal,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: question,
        history: true,
        roomId: current.id,
        locale: document.documentElement.lang,
      }),
    });
    if (!response.ok || !response.body) return false;
    for await (const chunk of streamMessages(response.body)) {
      const event: unknown = JSON.parse(chunk);
      if (!event || typeof event !== 'object' || !('type' in event)) continue;
      if (event.type === 'delta' && 'text' in event && typeof event.text === 'string')
        output.text += event.text;
      if (event.type === 'tool' && 'name' in event && typeof event.name === 'string' && 'result' in event)
        output.tools.push({ name: event.name, result: event.result });
      if (event.type === 'done' && 'provider' in event && typeof event.provider === 'string')
        output.provider = event.provider;
      onUpdate({ ...output, tools: [...output.tools] });
    }
    return output.provider !== undefined;
  } catch {
    return false;
  }
}

async function* streamMessages(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunks = (pending + decoder.decode(value, { stream: true })).split('\n\n');
      pending = chunks.pop() ?? '';
      for (const frame of chunks) {
        const data = frame.split('\n').find((line) => line.startsWith('data:'));
        if (data) yield data.slice(5);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
