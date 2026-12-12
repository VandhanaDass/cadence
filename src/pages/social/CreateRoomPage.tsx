import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Globe, Image, Info, Lock, PlusCircle, Users } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button, LinkButton } from '@/components/common/Button';
import { usePlayer } from '@/context/PlayerContext';
import { LIVING_ROOM_THEME_LIST, type LivingRoomThemeId } from '@/lib/livingRoomThemes';
import {
  createListeningRoom,
  getCurrentRoomAuthStatus,
} from '@/services/roomsService';

export function CreateRoomPage() {
  const navigate = useNavigate();
  const { catalog } = usePlayer();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [artworkUrl, setArtworkUrl] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [maxMembers, setMaxMembers] = useState(25);
  const [initialTrackId, setInitialTrackId] = useState(catalog[0]?.id ?? '');
  const [themeId, setThemeId] = useState<LivingRoomThemeId>('late-night');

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
      const created = await createListeningRoom({
        name,
        description,
        isPublic,
        maxMembers,
        artworkUrl: artworkUrl || null,
        initialTrackId: initialTrackId || null,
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
          <h1 className="mt-3 font-display text-2xl font-bold text-white sm:text-3xl">
            Create Listening Room
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure privacy, participant capacity, artwork, and auto-generate a unique invite code.
          </p>
        </div>

        <LinkButton to="/rooms" variant="secondary" size="sm">
          Browse Rooms
        </LinkButton>
      </div>

      {authState !== 'authenticated' && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-100">
          <Info className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" />
          <span>
            {authState === 'unconfigured'
              ? 'Demo Mode active: created rooms, DEMO-* invite codes, and Living Room themes persist locally for multi-tab testing on this browser. Connect Supabase .env + migrations 001–009 for cloud multi-user rooms.'
              : 'You are currently signed out. Log in first to create a persistent cloud listening room.'}
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-2xl border border-rose-500/35 bg-rose-950/25 px-4 py-3 text-xs text-rose-100"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="room-name" className="block text-xs font-semibold text-slate-300">
              Room name
            </label>
            <input
              id="room-name"
              type="text"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Late Night Synth Lounge"
              className="mt-1.5 h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400/50 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="room-desc" className="block text-xs font-semibold text-slate-300">
              Room description
            </label>
            <textarea
              id="room-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Share what kind of music or session is playing..."
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-white/[0.04] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400/50 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="room-artwork" className="block text-xs font-semibold text-slate-300">
              Room artwork URL (optional)
            </label>
            <div className="relative mt-1.5">
              <Image className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="room-artwork"
                type="url"
                value={artworkUrl}
                onChange={(e) => setArtworkUrl(e.target.value)}
                placeholder="https://example.com/room-cover.jpg"
                className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400/50 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-300">Visibility</span>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition cursor-pointer ${
                  isPublic
                    ? 'border-violet-400/50 bg-violet-600/20 text-white'
                    : 'border-white/10 bg-white/[0.03] text-slate-400'
                }`}
              >
                <Globe className="h-4 w-4 text-sky-400" />
                Public
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition cursor-pointer ${
                  !isPublic
                    ? 'border-violet-400/50 bg-violet-600/20 text-white'
                    : 'border-white/10 bg-white/[0.03] text-slate-400'
                }`}
              >
                <Lock className="h-4 w-4 text-violet-300" />
                Private
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="max-members" className="block text-xs font-semibold text-slate-300">
              Maximum participants (2–500)
            </label>
            <div className="relative mt-2">
              <Users className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="max-members"
                type="number"
                min={2}
                max={500}
                value={maxMembers}
                onChange={(e) => setMaxMembers(Number(e.target.value))}
                className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-10 pr-4 text-sm text-white focus:border-violet-400/50 focus:outline-none"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="starter-track" className="block text-xs font-semibold text-slate-300">
              Initial track
            </label>
            <select
              id="starter-track"
              value={initialTrackId}
              onChange={(e) => setInitialTrackId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-white/10 bg-[#0b1022] px-3.5 text-sm text-white focus:border-violet-400/50 focus:outline-none"
            >
              {catalog.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.title} — {track.artist}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <span className="block text-xs font-semibold text-slate-300">
              Living Room atmosphere theme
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
                        ? 'border-violet-400/60 bg-violet-600/20 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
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
                    <span className="mt-1 text-[10px] leading-snug text-slate-400">
                      {item.tagline}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#080c19]/80 p-4 text-xs text-slate-300">
          A unique invitation code (e.g. <span className="font-mono text-sky-300">SYN-XXXXXX</span>)
          is generated securely in PostgreSQL via <code className="text-violet-300">create_listening_room()</code>,
          assigning you as Host and creating the initial <code className="text-violet-300">room_state</code>.
        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t border-white/10 pt-5">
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
