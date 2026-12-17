export async function homeAssistant(path: string, body?: unknown) {
  const { HA_URL, HA_TOKEN } = process.env;
  if (!HA_URL || !HA_TOKEN) throw Error('Home Assistant configuration required');
  const result = await fetch(HA_URL.replace(/\/$/, '') + '/api/' + path, {
    headers: { Authorization: 'Bearer ' + HA_TOKEN, 'Content-Type': 'application/json' },
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  if (!result.ok) throw Error('Home Assistant unavailable');
  return result.json();
}
