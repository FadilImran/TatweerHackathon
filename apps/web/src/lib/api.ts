export type User = {
  id: string;
  role: string;
  locale: string;
  /** Best available label: display name, then username, then email. */
  name?: string | null;
  displayName?: string | null;
  username?: string | null;
  email?: string | null;
  authProvider?: string;
  createdAt?: string;
};
export const endpoint = (path: string) => (import.meta.env.VITE_API_URL || '') + '/v1' + path;
export async function api<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(endpoint(path), {
    method,
    credentials: 'include',
    signal,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw Error('Request failed (' + response.status + ')');
  return response.status === 204 ? (undefined as T) : response.json();
}
