import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Globe, Image, Info, Lock, PlusCircle, Users } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button, LinkButton } from '@/components/common/Button';
import { usePlayer } from '@/context/PlayerContext';
import { isLivingRoomThemeId, LIVING_ROOM_THEME_LIST, type LivingRoomThemeId } from '@/lib/livingRoomThemes';
import { ensureTrackUuidInSupabase, isUuidString } from '@/services/roomSyncService';
import {
  createListeningRoom,
  getCurrentRoomAuthStatus,
} from '@/services/roomsService';

export function CreateRoomPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { catalog } = usePlayer();

  const initialVibe = searchParams.get('vibe');
  const initialThemeParam = searchParams.get('theme');
  const defaultTheme: LivingRoomThemeId =
    initialThemeParam && isLivingRoomThemeId(initialThemeParam)
      ? initialThemeParam
      : initialVibe === 'tamil'
        ? 'chill'
        : 'late-night';

  const [name, setName] = useState(searchParams.get('name') ?? '');
  const [description, setDescription] = useState(
    searchParams.get('description') ??
      (initialVibe === 'tamil'
        ? 'Collaborative Tamil listening room — search and queue real Tamil songs via YouTube.'
        : '')
  );
  const [artworkUrl, setArtworkUrl] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [maxMembers, setMaxMembers] = useState(25);
  const [initialTrackId, setInitialTrackId] = useState(catalog[0]?.id ?? '');
  const [themeId, setThemeId] = useState<LivingRoomThemeId>(defaultTheme);

  const [authState, setAuthState] = useState<'authenticated' | 'signed_out' | 'unconfigured'>('unconfigured');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void getCurrentRoomAuthStatus().then((res) => setAuthState(res.authState));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Please enter a room name.');
      return;
    }

    setSubmitting(true);
    try {
      let resolvedInitialTrackId: string | null = initialTrackId || null;
      if (resolvedInitialTrackId && !isUuidString(resolvedInitialTrackId)) {
        const selectedTrack = catalog.find((t) => t.id === resolvedInitialTrackId);
        if (selectedTrack && authState === 'authenticated') {
          resolvedInitialTrackId = await ensureTrackUuidInSupabase(selectedTrack);
        }
      }
      const created = await createListeningRoom({
        name,
        description,
        isPublic,
        maxMembers,
        artworkUrl: artworkUrl || null,
        initialTrackId: resolvedInitialTrackId,
        themeId,
      });
      navigate(`/rooms/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create listening room.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant="violet">
            <PlusCircle className="h-3.5 w-3.5" />
            Host Setup
          </Badge>
          <h1 className="mt-3 font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
            Create Listening Room
          </h1>
          <p className="mt-1 text-sm text-[var(--cadence-text-muted)]">
            Configure privacy, room mood, participant capacity, and receive a shareable room ID &amp; invite link.
          </p>
        </div>

        <LinkButton to="/rooms" variant="secondary" size="sm">
          Browse Rooms
        </LinkButton>
      </div>

      {authState !== 'authenticated' && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--cadence-warning-border)] bg-[var(--cadence-warning-bg)] px-4 py-3 text-xs text-[var(--cadence-text)]">
          <Info className="h-4 w-4 shrink-0 text-[var(--cadence-warning)] mt-0.5" />
          <span>
            {authState === 'unconfigured'
              ? 'Demo Mode active: created rooms, DEMO-* invite codes, and Living Room themes persist locally for multi-tab testing on this browser. Connect Supabase .env + migrations 001–010 for cloud multi-user rooms.'
              : 'You are currently signed out. Log in first to create a persistent cloud listening room.'}
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] px-4 py-3 text-xs text-[var(--cadence-error)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="room-name" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
              Room name
            </label>
            <input
              id="room-name"
              type="text"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Late Night Synth Lounge"
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-3.5 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="room-desc" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
              Room description
            </label>
            <textarea
              id="room-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Share what kind of music or mood is playing..."
              className="mt-1.5 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] p-3.5 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="room-artwork" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
              Room artwork URL (optional)
            </label>
            <div className="relative mt-1.5">
              <Image className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]" />
              <input
                id="room-artwork"
                type="url"
                value={artworkUrl}
                onChange={(e) => setArtworkUrl(e.target.value)}
                placeholder="https://example.com/room-cover.jpg"
                className="h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] pl-10 pr-3.5 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">Visibility</span>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition cursor-pointer ${
                  isPublic
                    ? 'border-[var(--cadence-accent-primary)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-accent-primary)]'
                    : 'border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-secondary)]'
                }`}
              >
                <Globe className="h-4 w-4" />
                Public
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition cursor-pointer ${
                  !isPublic
                    ? 'border-[var(--cadence-accent-primary)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-accent-primary)]'
                    : 'border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-secondary)]'
                }`}
              >
                <Lock className="h-4 w-4" />
                Private
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="max-members" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
              Maximum participants (2–500)
            </label>
            <div className="relative mt-2">
              <Users className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]" />
              <input
                id="max-members"
                type="number"
                min={2}
                max={500}
                value={maxMembers}
                onChange={(e) => setMaxMembers(Number(e.target.value))}
                className="h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] pl-10 pr-4 text-sm text-[var(--cadence-text)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="starter-track" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
              Initial track
            </label>
            <select
              id="starter-track"
              value={initialTrackId}
              onChange={(e) => setInitialTrackId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-3.5 text-sm text-[var(--cadence-text)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
            >
              {catalog.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.title} — {track.artist}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <span className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
              Room Mood &amp; Living Room Atmosphere
            </span>
            <div className="mt-2 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {LIVING_ROOM_THEME_LIST.map((item) => {
                const selected = item.id === themeId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setThemeId(item.id)}
                    className={`flex flex-col items-start rounded-2xl border p-3 text-left transition cursor-pointer ${
                      selected
                        ? 'border-[var(--cadence-accent-primary)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-text)]'
                        : 'border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-text-secondary)] hover:border-[var(--cadence-border-strong)]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{
                          background: `linear-gradient(135deg, ${item.gradientFrom}, ${item.gradientTo})`,
                        }}
                      />
                      <span className="text-xs font-semibold">{item.name}</span>
                    </div>
                    <span className="mt-1 text-[10px] leading-snug text-[var(--cadence-text-muted)]">
                      {item.tagline}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] p-4 text-xs text-[var(--cadence-text-secondary)]">
          A unique Room ID &amp; invitation code (e.g. <span className="font-mono text-[var(--cadence-accent-primary)]">SYN-XXXXXX</span>)
          are generated securely in PostgreSQL via <code>create_listening_room()</code>,
          assigning you as Host and creating the initial shared <code>room_state</code>.
        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t border-[var(--cadence-divider)] pt-5">
          <LinkButton to="/rooms" variant="ghost" size="md">
            Cancel
          </LinkButton>
          <Button type="submit" variant="primary" size="md" disabled={submitting}>
            {submitting ? 'Creating Room...' : 'Create Listening Room'}
          </Button>
        </div>
      </form>
    </div>
  );
}
