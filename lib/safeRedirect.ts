/**
 * Resolve a user-supplied redirect target (e.g. `?redirect=` / `?next=`) to a
 * path on this site. Anything that resolves to a different origin, including
 * tricks like `//evil.com`, `/\evil.com` or `/<tab>/evil.com` that browsers
 * normalise into protocol-relative URLs, falls back to `fallback`.
 */
export function safeRedirectPath(raw: string | null | undefined, origin: string, fallback = "/admin"): string {
  if (!raw) return fallback;
  try {
    const url = new URL(raw, origin);
    if (url.origin !== origin) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
