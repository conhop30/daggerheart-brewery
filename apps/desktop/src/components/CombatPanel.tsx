import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { adversariesApi } from '../api/adversaries';
import { environmentsApi } from '../api/environments';
import type { SessionAdversary, UpdateSessionAdversaryRequest } from '../api/sessionAdversaries';
import { sessionEnvironmentsApi, type SessionEnvironment, type UpdateSessionEnvironmentRequest } from '../api/sessionEnvironments';
import { useApiList } from '../lib/useApiList';
import { isMinion, toBoardCells, type MoveAmount, type MoveTarget } from '../lib/minionGroups';
import ItemPicker from './ItemPicker';
import { CombatRefsContext, type CombatRefs } from './AdversaryRefButtons';
import type { AdversaryRef } from '../lib/adversaryRefs';
import { parseDamageNotation, rollDamage } from '../lib/dice';
import { titleCaseEnum } from '../lib/format';
import SessionAdversaryTile from './SessionAdversaryTile';
import SessionAdversaryStackTile from './SessionAdversaryStackTile';
import SessionEnvironmentTile from './SessionEnvironmentTile';
import './CombatPanel.css';
import { alertDialog } from '../lib/confirm';
import { toast } from '../lib/toast';

// A drag shows CombatPanel's own outlined card instead of the browser's
// snapshot of the tile, so the snapshot is swapped for nothing: one
// transparent pixel, made once so it has loaded long before any drag.
const NO_DRAG_IMAGE = new Image();
NO_DRAG_IMAGE.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** No natural game-data upper bound on "how many to add at once" — just a sane ceiling for the stepper. */
const MAX_ADD_QUANTITY = 20;

/** A SessionCombatSidebar click (see SessionView, which owns this) — `key` changes on every click, even re-clicking the same Adversary, so CombatPanel's effect below can tell "clicked again" apart from "nothing changed." */
export interface CombatSpotlightSignal {
  id: string;
  key: number;
}

interface CombatPanelProps {
  sessionId: string;
  /** The Combat tab currently being viewed — new Adversaries/Environments get pulled in under this id. */
  activeCombatId: string;
  /** The leftmost Combat tab (null while tabs are still loading) — Environments pulled in before tabs existed get adopted into it, see the effect below. */
  firstCombatId: string | null;
  // Adversaries are lifted up into SessionView (not owned here) because
  // SessionCombatSidebar shows the very same live list at the same time,
  // on the same screen — unlike Environments, which nothing else renders
  // concurrently, so they can stay fully self-contained below. Already
  // filtered down to the active Combat tab's roster by the time it reaches
  // here — see SessionView's activeSessionAdversaries.
  sessionAdversaries: SessionAdversary[];
  adversariesLoading: boolean;
  adversariesError: string | null;
  /** Set by SessionView when a SessionCombatSidebar row is clicked — see the spotlight effect below. */
  spotlightSignal: CombatSpotlightSignal | null;
  /** asStack: a Minion arrives as one stack of `quantity`, not that many tiles. */
  onPullInAdversary: (adversaryId: string, quantity: number, combatId: string, asStack: boolean) => void;
  onAdversaryChange: (adversary: SessionAdversary, patch: UpdateSessionAdversaryRequest) => void;
  onAdversaryRemove: (adversary: SessionAdversary) => void;
  /** Add or defeat Minions in a stack — see SessionView.handleMinionCount. */
  onMinionCount: (adversary: SessionAdversary, delta: number) => void;
  /** One of a stack (or a whole stack) was dragged and dropped somewhere — see lib/minionGroups.planMinionMove. */
  onMinionMove: (sourceId: string, amount: MoveAmount, target: MoveTarget) => void;
  /** A tile being dragged touched an identical one, which joins its stack on the spot — see lib/minionGroups.planPickUp. */
  onPickUp: (sourceId: string, targetId: string) => void;
  onRoll: (label: string, total: number) => void;
  /** How many PCs the Party has as of this Session — what a `{ perPc }` AdversaryRef quantity scales against. */
  partyCount: number;
}

