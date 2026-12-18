/**
 * A short, loggable description of an error: its code (a PostgreSQL SQLSTATE such as 42P01, a
 * network code such as ENOTFOUND, or an SMTP code such as EAUTH) and the first line of its message.
 * Drizzle wraps driver errors, so the innermost cause is described. It never includes request
 * bodies or query parameters, and strips credentials from any URL in the message.
 */
export function describeError(err: unknown) {
  let e = (err ?? {}) as { code?: unknown; message?: unknown; cause?: unknown };
  for (let depth = 0; e.cause && typeof e.cause === 'object' && depth < 5; depth++) e = e.cause as typeof e;
  const message = String(e.message ?? err)
    .split('\n')[0]
    .replace(/\/\/[^/@\s]+@/g, '//***@')
    .slice(0, 200);
  const code = typeof e.code === 'string' || typeof e.code === 'number' ? String(e.code) : undefined;
  return { code, message };
}
