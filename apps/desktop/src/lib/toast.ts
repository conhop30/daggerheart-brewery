// A quiet, non-blocking report — for a background save that failed but left
// nothing broken on screen (what was being edited is still right there to
// retry). See confirm.ts's alertDialog for the blocking version, still used
// for destructive actions and for anything that leaves the screen showing
// less than it should. Called the same way from anywhere:
//
//   toast('Could not save that change.');
//
// ToastHost (mounted once, in main.tsx) draws the stack. This module is
// only the hand-off between the two.

export interface ToastItem {
  id: number;
  message: string;
}

type Listener = (items: ToastItem[]) => void;

let listener: Listener | null = null;
let items: ToastItem[] = [];
let nextId = 1;

/** ToastHost's subscription: it's told each time the stack changes. */
export function onToastsChange(next: Listener): () => void {
  listener = next;
  next(items);
  return () => {
    if (listener === next) listener = null;
  };
}

const AUTO_DISMISS_MS = 5000;

export function toast(message: string): void {
  const id = nextId++;
  items = [...items, { id, message }];
  listener?.(items);
  // Scheduled here, not in the component, so it fires once per toast from
  // the moment it was raised — a second toast arriving later never resets
  // an earlier one's clock.
  setTimeout(() => dismissToast(id), AUTO_DISMISS_MS);
}

export function dismissToast(id: number): void {
  items = items.filter((i) => i.id !== id);
  listener?.(items);
}