// "#N" is computed here, not stored — it's purely a display convenience for
// telling un-renamed copies of the same Adversary apart ("Bear #1", "Bear
// #2"), recomputed fresh off the live list every render so pushing one out
// or renaming it never leaves a stale number behind. Only adversaries still
// at their default name (never customized in SessionAdversaryTile) count
// toward the numbering — once a copy gets its own name it no longer needs
// one, and dropping out of the count here is what lets SessionAdversaryTile
// tell "still just the pack name" apart from "customized" in the first
// place (see its isCustomLabel check).
function computeDuplicateSuffixes(list: SessionAdversary[]): Map<string, number> {
  const eligible = list.filter((a) => a.label.trim() === a.name.trim());
  const totals = new Map<string, number>();
  for (const a of eligible) totals.set(a.adversaryId, (totals.get(a.adversaryId) ?? 0) + 1);
  const counters = new Map<string, number>();
  const suffixes = new Map<string, number>();
  for (const a of eligible) {
    if ((totals.get(a.adversaryId) ?? 0) <= 1) continue;
    const n = (counters.get(a.adversaryId) ?? 0) + 1;
    counters.set(a.adversaryId, n);
    suffixes.set(a.id, n);
  }
  return suffixes;
}

// Pulls in, and persists its own SessionEnvironments — the same "own your
// own collection" shape PartyRoster already uses for campaignId.
// SessionAdversaries are handed down from SessionView instead (see the
// props comment above). What was pulled in during earlier sessions shows
// here too; changing one of those takes effect from this session onward,
// and pushing one out removes it from this session only.
export default function CombatPanel({
  sessionId,
  activeCombatId,
  firstCombatId,
  sessionAdversaries,
  adversariesLoading,
  adversariesError,
  spotlightSignal,
  onPullInAdversary,
  onAdversaryChange,
  onAdversaryRemove,
  onMinionCount,
  onMinionMove,
  onPickUp,
  onRoll,
  partyCount,
}: CombatPanelProps) {
  // What's being dragged right now, if anything: a whole tile (grabbed
  // anywhere on it), or one Minion out of a stack (by its pip). Plain state rather than dataTransfer,
  // which can't be read during dragover — and dragover is where a tile has
  // to decide whether it's a valid drop target.
  const [minionDrag, setMinionDrag] = useState<{ id: string; amount: MoveAmount } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  // Where the mouse went down. dragstart only ever reports the draggable
  // element itself, never what inside it was grabbed.
  const pressedOn = useRef<EventTarget | null>(null);

  // The outlined card that follows the pointer during a drag. Moved by
  // writing its transform directly, not through state: dragover fires
  // many times a second, and none of it is worth a re-render of the board.
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const ghostAt = useRef({ x: 0, y: 0 });
  function placeGhost(x: number, y: number) {
    ghostAt.current = { x, y };
    if (ghostRef.current) ghostRef.current.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  }

  // What that card says: whose it is, and how many are in hand.
  function dragGhost(): { name: string; count: number } | null {
    const dragged = sessionAdversaries.find((a) => a.id === minionDrag?.id);
    if (!minionDrag || !dragged) return null;
    if (minionDrag.amount === 'one') return { name: isMinion(dragged) ? dragged.name : dragged.label, count: 1 };
    const stackedWith = sessionAdversaries.filter((a) => a.id !== dragged.id && a.groupId != null && a.groupId === dragged.groupId);
    return { name: dragged.name, count: isMinion(dragged) ? dragged.count : 1 + stackedWith.length };
  }

  // Deferred a tick: re-rendering (the drop zone appearing) inside
  // dragstart itself makes Chromium cancel the drag.
  function startDrag(id: string, amount: MoveAmount) {
    setTimeout(() => setMinionDrag({ id, amount }), 0);
  }

  function endDrag() {
    setMinionDrag(null);
    setDropTarget(null);
  }

  // A drag that starts in a text or number field is the GM selecting what's
  // typed there, not moving anything.
  function startedInField(e: DragEvent): boolean {
    const pressed = pressedOn.current;
    if (!(pressed instanceof Element) || !pressed.closest('input, textarea, select')) return false;
    e.preventDefault();
    return true;
  }

  // What the strip under the board offers, which depends on what's in hand.
  function dropZoneLabel(): string {
    const dragged = sessionAdversaries.find((a) => a.id === minionDrag?.id);
    if (!dragged || isMinion(dragged)) return 'Drop here to split off into its own stack';
    const stacked = sessionAdversaries.some((a) => a.id !== dragged.id && a.groupId != null && a.groupId === dragged.groupId);
    if (!stacked) return 'Drag across identical stat blocks to stack them';
    return minionDrag?.amount === 'one' ? `Drop here to unstack ${dragged.label}` : 'Drop here to unstack them all';
  }

  // The dragged tile's own dragend isn't enough to end a drag: stacking can
  // unmount that very tile mid-drag (it becomes a row of another), and a
  // dragend fired on a node that's left the page never reaches React. The
  // browser sends no mouse events at all while a native drag is running, so
  // the first one to arrive means the drag is over, however it ended.
  const dragging = minionDrag != null;
  useEffect(() => {
    if (!dragging) return;
    const done = () => endDrag();
    // dragover is the only thing that reports where the pointer is while a
    // native drag runs. (0, 0) is what the browser reports as it lets go.
    const follow = (e: globalThis.DragEvent) => {
      if (e.clientX !== 0 || e.clientY !== 0) placeGhost(e.clientX, e.clientY);
    };
    document.addEventListener('dragover', follow);
    document.addEventListener('dragend', done);
    document.addEventListener('mousemove', done);
    document.addEventListener('mousedown', done);
    return () => {
      document.removeEventListener('dragover', follow);
      document.removeEventListener('dragend', done);
      document.removeEventListener('mousemove', done);
      document.removeEventListener('mousedown', done);
    };
  }, [dragging]);

  function dropProps(key: string, target: MoveTarget) {
    if (!minionDrag) return {};
    return {
      onDragOver: (e: DragEvent) => {
        e.preventDefault();
        if (dropTarget !== key) setDropTarget(key);
      },
      onDragLeave: () => setDropTarget((prev) => (prev === key ? null : prev)),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        onMinionMove(minionDrag.id, minionDrag.amount, target);
        endDrag();
      },
    };
  }

  // One tile's slot on the board: the wrapper that makes the whole stat
  // block draggable, and decides what a drag passing over it does.
  // `members` is the one Adversary a single tile shows, or every member of
  // a stack.
  function boardCell(members: SessionAdversary[], tile: ReactNode) {
    const first = members[0];
    const dragged = minionDrag ? sessionAdversaries.find((a) => a.id === minionDrag.id) : undefined;
    const other = dragged != null && !members.some((m) => m.id === dragged.id);
    const identical = other && dragged.adversaryId === first.adversaryId;
    // A whole tile dragged across its duplicate picks that duplicate up
    // the moment the pointer touches it — no drop needed, so one sweep can
    // gather several.
    const pickUp = identical && minionDrag!.amount === 'all';
    // Otherwise a tile is somewhere to drop: one of a stack onto its
    // duplicate, or a Minion onto a different Minion (a mixed group, which
    // only Minions form).
    const droppable = other && !pickUp && (identical || (isMinion(dragged) && isMinion(first)));
    const passProps = pickUp
      ? {
          onDragEnter: () => onPickUp(dragged.id, first.id),
          // Still has to accept the drag, or the cursor shows "not allowed" over it.
          onDragOver: (e: DragEvent) => e.preventDefault(),
        }
      : droppable
        ? dropProps(first.id, { stackId: first.id })
        : {};
    return (
      <div
        key={first.id}
        className={`combat-panel__cell${members.length > 1 ? ' combat-panel__cell--stack' : ''}${
          dropTarget === first.id ? ' combat-panel__cell--over' : ''
        }`}
        // The whole stat block is the handle. A button inside it still
        // works as a button — a click only fires on a press that's released
        // in place, and a press that turns into a drag never clicks.
        draggable
        onMouseDown={(e) => {
          pressedOn.current = e.target;
          // Where the outline will first appear, whichever part of the
          // tile (or pip, or row) the drag turns out to start from.
          ghostAt.current = { x: e.clientX, y: e.clientY };
        }}
        onDragStart={(e) => {
          if (startedInField(e)) return;
          // dataTransfer is missing from a synthetic dragstart (the e2e suite's).
          e.dataTransfer?.setDragImage(NO_DRAG_IMAGE, 0, 0);
          startDrag(first.id, 'all');
        }}
        onDragEnd={endDrag}
        {...passProps}
      >
        {tile}
      </div>
    );
  }

  const [sessionEnvironments, setSessionEnvironments] = useState<SessionEnvironment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState<'adversary' | 'environment' | null>(null);

  // Lifted out of each SessionAdversaryTile (which used to own this itself)
  // so a spotlight click can close every tile but one — a missing entry
  // defaults to open, matching that original per-tile default.
  const [tileFeaturesOpen, setTileFeaturesOpen] = useState<Record<string, boolean>>({});
  // A second, independent per-tile collapse — see SessionAdversaryTile's
  // bodyOpen prop comment for why it's orthogonal to tileFeaturesOpen above.
  const [tileBodyOpen, setTileBodyOpen] = useState<Record<string, boolean>>({});
  const [addQuantity, setAddQuantity] = useState(1);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  // Read inside the spotlight effect without needing sessionAdversaries in
  // its dependency array — that array gets a new reference on every HP/
  // Stress/Condition tick, and this effect must only run on an actual click.
  const sessionAdversariesRef = useRef(sessionAdversaries);
  sessionAdversariesRef.current = sessionAdversaries;

  function toggleFeatures(id: string) {
    setTileFeaturesOpen((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  }

  function toggleBody(id: string) {
    setTileBodyOpen((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  }

  // One button for the whole board: collapses every stat block, or, once
  // they all are, opens them again. Every Adversary gets an entry, not just
  // the one a stack is keyed by, so unstacking later doesn't reopen any.
  const anyBodyOpen = sessionAdversaries.some((a) => tileBodyOpen[a.id] ?? true);
  function setAllBodies(open: boolean) {
    setTileBodyOpen(Object.fromEntries(sessionAdversaries.map((a) => [a.id, open])));
  }

  // Closes every other pulled-in Adversary's Features and opens just the
  // targeted one, plus a brief fading highlight so it's obvious which tile
  // just moved. A one-time nudge, not a lock: toggleFeatures above is
  // untouched by this, so the user can freely reopen any other tile's
  // Features again right afterward. Setting highlightedId to null first,
  // then back on in the next animation frame, restarts the CSS fade even
  // when the very same Adversary is spotlighted twice in a row.
  useEffect(() => {
    if (!spotlightSignal) return;
    const { id } = spotlightSignal;
    setTileFeaturesOpen(() => {
      const next: Record<string, boolean> = {};
      // A stack's Features are keyed by its first member, so clicking any
      // member of it has to open the stack's.
      const target = sessionAdversariesRef.current.find((a) => a.id === id);
      for (const a of sessionAdversariesRef.current) {
        next[a.id] = a.id === id || (target?.groupId != null && a.groupId === target.groupId);
      }
      return next;
    });
    setHighlightedId(null);
    const raf = requestAnimationFrame(() => setHighlightedId(id));
    const timeout = setTimeout(() => setHighlightedId(null), 2500);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timeout);
    };
  }, [spotlightSignal]);

  const adversaries = useApiList(adversariesApi.list, 'adversaries');
  const environments = useApiList(environmentsApi.list, 'environments');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    sessionEnvironmentsApi
      .listBySession(sessionId)
      .then((se) => {
        if (!cancelled) setSessionEnvironments(se);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not load this session’s Environments.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  // Same one-time adoption SessionView does for Adversaries (see its
  // comment): an Environment with no combatId predates Combat tabs, and is
  // moved into the first tab for good.
  useEffect(() => {
    if (!firstCombatId || loading) return;
    const unassigned = sessionEnvironments.filter((e) => e.combatId == null);
    if (unassigned.length === 0) return;
    setSessionEnvironments((prev) => prev.map((e) => (e.combatId == null ? { ...e, combatId: firstCombatId } : e)));
    (async () => {
      try {
        for (const e of unassigned) {
          await sessionEnvironmentsApi.update(e.id, { combatId: firstCombatId }, { sessionId });
        }
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not move older Environments into the first Combat tab.');
      }
    })();
  }, [firstCombatId, loading, sessionEnvironments, sessionId]);

  function pullInAdversary(adversaryId: string) {
    setPickerOpen(null);
    const quantity = addQuantity;
    setAddQuantity(1);
    const asStack = adversaries.items.find((a) => a.id === adversaryId)?.type === 'MINION';
    onPullInAdversary(adversaryId, quantity, activeCombatId, asStack);
  }

  // A feature's "+ Bladed Guard" button (see AdversaryRefButtons). Where the
  // book gives dice for how many arrive, they're rolled here and the roll
  // goes in the log like any other.
  const onPullInRef = useRef(onPullInAdversary);
  onPullInRef.current = onPullInAdversary;
  const onRollRef = useRef(onRoll);
  onRollRef.current = onRoll;
  const combatRefs = useMemo<CombatRefs>(
    () => ({
      adversaries: adversaries.items,
      partyCount,
      onAdd: (ref: AdversaryRef, ownerName: string) => {
        let quantity = 1;
        if (typeof ref.quantity === 'number') quantity = ref.quantity;
        else if (typeof ref.quantity === 'object') {
          quantity = ref.quantity.perPc * partyCount;
        } else {
          const dice = parseDamageNotation(ref.quantity);
          if (dice) {
            quantity = rollDamage(dice).total;
            onRollRef.current(`${ownerName}: ${ref.quantity} ${ref.name}`, quantity);
          }
        }
        quantity = Math.max(1, Math.min(MAX_ADD_QUANTITY, quantity));
        const asStack = adversaries.items.find((a) => a.id === ref.adversaryId)?.type === 'MINION';
        onPullInRef.current(ref.adversaryId, quantity, activeCombatId, asStack);
      },
    }),
    [adversaries.items, activeCombatId, partyCount]
  );

  async function pullInEnvironment(environmentId: string) {
    setPickerOpen(null);
    try {
      const pulled = await sessionEnvironmentsApi.create({ sessionId, environmentId, combatId: activeCombatId });
      setSessionEnvironments((prev) => [...prev, pulled]);
    } catch (err) {
      alertDialog(err instanceof Error ? err.message : 'Could not pull that Environment in.');
    }
  }

  async function handleEnvironmentChange(environment: SessionEnvironment, patch: UpdateSessionEnvironmentRequest) {
    setSessionEnvironments((prev) => prev.map((e) => (e.id === environment.id ? { ...e, ...patch } : e)));
    try {
      await sessionEnvironmentsApi.update(environment.id, patch, { sessionId });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save that change.');
    }
  }

  async function handleEnvironmentRemove(environment: SessionEnvironment) {
    setSessionEnvironments((prev) => prev.filter((e) => e.id !== environment.id));
    try {
      await sessionEnvironmentsApi.remove(environment.id, { sessionId });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not push that Environment out.');
    }
  }

  const duplicateSuffixes = computeDuplicateSuffixes(sessionAdversaries);
  const ghost = dragGhost();
  const visibleEnvironments = sessionEnvironments.filter((e) => e.combatId === activeCombatId);
  const pinnedEnvironments = visibleEnvironments.filter((e) => e.pinned);
  const boardEnvironments = visibleEnvironments.filter((e) => !e.pinned);

  return (
    <div className="combat-panel">
      <div className="combat-panel__toolbar">
        <button
          type="button"
          className="combat-panel__pull-button"
          onClick={() => setPickerOpen(pickerOpen === 'adversary' ? null : 'adversary')}
        >
          + Add Adversary
        </button>
        <button
          type="button"
          className="combat-panel__pull-button"
          onClick={() => setPickerOpen(pickerOpen === 'environment' ? null : 'environment')}
        >
          + Add Environment
        </button>
        {sessionAdversaries.length > 0 && (
          <button type="button" className="combat-panel__collapse-all" onClick={() => setAllBodies(!anyBodyOpen)}>
            {anyBodyOpen ? 'Collapse All' : 'Expand All'}
          </button>
        )}
      </div>

      {pickerOpen === 'adversary' && (
        <div className="combat-panel__picker">
          <ItemPicker
            items={adversaries.items}
            describe={(a) => ({ tier: a.tier, type: a.type ? titleCaseEnum(a.type) : null })}
            value={null}
            onChange={pullInAdversary}
            quantity={{ value: addQuantity, onChange: setAddQuantity, max: MAX_ADD_QUANTITY }}
          />
        </div>
      )}
      {pickerOpen === 'environment' && (
        <div className="combat-panel__picker">
          <ItemPicker
            items={environments.items}
            describe={(e) => ({ tier: e.tier, type: e.category ? titleCaseEnum(e.category) : null })}
            value={null}
            onChange={pullInEnvironment}
          />
        </div>
      )}

      {(loading || adversariesLoading) && <p className="combat-panel__status">Loading combatants&hellip;</p>}
      {(error || adversariesError) && (
        <p className="combat-panel__status combat-panel__status--error">{error || adversariesError}</p>
      )}

      {!loading && !error && !adversariesLoading && !adversariesError && sessionAdversaries.length === 0 && visibleEnvironments.length === 0 && (
        <p className="combat-panel__status">Nothing pulled in yet — use the buttons above to bring in a fight.</p>
      )}

      <CombatRefsContext.Provider value={combatRefs}>
      {/* A pinned Environment is the one thing that isn't a column of the
          board: it runs the full width above it, as short as it can be. */}
      {pinnedEnvironments.length > 0 && (
        <div className="combat-panel__pinned">
          {pinnedEnvironments.map((environment) => (
            <SessionEnvironmentTile
              key={environment.id}
              environment={environment}
              masterFeatures={environments.items.find((e) => e.id === environment.environmentId)?.features}
              onChange={(patch) => handleEnvironmentChange(environment, patch)}
              onRemove={() => handleEnvironmentRemove(environment)}
            />
          ))}
        </div>
      )}
      <div className="combat-panel__grid">
        {toBoardCells(sessionAdversaries).map((cell) => {
          if (cell.kind === 'stack') {
            const first = cell.stacks[0];
            return boardCell(
              cell.stacks,
              <SessionAdversaryStackTile
                members={cell.stacks}
                masterFeatures={adversaries.items.find((a) => a.id === first.adversaryId)?.features}
                duplicateSuffixes={duplicateSuffixes}
                featuresOpen={tileFeaturesOpen[first.id] ?? true}
                onToggleFeatures={() => toggleFeatures(first.id)}
                bodyOpen={tileBodyOpen[first.id] ?? true}
                onToggleBody={() => toggleBody(first.id)}
                spotlightedId={highlightedId}
                onChange={onAdversaryChange}
                onRemove={onAdversaryRemove}
                onKill={(member) => onAdversaryChange(member, { slain: true })}
                onUnstack={(member) => onAdversaryChange(member, { groupId: null })}
                onMemberDragStart={(member, e) => {
                  // Its own drag, not the stat block's: just this one member.
                  e.stopPropagation();
                  if (startedInField(e)) return;
                  e.dataTransfer?.setDragImage(NO_DRAG_IMAGE, 0, 0);
                  startDrag(member.id, 'one');
                }}
                onAddAnother={() => onPullInAdversary(first.adversaryId, 1, activeCombatId, false)}
                onRoll={onRoll}
              />
            );
          }
          const tiles = cell.stacks.map((adversary) =>
            boardCell(
              [adversary],
              <SessionAdversaryTile
                adversary={adversary}
                // Features aren't part of the session snapshot (nothing about them
                // is live-tracked state), so they're looked up live from the master
                // record instead of duplicating them into every pull-in — undefined
                // just means the master was deleted since, and the section hides.
                masterFeatures={adversaries.items.find((a) => a.id === adversary.adversaryId)?.features}
                duplicateSuffix={duplicateSuffixes.get(adversary.id) ?? null}
                featuresOpen={tileFeaturesOpen[adversary.id] ?? true}
                onToggleFeatures={() => toggleFeatures(adversary.id)}
                bodyOpen={tileBodyOpen[adversary.id] ?? true}
                onToggleBody={() => toggleBody(adversary.id)}
                spotlighted={highlightedId === adversary.id}
                onChange={(patch) => onAdversaryChange(adversary, patch)}
                onRemove={() => onAdversaryRemove(adversary)}
                onKill={() => onAdversaryChange(adversary, { slain: true })}
                onCountChange={(delta) => onMinionCount(adversary, delta)}
                onPipDragStart={() => startDrag(adversary.id, 'one')}
                onAddAnother={() => onPullInAdversary(adversary.adversaryId, 1, activeCombatId, false)}
                onRoll={onRoll}
              />
            )
          );
          // Returned bare, not as a one-item array, so a tile that turns
          // into a stack mid-drag keeps the same wrapper element.
          if (cell.kind === 'single') return tiles[0];
          return (
            <div className="combat-panel__group" key={cell.groupId}>
              <p className="combat-panel__group-label">
                Minion group ×{cell.stacks.reduce((sum, stack) => sum + stack.count, 0)}
              </p>
              <div className="combat-panel__grid">{tiles}</div>
            </div>
          );
        })}
        {boardEnvironments.map((environment) => (
          <SessionEnvironmentTile
            key={environment.id}
            environment={environment}
            masterFeatures={environments.items.find((e) => e.id === environment.environmentId)?.features}
            onChange={(patch) => handleEnvironmentChange(environment, patch)}
            onRemove={() => handleEnvironmentRemove(environment)}
          />
        ))}
      </div>
      </CombatRefsContext.Provider>

      {ghost && (
        <div
          className={`combat-panel__ghost${ghost.count > 1 ? ' combat-panel__ghost--pile' : ''}`}
          ref={(el) => {
            ghostRef.current = el;
            if (el) placeGhost(ghostAt.current.x, ghostAt.current.y);
          }}
          aria-hidden="true"
        >
          <span className="combat-panel__ghost-name">{ghost.name}</span>
          {ghost.count > 1 && (
            <span className="combat-panel__ghost-count" key={ghost.count}>
              ×{ghost.count}
            </span>
          )}
        </div>
      )}

      {minionDrag && (
        <div
          className={`combat-panel__new-group${dropTarget === 'newGroup' ? ' combat-panel__new-group--over' : ''}`}
          {...dropProps('newGroup', 'newGroup')}
        >
          {dropZoneLabel()}
        </div>
      )}
    </div>
  );
}
