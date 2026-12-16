import { apiClient } from './client';
import type { Rarity } from '../lib/lootRarity';

export interface LootLogResult {
  tableId: string;
  tableName: string;
  gameSetName: string;
  tableType: 'LOOT' | 'CONSUMABLE';
  /** null = "Nothing found" at that rolled position. */
  itemId: string | null;
  itemName: string | null;
}

/** A roll made with the session's Loot Roller. `kind` is absent on rolls logged before items could be sent. */
export interface RolledLootLogEntry {
  /** Assigned by the store when the entry is added. */
  id: string;
  /** The session it was rolled in (an earlier one than the session being viewed means it was carried over). */
  sessionId: string;
  kind?: 'ROLL';
  rolledAt: string;
  rarity: Rarity;
  poolSize: number;
  rollTotal: number;
  results: LootLogResult[];
}

export type SendableItemKind = 'WEAPON' | 'ARMOR' | 'LOOT' | 'CONSUMABLE';

/** An item sent from the Equipment page to the Campaign (see sessionsApi.sendItemToCampaign). */
export interface AddedLootLogEntry {
  id: string;
  sessionId: string;
  kind: 'ADDED';
  /** When it was sent. Named like a roll's so the log sorts as one timeline. */
  rolledAt: string;
  /** The item's name as it was when sent, so the entry still reads if the item is renamed or deleted later. */
  item: { kind: SendableItemKind; id: string; name: string };
}

export type LootLogEntry = RolledLootLogEntry | AddedLootLogEntry;

export interface Session {
  id: string;
  campaignId: string;
  name: string;
  fear: number;
  /** The music region this session plays from; null = the built-in Everywhere region. */
  regionId: string | null;
  lootLog: LootLogEntry[];
}

/** A roll as it's handed to the store, which assigns its id and session. */
export type NewLootLogEntry = Omit<RolledLootLogEntry, 'id' | 'sessionId'>;

export interface CreateSessionRequest {
  campaignId: string;
  name: string;
  fear?: number;
  regionId?: string | null;
}

export type UpdateSessionRequest = Partial<Omit<CreateSessionRequest, 'campaignId'>>;

export const sessionsApi = {
  list: () => apiClient.list<Session>('sessions'),
  listByCampaign: (campaignId: string) => apiClient.listSessionsByCampaign<Session>(campaignId),
  create: (body: CreateSessionRequest) => apiClient.create<Session>('sessions', body),
  /** A new session at the end of the timeline, same as a plain create (there's no non-carried field left to copy). */
  clone: (sourceId: string, options?: { name?: string }) => apiClient.cloneSession<Session>(sourceId, options),
  update: (id: string, body: UpdateSessionRequest) => apiClient.update<Session>('sessions', id, body),
  remove: (id: string) => apiClient.remove('sessions', id),
  /** Adds a roll to the loot log from this session onward. */
  addLoot: (sessionId: string, entry: NewLootLogEntry) => apiClient.addSessionLoot<Session>(sessionId, entry),
  /** Logs an item picked by hand in this session, from this session onward. */
  addItem: (sessionId: string, item: { kind: SendableItemKind; itemId: string }) => apiClient.addItemToSession<Session>(sessionId, item),
  /** Puts an item in the loot log of the Campaign's most recent Session, starting "Session 1" if it has none. */
  sendItemToCampaign: (campaignId: string, item: { kind: SendableItemKind; itemId: string }) =>
    apiClient.sendItemToCampaign<{ session: Session; campaignName: string; createdSession: boolean }>(campaignId, item),
  /** Hides an entry from this session onward (earlier sessions keep it). */
  removeLoot: (sessionId: string, entryId: string) => apiClient.removeSessionLoot<Session>(sessionId, entryId),
};
