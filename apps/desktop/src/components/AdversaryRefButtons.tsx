import { createContext, useContext, useMemo } from 'react';
import { findAdversaryRefs, type AdversaryRef } from '../lib/adversaryRefs';
import './AdversaryRefButtons.css';

/** What a stat block needs to offer "add the Adversary this feature summons": the library to recognise names in, the way into the current fight, and the party size a `{ perPc }` quantity scales against. */
export interface CombatRefs {
  adversaries: { id: string; name: string }[];
  onAdd: (ref: AdversaryRef, ownerName: string) => void;
  partyCount: number;
}

// Provided by CombatPanel. A context, not props, because the buttons sit
// three components below it (tile, stat body, feature list) and none of the
// ones in between has any use for it. Absent anywhere else a feature list
// is shown, where there is no fight to add to and no buttons appear.
export const CombatRefsContext = createContext<CombatRefs | null>(null);

interface AdversaryRefButtonsProps {
  /** The feature's text. */
  text: string | null | undefined;
  /** Whose feature it is. */
  ownerName: string;
}

export default function AdversaryRefButtons({ text, ownerName }: AdversaryRefButtonsProps) {
  const combat = useContext(CombatRefsContext);
  const adversaries = combat?.adversaries;
  const refs = useMemo(() => (adversaries ? findAdversaryRefs(text, ownerName, adversaries) : []), [text, ownerName, adversaries]);
  if (!combat || refs.length === 0) return null;
  return (
    <span className="adversary-refs">
      {refs.map((ref) => {
        const resolved = typeof ref.quantity === 'object' ? Math.max(1, ref.quantity.perPc * combat.partyCount) : ref.quantity;
        const title =
          typeof ref.quantity === 'string'
            ? `Rolls ${ref.quantity} and adds that many`
            : typeof ref.quantity === 'object'
              ? `Scales with the party — ${combat.partyCount} PC${combat.partyCount === 1 ? '' : 's'} right now`
              : undefined;
        return (
          <button
            key={ref.adversaryId}
            type="button"
            className="adversary-refs__add"
            title={title}
            onClick={() => combat.onAdd(ref, ownerName)}
          >
            + {resolved === 1 ? '' : `${resolved} × `}
            {ref.name}
          </button>
        );
      })}
    </span>
  );
}
