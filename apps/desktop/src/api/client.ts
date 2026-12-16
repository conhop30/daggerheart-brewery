// Every module's API calls go through this. There's no backend anymore —
// `window.daggerheart` is exposed by electron/preload.cjs and talks to the
// local JSON store in electron/main.js over IPC, not HTTP. See
// daggerheart-hub-spec.md Section 6 for why (React Native can't embed the
// Spring Boot backend this used to call, so nothing embeds a backend now).
export type UpdatePhase = 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'upToDate' | 'error';

/** Where the update flow stands (see electron/updater.js). The main process owns it and pushes changes. */
export interface UpdateState {
  phase: UpdatePhase;
  currentVersion: string;
  latestVersion?: string;
  /** Download progress, 0-100, while phase is 'downloading'. */
  percent?: number;
  /** True when this install can download and apply the update itself; false means "open the download page". */
  canInstall: boolean;
  /** The release page, when the update can't be installed in-app. */
  url?: string;
  /** Why the last check or download failed. */
  error?: string;
}

/** Which Session an edit or delete is made in (see electron/carry.js). Omit for the Campaign's latest. */
export interface SessionContext {
  sessionId?: string | null;
}

/** A picture copied into the app's frame-images folder: `url` is what an <img> or Markdown image points at. */
export interface FrameImage {
  url: string;
  name: string;
}

export interface DaggerheartBridge {
  list: (collection: string) => Promise<unknown[]>;
  listSubclassesByParentClass: (parentClassId: string) => Promise<unknown[]>;
  listCardsByDomain: (domainId: string) => Promise<unknown[]>;
  listPartyMembersByCampaign: (campaignId: string) => Promise<unknown[]>;
  listPartyMembersBySession: (sessionId: string) => Promise<unknown[]>;
  listSessionsByCampaign: (campaignId: string) => Promise<unknown[]>;
  listJournalEntriesByCampaign: (campaignId: string) => Promise<unknown[]>;
  addSessionLoot: (sessionId: string, entry: unknown) => Promise<unknown>;
  sendItemToCampaign: (campaignId: string, item: unknown) => Promise<unknown>;
  addItemToSession: (sessionId: string, item: unknown) => Promise<unknown>;
  removeSessionLoot: (sessionId: string, entryId: string) => Promise<unknown>;
  listSessionAdversariesBySession: (sessionId: string) => Promise<unknown[]>;
  listSessionEnvironmentsBySession: (sessionId: string) => Promise<unknown[]>;
  listCombatsBySession: (sessionId: string) => Promise<unknown[]>;
  listNoteTabsBySession: (sessionId: string) => Promise<unknown[]>;
  cloneSession: (sourceId: string, options?: { name?: string }) => Promise<unknown>;
  importMusicFiles: (regionId: string) => Promise<{ canceled: boolean; tracks: unknown[] }>;
  importDroppedMusicPaths: (regionId: string, filePaths: string[]) => Promise<{ tracks: unknown[] }>;
  copyMusicTrackToRegion: (trackId: string, targetRegionId: string) => Promise<unknown>;
  listSubclassBackdrops: () => Promise<string[]>;
  importFrameImage: () => Promise<{ canceled: boolean; images: FrameImage[] }>;
  importFrameImagePaths: (filePaths: string[]) => Promise<{ images: FrameImage[] }>;
  exportFramePdf: (suggestedName: string) => Promise<{ canceled: boolean; filePath?: string }>;
  importCampaignImages: (campaignId: string) => Promise<{ canceled: boolean; images: unknown[] }>;
  importCampaignImagePaths: (campaignId: string, filePaths: string[]) => Promise<{ images: unknown[] }>;
  removeCampaignImage: (id: string) => Promise<void>;
  create: (collection: string, data: unknown) => Promise<unknown>;
  update: (collection: string, id: string, patch: unknown, ctx?: SessionContext) => Promise<unknown>;
  remove: (collection: string, id: string, ctx?: SessionContext) => Promise<void>;
  exportData: () => Promise<{ canceled: boolean; filePath?: string }>;
  importData: () => Promise<{ canceled: boolean; filePath?: string; importedCount?: number }>;
  saveImage: (dataUrl: string, defaultName: string) => Promise<{ canceled: boolean; filePath?: string }>;
  getVersion: () => Promise<string>;
  getUpdateState: () => Promise<UpdateState>;
  checkForUpdates: () => Promise<UpdateState>;
  downloadUpdate: () => Promise<UpdateState>;
  installUpdate: () => Promise<UpdateState>;
  onUpdateState: (callback: (state: UpdateState) => void) => () => void;
  getWindowSize: () => Promise<[number, number]>;
  setWindowSize: (width: number, height: number) => Promise<[number, number]>;
  setFramelessMode: (enabled: boolean) => Promise<void>;
  quitApp: () => Promise<void>;
}

