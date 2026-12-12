// Clipboard writes. navigator.clipboard needs a secure context and a user
// gesture; callers start the copy synchronously inside the key handler so
// the keypress counts as that gesture. On http pages navigator.clipboard is
// missing, so a hidden textarea and execCommand('copy') are used instead.

import { toast } from './ui.ts';

function execCopy(text: string): boolean {
  const ta = document.createElement('textarea');
  ta.value = text;
  for (const [p, v] of [['position', 'fixed'], ['top', '-1000px'], ['left', '0'], ['opacity', '0']] as const) {
    ta.style.setProperty(p, v, 'important');
  }
  const active = document.activeElement as HTMLElement | null;
  const selection = window.getSelection();
  const saved = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;
  document.documentElement.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  active?.focus?.({ preventScroll: true });
  if (saved && selection) {
    selection.removeAllRanges();
    selection.addRange(saved);
  }
  return ok;
}

export function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => execCopy(text),
    );
  }
  return Promise.resolve(execCopy(text));
}

/** Copies `text` and shows "Copied <what>: text" or an error toast. */
export function copyWithToast(text: string, what: string): void {
  void copyText(text).then((ok) => {
    toast(ok ? `Copied ${what}: ${text}` : `Could not copy ${what}`);
  });
}
