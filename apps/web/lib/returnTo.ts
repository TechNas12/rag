const BASE = "http://app.invalid";
export const AUTH_PAGES = ["/login", "/signup", "/reset"];

/** The page to open after signing in. Anything that isn't one of our own pages becomes "/". */
export function safeReturnTo(value: string | null): string {
  if (!value?.startsWith("/")) return "/";
  // Let the URL parser decide, because browsers read "/\evil" and "/<tab>/evil" as other sites.
  const url = URL.parse(value, BASE);
  if (!url || url.origin !== BASE || AUTH_PAGES.includes(url.pathname)) return "/";
  return url.pathname + url.search + url.hash;
}
