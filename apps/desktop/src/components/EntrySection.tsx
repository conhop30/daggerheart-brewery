import { useState } from 'react';
import type { Feature } from '../api/heroClasses';
import { useApiList, useEntityActions } from '../lib/useApiList';
import type { EntryView } from '../lib/entryView';
import EquipmentSection from './EquipmentSection';
import type { EquipmentTableColumn } from './EquipmentTable';
import { dash } from './EquipmentCards';
import EntryCard, { splitTagline } from './EntryCard';
import NamedFeatureForm from './NamedFeatureForm';

interface EntryRecord {
  id: string;
  name: string;
  description: string | null;
  features: Feature[];
  gameSetId: string;
}

function entryColumns<T extends EntryRecord>(): EquipmentTableColumn<T>[] {
  return [
    { key: 'name', label: 'Name', render: (e) => e.name, width: '1fr', emphasize: true },
    {
      key: 'description',
      label: 'Description',
      render: (e) => dash(e.description ? splitTagline(e.description).tagline : null),
      width: '2fr',
    },
    {
      key: 'features',
      label: 'Features',
      render: (e) => dash(e.features.map((f) => f.name).join(', ') || null),
      width: '1.5fr',
    },
  ];
}

interface EntrySectionProps<T extends EntryRecord> {
  /** Plural heading, e.g. "Communities". */
  title: string;
  /** Singular, for buttons and messages, e.g. "Community". */
  itemLabel: string;
  api: {
    list: () => Promise<T[]>;
    create: (body: { name: string; description?: string; features?: Feature[]; gameSetId: string }) => Promise<T>;
    update: (id: string, body: { name?: string; description?: string; features?: Feature[]; gameSetId?: string }) => Promise<T>;
    remove: (id: string) => Promise<unknown>;
  };
  /** A Set's id to show only that Set's entries, or 'all'. Owned by the page, since one filter covers every section on it. */
  setFilter: string;
  /** Cards or Table — owned by the page, same as Equipment's toggle. */
  view: EntryView;
}

// One heading's worth of Communities, Ancestries or Transformations: the
// "+ New" button, the inline create form, and either a grid of EntryCards
// or a dense reference table, same Cards/Table switch as Equipment (built
// on the same EquipmentSection shell — it was already fully generic, so
// reusing it here beat writing a second copy of the switch logic).
export default function EntrySection<T extends EntryRecord>({ title, itemLabel, api, setFilter, view }: EntrySectionProps<T>) {
  const list = useApiList(api.list);
  const actions = useEntityActions(list, api.remove, itemLabel);
  const [creating, setCreating] = useState(false);
  const editingItem = actions.editingItem;

  const shown = list.items
    .filter((item) => setFilter === 'all' || item.gameSetId === setFilter)
    .sort((a, b) => a.name.localeCompare(b.name));

  function form(initial?: T) {
    return (
      <NamedFeatureForm
        title={itemLabel}
        submitLabel={`Create ${itemLabel}`}
        initial={initial}
        create={api.create}
        update={api.update}
        onSaved={(saved) => {
          list.upsert(saved);
          if (initial) actions.cancelEdit();
          else setCreating(false);
        }}
        onCancel={initial ? actions.cancelEdit : () => setCreating(false)}
      />
    );
  }

  const emptyMessage =
    list.items.length === 0 ? `No ${title} yet — click + New ${itemLabel} above to create one.` : `No ${title} in this Set.`;

  return (
    <EquipmentSection<T>
      title={title}
      addButtons={
        <button type="button" className="browse-page__add-button" onClick={() => setCreating(true)}>
          + New {itemLabel}
        </button>
      }
      createForm={creating && form()}
      editForm={editingItem && form(editingItem)}
      loading={list.loading}
      error={list.error}
      items={shown}
      getKey={(item) => item.id}
      emptyMessage={emptyMessage}
      cardsLayout="grid"
      renderCard={(item) =>
        actions.editingId === item.id ? (
          form(item)
        ) : (
          <EntryCard item={item} onEdit={() => actions.edit(item.id)} onDelete={() => actions.handleDelete(item.id)} />
        )
      }
      table={{
        view,
        columns: entryColumns<T>(),
        onEdit: (item) => actions.edit(item.id),
        onDelete: (item) => actions.handleDelete(item.id),
        editing: Boolean(editingItem),
      }}
    />
  );
}
