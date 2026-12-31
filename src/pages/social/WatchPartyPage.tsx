import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  Copy,
  Crown,
  Globe,
  KeyRound,
  Link as LinkIcon,
  Loader2,
  Lock,
  LogOut,
  Pause,
  Play,
  PlusCircle,
  Power,
  RefreshCw,
  Tv,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ChatPanel } from '@/components/rooms/ChatPanel';
import { Avatar } from '@/components/ui/Avatar';
import { ErrorState, LoadingGrid } from '@/components/ui/StateViews';
import {
  YouTubeSyncPlayer,
  type YouTubePlayerHandle,
} from '@/components/watch/YouTubeSyncPlayer';
import { usePlayer } from '@/context/PlayerContext';
import { useOptionalAuth } from '@/context/AuthContext';
import { useRoomPresence } from '@/hooks/useRoomPresence';
import { useRoomSocial } from '@/hooks/useRoomSocial';
import { useWatchPartySync } from '@/hooks/useWatchPartySync';
import {
  allowDemoMode,
  isBackendConfigured,
  isProductionMissingSupabase,
  isSupabaseConfigured,
} from '@/lib/env';
import { parseYouTubeUrl } from '@/lib/youtube';
import { formatTime } from '@/services/tracksService';
import {
  createWatchPartyRpc,
  endWatchPartyRpc,
  fetchPublicWatchParties,
  fetchWatchPartyDetail,
  joinWatchPartyByCodeRpc,
  leaveWatchPartyRpc,
  resolveWatchPartyControlPermissions,
} from '@/services/watchPartyService';
import type { SyncConnectionStatus, WatchParty, WatchPartyDetailData } from '@/types';

function WatchSyncBadge({ status }: { status: SyncConnectionStatus }) {
  switch (status) {
    case 'synced':
      return (
        <Badge variant="emerald">
          <Wifi className="h-3 w-3" />
          Synced
        </Badge>
      );
    case 'demo_sync':
      return (
        <Badge variant="cyan">
          <Wifi className="h-3 w-3" />
          Demo Tab Sync
        </Badge>
      );
    case 'buffering':
      return (
        <Badge variant="amber">
          <Loader2 className="h-3 w-3 animate-spin" />
          Buffering
        </Badge>
      );
    case 'reconnecting':
    case 'connecting':
      return (
        <Badge variant="amber">
          <RefreshCw className="h-3 w-3 animate-spin" />
          {status === 'connecting' ? 'Connecting' : 'Reconnecting'}
        </Badge>
      );
    case 'host_disconnected':
      return (
        <Badge variant="amber">
          <WifiOff className="h-3 w-3" />
          Host Disconnected
        </Badge>
      );
    case 'error':
      return (
        <Badge variant="amber">
          <AlertTriangle className="h-3 w-3" />
          Sync Issue
        </Badge>
      );
  }
}

