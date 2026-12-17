import { endpoint } from '../../lib/api';
import { flush, useSync } from '../../lib/sync';
import type { LocalProject, LocalRoom } from '../../lib/db';
export async function cloudReply(
  thread: HTMLElement,
  input: HTMLInputElement,
  modal: HTMLDialogElement,
  room: LocalRoom['plan'],
  state: LocalProject,
) {
  await flush();
  const binding = useSync.getState().binding;
  const current = state.rooms.find((r) => r.plan === room);
  if (!navigator.onLine || !binding || !current?.id) return false;
  const stop = new AbortController();
  modal.addEventListener('close', () => stop.abort(), { once: true });
  const responseBox = document.createElement('article');
  responseBox.className = 'chat-card';
  input.disabled = true;
  try {
    const response = await fetch(endpoint('/chat'), {
      method: 'POST',
      signal: stop.signal,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: input.value,
        history: true,
        roomId: current.id,
        locale: document.documentElement.lang,
      }),
    });
    if (!response.ok || !response.body) return false;
    const text = document.createElement('p');
    responseBox.append(input.value, text);
    thread.append(responseBox);
    let pending = '';
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let done = false;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      const chunks = (pending + part.value).split('\n\n');
      pending = chunks.pop()!;
      for (const chunk of chunks) {
        const line = chunk.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        const event = JSON.parse(line.slice(5));
        if (event.type === 'delta') text.append(event.text);
        if (event.type === 'tool') {
          const details = document.createElement('details'),
            summary = document.createElement('summary');
          summary.textContent = 'Simulation · ' + event.name.replaceAll('_', ' ');
          details.append(summary, JSON.stringify(event.result, null, 2));
          responseBox.append(details);
        }
        if (event.type === 'done') {
          done = true;
          responseBox.append(' · ' + event.provider);
        }
      }
    }
    if (!done) {
      responseBox.remove();
      return false;
    }
    input.value = '';
    return true;
  } catch {
    responseBox.remove();
    return stop.signal.aborted;
  } finally {
    input.disabled = false;
  }
}
