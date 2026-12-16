import { useCallback, useEffect, useMemo, useState } from 'react';
import { campaignsApi, type Campaign } from '../api/campaigns';
import { partyMembersApi, type PartyMember } from '../api/partyMembers';
import { sessionsApi, type Session } from '../api/sessions';
import { COLLECTION_CHANGED, LOOT_LOG_CHANGED } from '../api/client';
import { CampaignBanner, CampaignBannerCreate } from '../components/CampaignBanner';
import CampaignDetail from '../components/CampaignDetail';
import CampaignForm from '../components/CampaignForm';
import MusicLibrary from '../components/MusicLibrary';
import SessionView from '../components/SessionView';
import { useApiList } from '../lib/useApiList';
import './CampaignsPage.css';

export interface SessionJumpRequest {
  campaignId: string;
  sessionId: string;
}

interface CampaignsPageProps {
  /** Set by the floating music player's "Back to Session" button — see App.tsx. */
  jumpToSession?: SessionJumpRequest | null;
  onJumpHandled?: () => void;
  /** Set by the Journal bubble's "Open →" action on a campaign row — see App.tsx. */
  jumpToCampaign?: string | null;
  onCampaignJumpHandled?: () => void;
  /** A Campaign's "Open frame" button: leaves for the Campaign Frames page — see App.tsx. */
  onOpenFrame?: (frameId: string) => void;
  /** Changes whenever a Campaign Frame is saved or deleted elsewhere — see App.tsx. */
  framesRevision?: number;
}