function WatchPartyHub() {
  const navigate = useNavigate();
  const auth = useOptionalAuth();
  const [searchParams] = useSearchParams();
  const initialInviteCode = (searchParams.get('code') ?? '').trim().toUpperCase();
  const [publicParties, setPublicParties] = useState<WatchParty[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const showDemoPartyLink = allowDemoMode && !isSupabaseConfigured && !isProductionMissingSupabase;

  const [title, setTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [createError, setCreateError] = useState<string | null>(null);
  const [shortsNote, setShortsNote] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [joinCode, setJoinCode] = useState(initialInviteCode);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [joiningPartyId, setJoiningPartyId] = useState<string | null>(null);

  useEffect(() => {
    if (initialInviteCode) {
      setJoinCode(initialInviteCode);
    }
  }, [initialInviteCode]);

  const loadParties = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const res = await fetchPublicWatchParties();
      setPublicParties(res.parties);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Unable to load watch parties.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadParties();
  }, [loadParties]);

  async function handleStartWatchParty(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    setShortsNote(null);

    if (!title.trim()) {
      setCreateError('Please enter a Watch Party title.');
      return;
    }

    const parsed = parseYouTubeUrl(videoUrl);
    if (!parsed) {
      setCreateError(
        'Enter a valid YouTube URL (watch?v=, youtu.be/, embed/, live/, or shorts/) or 11-character video ID.'
      );
      return;
    }

    if (parsed.isShorts) {
      setShortsNote('YouTube Shorts URL detected — some Shorts restrict external embedding.');
    }

    setCreating(true);
    try {
      const created = await createWatchPartyRpc({
        title,
        youtubeVideoId: parsed.videoId,
        isPublic,
      });
      navigate(`/watch/${created.id}`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to start Watch Party.');
    } finally {
      setCreating(false);
    }
  }

  async function handleJoinCode(e: React.FormEvent) {
    e.preventDefault();
    setJoinError(null);
    const trimmedCode = joinCode.trim().toUpperCase();
    if (auth && auth.authStatus === 'signed_out') {
      const target = trimmedCode
        ? `/watch?code=${encodeURIComponent(trimmedCode)}`
        : '/watch';
      navigate(`/login?redirect=${encodeURIComponent(target)}`);
      return;
    }
    setJoining(true);
    try {
      const id = await joinWatchPartyByCodeRpc(joinCode);
      navigate(`/watch/${id}`);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Invalid Watch Party invite code.');
    } finally {
      setJoining(false);
    }
  }

  async function handleJoinPublicParty(party: WatchParty) {
    if (party.id.startsWith('demo-')) {
      navigate(`/watch/${party.id}`);
      return;
    }
    if (auth && auth.authStatus === 'signed_out') {
      const target = `/watch?code=${encodeURIComponent(party.inviteCode)}`;
      navigate(`/login?redirect=${encodeURIComponent(target)}`);
      return;
    }
    setJoinError(null);
    setJoiningPartyId(party.id);
    try {
      const id = await joinWatchPartyByCodeRpc(party.inviteCode);
      navigate(`/watch/${id}`);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Unable to join Watch Party.');
    } finally {
      setJoiningPartyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant="cyan">
            <Tv className="h-3.5 w-3.5" />
            Watch Together
          </Badge>
          <h1 className="mt-3 font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
            YouTube Watch Parties
          </h1>
          <p className="mt-1 text-sm text-[var(--cadence-text-muted)]">
            Start a synchronized YouTube watch party or join an existing session with an invite code.
          </p>
        </div>

        {showDemoPartyLink && (
          <Link
            to="/watch/demo-party"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] px-4 py-2 text-xs font-semibold text-[var(--cadence-accent-primary)] hover:bg-[var(--cadence-surface-hover)]"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Open Demo Watch Party
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Start Watch Party */}
        <form
          onSubmit={handleStartWatchParty}
          className="glass-panel rounded-3xl p-6 space-y-4 lg:col-span-7"
        >
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[var(--cadence-text)]">
            <PlusCircle className="h-4 w-4 text-[var(--cadence-accent-primary)]" />
            Start Watch Party
          </h2>

          {createError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] px-3.5 py-2.5 text-xs text-[var(--cadence-error)]"
            >
              {createError}
            </div>
          )}

          {shortsNote && (
            <div className="rounded-xl border border-[var(--cadence-warning-border)] bg-[var(--cadence-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--cadence-text)]">
              {shortsNote}
            </div>
          )}

          <div>
            <label htmlFor="wp-title" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
              Watch Party Title
            </label>
            <input
              id="wp-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Friday Synth Live Session"
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] px-3.5 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="wp-url" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
              Supported YouTube Video URL
            </label>
            <div className="relative mt-1.5">
              <LinkIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]" />
              <input
                id="wp-url"
                type="text"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                className="h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] pl-10 pr-3.5 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsPublic(true)}
              className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                isPublic
                  ? 'border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-text)]'
                  : 'border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-secondary)] hover:bg-[var(--cadence-surface-elevated)]'
              }`}
            >
              <Globe className="h-3.5 w-3.5 text-[var(--cadence-accent-cyan)]" />
              Public
            </button>
            <button
              type="button"
              onClick={() => setIsPublic(false)}
              className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                !isPublic
                  ? 'border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-text)]'
                  : 'border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-secondary)] hover:bg-[var(--cadence-surface-elevated)]'
              }`}
            >
              <Lock className="h-3.5 w-3.5 text-[var(--cadence-accent-primary)]" />
              Private
            </button>
          </div>

          <Button type="submit" variant="primary" size="md" disabled={creating}>
            {creating ? 'Starting...' : 'Start Watch Party'}
          </Button>
        </form>

        {/* Join Watch Party */}
        <form
          onSubmit={handleJoinCode}
          className="glass-panel flex flex-col justify-between rounded-3xl p-6 space-y-4 lg:col-span-5"
        >
          <div className="space-y-4">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[var(--cadence-text)]">
              <KeyRound className="h-4 w-4 text-[var(--cadence-accent-primary)]" />
              Join Watch Party
            </h2>
            <div>
              <label htmlFor="wp-code" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
                Invitation Code
              </label>
              <input
                id="wp-code"
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="e.g. WCH-7730"
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] px-3.5 font-mono text-sm uppercase text-[var(--cadence-text)] placeholder:normal-case placeholder:font-sans placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
              />
            </div>

            {joinError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] px-3 py-2 text-xs text-[var(--cadence-error)]"
              >
                {joinError}
              </div>
            )}
          </div>

          <Button type="submit" variant="secondary" size="md" disabled={joining}>
            {joining ? 'Joining...' : 'Join Watch Party'}
          </Button>
        </form>
      </div>

      {/* Active Watch Parties */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-[var(--cadence-text)]">Active Watch Parties</h2>
        {loading ? (
          <LoadingGrid count={2} />
        ) : listError ? (
          <ErrorState
            title="Unable to load watch parties"
            description={listError}
            onRetry={() => void loadParties()}
          />
        ) : publicParties.length === 0 ? (
          <p className="rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] px-4 py-6 text-center text-xs text-[var(--cadence-text-muted)]">
            No active public watch parties yet. Start one above or join with an invite code.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {publicParties.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={joiningPartyId === p.id}
                onClick={() => void handleJoinPublicParty(p)}
                className="glass-card rounded-3xl p-4 space-y-3 text-left transition hover:border-sky-400/40 disabled:opacity-60 cursor-pointer"
              >
                <img
                  src={`https://i.ytimg.com/vi/${p.youtubeVideoId}/hqdefault.jpg`}
                  alt={p.title}
                  className="aspect-video w-full rounded-2xl object-cover border border-[var(--cadence-border)]"
                />
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate font-display text-base font-bold text-[var(--cadence-text)]">{p.title}</h3>
                  <span className="font-mono text-xs text-[var(--cadence-accent-primary)]">
                    {joiningPartyId === p.id ? 'Joining...' : p.inviteCode}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function WatchPartyRoom({ partyId }: { partyId: string }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { catalog, pausePlayback } = usePlayer();

  const [detail, setDetail] = useState<WatchPartyDetailData | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadParty = useCallback(
    async (silent = false) => {
      if (!silent) {
        setStatus('loading');
      }
      setLoadError(null);
      try {
        const data = await fetchWatchPartyDetail(partyId);
        setDetail(data);
        if (!silent) {
          setStatus('ready');
        }
      } catch (err) {
        if (!silent) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load Watch Party.');
          setStatus('error');
        }
      }
    },
    [partyId]
  );

  useEffect(() => {
    void loadParty();
  }, [loadParty]);

  if (status === 'loading') {
    return (
      <div className="mx-auto max-w-7xl">
        <LoadingGrid count={2} />
      </div>
    );
  }

  if (status === 'error' || !detail) {
    return (
      <div className="mx-auto max-w-4xl py-8 space-y-4">
        <ErrorState
          title="Watch Party unavailable"
          description={loadError ?? 'Could not load Watch Party.'}
          onRetry={() => void loadParty()}
        />
        <div className="flex justify-center">
          <Link to="/watch" className="text-xs font-semibold text-[var(--cadence-accent-primary)] hover:underline">
            &larr; Back to Watch Parties
          </Link>
        </div>
      </div>
    );
  }

  const demoRoleParam = searchParams.get('role');
  const isDemoMember = detail.source === 'sample' && demoRoleParam === 'member';
  const runtimeMode =
    detail.source === 'sample' ? 'sample' : isBackendConfigured ? 'backend' : 'supabase';
  const { canControlPlayback, canEndParty } = resolveWatchPartyControlPermissions(
    detail,
    runtimeMode,
    isDemoMember
  );
  const playbackRestrictionHint = canControlPlayback
    ? null
    : runtimeMode === 'backend'
      ? 'Only Watch Party members can control playback.'
      : 'Only the Watch Party host or moderator can control playback.';

  return (
    <WatchPartyRoomInner
      detail={detail}
      canControlPlayback={canControlPlayback}
      canEndParty={canEndParty}
      playbackRestrictionHint={playbackRestrictionHint}
      isDemoMember={isDemoMember}
      catalog={catalog}
      pausePlayback={pausePlayback}
      onRefreshParty={() => loadParty(true)}
      onExit={() => navigate('/watch')}
    />
  );
}

function WatchPartyRoomInner({
  detail,
  canControlPlayback,
  canEndParty,
  playbackRestrictionHint,
  isDemoMember,
  catalog,
  pausePlayback,
  onRefreshParty,
  onExit,
}: {
  detail: WatchPartyDetailData;
  canControlPlayback: boolean;
  canEndParty: boolean;
  playbackRestrictionHint: string | null;
  isDemoMember: boolean;
  catalog: ReturnType<typeof usePlayer>['catalog'];
  pausePlayback: () => void;
  onRefreshParty: () => Promise<void>;
  onExit: () => void;
}) {
  const [searchParams] = useSearchParams();
  const playerRef = useRef<YouTubePlayerHandle | null>(null);
  const pausedOnPartyEntryRef = useRef<string | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [shortsWarning, setShortsWarning] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [leavingParty, setLeavingParty] = useState(false);
  const [endingParty, setEndingParty] = useState(false);
  const [joiningSelf, setJoiningSelf] = useState(false);
  const [seekDraft, setSeekDraft] = useState<number | null>(null);
  const seekTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (pausedOnPartyEntryRef.current !== detail.party.id) {
      pausedOnPartyEntryRef.current = detail.party.id;
      pausePlayback();
    }
  }, [detail.party.id, pausePlayback]);

  useEffect(() => {
    return () => {
      if (seekTimerRef.current !== null) {
        window.clearTimeout(seekTimerRef.current);
      }
    };
  }, []);

  const { onlineUserIds, presenceConnected } = useRoomPresence(
    detail.party.roomId,
    detail.currentUserId,
    Boolean(detail.source === 'supabase' && detail.isMember)
  );

  const hostOnlineInPresence =
    detail.source === 'supabase' && presenceConnected
      ? onlineUserIds.has(detail.party.hostId)
      : true;

  const {
    partyState,
    syncStatus,
    syncError,
    localTime,
    videoDuration,
    videoTitle,
    lastDriftMs,
    setLocalTime,
    setVideoDuration,
    setVideoTitle,
    setIsBuffering,
    setSyncError,
    resyncFromBackend,
    hostPlay,
    hostPause,
    hostSeek,
    hostChangeVideo,
  } = useWatchPartySync({
    party: detail.party,
    source: detail.source,
    canControl: canControlPlayback,
    currentUserId: detail.currentUserId,
    hostOnlineInPresence,
    playerRef,
    onRefreshParty,
  });

  const currentMember = detail.members.find((m) => m.userId === detail.currentUserId);
  const currentUserName =
    detail.source === 'sample'
      ? searchParams.get('name') || (isDemoMember ? 'Viewer Guest' : detail.party.hostName || 'Host')
      : currentMember?.displayName || 'Viewer';

  const {
    messages,
    reactions,
    dedications,
    loadingMessages,
    socialError,
    sendMessage,
    sendReaction,
    sendDedication,
    clearSocialError,
  } = useRoomSocial({
    roomId: detail.party.roomId,
    source: detail.source,
    currentUserId: detail.currentUserId,
    currentUserName,
    members: detail.members,
    catalog,
  });

  const displayedMembers = detail.members.map((m) => ({
    ...m,
    isOnline: detail.source === 'supabase' && presenceConnected ? onlineUserIds.has(m.userId) : m.isOnline,
  }));

  async function handleCopyInvite() {
    const link = `${window.location.origin}/watch?code=${encodeURIComponent(partyState.inviteCode)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setUrlError(`Copy link manually: ${link}`);
    }
  }

  async function handleVideoUrlSubmit(e: React.FormEvent) {
    e.preventDefault();
    setUrlError(null);
    setShortsWarning(null);

    if (!canControlPlayback) {
      setUrlError("You are not permitted to change this Watch Party's video.");
      return;
    }

    const parsed = parseYouTubeUrl(urlInput);
    if (!parsed) {
      setUrlError(
        'Unsupported or invalid URL. Enter a valid youtube.com/watch?v=, youtu.be/, embed/, live/, or shorts/ URL.'
      );
      return;
    }

    if (parsed.isShorts) {
      setShortsWarning(
        'YouTube Shorts URL loaded. Note: some Shorts have owner embedding restrictions.'
      );
    }

    await hostChangeVideo(parsed.videoId);
    setUrlInput('');
  }

  async function handleEndWatchParty() {
    setEndingParty(true);
    setUrlError(null);
    try {
      if (detail.source === 'supabase') {
        await endWatchPartyRpc(partyState.id);
      }
      onExit();
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Unable to end Watch Party.');
    } finally {
      setEndingParty(false);
    }
  }

  async function handleLeaveWatchParty() {
    setLeavingParty(true);
    setUrlError(null);
    try {
      if (detail.source === 'supabase') {
        await leaveWatchPartyRpc(partyState.id, partyState.roomId);
      }
      onExit();
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Unable to leave Watch Party.');
    } finally {
      setLeavingParty(false);
    }
  }

  async function handleJoinAsMember() {
    setJoiningSelf(true);
    setUrlError(null);
    try {
      await joinWatchPartyByCodeRpc(partyState.inviteCode);
      await onRefreshParty();
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Unable to join Watch Party.');
    } finally {
      setJoiningSelf(false);
    }
  }

  const activeError = urlError ?? syncError;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Watch Party Header */}
      <header className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-3xl p-4 sm:p-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-lg">
            <Tv className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-lg font-bold text-[var(--cadence-text)] sm:text-2xl">
                {partyState.title}
              </h1>
              <WatchSyncBadge status={syncStatus} />
            </div>
            <p className="mt-0.5 text-xs text-[var(--cadence-text-muted)]">
              Host: <span className="font-medium text-[var(--cadence-text)]">{detail.party.hostName ?? 'Host'}</span> &middot;
              Invite <span className="font-mono text-[var(--cadence-accent-primary)]">{partyState.inviteCode}</span> &middot;
              State v{partyState.version}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="cyan">
            <Users className="h-3.5 w-3.5" />
            {displayedMembers.length} watching
          </Badge>

          <Button type="button" variant="secondary" size="sm" onClick={() => void resyncFromBackend()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Resync
          </Button>

          <Button type="button" variant="secondary" size="sm" onClick={() => void handleCopyInvite()}>
            {copiedInvite ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedInvite ? 'Copied' : 'Invite Link'}
          </Button>

          {canEndParty ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={endingParty}
              onClick={() => void handleEndWatchParty()}
              className="text-[var(--cadence-error)] hover:bg-[var(--cadence-error-bg)]"
            >
              <Power className="h-3.5 w-3.5" />
              {endingParty ? 'Ending...' : 'End Party'}
            </Button>
          ) : detail.isMember ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={leavingParty}
              onClick={() => void handleLeaveWatchParty()}
            >
              <LogOut className="h-3.5 w-3.5" />
              {leavingParty ? 'Leaving...' : 'Leave Party'}
            </Button>
          ) : detail.source === 'supabase' && partyState.isPublic && partyState.isActive ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={joiningSelf}
              onClick={() => void handleJoinAsMember()}
            >
              {joiningSelf ? 'Joining...' : 'Join Party'}
            </Button>
          ) : null}
        </div>
      </header>

      {!partyState.isActive && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--cadence-warning-border)] bg-[var(--cadence-warning-bg)] px-4 py-3 text-xs text-[var(--cadence-text)]"
        >
          <span>This Watch Party has ended.</span>
          <Link to="/watch" className="font-semibold underline">
            Back to Watch Parties
          </Link>
        </div>
      )}

      {activeError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] px-4 py-3 text-xs text-[var(--cadence-error)]"
        >
          <span>{activeError}</span>
          <button
            type="button"
            onClick={() => {
              setUrlError(null);
              setSyncError(null);
            }}
            className="font-semibold text-[var(--cadence-error)] underline hover:opacity-80 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {shortsWarning && (
        <div className="rounded-2xl border border-[var(--cadence-warning-border)] bg-[var(--cadence-warning-bg)] px-4 py-3 text-xs text-[var(--cadence-text)]">
          {shortsWarning}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Video Stage, Controls & Participants */}
        <div className="space-y-6 xl:col-span-8">
          <section className="glass-panel relative overflow-hidden rounded-3xl p-4 sm:p-5 space-y-4">
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full blur-3xl transition-opacity duration-700 ${
                partyState.playbackStatus === 'playing'
                  ? 'bg-sky-500/20 opacity-85'
                  : 'bg-violet-500/15 opacity-45'
              }`}
            />
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--cadence-text-muted)]">
              <span>Watch Party Video Stage</span>
              <span>UI-driven ambient glow (YouTube audio is isolated by IFrame security)</span>
            </div>
            <div className="relative z-10">
              <YouTubeSyncPlayer
              ref={playerRef}
              videoId={partyState.youtubeVideoId}
              canControl={canControlPlayback}
              onTitleDetected={setVideoTitle}
              onDurationDetected={setVideoDuration}
              onTimeTick={setLocalTime}
              onBufferingChange={setIsBuffering}
                onPlayerError={setSyncError}
                onReady={() => void resyncFromBackend()}
              />
            </div>

            {/* Video Metadata & Thumbnail Preview (intentional dark stage card) */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#080c19]/95 p-3">
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src={`https://i.ytimg.com/vi/${partyState.youtubeVideoId}/hqdefault.jpg`}
                  alt="Video thumbnail"
                  className="h-12 w-20 shrink-0 rounded-xl object-cover border border-white/10"
                />
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-bold text-white">
                    {videoTitle || `YouTube Video (${partyState.youtubeVideoId})`}
                  </p>
                  <p className="truncate text-[11px] text-slate-400">
                    ID: <span className="font-mono text-sky-300">{partyState.youtubeVideoId}</span> &middot;
                    {canControlPlayback ? ' Party Video Controls' : ' Synced Viewer (Read-Only)'}
                  </p>
                </div>
              </div>

              <span className="font-mono text-[11px] text-slate-400">
                Drift: {lastDriftMs > 0 ? `+${lastDriftMs}` : lastDriftMs}ms
              </span>
            </div>

            {/* Playback & Seek Bar (intentional dark stage card) */}
            <div className="space-y-2 rounded-2xl border border-white/[0.08] bg-[#080c19]/95 px-4 py-3">
              <input
                type="range"
                min={0}
                max={videoDuration > 0 ? videoDuration : 100}
                step={0.5}
                disabled={!canControlPlayback}
                value={Math.min(seekDraft ?? localTime, videoDuration > 0 ? videoDuration : 100)}
                onChange={(e) => {
                  if (!canControlPlayback) return;
                  const nextSec = Number(e.target.value);
                  setSeekDraft(nextSec);
                  if (seekTimerRef.current !== null) {
                    window.clearTimeout(seekTimerRef.current);
                  }
                  seekTimerRef.current = window.setTimeout(() => {
                    seekTimerRef.current = null;
                    setSeekDraft(null);
                    void hostSeek(nextSec);
                  }, 180);
                }}
                onPointerUp={() => {
                  if (!canControlPlayback || seekDraft === null) return;
                  if (seekTimerRef.current !== null) {
                    window.clearTimeout(seekTimerRef.current);
                    seekTimerRef.current = null;
                  }
                  const finalSec = seekDraft;
                  setSeekDraft(null);
                  void hostSeek(finalSec);
                }}
                onKeyUp={() => {
                  if (!canControlPlayback || seekDraft === null) return;
                  if (seekTimerRef.current !== null) {
                    window.clearTimeout(seekTimerRef.current);
                    seekTimerRef.current = null;
                  }
                  const finalSec = seekDraft;
                  setSeekDraft(null);
                  void hostSeek(finalSec);
                }}
                aria-label="Watch party video progress"
                className="h-2 w-full cursor-pointer accent-sky-400 disabled:cursor-not-allowed disabled:opacity-75"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={!canControlPlayback}
                    onClick={() => {
                      if (partyState.playbackStatus === 'playing') void hostPause();
                      else void hostPlay();
                    }}
                    aria-label={partyState.playbackStatus === 'playing' ? 'Video pause' : 'Video play'}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-sky-500 px-4 text-xs font-semibold text-white disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {partyState.playbackStatus === 'playing' ? (
                      <>
                        <Pause className="h-3.5 w-3.5 fill-current" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                        Play
                      </>
                    )}
                  </button>
                  <span className="font-mono text-xs text-slate-300">
                    {formatTime(localTime)} / {formatTime(videoDuration)}
                  </span>
                </div>

                {!canControlPlayback && playbackRestrictionHint && (
                  <span className="text-[11px] text-slate-400">{playbackRestrictionHint}</span>
                )}
              </div>
            </div>

            {/* Change Supported YouTube Video URL (Host/Mod only) */}
            <form onSubmit={handleVideoUrlSubmit} className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <LinkIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]" />
                <input
                  type="text"
                  disabled={!canControlPlayback}
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder={
                    canControlPlayback
                      ? 'Paste supported YouTube URL (watch?v=, youtu.be/, embed/, live/, or shorts/)...'
                      : 'Not permitted to change the video for this party'
                  }
                  aria-label="YouTube video URL"
                  className="h-10 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] pl-10 pr-3.5 text-xs text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] disabled:opacity-50 focus:border-[var(--cadence-accent-primary)] focus:outline-none"
                />
              </div>
              <Button type="submit" variant="primary" size="md" disabled={!canControlPlayback}>
                Load Video
              </Button>
            </form>
          </section>

          {/* Participants */}
          <section className="glass-panel rounded-3xl p-5">
            <h3 className="font-display text-sm font-bold text-[var(--cadence-text)]">
              Participants ({displayedMembers.length})
            </h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              {displayedMembers.map((person) => {
                const initials = person.displayName
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();
                return (
                  <div
                    key={person.id}
                    className="flex items-center gap-2.5 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] p-2.5"
                  >
                    <Avatar initials={initials || 'VW'} size="sm" online={person.isOnline} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-xs font-semibold text-[var(--cadence-text)]">
                        <span className="truncate">{person.displayName}</span>
                        {person.role === 'host' && <Crown className="h-3 w-3 shrink-0 text-amber-500" />}
                      </p>
                      <p className="truncate text-[11px] text-[var(--cadence-text-muted)]">
                        {person.role} &middot; {person.isOnline ? 'Online' : 'Offline'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Reused Real-Time Room Chat & Reactions */}
        <div className="xl:col-span-4 xl:min-h-[600px]">
          <ChatPanel
            roomLabel="Watch Party Chat"
            messages={messages}
            reactions={reactions}
            dedications={dedications}
            loadingMessages={loadingMessages}
            socialError={socialError}
            currentUserId={detail.currentUserId}
            currentUserName={currentUserName}
            members={displayedMembers}
            catalog={catalog}
            onSendMessage={sendMessage}
            onSendReaction={sendReaction}
            onSendDedication={sendDedication}
            onClearError={clearSocialError}
          />
        </div>
      </div>
    </div>
  );
}

export function WatchPartyPage() {
  const { partyId } = useParams<{ partyId?: string }>();
  if (!partyId) {
    return <WatchPartyHub />;
  }
  return <WatchPartyRoom partyId={partyId} />;
}
