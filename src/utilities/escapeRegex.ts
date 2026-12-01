/**
 * Neutralise regex metacharacters in user input before it reaches a `$regex` filter.
 *
 * Mongo treats `$regex` input as a pattern, so an unescaped search term is code, not data:
 * `.*` matches everything, `(a+)+$` can pin a CPU (ReDoS), and a lone `(` throws instead of
 * returning no results. Every `$regex` built from a query string, a param or a body field
 * goes through here first.
 *
 * This is for search and filter values. A value that authorises something — a verification
 * or pickup code — must be compared with an exact match, never a regex, escaped or not.
 */
export const escapeRegex = (value: unknown): string =>
  String(value ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export default escapeRegex;