declare global {
  interface Window {
    daggerheart?: DaggerheartBridge;
  }
}

function bridge(): DaggerheartBridge {
  if (!window.daggerheart) {
    throw new Error(
      'This app needs to run inside the Electron shell, not a plain browser tab — use "npm run electron:dev".'
    );
  }
  return window.daggerheart;
}

// Electron's ipcMain.handle wraps a thrown Error's message with boilerplate
// like `Error invoking remote method 'store:create': Error: <message>` —
// strip that so the UI shows the same clean message a caller wrote.
async function unwrap<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
  }
}

// Pages stay mounted once visited, so a list fetched by one of them (the
// Combat panel's Adversaries and Environments, say) goes stale when another
// page creates or edits a record. Every write announces its collection, and
// useApiList's `watch` option refetches on it.
export const COLLECTION_CHANGED = 'daggerheart:collection-changed';

/** Not a collection: announced when a loot log changes from outside the open Session (see sendItemToCampaign). */
export const LOOT_LOG_CHANGED = 'lootLog';

function announceChange(collection: string) {
  window.dispatchEvent(new CustomEvent(COLLECTION_CHANGED, { detail: collection }));
}

// Every method here is `async` on purpose, even though most bodies are a
// single expression — that's what turns bridge()'s synchronous throw (no
// window.daggerheart, i.e. running outside Electron) into a rejected
// Promise instead of an uncaught exception. Callers throughout the app
// (useApiList, GameSetsContext, HomePage) rely on being able to `.catch()`
// or `try/await` this — a non-async version defeats that, since the throw
// happens before any Promise exists to attach a handler to. This is
// exactly what caused a plain `npm run dev` browser tab (no Electron) to
// render a blank page: the throw happened inside a useEffect with no
// Promise to catch it, and with no error boundary anywhere in the app,
// React unmounts the whole tree on an uncaught effect error.
export const apiClient = {
  list: async <T>(collection: string): Promise<T[]> => (await unwrap(bridge().list(collection))) as T[],
  listSubclassesByParentClass: async <T>(parentClassId: string): Promise<T[]> =>
    (await unwrap(bridge().listSubclassesByParentClass(parentClassId))) as T[],
  listCardsByDomain: async <T>(domainId: string): Promise<T[]> =>
    (await unwrap(bridge().listCardsByDomain(domainId))) as T[],
  listPartyMembersByCampaign: async <T>(campaignId: string): Promise<T[]> =>
    (await unwrap(bridge().listPartyMembersByCampaign(campaignId))) as T[],
  listPartyMembersBySession: async <T>(sessionId: string): Promise<T[]> =>
    (await unwrap(bridge().listPartyMembersBySession(sessionId))) as T[],
  listSessionsByCampaign: async <T>(campaignId: string): Promise<T[]> =>
    (await unwrap(bridge().listSessionsByCampaign(campaignId))) as T[],
  listJournalEntriesByCampaign: async <T>(campaignId: string): Promise<T[]> =>
    (await unwrap(bridge().listJournalEntriesByCampaign(campaignId))) as T[],
  addSessionLoot: async <T>(sessionId: string, entry: unknown): Promise<T> =>
    (await unwrap(bridge().addSessionLoot(sessionId, entry))) as T,
  removeSessionLoot: async <T>(sessionId: string, entryId: string): Promise<T> =>
    (await unwrap(bridge().removeSessionLoot(sessionId, entryId))) as T,
  addItemToSession: async <T>(sessionId: string, item: unknown): Promise<T> =>
    (await unwrap(bridge().addItemToSession(sessionId, item))) as T,
  // Can start a Session as well as add to one: 'sessions' lets session lists
  // pick up a new "Session 1", LOOT_LOG_CHANGED lets an open Session show the
  // new entry without a reload.
  sendItemToCampaign: async <T>(campaignId: string, item: unknown): Promise<T> => {
    const result = (await unwrap(bridge().sendItemToCampaign(campaignId, item))) as T;
    announceChange('sessions');
    announceChange(LOOT_LOG_CHANGED);
    return result;
  },
  listSessionAdversariesBySession: async <T>(sessionId: string): Promise<T[]> =>
    (await unwrap(bridge().listSessionAdversariesBySession(sessionId))) as T[],
  listSessionEnvironmentsBySession: async <T>(sessionId: string): Promise<T[]> =>
    (await unwrap(bridge().listSessionEnvironmentsBySession(sessionId))) as T[],
  listCombatsBySession: async <T>(sessionId: string): Promise<T[]> =>
    (await unwrap(bridge().listCombatsBySession(sessionId))) as T[],
  listNoteTabsBySession: async <T>(sessionId: string): Promise<T[]> =>
    (await unwrap(bridge().listNoteTabsBySession(sessionId))) as T[],
  /** File names in this install's own subclass-backdrops folder - see electron/main.js. */
  listSubclassBackdrops: async (): Promise<string[]> => (await unwrap(bridge().listSubclassBackdrops())) as string[],
  /** Opens a picker and copies the chosen pictures into the app's own folder; each comes back with the URL to show it by. */
  importFrameImage: async () => unwrap(bridge().importFrameImage()),
  /** The same import, for pictures dropped from the OS (their paths are already known). */
  importFrameImagePaths: async (filePaths: string[]) => unwrap(bridge().importFrameImagePaths(filePaths)),
  /** Saves the window as it currently prints (see lib/brewPrint) to a PDF the user picks. */
  exportFramePdf: async (suggestedName: string) => unwrap(bridge().exportFramePdf(suggestedName)),
  importCampaignImages: async <T>(campaignId: string) =>
    (await unwrap(bridge().importCampaignImages(campaignId))) as { canceled: boolean; images: T[] },
  importCampaignImagePaths: async <T>(campaignId: string, filePaths: string[]) =>
    (await unwrap(bridge().importCampaignImagePaths(campaignId, filePaths))) as { images: T[] },
  removeCampaignImage: async (id: string): Promise<void> => {
    await unwrap(bridge().removeCampaignImage(id));
  },
  cloneSession: async <T>(sourceId: string, options?: { name?: string }): Promise<T> =>
    (await unwrap(bridge().cloneSession(sourceId, options))) as T,
  importMusicFiles: async <T>(regionId: string): Promise<{ canceled: boolean; tracks: T[] }> =>
    (await unwrap(bridge().importMusicFiles(regionId))) as { canceled: boolean; tracks: T[] },
  /** Same import path as importMusicFiles, but for paths already known from an OS drag-and-drop instead of a dialog pick. */
  importDroppedMusicPaths: async <T>(regionId: string, filePaths: string[]): Promise<{ tracks: T[] }> =>
    (await unwrap(bridge().importDroppedMusicPaths(regionId, filePaths))) as { tracks: T[] },
  /** Copies a track's audio file + record into another region, leaving the original untouched. */
  copyMusicTrackToRegion: async <T>(trackId: string, targetRegionId: string): Promise<T> =>
    (await unwrap(bridge().copyMusicTrackToRegion(trackId, targetRegionId))) as T,
  create: async <T>(collection: string, data: unknown): Promise<T> => {
    const created = (await unwrap(bridge().create(collection, data))) as T;
    announceChange(collection);
    return created;
  },
  update: async <T>(collection: string, id: string, patch: unknown, ctx?: SessionContext): Promise<T> => {
    const updated = (await unwrap(bridge().update(collection, id, patch, ctx))) as T;
    announceChange(collection);
    return updated;
  },
  remove: async (collection: string, id: string, ctx?: SessionContext): Promise<void> => {
    await unwrap(bridge().remove(collection, id, ctx));
    announceChange(collection);
  },
  exportData: async () => unwrap(bridge().exportData()),
  importData: async () => unwrap(bridge().importData()),
  saveImage: async (dataUrl: string, defaultName: string) => unwrap(bridge().saveImage(dataUrl, defaultName)),
  getVersion: async () => unwrap(bridge().getVersion()),
  getUpdateState: async () => unwrap(bridge().getUpdateState()),
  /** Checks for a newer version. Never downloads anything: that's a separate, explicit step. */
  checkForUpdates: async () => unwrap(bridge().checkForUpdates()),
  /** Downloads the available update (or opens the download page where the app can't update itself). */
  downloadUpdate: async () => unwrap(bridge().downloadUpdate()),
  /** Quits and installs an update that's already been downloaded. */
  installUpdate: async () => unwrap(bridge().installUpdate()),
  /** Subscribes to update-state changes; returns an unsubscribe function. A no-op outside Electron. */
  onUpdateState: (callback: (state: UpdateState) => void): (() => void) =>
    window.daggerheart ? window.daggerheart.onUpdateState(callback) : () => {},
  getWindowSize: async () => unwrap(bridge().getWindowSize()),
  setWindowSize: async (width: number, height: number) => unwrap(bridge().setWindowSize(width, height)),
  /** Recreates the window frameless+fullscreen (or back to normal) — see electron/main.js. */
  setFramelessMode: async (enabled: boolean) => unwrap(bridge().setFramelessMode(enabled)),
  /** Quits the app outright — the only way to close it while frameless, since there's no OS close button. */
  quitApp: async () => unwrap(bridge().quitApp()),
};
