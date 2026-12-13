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

/** Short age of a duration in ms: "now" (under a minute), "5m", "2h", "3d". */
export function formatAgo(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

/** True when `s` contains an uppercase letter (used for smart-case search). */
export function hasUppercase(s: string): boolean {
  return s !== s.toLowerCase();
}
