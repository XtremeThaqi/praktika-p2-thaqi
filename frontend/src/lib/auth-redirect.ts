export const DEFAULT_AFTER_AUTH = '/account'

const BASE = 'http://sofra.invalid'

/**
 * Where to send a customer after sign-in or registration. Only same-app paths
 * (such as "/cart") are accepted; anything that could leave the site falls back
 * to the account page: protocol-relative "//host", backslash tricks ("/\host"),
 * absolute URLs, "javascript:" and other schemes, and control characters.
 */
export function safeAfterAuthPath(from: unknown): string {
  if (typeof from !== 'string' || from.length === 0 || from.length > 2048) return DEFAULT_AFTER_AUTH
  if (!from.startsWith('/') || from.startsWith('//')) return DEFAULT_AFTER_AUTH
  // Browsers treat "\" like "/" in URLs, and strip tabs and newlines, so "/\evil.com" or "/\t/evil.com" become "//evil.com".
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(from)) return DEFAULT_AFTER_AUTH
  let url: URL
  try { url = new URL(from, BASE) } catch { return DEFAULT_AFTER_AUTH }
  if (url.origin !== BASE) return DEFAULT_AFTER_AUTH
  const path = `${url.pathname}${url.search}${url.hash}`
  // Never bounce back to the sign-in pages themselves.
  return path === '/login' || path === '/register' ? DEFAULT_AFTER_AUTH : path
}
