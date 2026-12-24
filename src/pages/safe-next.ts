/** Only ever continue to a page inside Kaj, whatever the link says. */
export function safeNext(next: string | null, origin = window.location.origin) {
  if (!next?.startsWith('/')) return '/';
  try {
    const url = new URL(next, origin);
    return url.origin === origin ? url.pathname + url.search : '/';
  } catch {
    return '/';
  }
}
