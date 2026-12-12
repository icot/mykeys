// Mode stack. Normal mode is implicit at the bottom; the top mode receives
// every key until it exits.

export interface Mode {
  /** Shown in the status indicator, e.g. "HINTS". */
  label: string;
  /** Returns true when the key was handled; the event is then cancelled. */
  onKey(key: string, event: KeyboardEvent): boolean;
  /** When true, keys the mode does not handle are cancelled too instead of reaching the page. */
  swallowUnhandled: boolean;
  /** Called once when the mode leaves the stack. */
  onExit?(): void;
}

const stack: Mode[] = [];
const listeners: Array<() => void> = [];

function changed(): void {
  for (const fn of listeners) fn();
}

/** Call after changing a mode's label. */
export function refreshStatus(): void {
  changed();
}

export function onModeChange(fn: () => void): void {
  listeners.push(fn);
}

export function pushMode(mode: Mode): void {
  stack.push(mode);
  changed();
}

/** Removes `mode` and every mode above it. Safe to call more than once. */
export function exitMode(mode: Mode): void {
  const i = stack.indexOf(mode);
  if (i === -1) return;
  const removed = stack.splice(i);
  for (const m of removed.reverse()) m.onExit?.();
  changed();
}

export function topMode(): Mode | undefined {
  return stack[stack.length - 1];
}

export function exitAllModes(): void {
  const bottom = stack[0];
  if (bottom) exitMode(bottom);
}
