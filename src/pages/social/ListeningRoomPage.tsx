import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Check,
  Copy,
  Crown,
  Globe,
  ListMusic,
  Loader2,
  Lock,
  LogOut,
  Pause,
  Play,
  Plus,
  Power,
  RefreshCw,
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
import { useRoomSync } from '@/hooks/useRoomSync';
import {
  closeRoom,
  fetchRoomDetail,
  leaveRoom,
  removeRoomMember,
  transferRoomHost,
  updateRoomSettings,
} from '@/services/roomsService';
import { formatTime } from '@/services/tracksService';
import type { RoomDetailData, RoomMemberDetail, SyncConnectionStatus } from '@/types';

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
  const [requestedTrackId, setRequestedTrackId] = useState<string | null>(null);
  const [showHostSettings, setShowHostSettings] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<RoomMemberDetail | null>(null);

  // Host settings edit state
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPublic, setEditPublic] = useState(true);
  const [editMaxMembers, setEditMaxMembers] = useState(50);
  const [editArtwork, setEditArtwork] = useState('');

  const loadDetail = useCallback(async () => {
    if (!roomId) return;
    setStatus('loading');
    setLoadError(null);
    try {
      const data = await fetchRoomDetail(roomId);
      setDetail(data);
      setEditName(data.room.name);
      setEditDesc(data.room.description);
      setEditPublic(data.room.isPublic);
      setEditMaxMembers(data.room.maxMembers);
      setEditArtwork(data.room.artworkUrl ?? '');
      setStatus('ready');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load listening room.');
      setStatus('error');
    }
  }, [roomId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const { onlineUserIds, presenceConnected } = useRoomPresence(
    detail?.room.id,
    detail?.currentUserId ?? null,
    Boolean(detail && detail.source === 'supabase' && detail.isMember)
  );

  const demoRoleParam = searchParams.get('role');
  const isDemoMember = detail?.source === 'sample' && demoRoleParam === 'member';
  const canControlPlayback = detail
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
    hostRemoveQueueItem,
    hostMoveQueueItem,
    hostChangeTheme,
    clearSyncError,
  } = useRoomSync({
    roomId: detail?.room.id ?? roomId ?? 'demo-midnight-lofi',
    initialState: detail?.state ?? null,
    initialQueue: detail?.queue ?? [],
    initialThemeId: detail?.room.themeId ?? 'late-night',
    source: detail?.source ?? 'sample',
    canControlPlayback,
    hostUserId: detail?.room.hostId ?? 'sample-host',
    currentUserId: detail?.currentUserId ?? null,
    hostOnlineInPresence,
    onRefreshRoom: loadDetail,
  });

  const currentMember = detail?.members.find((m) => m.userId === detail.currentUserId);
  const demoUserName = searchParams.get('name') || (isDemoMember ? 'Member Guest' : detail?.room.hostName || 'Host');
  const currentUserName =
    detail?.source === 'sample'
      ? demoUserName
      : currentMember?.displayName || 'Listener';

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
  const isHost = source === 'sample' ? !isDemoMember : currentUserRole === 'host';
  const canManageQueue = canControlPlayback;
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

  const stageTrack = activeTrack ?? queue[0]?.track ?? catalog[0];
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
              <h1 className="font-display text-lg font-bold text-white sm:text-2xl">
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

            <p className="mt-1 text-xs text-slate-400">
              Host: <span className="text-slate-200">{room.hostName}</span> &middot; Invite Code:{' '}
              <span className="font-mono font-semibold text-sky-300">{room.inviteCode}</span>
              {roomState && (
                <>
                  {' '}
                  &middot; State v{roomState.version}
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Badge variant="violet">
            <Users className="h-3.5 w-3.5" />
            {onlineCount} online &middot; {displayedMembers.length}/{room.maxMembers}
          </Badge>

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
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedInvite ? 'Copied Link' : 'Copy Invite Link'}
          </Button>

          {canEditRoomMeta && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowHostSettings((prev) => !prev)}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Host Settings
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void handleLeaveRoom()}
            className="text-rose-300 hover:bg-rose-500/15 hover:text-rose-200"
          >
            <LogOut className="h-3.5 w-3.5" />
            Leave Room
          </Button>
        </div>
      </header>

      {combinedError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-950/25 px-4 py-3 text-xs text-rose-100"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{combinedError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              clearSyncError();
            }}
            className="text-rose-200 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Host-only Room Settings Panel */}
      {canEditRoomMeta && showHostSettings && (
        <form
          onSubmit={handleSaveSettings}
          className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4 border border-violet-400/30"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-white">Host Room Settings</h2>
            <button
              type="button"
              onClick={() => setConfirmClose(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
            >
              <Power className="h-3.5 w-3.5" />
              Close Room
            </button>
          </div>

          <ConfirmDialog
            open={confirmClose}
            onOpenChange={setConfirmClose}
            title={`Close "${room.name}"?`}
            description="Closing the room ends the session for all active participants."
            confirmLabel="Confirm Close Room"
            cancelLabel="Cancel"
            destructive
            onConfirm={handleCloseRoom}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="host-room-name" className="block text-xs font-semibold text-slate-300">
                Room name
              </label>
              <input
                id="host-room-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="host-room-max" className="block text-xs font-semibold text-slate-300">
                Max participants
              </label>
              <input
                id="host-room-max"
                type="number"
                min={2}
                max={500}
                value={editMaxMembers}
                onChange={(e) => setEditMaxMembers(Number(e.target.value))}
                className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="host-room-vis" className="block text-xs font-semibold text-slate-300">
                Visibility
              </label>
              <select
                id="host-room-vis"
                value={editPublic ? 'public' : 'private'}
                onChange={(e) => setEditPublic(e.target.value === 'public')}
                className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-[#0b1022] px-3 text-sm text-white focus:outline-none"
              >
                <option value="public">Public</option>
                <option value="private">Private (Invite Code Only)</option>
              </select>
            </div>

            <div>
              <label htmlFor="host-room-art" className="block text-xs font-semibold text-slate-300">
                Artwork URL
              </label>
              <input
                id="host-room-art"
                type="url"
                value={editArtwork}
                onChange={(e) => setEditArtwork(e.target.value)}
                placeholder="https://..."
                className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="host-room-desc" className="block text-xs font-semibold text-slate-300">
                Description
              </label>
              <input
                id="host-room-desc"
                type="text"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white focus:outline-none"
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
        {/* Left: Living Room Synchronized Music Player + Shared Queue + Participants */}
        <div className="space-y-6 xl:col-span-8">
          <LivingRoomStage
            themeId={themeId}
            isPlaying={sharedIsPlaying}
            canChangeTheme={canControlPlayback}
            onChangeTheme={(nextTheme) => void hostChangeTheme(nextTheme)}
            reactions={reactions}
          >
            <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
              <ArtworkCover
                from={stageTrack.gradientFrom}
                to={stageTrack.gradientTo}
                src={stageTrack.artworkUrl}
                label={stageTrack.title}
                size="lg"
                className="sm:h-40 sm:w-40 shadow-2xl"
              />

              <div className="min-w-0 flex-1 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="cyan">{stageTrack.genre}</Badge>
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
                        ? 'Host Playback Controls Active'
                        : 'Listener Mode (Read-Only)'}
                    </span>
                  </div>
                </div>

                <div>
                  <h2 className="truncate font-display text-2xl font-bold text-white">
                    {stageTrack.title}
                  </h2>
                  <p className="text-sm text-slate-300">{stageTrack.artist}</p>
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
                    value={Math.min(currentTime, stageDuration || 1)}
                    onChange={(e) => {
                      if (canControlPlayback) {
                        void hostSeek(Number(e.target.value));
                      }
                    }}
                    aria-label="Shared playback progress"
                    className="h-2 w-full cursor-pointer accent-violet-500 disabled:cursor-not-allowed disabled:opacity-75"
                  />
                  <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                    <span>{formatTime(currentTime)}</span>
                    <span className="text-[10px] text-slate-500">
                      Drift: {lastDriftMs > 0 ? `+${lastDriftMs}` : lastDriftMs}ms
                    </span>
                    <span>{formatTime(stageDuration)}</span>
                  </div>
                </div>

                {/* Transport Controls (Host/Mod editable, Member read-only) */}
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

          <div className="grid gap-6 md:grid-cols-2">
            {/* Shared Room Queue */}
            <section className="glass-panel rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <ListMusic className="h-4 w-4 text-violet-300" />
                  <h3 className="font-display text-sm font-bold text-white">
                    Shared Queue ({queue.length})
                  </h3>
                </div>
                <span className="text-[11px] text-sky-300">
                  {canManageQueue ? 'Host Queue Control' : 'Read-Only'}
                </span>
              </div>

              {queue.length === 0 ? (
                <p className="py-4 text-xs text-slate-400">No tracks queued in this room yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {queue.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="w-4 text-center font-mono text-xs text-slate-500">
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
                          <p className="truncate text-xs font-semibold text-white">
                            {item.track.title}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">{item.track.artist}</p>
                        </div>
                      </div>

                      {canManageQueue && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void hostMoveQueueItem(idx, 'up')}
                            aria-label={`Move ${item.track.title} up`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === queue.length - 1}
                            onClick={() => void hostMoveQueueItem(idx, 'down')}
                            aria-label={`Move ${item.track.title} down`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void hostChangeTrack(item.track)}
                            aria-label={`Play ${item.track.title} in room`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-600/25 text-violet-200 hover:bg-violet-600 hover:text-white cursor-pointer"
                          >
                            <Play className="h-3 w-3 fill-current ml-0.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void hostRemoveQueueItem(item.id)}
                            aria-label={`Remove ${item.track.title} from queue`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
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
                <div className="border-t border-white/10 pt-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Add Track to Room Queue
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {catalog.slice(0, 4).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void hostAddQueueTrack(t.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-violet-600/25 cursor-pointer"
                      >
                        <Plus className="h-3 w-3 text-violet-300" />
                        {t.title}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="border-t border-white/10 pt-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Suggest a Song to the Host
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
                        className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-sky-500/20 cursor-pointer"
                      >
                        {requestedTrackId === t.id ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Plus className="h-3 w-3 text-sky-300" />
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
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-sky-300" />
                  <h3 className="font-display text-sm font-bold text-white">
                    Participants ({displayedMembers.length})
                  </h3>
                </div>
                <span className="text-xs text-slate-400">{onlineCount} online</span>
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

                  return (
                    <div
                      key={person.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedProfile(person)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                      >
                        <Avatar
                          initials={initials || 'US'}
                          size="sm"
                          online={person.isOnline}
                          auraColor={person.isOnline ? activeTheme.auraColor : undefined}
                        />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-white">
                            <span className="truncate">{person.displayName}</span>
                            {person.role === 'host' && (
                              <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                            )}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">
                            @{person.username} &middot; {person.isOnline ? 'Online' : 'Offline'}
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
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                            >
                              <ArrowRightLeft className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleKickMember(person.userId)}
                              title="Remove from room"
                              aria-label={`Remove ${person.displayName}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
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
