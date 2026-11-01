import { createCrudApi } from './createCrudApi';

export interface Consumable {
  id: string;
  name: string;
  description: string | null;
  /** The corebook's own roll/lookup number for this item within its source table — same convention as Loot's. Null for homebrew Consumables with no roll number. */
  value: number | null;
  gameSetId: string;
}

export interface CreateConsumableRequest {
  name: string;
  description?: string;
  value?: number | null;
  gameSetId: string;
}

export type UpdateConsumableRequest = Partial<CreateConsumableRequest>;

export const consumablesApi = createCrudApi<Consumable, CreateConsumableRequest, UpdateConsumableRequest>(
  'consumables'
);
