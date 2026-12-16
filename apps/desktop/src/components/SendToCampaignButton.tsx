import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { campaignsApi, type Campaign } from '../api/campaigns';
import { sessionsApi, type SendableItemKind, type Session } from '../api/sessions';
import { alertDialog } from '../lib/confirm';
import { toast } from '../lib/toast';
import './SendToCampaignButton.css';

interface SendToCampaignButtonProps {
  kind: SendableItemKind;
  itemId: string;
  itemName: string;
  /** 'card' matches a ContentCard's Edit/Delete buttons; 'table' matches an Equipment table row's. */
  variant: 'card' | 'table';
}

interface CampaignChoice {
  campaign: Campaign;
  /** The Session the item would land in, or null when sending will start "Session 1". */
  latestSession: Session | null;
}

const MENU_WIDTH = 240;

// "Add to campaign" on an Equipment item: opens a short menu of Campaigns;
// picking one puts the item in the loot log of that Campaign's most recent
// Session (starting "Session 1" if it has none). Self-contained: it reads
// the Campaigns itself when opened, so a section only has to place it.
//
// The menu is portalled to <body> with fixed positioning because Equipment
// table rows sit inside a grid whose cells clip and stack below the sticky
// header, which would otherwise cut the menu off.
export default function SendToCampaignButton({ kind, itemId, itemName, variant }: SendToCampaignButtonProps) {
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState<CampaignChoice[] | null>(null);
  const [sending, setSending] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setChoices(null);
    Promise.all([campaignsApi.list(), sessionsApi.list()])
      .then(([campaigns, sessions]) => {
        if (cancelled) return;
        // Sessions come back in creation order, so a Campaign's last one is its most recent.
        const latest = new Map<string, Session>();
        for (const session of sessions) latest.set(session.campaignId, session);
        setChoices(campaigns.map((campaign) => ({ campaign, latestSession: latest.get(campaign.id) ?? null })));
      })
      .catch((err) => {
        if (cancelled) return;
        setOpen(false);
        alertDialog(err instanceof Error ? err.message : 'Could not load your Campaigns.');
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Below the button, right-aligned to it; above it instead when there's no room below.
  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const menuHeight = menuRef.current?.offsetHeight ?? 0;
    const below = rect.bottom + 4;
    const top = below + menuHeight > window.innerHeight - 8 ? Math.max(8, rect.top - 4 - menuHeight) : below;
    const left = Math.min(Math.max(8, rect.right - MENU_WIDTH), window.innerWidth - MENU_WIDTH - 8);
    setPosition({ top, left });
  }, [open, choices]);

  // Closes on a click elsewhere, Escape, or anything that would move the button out from under the menu.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

  async function send(campaignId: string) {
    setSending(true);
    try {
      const { session, campaignName } = await sessionsApi.sendItemToCampaign(campaignId, { kind, itemId });
      toast(`${itemName} sent to ${campaignName} · ${session.name}`);
      setOpen(false);
    } catch (err) {
      alertDialog(err instanceof Error ? err.message : `Could not send ${itemName} to that Campaign.`);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={variant === 'card' ? 'content-card__action send-to-campaign__trigger' : 'send-to-campaign__trigger'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Add ${itemName} to a campaign`}
        title="Add to a campaign's most recent session"
        onClick={() => setOpen((was) => !was)}
      >
        <span>+ Campaign</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="send-to-campaign__menu"
            role="menu"
            aria-label={`Send ${itemName} to`}
            style={{ width: MENU_WIDTH, top: position?.top ?? -9999, left: position?.left ?? -9999 }}
          >
            <p className="send-to-campaign__heading">Send to campaign</p>
            {choices === null && <p className="send-to-campaign__note">Loading&hellip;</p>}
            {choices?.length === 0 && (
              <p className="send-to-campaign__note">No campaigns yet. Create one on the Campaigns page first.</p>
            )}
            {choices?.map(({ campaign, latestSession }) => (
              <button
                key={campaign.id}
                type="button"
                role="menuitem"
                className="send-to-campaign__option"
                disabled={sending}
                onClick={() => send(campaign.id)}
              >
                <span className="send-to-campaign__name">{campaign.name}</span>
                <span className="send-to-campaign__session">
                  {latestSession ? latestSession.name : 'Starts Session 1'}
                </span>
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