export default function CampaignsPage({
  jumpToSession,
  onJumpHandled,
  jumpToCampaign,
  onCampaignJumpHandled,
  onOpenFrame,
  framesRevision,
}: CampaignsPageProps) {
  const { items: campaigns, loading, error, upsert, remove } = useApiList<Campaign>(campaignsApi.list);
  const [partyMembers, setPartyMembers] = useState<PartyMember[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);

  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState<'campaigns' | 'music'>('campaigns');

  // Pages stay mounted, so a Session left open here would keep showing its
  // old loot log after an item is sent to its Campaign from the Equipment
  // page. Only that event is listened for, not every Session write: this
  // Session's own edits already come back through onSessionSaved, and
  // refetching on those could overwrite a newer optimistic change.
  const selectedSessionId = selectedSession?.id ?? null;
  const selectedSessionCampaignId = selectedSession?.campaignId ?? null;
  useEffect(() => {
    if (!selectedSessionId || !selectedSessionCampaignId) return;
    let latest = 0;
    function onChanged(e: Event) {
      if ((e as CustomEvent<string>).detail !== LOOT_LOG_CHANGED) return;
      const mine = ++latest;
      sessionsApi
        .listByCampaign(selectedSessionCampaignId!)
        .then((list) => {
          const fresh = list.find((s) => s.id === selectedSessionId);
          if (fresh && mine === latest) setSelectedSession(fresh);
        })
        .catch(() => {}); // the log on screen stays; the next send tries again
    }
    window.addEventListener(COLLECTION_CHANGED, onChanged);
    return () => {
      latest = -1;
      window.removeEventListener(COLLECTION_CHANGED, onChanged);
    };
  }, [selectedSessionId, selectedSessionCampaignId]);

  // Jumping straight to a Session from the floating music player (which can
  // be reached from any page) bypasses the normal gallery -> Campaign ->
  // Session drill-down, so it fetches that Campaign's Sessions itself rather
  // than relying on `sessions` already being loaded.
  useEffect(() => {
    if (!jumpToSession || campaigns.length === 0) return;
    let cancelled = false;
    sessionsApi
      .listByCampaign(jumpToSession.campaignId)
      .then((list) => {
        if (cancelled) return;
        const target = list.find((s) => s.id === jumpToSession.sessionId);
        if (target) {
          setSelectedCampaignId(jumpToSession.campaignId);
          setSelectedSession(target);
        }
      })
      .finally(() => {
        if (!cancelled) onJumpHandled?.();
      });
    return () => {
      cancelled = true;
    };
  }, [jumpToSession, campaigns.length, onJumpHandled]);

  // Unlike the Session jump above, a campaignId needs no async lookup to
  // trust — it came straight from campaignsApi.list() data the Journal
  // bubble already had in hand. Also clears any selectedSession left over
  // from browsing deep into a *different* campaign — otherwise the overview
  // render branch below (selectedCampaign && selectedSession) would show a
  // stale Session that doesn't belong to the campaign just jumped to.
  useEffect(() => {
    if (!jumpToCampaign) return;
    setSelectedCampaignId(jumpToCampaign);
    setSelectedSession(null);
    onCampaignJumpHandled?.();
  }, [jumpToCampaign, onCampaignJumpHandled]);

  // The banners summarize the party and sessions, both of which are edited
  // inside a Campaign's own pages — so refetch each time the gallery comes
  // back into view instead of trusting what was loaded on first mount.
  useEffect(() => {
    if (selectedCampaignId !== null) return;
    let cancelled = false;
    Promise.all([partyMembersApi.list(), sessionsApi.list()]).then(([members, sessionList]) => {
      if (cancelled) return;
      setPartyMembers(members);
      setSessions(sessionList);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedCampaignId]);

  const partyNamesByCampaign = useMemo(() => {
    const names = new Map<string, string[]>();
    for (const member of partyMembers) {
      names.set(member.campaignId, [...(names.get(member.campaignId) ?? []), member.name]);
    }
    return names;
  }, [partyMembers]);

  const sessionCountByCampaign = useMemo(() => {
    const counts = new Map<string, number>();
    for (const session of sessions) {
      counts.set(session.campaignId, (counts.get(session.campaignId) ?? 0) + 1);
    }
    return counts;
  }, [sessions]);

  const selectedCampaign = campaigns.find((c) => c.id === selectedCampaignId) ?? null;

  function handleSaved(saved: Campaign) {
    upsert(saved);
    setCreating(false);
  }

  // Stabilized so CampaignBanner (memoized) can skip re-rendering siblings
  // when only one row is opened — same reasoning as DomainBanner/
  // EquipmentPage. Editing/deleting now live inside CampaignDetail, once
  // you've opened a Campaign — this gallery's rows only open one.
  const handleOpenCampaign = useCallback((id: string) => setSelectedCampaignId(id), []);

  if (selectedCampaign && selectedSession) {
    // The Combat panel's multi-column Adversary/Environment grid is always
    // on screen now (there's no more Adventuring/Combat tab swap it was
    // conditional on), so the wide layout it needs is now unconditional too.
    return (
      <div className="campaigns-page campaigns-page--wide">
        <SessionView
          session={selectedSession}
          campaignId={selectedCampaign.id}
          campaignLevel={selectedCampaign.level}
          onBack={() => setSelectedSession(null)}
          onSessionSaved={(saved) => {
            setSelectedSession(saved);
            setSessions((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
          }}
          onSessionDeleted={(id) => {
            setSessions((prev) => prev.filter((s) => s.id !== id));
            setSelectedSession(null);
          }}
        />
      </div>
    );
  }

  if (selectedCampaign) {
    return (
      <div className="campaigns-page">
        <CampaignDetail
          campaign={selectedCampaign}
          onBack={() => setSelectedCampaignId(null)}
          onCampaignSaved={upsert}
          onOpenFrame={onOpenFrame}
          framesRevision={framesRevision}
          onCampaignDeleted={(id) => {
            remove(id);
            setSelectedCampaignId(null);
          }}
          onOpenSession={(session) => {
            setSessions((prev) => (prev.some((s) => s.id === session.id) ? prev : [...prev, session]));
            setSelectedSession(session);
          }}
        />
      </div>
    );
  }

  return (
    <div className="campaigns-page">
      <div className="campaigns-page__header">
        <h1 className="campaigns-page__title">{tab === 'music' ? 'Music' : 'Campaigns'}</h1>
        <div className="campaigns-page__tabs" role="tablist" aria-label="Campaigns sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'campaigns'}
            className={`campaigns-page__tab${tab === 'campaigns' ? ' campaigns-page__tab--active' : ''}`}
            onClick={() => setTab('campaigns')}
          >
            Campaigns
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'music'}
            className={`campaigns-page__tab${tab === 'music' ? ' campaigns-page__tab--active' : ''}`}
            onClick={() => setTab('music')}
          >
            Music
          </button>
        </div>
      </div>

      {tab === 'music' && <MusicLibrary />}

      {tab === 'campaigns' && loading && <p className="campaigns-page__status">Loading Campaigns&hellip;</p>}
      {tab === 'campaigns' && error && <p className="campaigns-page__status campaigns-page__status--error">{error}</p>}

      {tab === 'campaigns' && !loading && !error && (
        <>
          {creating && (
            <div className="campaigns-page__edit-panel">
              <CampaignForm initial={null} onSaved={handleSaved} onCancel={() => setCreating(false)} />
            </div>
          )}

          <div className="campaign-list">
            {campaigns.map((campaign) => (
              <CampaignBanner
                key={campaign.id}
                campaign={campaign}
                partyNames={partyNamesByCampaign.get(campaign.id) ?? []}
                sessionCount={sessionCountByCampaign.get(campaign.id) ?? 0}
                onOpen={handleOpenCampaign}
              />
            ))}
            <CampaignBannerCreate onClick={() => setCreating(true)} />
          </div>
        </>
      )}
    </div>
  );
}
