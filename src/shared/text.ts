/**
 * Lowercases `s` without changing its UTF-16 length, so an offset into the
 * result is also an offset into `s`. Code points whose lowercase form has a
 * different length (for example U+0130 "İ") are left unchanged.
 */
export function foldCase(s: string): string {
  const lower = s.toLowerCase();
  if (lower.length === s.length) return lower;
  let out = '';
  for (const ch of s) {
    const l = ch.toLowerCase();
    out += l.length === ch.length ? l : ch;
  }
  return out;
}

/** True when `s` contains an uppercase letter (used for smart-case search). */
export function hasUppercase(s: string): boolean {
  return s !== s.toLowerCase();
}
