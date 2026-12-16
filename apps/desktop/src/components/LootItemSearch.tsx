import { useMemo, useState } from 'react';
import { weaponsApi } from '../api/weapons';
import { armorsApi } from '../api/armors';
import { lootApi } from '../api/loot';
import { consumablesApi } from '../api/consumables';
import type { SendableItemKind } from '../api/sessions';
import { useApiList } from '../lib/useApiList';
import ItemPicker from './ItemPicker';

export const ITEM_KIND_LABELS: Record<SendableItemKind, string> = {
  WEAPON: 'Weapon',
  ARMOR: 'Armor',
  LOOT: 'Loot',
  CONSUMABLE: 'Consumable',
};

interface SearchableItem {
  /** `${kind}:${id}`: ids are only unique within one collection, and the picker lists four. */
  id: string;
  name: string;
  gameSetId: string;
  kind: SendableItemKind;
  itemId: string;
  tier: number | null;
}

interface LootItemSearchProps {
  onAdd: (kind: SendableItemKind, itemId: string) => void;
}

// "+ Add item" in a Session's loot area: one search over every Weapon,
// Armor, Loot and Consumable, filterable by Tier and by which of the four it
// is. Picking a result hands it straight up, the way the Combat panel's
// pickers pull an Adversary in on a click. Self-contained: it reads the
// four lists itself and keeps them fresh when they're edited elsewhere.
export default function LootItemSearch({ onAdd }: LootItemSearchProps) {
  const [open, setOpen] = useState(false);
  const weapons = useApiList(weaponsApi.list, 'weapons');
  const armors = useApiList(armorsApi.list, 'armors');
  const loot = useApiList(lootApi.list, 'loot');
  const consumables = useApiList(consumablesApi.list, 'consumables');

  const items = useMemo<SearchableItem[]>(() => {
    const entry = (kind: SendableItemKind, r: { id: string; name: string; gameSetId: string }, tier: number | null) => ({
      id: `${kind}:${r.id}`,
      name: r.name,
      gameSetId: r.gameSetId,
      kind,
      itemId: r.id,
      tier,
    });
    return [
      ...weapons.items.map((w) => entry('WEAPON', w, w.tier)),
      ...armors.items.map((a) => entry('ARMOR', a, a.tier)),
      ...loot.items.map((l) => entry('LOOT', l, null)),
      ...consumables.items.map((c) => entry('CONSUMABLE', c, null)),
    ].sort((a, b) => a.name.localeCompare(b.name));
  }, [weapons.items, armors.items, loot.items, consumables.items]);

  function pick(id: string) {
    const item = items.find((i) => i.id === id);
    if (item) onAdd(item.kind, item.itemId);
  }

  return (
    <div className="loot-item-search">
      <button
        type="button"
        className={`loot-roller__add-item${open ? ' loot-roller__add-item--open' : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        {open ? 'Done adding' : '+ Add item'}
      </button>
      {open && (
        <ItemPicker
          items={items}
          value={null}
          onChange={pick}
          describe={(i) => ({ tier: i.tier, type: ITEM_KIND_LABELS[i.kind] })}
        />
      )}
    </div>
  );
}
