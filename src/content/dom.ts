// DOM helpers. Elements may come from same-origin iframes, whose
// constructors differ from this window's, so checks use tagName and
// nodeType instead of instanceof.

const TEXT_INPUT_TYPES = new Set([
  'text', 'search', 'email', 'url', 'password', 'number', 'tel',
  'date', 'datetime-local', 'month', 'time', 'week',
]);

export function isElement(x: unknown): x is Element {
  return typeof x === 'object' && x !== null && (x as Node).nodeType === 1;
}

/** Text inputs, textareas and contenteditable elements that accept typing. */
export function isTextEditable(x: unknown): x is HTMLElement {
  if (!isElement(x)) return false;
  const el = x as HTMLElement;
  switch (el.tagName) {
    case 'INPUT': {
      const input = el as HTMLInputElement;
      return TEXT_INPUT_TYPES.has(input.type) && !input.disabled && !input.readOnly;
    }
    case 'TEXTAREA': {
      const ta = el as HTMLTextAreaElement;
      return !ta.disabled && !ta.readOnly;
    }
    default:
      return el.isContentEditable === true;
  }
}

/** Elements where keys belong to the element (Insert mode). */
export function isEditable(x: unknown): x is HTMLElement {
  if (isTextEditable(x)) return true;
  return isElement(x) && x.tagName === 'SELECT' && !(x as HTMLSelectElement).disabled;
}

/** Parent element, crossing open shadow-root boundaries. */
export function parentOrHost(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode() as Node & { host?: Element };
  return root.host ?? null;
}

export function rectInViewport(r: DOMRect, width = window.innerWidth, height = window.innerHeight): boolean {
  return r.bottom > 0 && r.right > 0 && r.top < height && r.left < width;
}

/** Describes an element for toasts: tag#id.class */
export function describe(el: Element): string {
  let s = el.tagName.toLowerCase();
  if (el.id) s += `#${el.id}`;
  const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '';
  if (cls) s += `.${cls}`;
  return s;
}

/** Focus an editable element and put the caret at the end of its text. */
export function focusEditable(el: HTMLElement): void {
  el.focus({ preventScroll: false });
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
    const input = el as HTMLInputElement;
    try {
      const end = input.value.length;
      input.setSelectionRange(end, end);
    } catch {
      // Some input types (email, number) do not support selection ranges.
    }
  }
}
