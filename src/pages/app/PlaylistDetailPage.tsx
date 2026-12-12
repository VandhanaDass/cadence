import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Edit3,
  Globe,
  Heart,
  ImagePlus,
  ListMusic,
  Lock,
  Pause,
  Play,
  Plus,
  Search,
  Share2,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button, LinkButton } from '@/components/common/Button';
import { useToast } from '@/components/feedback/ToastProvider';
import { PageTransition } from '@/components/motion/MotionPrimitives';
import { ArtworkCover } from '@/components/ui/ArtworkCover';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState, LoadingGrid } from '@/components/ui/StateViews';
import { useAuth } from '@/context/AuthContext';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import {
  MAX_PLAYLIST_DESC_LENGTH,
  MAX_PLAYLIST_NAME_LENGTH,
  uploadPlaylistCoverImage,
  validatePlaylistInput,
} from '@/services/libraryService';
import { formatTime } from '@/services/tracksService';
import type { PlayerTrack } from '@/types';

function formatMetaDate(iso: string | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function PlaylistDetailPage() {
  const { playlistId } = useParams<{ playlistId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { pushToast } = useToast();
  const { catalog, currentTrack, isPlaying, playTrack } = usePlayer();
  const {
    playlists,
    storageMode,
    isLoading,
    error,
    clearError,
    isFavorite,
    toggleFavorite,
    updatePlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    moveTrackInPlaylist,
  } = useLibrary();

  const playlist = playlists.find((p) => p.id === playlistId);

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(playlist?.name ?? '');
  const [editDesc, setEditDesc] = useState(playlist?.description ?? '');
  const [editCover, setEditCover] = useState(playlist?.coverUrl ?? '');
  const [editPublic, setEditPublic] = useState(playlist?.isPublic ?? true);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletedRedirecting, setDeletedRedirecting] = useState(false);
  const [trackSearch, setTrackSearch] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const playlistTracks = useMemo(() => {
    if (!playlist) return [];
    return playlist.trackIds
      .map((id) => catalog.find((t) => t.id === id))
      .filter((t): t is PlayerTrack => Boolean(t));
  }, [playlist, catalog]);

  const availableToAdd = useMemo(() => {
    if (!playlist) return [];
    const existingSet = new Set(playlist.trackIds);
    const q = trackSearch.trim().toLowerCase();
    return catalog
      .filter((t) => !existingSet.has(t.id))
      .filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.genre.toLowerCase().includes(q)
      );
  }, [playlist, catalog, trackSearch]);

  if (isLoading || deletedRedirecting) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <LoadingGrid count={3} />
      </div>
    );
  }

  if (!playlist) {
    return (
      <div className="mx-auto max-w-4xl py-8">
        <EmptyState
          icon={ListMusic}
          title="Playlist not found"
          description="This playlist may have been deleted or you do not have permission to view it."
        />
        <div className="mt-4 flex justify-center">
          <LinkButton to="/playlists" variant="secondary" size="md">
            <ArrowLeft className="h-4 w-4" />
            Back to Playlists
          </LinkButton>
        </div>
      </div>
    );
  }

  const totalSeconds = playlistTracks.reduce((sum, t) => sum + t.durationSeconds, 0);
  const createdLabel = formatMetaDate(playlist.createdAt);
  const updatedLabel = formatMetaDate(playlist.updatedAt);

  function startEdit() {
    if (!playlist) return;
    setEditName(playlist.name);
    setEditDesc(playlist.description);
    setEditCover(playlist.coverUrl ?? '');
    setEditPublic(playlist.isPublic);
    setEditError(null);
    setEditing(true);
  }

  async function handleCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditError(null);
    setUploadingCover(true);
    try {
      const uploadedUrl = await uploadPlaylistCoverImage(user?.id ?? null, file);
      setEditCover(uploadedUrl);
      pushToast({
        title: 'Artwork updated',
        description:
          storageMode === 'supabase'
            ? 'Uploaded playlist artwork to storage.'
            : 'Prepared local demo artwork.',
        tone: 'info',
      });
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to upload artwork.');
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!playlist) return;
    setEditError(null);

    const validationError = validatePlaylistInput({
      name: editName,
      description: editDesc,
      coverUrl: editCover || null,
      isPublic: editPublic,
    });
    if (validationError) {
      setEditError(validationError);
      return;
    }

    setSavingEdit(true);
    try {
      await updatePlaylist(playlist.id, {
        name: editName,
        description: editDesc,
        coverUrl: editCover || null,
        isPublic: editPublic,
      });
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update playlist.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete() {
    if (!playlist) return;
    setDeleting(true);
    setDeletedRedirecting(true);
    setConfirmDeleteOpen(false);
    try {
      await deletePlaylist(playlist.id);
      navigate('/playlists', { replace: true });
    } catch {
      setDeletedRedirecting(false);
      setDeleting(false);
    }
  }

  function handleShufflePlay() {
    if (playlistTracks.length === 0) return;
    const shuffled = [...playlistTracks].sort(() => Math.random() - 0.5);
    playTrack(shuffled[0], shuffled);
  }

  async function handleShareLink() {
    if (!playlist) return;
    const shareUrl = `${window.location.origin}/playlists/${playlist.id}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
      pushToast({
        title: playlist.isPublic ? 'Playlist link copied' : 'Private link copied',
        description: playlist.isPublic
          ? 'Anyone with access can open this public playlist link.'
          : 'Only you can view private playlists until visibility is set to Public.',
        tone: 'info',
      });
    } catch {
      pushToast({
        title: 'Unable to copy link',
        description: shareUrl,
        tone: 'info',
      });
    }
  }

  return (
    <PageTransition className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/playlists"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--cadence-text-muted)] hover:text-[var(--cadence-text)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to My Playlists
        </Link>

        <Badge variant={storageMode === 'supabase' ? 'emerald' : 'amber'}>
          {storageMode === 'supabase' ? 'Synced to Supabase' : 'Local Demo Persistence'}
        </Badge>
      </div>

      {error && (
        <ErrorState
          title="Playlist action failed"
          description={error}
          onRetry={() => clearError()}
        />
      )}

      {/* Playlist Header */}
      <section className="cadence-surface rounded-3xl p-6 shadow-[var(--cadence-shadow-card)] sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <ArtworkCover
              from={playlist.gradientFrom}
              to={playlist.gradientTo}
              src={playlist.coverUrl}
              label={playlist.name}
              size="lg"
              className="sm:h-32 sm:w-32"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={playlist.isPublic ? 'cyan' : 'slate'}>
                  {playlist.isPublic ? (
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
                <span className="text-xs text-[var(--cadence-text-muted)]">
                  Created by{' '}
                  <strong className="text-[var(--cadence-text)]">{playlist.creatorName}</strong>
                </span>
              </div>

              <h1 className="mt-2 font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
                {playlist.name}
              </h1>
              <p className="mt-1.5 max-w-xl text-sm text-[var(--cadence-text-secondary)]">
                {playlist.description || 'No description added.'}
              </p>
              <p className="mt-2 text-xs text-[var(--cadence-text-muted)]">
                {playlistTracks.length} {playlistTracks.length === 1 ? 'track' : 'tracks'} &middot;{' '}
                {formatTime(totalSeconds)} total
                {createdLabel ? ` • Created ${createdLabel}` : ''}
                {updatedLabel && updatedLabel !== createdLabel ? ` • Updated ${updatedLabel}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={playlistTracks.length === 0}
              onClick={() => playTrack(playlistTracks[0], playlistTracks)}
            >
              <Play className="h-4 w-4 fill-current" />
              Play Playlist
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={playlistTracks.length < 2}
              onClick={handleShufflePlay}
            >
              <Shuffle className="h-3.5 w-3.5" />
              Shuffle
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleShareLink()}
            >
              {copiedLink ? (
                <Check className="h-3.5 w-3.5 text-[var(--cadence-success)]" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              {copiedLink ? 'Copied' : 'Share'}
            </Button>

            {playlist.isOwner && (
              <>
                <Button type="button" variant="secondary" size="sm" onClick={startEdit}>
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="text-rose-400 hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Accessible Confirmation Dialog */}
        <ConfirmDialog
          open={confirmDeleteOpen}
          onOpenChange={setConfirmDeleteOpen}
          title={`Delete "${playlist.name}"?`}
          description="This playlist and its track ordering will be permanently deleted. This action cannot be undone."
          confirmLabel="Confirm Delete"
          cancelLabel="Cancel"
          destructive
          loading={deleting}
          onConfirm={handleDelete}
        />

        {/* Edit Details Form */}
        {editing && (
          <form
            onSubmit={handleSaveEdit}
            className="mt-6 border-t border-[var(--cadence-divider)] pt-5 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-[var(--cadence-text)]">
              Edit Playlist Details
            </h2>
            {editError && (
              <p role="alert" className="text-xs text-[var(--cadence-error)]">
                {editError}
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="edit-pl-name"
                    className="block text-xs font-semibold text-[var(--cadence-text-secondary)]"
                  >
                    Name
                  </label>
                  <span className="text-[11px] text-[var(--cadence-text-muted)]">
                    {editName.trim().length}/{MAX_PLAYLIST_NAME_LENGTH}
                  </span>
                </div>
                <input
                  id="edit-pl-name"
                  type="text"
                  maxLength={MAX_PLAYLIST_NAME_LENGTH}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-3 text-sm text-[var(--cadence-text)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-pl-vis"
                  className="block text-xs font-semibold text-[var(--cadence-text-secondary)]"
                >
                  Visibility
                </label>
                <select
                  id="edit-pl-vis"
                  value={editPublic ? 'public' : 'private'}
                  onChange={(e) => setEditPublic(e.target.value === 'public')}
                  className="mt-1.5 h-10 w-full rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-3 text-sm text-[var(--cadence-text)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
                >
                  <option value="public">Public</option>
                  <option value="private">Private</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="edit-pl-desc"
                    className="block text-xs font-semibold text-[var(--cadence-text-secondary)]"
                  >
                    Description
                  </label>
                  <span className="text-[11px] text-[var(--cadence-text-muted)]">
                    {editDesc.trim().length}/{MAX_PLAYLIST_DESC_LENGTH}
                  </span>
                </div>
                <input
                  id="edit-pl-desc"
                  type="text"
                  maxLength={MAX_PLAYLIST_DESC_LENGTH}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-3 text-sm text-[var(--cadence-text)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <div>
                  <label
                    htmlFor="edit-pl-cover"
                    className="block text-xs font-semibold text-[var(--cadence-text-secondary)]"
                  >
                    Cover image URL (optional)
                  </label>
                  <input
                    id="edit-pl-cover"
                    type="url"
                    value={editCover}
                    onChange={(e) => setEditCover(e.target.value)}
                    placeholder="https://..."
                    className="mt-1.5 h-10 w-full rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-3 text-sm text-[var(--cadence-text)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
                  />
                </div>
                <label className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-3 text-xs font-semibold text-[var(--cadence-text-secondary)] transition hover:text-[var(--cadence-text)] cursor-pointer">
                  <ImagePlus className="h-3.5 w-3.5 text-[var(--cadence-accent-primary)]" />
                  <span>{uploadingCover ? 'Uploading...' : 'Upload Cover'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={(e) => void handleCoverUpload(e)}
                    disabled={uploadingCover}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={savingEdit || uploadingCover}>
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Track List */}
        <section className="cadence-surface rounded-3xl p-5 lg:col-span-7 space-y-4">
          <h2 className="font-display text-base font-bold text-[var(--cadence-text)]">
            Playlist Tracks ({playlistTracks.length})
          </h2>

          {playlistTracks.length === 0 ? (
            <EmptyState
              icon={ListMusic}
              title="No tracks in this playlist"
              description="Add tracks from the catalogue panel on the right or from Discovery."
            />
          ) : (
            <div className="space-y-2.5">
              {playlistTracks.map((track, idx) => {
                const isThisPlaying = currentTrack?.id === track.id && isPlaying;
                const liked = isFavorite(track.id);
                return (
                  <div
                    key={track.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] p-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-5 text-center font-mono text-xs text-[var(--cadence-text-muted)]">
                        {idx + 1}
                      </span>
                      <ArtworkCover
                        from={track.gradientFrom}
                        to={track.gradientTo}
                        src={track.artworkUrl}
                        label={track.title}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[var(--cadence-text)]">
                          {track.title}
                        </p>
                        <p className="truncate text-[11px] text-[var(--cadence-text-muted)]">
                          {track.artist}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="hidden font-mono text-[11px] text-[var(--cadence-text-muted)] sm:inline mr-1">
                        {track.duration}
                      </span>

                      <button
                        type="button"
                        onClick={() => void toggleFavorite(track.id)}
                        aria-label={
                          liked
                            ? `Remove ${track.title} from favourites`
                            : `Add ${track.title} to favourites`
                        }
                        aria-pressed={liked}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg border transition cursor-pointer ${
                          liked
                            ? 'border-fuchsia-400/35 bg-fuchsia-500/15 text-fuchsia-400'
                            : 'border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-muted)]'
                        }`}
                      >
                        <Heart className={`h-3.5 w-3.5 ${liked ? 'fill-current' : ''}`} />
                      </button>

                      {playlist.isOwner && (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void moveTrackInPlaylist(playlist.id, idx, 'up')}
                            aria-label={`Move ${track.title} up`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-secondary)] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === playlistTracks.length - 1}
                            onClick={() => void moveTrackInPlaylist(playlist.id, idx, 'down')}
                            aria-label={`Move ${track.title} down`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-secondary)] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void removeTrackFromPlaylist(playlist.id, track.id)}
                            aria-label={`Remove ${track.title} from playlist`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => playTrack(track, playlistTracks)}
                        aria-label={isThisPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--cadence-accent-soft)] text-[var(--cadence-accent-primary)] hover:bg-[var(--cadence-accent-primary)] hover:text-white cursor-pointer"
                      >
                        {isThisPlaying ? (
                          <Pause className="h-3.5 w-3.5 fill-current" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Add Tracks Picker */}
        {playlist.isOwner && (
          <aside className="cadence-surface rounded-3xl p-5 lg:col-span-5 space-y-4">
            <h2 className="font-display text-base font-bold text-[var(--cadence-text)]">
              Add Tracks
            </h2>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]" />
              <input
                type="search"
                value={trackSearch}
                onChange={(e) => setTrackSearch(e.target.value)}
                placeholder="Search catalogue to add..."
                aria-label="Search tracks to add"
                className="h-10 w-full rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] pl-9 pr-3 text-xs text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
              />
            </div>

            {availableToAdd.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--cadence-text-muted)]">
                All matching tracks are already in this playlist.
              </p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {availableToAdd.map((track) => (
                  <div
                    key={track.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] p-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ArtworkCover
                        from={track.gradientFrom}
                        to={track.gradientTo}
                        src={track.artworkUrl}
                        label={track.title}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[var(--cadence-text)]">
                          {track.title}
                        </p>
                        <p className="truncate text-[11px] text-[var(--cadence-text-muted)]">
                          {track.artist}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void addTrackToPlaylist(playlist.id, track.id)}
                      aria-label={`Add ${track.title} to ${playlist.name}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--cadence-accent-primary)] hover:bg-[var(--cadence-accent-primary)] hover:text-white cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      Add
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>
    </PageTransition>
  );
}
