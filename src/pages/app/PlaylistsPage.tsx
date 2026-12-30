import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ImagePlus, ListMusic, Plus, X } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button, LinkButton } from '@/components/common/Button';
import { useToast } from '@/components/feedback/ToastProvider';
import { PageTransition } from '@/components/motion/MotionPrimitives';
import { PlaylistCard } from '@/components/ui/PlaylistCard';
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

export function PlaylistsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { catalog, playTrack } = usePlayer();
  const { playlists, storageMode, isLoading, error, createPlaylist, refreshLibrary } = useLibrary();
  const { pushToast } = useToast();

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  async function handleCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setUploadingCover(true);
    try {
      const uploadedUrl = await uploadPlaylistCoverImage(user?.id ?? null, file);
      setCoverUrl(uploadedUrl);
      pushToast({
        title: 'Playlist artwork ready',
        description:
          storageMode === 'supabase'
            ? 'Uploaded playlist cover to storage.'
            : 'Prepared local demo cover preview.',
        tone: 'info',
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to process cover image.');
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const validationError = validatePlaylistInput({
      name,
      description,
      coverUrl: coverUrl || null,
      isPublic,
    });
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const created = await createPlaylist({
        name,
        description,
        coverUrl: coverUrl || null,
        isPublic,
      });
      setName('');
      setDescription('');
      setCoverUrl('');
      setShowCreate(false);
      navigate(`/playlists/${created.id}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create playlist.');
    } finally {
      setSubmitting(false);
    }
  }

  function handlePlayPlaylist(trackIds: string[]) {
    const resolved = trackIds
      .map((id) => catalog.find((t) => t.id === id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
    if (resolved.length > 0) {
      playTrack(resolved[0], resolved);
    }
  }

  return (
    <PageTransition className="mx-auto max-w-7xl space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="violet">
              <ListMusic className="h-3.5 w-3.5" />
              Personal Library
            </Badge>
            <Badge variant={storageMode === 'supabase' ? 'emerald' : 'amber'}>
              {storageMode === 'supabase' ? 'Synced to Supabase' : 'Local Demo Persistence'}
            </Badge>
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
            My Playlists
          </h1>
          <p className="mt-1 text-sm text-[var(--cadence-text-muted)]">
            Create, edit, reorder tracks, and play full collections through the global player.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LinkButton to="/library" variant="secondary" size="md">
            Music Library
          </LinkButton>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() => setShowCreate((prev) => !prev)}
          >
            {showCreate ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showCreate ? 'Close Form' : 'Create Playlist'}
          </Button>
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="cadence-surface rounded-3xl p-5 shadow-[var(--cadence-shadow-card)] sm:p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-bold text-[var(--cadence-text)]">
            Create New Playlist
          </h2>

          {formError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] px-3.5 py-2.5 text-xs text-[var(--cadence-error)]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="playlist-name"
                  className="block text-xs font-semibold text-[var(--cadence-text-secondary)]"
                >
                  Playlist name
                </label>
                <span className="text-[11px] text-[var(--cadence-text-muted)]">
                  {name.trim().length}/{MAX_PLAYLIST_NAME_LENGTH}
                </span>
              </div>
              <input
                id="playlist-name"
                type="text"
                maxLength={MAX_PLAYLIST_NAME_LENGTH}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sunset Ambient Mix"
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-3.5 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="playlist-visibility"
                className="block text-xs font-semibold text-[var(--cadence-text-secondary)]"
              >
                Visibility
              </label>
              <select
                id="playlist-visibility"
                value={isPublic ? 'public' : 'private'}
                onChange={(e) => setIsPublic(e.target.value === 'public')}
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-3.5 text-sm text-[var(--cadence-text)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
              >
                <option value="public">Public (Shareable)</option>
                <option value="private">Private (Only me)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="playlist-description"
                  className="block text-xs font-semibold text-[var(--cadence-text-secondary)]"
                >
                  Description
                </label>
                <span className="text-[11px] text-[var(--cadence-text-muted)]">
                  {description.trim().length}/{MAX_PLAYLIST_DESC_LENGTH}
                </span>
              </div>
              <textarea
                id="playlist-description"
                rows={2}
                maxLength={MAX_PLAYLIST_DESC_LENGTH}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the mood or theme..."
                className="mt-1.5 w-full rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] p-3 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <div>
                <label
                  htmlFor="playlist-cover"
                  className="block text-xs font-semibold text-[var(--cadence-text-secondary)]"
                >
                  Cover image URL (optional)
                </label>
                <input
                  id="playlist-cover"
                  type="url"
                  value={coverUrl}
                  onChange={(e) => setCoverUrl(e.target.value)}
                  placeholder="https://example.com/cover.jpg (leave blank for gradient artwork)"
                  className="mt-1.5 h-11 w-full rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-3.5 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
                />
              </div>

              <label className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-3.5 text-xs font-semibold text-[var(--cadence-text-secondary)] transition hover:border-[var(--cadence-accent-soft-border)] hover:text-[var(--cadence-text)] cursor-pointer">
                <ImagePlus className="h-4 w-4 text-[var(--cadence-accent-primary)]" />
                <span>{uploadingCover ? 'Uploading...' : 'Upload Image'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => void handleCoverUpload(e)}
                  disabled={uploadingCover}
                  className="sr-only"
                />
              </label>
            </div>

            {coverUrl && (
              <div className="sm:col-span-2 flex items-center justify-between gap-3 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] p-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={coverUrl}
                    alt="Playlist cover preview"
                    className="h-12 w-12 shrink-0 rounded-xl object-cover border border-[var(--cadence-border)]"
                  />
                  <p className="truncate text-xs text-[var(--cadence-text-secondary)]">
                    Cover image ready
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setCoverUrl('')}
                >
                  Remove
                </Button>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={submitting || uploadingCover}>
              {submitting ? 'Creating...' : 'Save Playlist'}
            </Button>
          </div>
        </form>
      )}

      {isLoading && <LoadingGrid count={3} />}

      {error && (
        <ErrorState
          title="Could not load playlists"
          description={error}
          onRetry={() => void refreshLibrary()}
        />
      )}

      {!isLoading && !error && playlists.length === 0 && (
        <EmptyState
          icon={ListMusic}
          title="No playlists created yet"
          description="Create your first playlist to organize tracks and play them together."
          actionLabel="Create First Playlist"
          onAction={() => setShowCreate(true)}
        />
      )}

      {!isLoading && !error && playlists.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {playlists.map((pl) => (
            <PlaylistCard
              key={pl.id}
              playlist={{
                id: pl.id,
                name: pl.name,
                description: pl.description,
                trackCount: pl.trackIds.length,
                isPublic: pl.isPublic,
                gradientFrom: pl.gradientFrom,
                gradientTo: pl.gradientTo,
                coverUrl: pl.coverUrl,
                creatorName: pl.creatorName,
              }}
              to={`/playlists/${pl.id}`}
              onPlay={() => handlePlayPlaylist(pl.trackIds)}
            />
          ))}
        </div>
      )}
    </PageTransition>
  );
}
