import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Info, PlusCircle, Radio, Search, Users } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button, LinkButton } from '@/components/common/Button';
import { RoomCard } from '@/components/ui/RoomCard';
import { EmptyState, ErrorState, LoadingGrid } from '@/components/ui/StateViews';
import {
  fetchActivePublicRooms,
  joinPublicRoom,
  joinRoomByIdOrLink,
  type RoomsListResult,
} from '@/services/roomsService';

type RoomFilter = 'all' | 'live' | 'paused';

export function RoomsHubPage() {
  const navigate = useNavigate();
  const [result, setResult] = useState<RoomsListResult | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<RoomFilter>('all');

  const [inviteCode, setInviteCode] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    setStatus('loading');
    try {
      const data = await fetchActivePublicRooms();
      setResult(data);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  const filteredRooms = useMemo(() => {
    const rooms = result?.rooms ?? [];
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((room) => {
      const matchesStatus =
        filter === 'all' ||
        (filter === 'live' && room.playbackStatus === 'playing') ||
        (filter === 'paused' && room.playbackStatus !== 'playing');
      const matchesQuery =
        !q ||
        room.name.toLowerCase().includes(q) ||
        room.description.toLowerCase().includes(q) ||
        room.hostName.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [result, searchQuery, filter]);

  async function handleQuickInviteJoin(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);
    try {
      const roomId = await joinRoomByIdOrLink(inviteCode);
      navigate(`/rooms/${roomId}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to join room.');
    }
  }

  async function handleJoinRoomCard(roomId: string) {
    setActionError(null);
    setJoiningRoomId(roomId);
    try {
      const targetId = await joinPublicRoom(roomId);
      navigate(`/rooms/${targetId}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to join room.');
    } finally {
      setJoiningRoomId(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="violet">
              <Radio className="h-3.5 w-3.5" />
              Listening Rooms
            </Badge>
            {result && (
              <Badge variant={result.source === 'supabase' ? 'emerald' : 'amber'}>
                {result.source === 'supabase' ? 'Live Supabase Rooms' : 'Sample Preview Rooms'}
              </Badge>
            )}
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
            Listen together in real time
          </h1>
          <p className="mt-1 text-sm text-[var(--cadence-text-muted)]">
            Discover active public rooms, join a private session with a Room ID, invite code, or link, or host your own.
          </p>
        </div>

        <LinkButton to="/rooms/create" variant="primary" size="md">
          <PlusCircle className="h-4 w-4" />
          Create Room
        </LinkButton>
      </div>

      {result && result.authState !== 'authenticated' && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--cadence-warning-border)] bg-[var(--cadence-warning-bg)] px-4 py-3 text-xs text-[var(--cadence-text)]">
          <Info className="h-4 w-4 shrink-0 text-[var(--cadence-warning)] mt-0.5" />
          <span>
            {result.authState === 'unconfigured'
              ? 'Demo Mode active: create local Demo rooms, join with sample (SYN-4821) or custom DEMO-* invite codes, and test two-tab playback sync locally. Configure Supabase .env for cloud multi-user rooms.'
              : 'Sign in on the Login page to create rooms, join via private invite codes, and appear in live room presence.'}
          </span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] px-4 py-3 text-xs text-[var(--cadence-error)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Search, Public Filters & Invite Code Join */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-4 lg:col-span-7">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search rooms by name, vibe, or host..."
              aria-label="Search rooms"
              className="h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] pl-10 pr-4 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'All Public Rooms' },
                { id: 'live', label: 'Live Playing' },
                { id: 'paused', label: 'Paused' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                  filter === opt.id
                    ? 'bg-gradient-to-r from-pink-500 to-violet-600 text-white shadow-sm'
                    : 'border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-secondary)] hover:bg-[var(--cadence-surface-hover)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleQuickInviteJoin}
          className="glass-panel flex flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5 lg:col-span-5"
        >
          <div>
            <label htmlFor="hub-invite-code" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
              Join Room via Invite Code, Room ID, or Link
            </label>
            <input
              id="hub-invite-code"
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="SYN-A4K9P2, Room ID, or invite link"
              className="mt-2 h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-3.5 font-mono text-sm text-[var(--cadence-text)] placeholder:font-sans placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Link
              to="/rooms/join"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--cadence-text-secondary)] hover:text-[var(--cadence-accent-primary)]"
            >
              Open Join Page
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Button type="submit" variant="secondary" size="sm">
              Join Room
            </Button>
          </div>
        </form>
      </div>

      {status === 'loading' && <LoadingGrid count={3} />}

      {status === 'error' && (
        <ErrorState title="Could not load active rooms" onRetry={() => void loadRooms()} />
      )}

      {status === 'ready' && filteredRooms.length === 0 && (
        <EmptyState
          icon={Users}
          title="No matching listening rooms"
          description={
            searchQuery || filter !== 'all'
              ? 'Try clearing your search or status filter.'
              : 'No active public rooms right now. Create one to invite friends!'
          }
          actionLabel={searchQuery || filter !== 'all' ? 'Reset Filters' : 'Create Room'}
          onAction={() => {
            if (searchQuery || filter !== 'all') {
              setSearchQuery('');
              setFilter('all');
            } else {
              navigate('/rooms/create');
            }
          }}
        />
      )}

      {status === 'ready' && filteredRooms.length > 0 && (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredRooms.map((room) => (
            <RoomCard
              key={room.id}
              room={room}
              onJoin={(id) => void handleJoinRoomCard(id)}
              joining={joiningRoomId === room.id}
            />
          ))}
        </div>
      )}
    </div>
  );
}
