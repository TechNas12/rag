const BASE = "http://app.invalid";
/** Where people land once they are signed in. "/" is the public landing page. */
export const HOME = "/spaces";
export const AUTH_PAGES = ["/login", "/signup", "/reset"];

/** The page to open after signing in. Anything that isn't one of our own pages becomes HOME. */
export function safeReturnTo(value: string | null): string {
  if (!value?.startsWith("/")) return HOME;
  // Let the URL parser decide, because browsers read "/\evil" and "/<tab>/evil" as other sites.
  let url: URL;
  try {
    url = new URL(value, BASE);
  } catch {
    return HOME;
  }
  // "/.//evil" stays on our site here, but its tidied path "//evil" would open another one.
  if (url.origin !== BASE || url.pathname.startsWith("//")) return HOME;
  if (url.pathname === "/" || AUTH_PAGES.includes(url.pathname)) return HOME;
  return url.pathname + url.search + url.hash;
}
