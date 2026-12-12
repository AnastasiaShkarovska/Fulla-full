/**
 * A buyer's login that returns to the page it was asked from: /login?next=/catalog.
 */

/**
 * The buyer's login with a way back: /login?next=/catalog. «Залишити відгук» of a guest sends
 * here, and the login returns to the page the buyer was on.
 */
export function loginPathWithNext(next: string): string {
  return `/login?${new URLSearchParams({ next }).toString()}`;
}

/**
 * The `next` of /login, only when it is a path of this site ("/…", never "//host" or a full
 * URL, so a link can't send the buyer elsewhere after login); null otherwise.
 */
export function parseNextPath(search: URLSearchParams): string | null {
  const next = search.get("next");
  if (next === null || !next.startsWith("/") || next.startsWith("//")) {
    return null;
  }
  // A backslash ("/\\host" is "//host" for a browser) or a control character: not a path.
  if ([...next].some((c) => c === "\\" || c.charCodeAt(0) < 0x20)) return null;
  return next;
}
