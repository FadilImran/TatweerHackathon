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
/**
 * Static guest build (e.g. GitHub Pages): there is no API, so every request fails at once
 * instead of reaching the static host. Local tools fall back as they do when offline.
 */
export const guestOnly = import.meta.env.VITE_GUEST_ONLY === 'true';
export const endpoint = (path: string) => (import.meta.env.VITE_API_URL || '') + '/v1' + path;
export async function api<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  if (guestOnly) throw Error('Not available in the guest demo');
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
