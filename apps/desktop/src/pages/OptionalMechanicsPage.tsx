import { useState } from 'react';
import { transformationsApi } from '../api/transformations';
import EntrySection from '../components/EntrySection';
import SetFilter from '../components/SetFilter';
import { loadEntryView, saveEntryView, type EntryView } from '../lib/entryView';
import '../components/SegmentedToggle.css';
import './BrowsePage.css';

const VIEW_KEY = 'daggerheart-optional-mechanics-view';

// Laid out exactly as Heritage is: the same sections, cards/table switch and Set filter.
export default function OptionalMechanicsPage() {
  const [setFilter, setSetFilter] = useState('all');
  const [view, setView] = useState<EntryView>(() => loadEntryView(VIEW_KEY));
  function changeView(next: EntryView) {
    setView(next);
    saveEntryView(VIEW_KEY, next);
  }

  return (
    <div className="browse-page">
      <div className="browse-page__header">
        <h1 className="browse-page__title">Optional Mechanics</h1>
        <div className="browse-page__header-actions">
          <div className="mode-toggle" role="group" aria-label="View">
            <button
              type="button"
              className={`mode-toggle__option${view === 'cards' ? ' mode-toggle__option--active' : ''}`}
              onClick={() => changeView('cards')}
            >
              Cards
            </button>
            <button
              type="button"
              className={`mode-toggle__option${view === 'table' ? ' mode-toggle__option--active' : ''}`}
              onClick={() => changeView('table')}
            >
              Table
            </button>
          </div>
          <SetFilter value={setFilter} onChange={setSetFilter} />
        </div>
      </div>
      <EntrySection title="Transformations" itemLabel="Transformation" api={transformationsApi} setFilter={setFilter} view={view} />
    </div>
  );
}
