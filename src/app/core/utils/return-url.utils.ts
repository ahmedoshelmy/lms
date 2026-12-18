/** Where a sign-in lands when there is nowhere better to go. */
export const DEFAULT_RETURN_URL = '/dashboard';

/**
 * A `returnUrl` that may be followed: a path within this app, and nothing else.
 *
 * It arrives in the query string, so anybody can write one into a link. Only a
 * single leading slash counts: "//host" and "/\host" are read by browsers as
 * another site, and anything with a scheme ("https:", "javascript:") is not a
 * path at all. Sending the person back to the login page would only loop.
 */
export function safeReturnUrl(value: unknown, fallback = DEFAULT_RETURN_URL): string {
  if (typeof value !== 'string') return fallback;
  const url = value.trim();
  if (!url.startsWith('/') || url.startsWith('//') || url.startsWith('/\\')) return fallback;
  // Control characters (a tab or a newline) are dropped by browsers before
  // reading an address, which turns "/\t/host" into "//host".
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(url)) return fallback;
  if (url === '/login' || url.startsWith('/login?') || url.startsWith('/login/')) return fallback;
  return url;
}
