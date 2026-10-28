export type EntryView = 'cards' | 'table';

// Same per-machine-preference idea as equipmentView.ts, just keyed per page
// instead of shared — Heritage and Optional Mechanics each remember their
// own choice independently, the way two different Equipment sections don't
// get that (Equipment's toggle is page-wide on purpose).
export function loadEntryView(key: string): EntryView {
  try {
    const stored = window.localStorage.getItem(key);
    if (stored === 'table' || stored === 'cards') return stored;
  } catch {
    // localStorage can be unavailable; the default is fine.
  }
  return 'cards';
}

export function saveEntryView(key: string, view: EntryView): void {
  try {
    window.localStorage.setItem(key, view);
  } catch {
    // Not persisting the choice is harmless.
  }
}
