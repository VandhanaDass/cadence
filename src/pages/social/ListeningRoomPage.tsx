import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Globe,
  Headphones,
  ListMusic,
  ListStart,
  Loader2,
  Lock,
  LogOut,
  Pause,
  Play,
  Plus,
  Power,
  RefreshCw,
  Search,
  Settings2,
  SkipBack,
  SkipForward,
  Trash2,
  UserMinus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button, LinkButton } from '@/components/common/Button';
import { EqualizerBars } from '@/components/common/EqualizerBars';
import { AudioVisualizer } from '@/components/media/AudioVisualizer';
import { YouTubeSearchPanel } from '@/components/media/YouTubeSearchPanel';
import { ChatPanel } from '@/components/rooms/ChatPanel';
import { LivingRoomStage } from '@/components/rooms/LivingRoomStage';
import { PageTransition } from '@/components/motion/MotionPrimitives';
import { ArtworkCover } from '@/components/ui/ArtworkCover';
import { Avatar } from '@/components/ui/Avatar';
import {
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { ErrorState, LoadingGrid } from '@/components/ui/StateViews';
import { usePlayer } from '@/context/PlayerContext';
import { getLivingRoomTheme } from '@/lib/livingRoomThemes';
import { useRoomPresence } from '@/hooks/useRoomPresence';
import { useRoomSocial } from '@/hooks/useRoomSocial';
import { sanitizeRoomQueue, useRoomSync } from '@/hooks/useRoomSync';
import {
  closeRoom,
  fetchRoomDetail,
  joinPublicRoom,
  leaveRoom,
  removeRoomMember,
  transferRoomHost,
  updateRoomSettings,
} from '@/services/roomsService';
import { formatTime } from '@/services/tracksService';
import type {
  RoomDetailData,
  RoomMemberDetail,
  SyncConnectionStatus,
  YouTubeLanguageFilter,
} from '@/types';

const EMPTY_MEMBERS: RoomMemberDetail[] = [];

function SyncStatusBadge({ status }: { status: SyncConnectionStatus }) {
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

export function ListeningRoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const {
    catalog,
    isPlaying,
    isLoading: isAudioBuffering,
    currentTime,
    duration,
  } = usePlayer();

  const [detail, setDetail] = useState<RoomDetailData | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedRoomId, setCopiedRoomId] = useState(false);
  const [joiningSelf, setJoiningSelf] = useState(false);
  const [requestedTrackId, setRequestedTrackId] = useState<string | null>(null);
  const [showHostSettings, setShowHostSettings] = useState(false);
  const [showRoomSearch, setShowRoomSearch] = useState(false);
  const [roomSearchInput, setRoomSearchInput] = useState('');
  const [roomSearchQuery, setRoomSearchQuery] = useState('');
  const [roomSearchLang, setRoomSearchLang] = useState<YouTubeLanguageFilter>('all');
  const [confirmClose, setConfirmClose] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<RoomMemberDetail | null>(null);
  const [seekDraft, setSeekDraft] = useState<number | null>(null);
  const seekCommitTimerRef = useRef<number | null>(null);

  // Host settings edit state
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPublic, setEditPublic] = useState(true);
  const [editMaxMembers, setEditMaxMembers] = useState(50);
  const [editArtwork, setEditArtwork] = useState('');

  const loadDetail = useCallback(
    async (silent = false) => {
      if (!roomId) return;
      if (!silent) {
        setStatus('loading');
      }
      setLoadError(null);
      try {
        const data = await fetchRoomDetail(roomId);
        setDetail(data);
        if (!silent) {
          setEditName(data.room.name);
          setEditDesc(data.room.description);
          setEditPublic(data.room.isPublic);
          setEditMaxMembers(data.room.maxMembers);
          setEditArtwork(data.room.artworkUrl ?? '');
          setStatus('ready');
        }
      } catch (err) {
        if (!silent) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load listening room.');
          setStatus('error');
        }
      }
    },
    [roomId]
  );

  useEffect(() => {
    return () => {
      if (seekCommitTimerRef.current !== null) {
        window.clearTimeout(seekCommitTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setRoomSearchQuery(roomSearchInput);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [roomSearchInput]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const demoRoleParam = searchParams.get('role');
  const isDemoMember = detail?.source === 'sample' && demoRoleParam === 'member';
  const currentMember = detail?.members.find((m) => m.userId === detail.currentUserId);
  const demoUserName =
    searchParams.get('name') || (isDemoMember ? 'Member Guest' : detail?.room.hostName || 'Host');
  const currentUserName =
    detail?.source === 'sample'
      ? demoUserName
      : currentMember?.displayName || 'Listener';

  const { onlineUserIds, listeningUserIds, presenceConnected } = useRoomPresence(
    detail?.room.id,
    detail?.currentUserId ?? null,
    Boolean(detail && detail.source === 'supabase' && detail.isMember),
    isPlaying,
    null
  );

  // Collaborative playback: all authenticated room members can control playback & queue
  const canControlPlayback = detail
    ? detail.source === 'sample'
      ? !isDemoMember
      : detail.isMember
    : false;
  const canChangeTheme = detail
    ? detail.source === 'sample'
      ? !isDemoMember
      : detail.currentUserRole === 'host' || detail.currentUserRole === 'moderator'
    : false;

  const hostOnlineInPresence = detail
    ? detail.source === 'supabase' && presenceConnected
      ? onlineUserIds.has(detail.room.hostId)
      : true
    : true;

  const {
    roomState,
    queue,
    themeId,
    activeTrack,
    roomClosed,
    syncStatus,
    syncError,
    lastDriftMs,
    resyncFromBackend,
    hostPlay,
    hostPause,
    hostSeek,
    hostChangeTrack,
    hostNextTrack,
    hostPreviousTrack,
    hostAddQueueTrack,
    hostPlayNextQueueItem,
    hostPlayNextTrack,
    hostRemoveQueueItem,
    hostMoveQueueItem,
    hostChangeTheme,
    clearSyncError,
  } = useRoomSync({
    roomId: detail?.room.id ?? roomId ?? 'demo-midnight-lofi',
    initialState: detail?.state ?? null,
    initialQueue: detail?.queue ?? [],
    initialThemeId: detail?.room.themeId ?? 'late-night',
    source: detail?.source ?? 'loading',
    canControlPlayback,
    hostUserId: detail?.room.hostId ?? 'sample-host',
    currentUserId: detail?.currentUserId ?? null,
    currentUserName,
    hostOnlineInPresence,
    onRefreshRoom: () => loadDetail(true),
  });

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
    roomId: detail?.room.id ?? roomId ?? 'demo-midnight-lofi',
    source: detail?.source ?? 'sample',
    currentUserId: detail?.currentUserId ?? null,
    currentUserName,
    members: detail?.members ?? EMPTY_MEMBERS,
    catalog,
  });

  if (status === 'loading') {
    return (
      <div className="mx-auto max-w-7xl space-y-6">
        <LoadingGrid count={3} />
      </div>
    );
  }

  if (status === 'error' || !detail) {
    return (
      <div className="mx-auto max-w-4xl py-8 space-y-4">
        <ErrorState
          title="Cannot access listening room"
          description={loadError ?? 'Room unavailable.'}
          onRetry={() => void loadDetail()}
        />
        <div className="flex justify-center">
          <LinkButton to="/rooms" variant="secondary" size="md">
            Back to Listening Rooms
          </LinkButton>
        </div>
      </div>
    );
  }

  const { room, members, currentUserId, currentUserRole, source } = detail;
  const isRoomEnded = roomClosed || !room.isActive;
  const safeQueue = sanitizeRoomQueue(queue);
  const isHost = source === 'sample' ? !isDemoMember : currentUserRole === 'host';
  const effectiveCanControlPlayback = canControlPlayback && !isRoomEnded;
  const canManageQueue = effectiveCanControlPlayback;
  const canEditRoomMeta =
    isHost && (source === 'supabase' || room.id.startsWith('demo-room-'));
  const activeTheme = getLivingRoomTheme(themeId);

  const displayedMembers = members.map((m) => ({
    ...m,
    isOnline: source === 'supabase' && presenceConnected ? onlineUserIds.has(m.userId) : m.isOnline,
  }));

  const onlineCount =
    source === 'supabase' && presenceConnected
      ? Math.max(onlineUserIds.size, 1)
      : displayedMembers.filter((m) => m.isOnline).length;
  const listeningCount =
    source === 'supabase' && presenceConnected
      ? listeningUserIds.size
      : sharedIsPlayingPreviewCount();

  function sharedIsPlayingPreviewCount() {
    return roomState?.status === 'playing' || isPlaying ? onlineCount : 0;
  }

  const stageTrack = activeTrack ?? safeQueue[0]?.track ?? catalog[0];
  const stageDuration = duration > 0 ? duration : stageTrack?.durationSeconds ?? 16;
  const sharedIsPlaying = roomState ? roomState.status === 'playing' : isPlaying;

  async function handleCopyInviteLink() {
    const inviteUrl = `${window.location.origin}/rooms/join?code=${encodeURIComponent(room.inviteCode)}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setActionError(`Copy invite link manually: ${inviteUrl}`);
    }
  }

  async function handleCopyRoomId() {
    try {
      await navigator.clipboard.writeText(room.id);
      setCopiedRoomId(true);
      setTimeout(() => setCopiedRoomId(false), 2000);
    } catch {
      setActionError(`Copy Room ID manually: ${room.id}`);
    }
  }

  async function handleLeaveRoom() {
    setActionError(null);
    try {
      await leaveRoom(room.id);
      navigate('/rooms');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not leave room.');
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);
    try {
      await updateRoomSettings(room.id, {
        name: editName,
        description: editDesc,
        isPublic: editPublic,
        maxMembers: editMaxMembers,
        artworkUrl: editArtwork || null,
      });
      setShowHostSettings(false);
      await loadDetail();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update room settings.');
    }
  }

  async function handleKickMember(targetUserId: string) {
    setActionError(null);
    try {
      await removeRoomMember(room.id, targetUserId);
      await loadDetail();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to remove participant.');
    }
  }

  async function handleTransferHost(targetUserId: string) {
    setActionError(null);
    try {
      await transferRoomHost(room.id, targetUserId);
      await loadDetail();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to transfer host privileges.');
    }
  }

  async function handleCloseRoom() {
    setActionError(null);
    try {
      await closeRoom(room.id);
      navigate('/rooms');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to close room.');
    }
  }

  const combinedError = actionError ?? syncError;

  return (
    <PageTransition className="mx-auto max-w-7xl space-y-6">
      {/* Room Header */}
      <header className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-3xl p-4 sm:p-6">
        <div className="flex items-center gap-4">
          <ArtworkCover
            from={room.gradientFrom}
            to={room.gradientTo}
            src={room.artworkUrl}
            label={room.name}
            size="md"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-lg font-bold text-[var(--cadence-text)] sm:text-2xl">
                {room.name}
              </h1>
              <Badge variant={room.isPublic ? 'cyan' : 'slate'}>
                {room.isPublic ? (
                  <>
                    <Globe className="h-3 w-3" />
                    Public
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3" />
                    Private
                  </>
                )}
              </Badge>
              <SyncStatusBadge status={syncStatus} />
            </div>

            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--cadence-text-muted)]">
              <span>
                Host: <span className="font-medium text-[var(--cadence-text)]">{room.hostName}</span>
              </span>
              <span>&middot;</span>
              <span>
                Invite Code:{' '}
                <span className="font-mono font-semibold text-[var(--cadence-accent-primary)]">
                  {room.inviteCode}
                </span>
              </span>
              <span>&middot;</span>
              <span className="inline-flex items-center gap-1">
                Room ID: <code className="font-mono text-[11px]">{room.id}</code>
              </span>
              {roomState && (
                <>
                  <span>&middot;</span>
                  <span>State v{roomState.version}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Badge variant="violet">
            <Users className="h-3.5 w-3.5" />
            {onlineCount} online &middot; {listeningCount} listening &middot; {displayedMembers.length}/{room.maxMembers}
          </Badge>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleCopyRoomId()}
          >
            {copiedRoomId ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedRoomId ? 'Copied ID' : 'Copy Room ID'}
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void resyncFromBackend()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Resync
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleCopyInviteLink()}
          >
            {copiedInvite ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedInvite ? 'Copied Link' : 'Copy Invite Link'}
          </Button>

          {canEditRoomMeta && (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowHostSettings((prev) => !prev)}
              >
                <Settings2 className="h-3.5 w-3.5" />
                Host Settings
              </Button>
              {!isRoomEnded && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmClose(true)}
                  className="text-rose-500 hover:bg-rose-500/15"
                >
                  <Power className="h-3.5 w-3.5" />
                  End Room
                </Button>
              )}
            </>
          )}

          {source === 'supabase' && !detail.isMember && room.isPublic && !isRoomEnded ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={joiningSelf}
              onClick={() => {
                setJoiningSelf(true);
                setActionError(null);
                void joinPublicRoom(room.id)
                  .then(() => loadDetail(true))
                  .catch((err) => {
                    setActionError(
                      err instanceof Error ? err.message : 'Unable to join room.'
                    );
                  })
                  .finally(() => setJoiningSelf(false));
              }}
            >
              {joiningSelf ? 'Joining...' : 'Join Room'}
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void handleLeaveRoom()}
              className="text-[var(--cadence-error)] hover:bg-[var(--cadence-error-bg)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Leave Room
            </Button>
          )}
        </div>
      </header>

      {isRoomEnded && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--cadence-warning-border)] bg-[var(--cadence-warning-bg)] px-4 py-3 text-xs text-[var(--cadence-text)]"
        >
          <span>This listening room has been closed by the host.</span>
          <LinkButton to="/rooms" variant="secondary" size="sm">
            Back to Listening Rooms
          </LinkButton>
        </div>
      )}

      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title={`End "${room.name}"?`}
        description="Ending the room disconnects all participants and disables old invitation links."
        confirmLabel="Confirm End Room"
        cancelLabel="Cancel"
        destructive
        onConfirm={handleCloseRoom}
      />

      {combinedError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] px-4 py-3 text-xs text-[var(--cadence-error)]"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{combinedError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              clearSyncError();
            }}
            className="font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Host-only Room Settings Panel */}
      {canEditRoomMeta && showHostSettings && (
        <form
          onSubmit={handleSaveSettings}
          className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4 border border-[var(--cadence-accent-soft-border)]"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[var(--cadence-text)]">Host Room Settings</h2>
            <button
              type="button"
              onClick={() => setConfirmClose(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-500/25 cursor-pointer"
            >
              <Power className="h-3.5 w-3.5" />
              Close Room
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="host-room-name" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
                Room name
              </label>
              <input
                id="host-room-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-3 text-sm text-[var(--cadence-text)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="host-room-max" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
                Max participants
              </label>
              <input
                id="host-room-max"
                type="number"
                min={2}
                max={500}
                value={editMaxMembers}
                onChange={(e) => setEditMaxMembers(Number(e.target.value))}
                className="mt-1.5 h-10 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-3 text-sm text-[var(--cadence-text)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="host-room-vis" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
                Visibility
              </label>
              <select
                id="host-room-vis"
                value={editPublic ? 'public' : 'private'}
                onChange={(e) => setEditPublic(e.target.value === 'public')}
                className="mt-1.5 h-10 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-3 text-sm text-[var(--cadence-text)] focus:outline-none"
              >
                <option value="public">Public</option>
                <option value="private">Private (Invite Code Only)</option>
              </select>
            </div>

            <div>
              <label htmlFor="host-room-art" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
                Artwork URL
              </label>
              <input
                id="host-room-art"
                type="url"
                value={editArtwork}
                onChange={(e) => setEditArtwork(e.target.value)}
                placeholder="https://..."
                className="mt-1.5 h-10 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-3 text-sm text-[var(--cadence-text)] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="host-room-desc" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
                Description
              </label>
              <input
                id="host-room-desc"
                type="text"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-3 text-sm text-[var(--cadence-text)] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowHostSettings(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Save Room Settings
            </Button>
          </div>
        </form>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left: Living Room Synchronized Music Player + Search + Shared Queue + Participants */}
        <div className="space-y-6 xl:col-span-8">
          <LivingRoomStage
            themeId={themeId}
            isPlaying={sharedIsPlaying}
            canChangeTheme={canChangeTheme}
            onChangeTheme={(nextTheme) => void hostChangeTheme(nextTheme)}
            reactions={reactions}
          >
            <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
              <ArtworkCover
                from={stageTrack?.gradientFrom ?? room.gradientFrom ?? activeTheme.gradientFrom}
                to={stageTrack?.gradientTo ?? room.gradientTo ?? activeTheme.gradientTo}
                src={stageTrack?.artworkUrl ?? room.artworkUrl}
                label={stageTrack?.title ?? room.name}
                size="lg"
                className="sm:h-40 sm:w-40 shadow-2xl"
              />

              <div className="min-w-0 flex-1 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="cyan">{stageTrack?.genre ?? 'Room Queue'}</Badge>
                    {stageTrack?.youtubeUrl && (
                      <a
                        href={stageTrack.youtubeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-pink-400/35 bg-pink-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-pink-100 hover:bg-pink-500/35"
                      >
                        YouTube
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {isAudioBuffering && (
                      <Badge variant="amber">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Buffering Audio
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <EqualizerBars active={isPlaying} />
                    <span className="text-[11px] text-slate-300">
                      {canControlPlayback
                        ? 'Collaborative Playback Controls Active'
                        : 'Listener Mode (Read-Only)'}
                    </span>
                  </div>
                </div>

                <div>
                  <h2 className="truncate font-display text-2xl font-bold text-white">
                    {stageTrack?.title ?? 'No track queued yet'}
                  </h2>
                  <p className="text-sm text-slate-300">
                    {stageTrack?.artist ?? 'Search YouTube or add a track to the queue to start listening'}
                  </p>
                </div>

                <AudioVisualizer
                  isPlaying={sharedIsPlaying}
                  gradientFrom={activeTheme.gradientFrom}
                  gradientTo={activeTheme.gradientTo}
                />

                {/* Shared Progress Bar */}
                <div className="space-y-1.5">
                  <input
                    type="range"
                    min={0}
                    max={stageDuration || 1}
                    step={0.1}
                    disabled={!canControlPlayback}
                    value={Math.min(seekDraft ?? currentTime, stageDuration || 1)}
                    onChange={(e) => {
                      if (!canControlPlayback) return;
                      const nextSec = Number(e.target.value);
                      setSeekDraft(nextSec);
                      if (seekCommitTimerRef.current !== null) {
                        window.clearTimeout(seekCommitTimerRef.current);
                      }
                      seekCommitTimerRef.current = window.setTimeout(() => {
                        seekCommitTimerRef.current = null;
                        setSeekDraft(null);
                        void hostSeek(nextSec);
                      }, 180);
                    }}
                    onPointerUp={() => {
                      if (!canControlPlayback || seekDraft === null) return;
                      if (seekCommitTimerRef.current !== null) {
                        window.clearTimeout(seekCommitTimerRef.current);
                        seekCommitTimerRef.current = null;
                      }
                      const finalSec = seekDraft;
                      setSeekDraft(null);
                      void hostSeek(finalSec);
                    }}
                    onKeyUp={() => {
                      if (!canControlPlayback || seekDraft === null) return;
                      if (seekCommitTimerRef.current !== null) {
                        window.clearTimeout(seekCommitTimerRef.current);
                        seekCommitTimerRef.current = null;
                      }
                      const finalSec = seekDraft;
                      setSeekDraft(null);
                      void hostSeek(finalSec);
                    }}
                    aria-label="Shared playback progress"
                    className="h-2 w-full cursor-pointer accent-violet-500 disabled:cursor-not-allowed disabled:opacity-75"
                  />
                  <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                    <span>{formatTime(seekDraft ?? currentTime)}</span>
                    <span className="text-[10px] text-slate-500">
                      Drift: {lastDriftMs > 0 ? `+${lastDriftMs}` : lastDriftMs}ms
                    </span>
                    <span>{formatTime(stageDuration)}</span>
                  </div>
                </div>

                {/* Transport Controls (Collaborative: all room members can control playback) */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={!canControlPlayback}
                      onClick={() => void hostPreviousTrack()}
                      aria-label="Room previous track"
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-200 transition hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <SkipBack className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      disabled={!canControlPlayback}
                      onClick={() => {
                        if (sharedIsPlaying) {
                          void hostPause();
                        } else {
                          void hostPlay();
                        }
                      }}
                      aria-label={sharedIsPlaying ? 'Room pause' : 'Room play'}
                      className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-600 to-sky-500 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {sharedIsPlaying ? (
                        <>
                          <Pause className="h-4 w-4 fill-current" />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 fill-current ml-0.5" />
                          Play
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={!canControlPlayback}
                      onClick={() => void hostNextTrack()}
                      aria-label="Room next track"
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-200 transition hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <SkipForward className="h-4 w-4" />
                    </button>
                  </div>

                  {!canControlPlayback && (
                    <button
                      type="button"
                      onClick={() => void resyncFromBackend()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-500/15 px-3 py-2 text-xs font-medium text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Sync Audio
                    </button>
                  )}
                </div>
              </div>
            </div>
          </LivingRoomStage>

          {/* Shared YouTube & Catalogue Music Search for Room */}
          {canManageQueue && (
            <section className="glass-panel rounded-3xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Search className="h-4 w-4 text-[var(--cadence-accent-primary)]" />
                  <h3 className="font-display text-sm font-bold text-[var(--cadence-text)]">
                    Search YouTube &amp; Add Songs to Room
                  </h3>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowRoomSearch((prev) => !prev)}
                >
                  {showRoomSearch ? 'Hide Music Search' : 'Search Songs'}
                </Button>
              </div>

              {showRoomSearch && (
                <div className="space-y-4">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]" />
                    <input
                      type="search"
                      value={roomSearchInput}
                      onChange={(e) => setRoomSearchInput(e.target.value)}
                      placeholder="Search any song, artist, Tamil, Hindi, Telugu, or English track..."
                      aria-label="Search music to add to room"
                      className="h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] pl-10 pr-4 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
                    />
                  </div>

                  <YouTubeSearchPanel
                    query={roomSearchQuery}
                    language={roomSearchLang}
                    onLanguageChange={setRoomSearchLang}
                    onSelectSuggestion={(kw) => {
                      setRoomSearchInput(kw);
                      setRoomSearchQuery(kw);
                    }}
                    alwaysShowPrompt={false}
                    onRoomPlayTrack={(track) => void hostChangeTrack(track)}
                    onRoomPlayNext={(track) => void hostPlayNextTrack(track)}
                    onRoomAddToQueue={(track) => void hostAddQueueTrack(track)}
                  />
                </div>
              )}
            </section>
          )}

          <div className="grid gap-6 md:grid-cols-2">
            {/* Shared Room Queue */}
            <section className="glass-panel rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--cadence-divider)] pb-3">
                <div className="flex items-center gap-2">
                  <ListMusic className="h-4 w-4 text-[var(--cadence-accent-primary)]" />
                  <h3 className="font-display text-sm font-bold text-[var(--cadence-text)]">
                    Shared Queue ({safeQueue.length})
                  </h3>
                </div>
                <span className="text-[11px] font-medium text-[var(--cadence-accent-primary)]">
                  {canManageQueue ? 'Collaborative Queue' : 'Read-Only'}
                </span>
              </div>

              {safeQueue.length === 0 ? (
                <p className="py-4 text-xs text-[var(--cadence-text-muted)]">No tracks queued in this room yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {safeQueue.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] p-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="w-4 text-center font-mono text-xs text-[var(--cadence-text-muted)]">
                          {idx + 1}
                        </span>
                        <ArtworkCover
                          from={item.track.gradientFrom}
                          to={item.track.gradientTo}
                          src={item.track.artworkUrl}
                          label={item.track.title}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[var(--cadence-text)]">
                            {item.track.title}
                          </p>
                          <p className="truncate text-[11px] text-[var(--cadence-text-muted)]">
                            {item.track.artist}
                            {item.addedByName ? ` · Added by ${item.addedByName}` : ''}
                          </p>
                        </div>
                      </div>

                      {canManageQueue && (
                        <div className="flex shrink-0 items-center gap-1">
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => void hostPlayNextQueueItem(item)}
                              title="Play next"
                              aria-label={`Play ${item.track.title} next`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-accent-primary)] hover:bg-[var(--cadence-accent-soft)] cursor-pointer"
                            >
                              <ListStart className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void hostMoveQueueItem(idx, 'up')}
                            aria-label={`Move ${item.track.title} up`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-secondary)] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === safeQueue.length - 1}
                            onClick={() => void hostMoveQueueItem(idx, 'down')}
                            aria-label={`Move ${item.track.title} down`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-secondary)] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void hostChangeTrack(item.track)}
                            aria-label={`Play ${item.track.title} in room`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--cadence-accent-soft)] text-[var(--cadence-accent-primary)] hover:bg-[var(--cadence-accent-primary)] hover:text-white cursor-pointer"
                          >
                            <Play className="h-3 w-3 fill-current ml-0.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void hostRemoveQueueItem(item.id)}
                            aria-label={`Remove ${item.track.title} from queue`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--cadence-surface)] text-[var(--cadence-error)] hover:bg-[var(--cadence-error-bg)] cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {canManageQueue ? (
                <div className="border-t border-[var(--cadence-divider)] pt-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--cadence-text-muted)]">
                    Quick Add to Room Queue
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {catalog.slice(0, 4).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void hostAddQueueTrack(t)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] px-2.5 py-1 text-[11px] text-[var(--cadence-text)] hover:border-[var(--cadence-accent-soft-border)] hover:bg-[var(--cadence-accent-soft)] cursor-pointer"
                      >
                        <Plus className="h-3 w-3 text-[var(--cadence-accent-primary)]" />
                        {t.title}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="border-t border-[var(--cadence-divider)] pt-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--cadence-text-muted)]">
                    Suggest a Song to the Room
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {catalog.slice(0, 4).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setRequestedTrackId(t.id);
                          void sendMessage(`Song request: ${t.title} by ${t.artist}`);
                          setTimeout(() => setRequestedTrackId(null), 2000);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] px-2.5 py-1 text-[11px] text-[var(--cadence-text)] hover:bg-[var(--cadence-accent-soft)] cursor-pointer"
                      >
                        {requestedTrackId === t.id ? (
                          <Check className="h-3 w-3 text-emerald-500" />
                        ) : (
                          <Plus className="h-3 w-3 text-[var(--cadence-accent-primary)]" />
                        )}
                        Request {t.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Participants Panel */}
            <section className="glass-panel rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--cadence-divider)] pb-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[var(--cadence-accent-primary)]" />
                  <h3 className="font-display text-sm font-bold text-[var(--cadence-text)]">
                    Participants ({displayedMembers.length})
                  </h3>
                </div>
                <span className="text-xs text-[var(--cadence-text-muted)]">
                  {onlineCount} online &middot; {listeningCount} listening
                </span>
              </div>

              <div className="space-y-2.5">
                {displayedMembers.map((person) => {
                  const initials = person.displayName
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();
                  const isSelf = currentUserId === person.userId;
                  const isPersonListening =
                    source === 'supabase' && presenceConnected
                      ? listeningUserIds.has(person.userId)
                      : person.isOnline && sharedIsPlaying;

                  return (
                    <div
                      key={person.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] p-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedProfile(person)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                      >
                        <Avatar
                          initials={initials || 'US'}
                          src={person.avatarUrl}
                          alt={person.displayName}
                          size="sm"
                          online={person.isOnline}
                          auraColor={person.isOnline ? activeTheme.auraColor : undefined}
                        />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-[var(--cadence-text)]">
                            <span className="truncate">{person.displayName}</span>
                            {person.role === 'host' && (
                              <Crown className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                            )}
                          </p>
                          <p className="flex items-center gap-1 truncate text-[11px] text-[var(--cadence-text-muted)]">
                            <span>@{person.username}</span>
                            <span>&middot;</span>
                            {isPersonListening ? (
                              <span className="inline-flex items-center gap-1 font-medium text-[var(--cadence-accent-primary)]">
                                <Headphones className="h-3 w-3" />
                                Listening now
                              </span>
                            ) : (
                              <span>{person.isOnline ? 'Online' : 'Offline'}</span>
                            )}
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Badge variant={person.role === 'host' ? 'amber' : 'slate'}>
                          {person.role}
                        </Badge>

                        {isHost && !isSelf && source === 'supabase' && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleTransferHost(person.userId)}
                              title="Transfer Host"
                              aria-label={`Transfer host to ${person.displayName}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-amber-500 hover:bg-amber-500/15 cursor-pointer"
                            >
                              <ArrowRightLeft className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleKickMember(person.userId)}
                              title="Remove from room"
                              aria-label={`Remove ${person.displayName}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-error)] hover:bg-[var(--cadence-error-bg)] cursor-pointer"
                            >
                              <UserMinus className="h-3 w-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>

        {/* Right: Real-Time Chat, Reactions & Dedications */}
        <div className="xl:col-span-4 xl:min-h-[600px]">
          <ChatPanel
            roomLabel="Room Chat"
            messages={messages}
            reactions={reactions}
            dedications={dedications}
            loadingMessages={loadingMessages}
            socialError={socialError}
            currentUserId={currentUserId}
            currentUserName={currentUserName}
            members={displayedMembers}
            catalog={catalog}
            activeTrackId={stageTrack?.id ?? null}
            onSendMessage={sendMessage}
            onSendReaction={sendReaction}
            onSendDedication={sendDedication}
            onClearError={clearSocialError}
          />
        </div>
      </div>

      {/* Public Participant Profile Dialog (never exposes private email/settings) */}
      <Dialog
        open={Boolean(selectedProfile)}
        onOpenChange={(open) => {
          if (!open) setSelectedProfile(null);
        }}
      >
        {selectedProfile && (
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <Avatar
                  initials={selectedProfile.displayName
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                  src={selectedProfile.avatarUrl}
                  alt={selectedProfile.displayName}
                  size="lg"
                  online={selectedProfile.isOnline}
                  auraColor={selectedProfile.isOnline ? activeTheme.auraColor : undefined}
                />
                <div>
                  <DialogTitle>{selectedProfile.displayName}</DialogTitle>
                  <p className="font-mono text-xs text-sky-400">@{selectedProfile.username}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Badge variant={selectedProfile.role === 'host' ? 'amber' : 'slate'}>
                      {selectedProfile.role}
                    </Badge>
                    <Badge variant={selectedProfile.isOnline ? 'emerald' : 'slate'}>
                      {selectedProfile.isOnline ? 'Online' : 'Offline'}
                    </Badge>
                  </div>
                </div>
              </div>
              <DialogDescription className="pt-2">
                Public room member profile. Private account fields are protected by Row Level Security.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSelectedProfile(null)}
              >
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </PageTransition>
  );
}
