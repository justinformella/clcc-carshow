/**
 * Escape `%`, `_` and `\` so a value can be used in an ILIKE/LIKE pattern as
 * an exact (case-insensitive) match rather than a wildcard pattern.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
