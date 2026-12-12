import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, KeyRound, Users } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { RoomCard } from '@/components/ui/RoomCard';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { LoadingGrid } from '@/components/ui/StateViews';
import {
  fetchActivePublicRooms,
  joinPublicRoom,
  joinRoomByInviteCode,
} from '@/services/roomsService';
import type { RoomSummary } from '@/types';

export function JoinRoomPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [code, setCode] = useState(searchParams.get('code') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [publicRooms, setPublicRooms] = useState<RoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [joiningId, setJoiningId] = useState<string | null>(null);

  useEffect(() => {
    void fetchActivePublicRooms()
      .then((res) => setPublicRooms(res.rooms))
      .finally(() => setLoadingRooms(false));
  }, []);

  async function handleJoinByCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const roomId = await joinRoomByInviteCode(code);
      navigate(`/rooms/${roomId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired invitation code.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoinPublic(roomId: string) {
    setError(null);
    setJoiningId(roomId);
    try {
      const targetId = await joinPublicRoom(roomId);
      navigate(`/rooms/${targetId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join room.');
    } finally {
      setJoiningId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div>
        <Badge variant="cyan">
          <Users className="h-3.5 w-3.5" />
          Join Session
        </Badge>
        <h1 className="mt-3 font-display text-2xl font-bold text-white sm:text-3xl">
          Join a Listening Room
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Enter an invitation code to join a private or public room, or pick an active public room below.
        </p>
      </div>

      <form onSubmit={handleJoinByCode} className="glass-panel rounded-3xl p-6 sm:p-8 space-y-4">
        <label htmlFor="join-code-input" className="block text-xs font-semibold text-slate-300">
          Invitation Code
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="join-code-input"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g. SYN-A4K9P2"
              className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.04] pl-10 pr-4 font-mono text-sm uppercase text-white placeholder:normal-case placeholder:font-sans placeholder:text-slate-500 focus:border-violet-400/50 focus:outline-none"
            />
          </div>
          <Button type="submit" variant="primary" size="lg" disabled={submitting}>
            {submitting ? 'Validating...' : 'Join with Code'}
          </Button>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-950/25 px-3.5 py-2.5 text-xs text-rose-100"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}
      </form>

      <section className="space-y-4">
        <SectionHeader
          title="Active Public Rooms"
          subtitle="Join any active public room or preview a sample room"
        />

        {loadingRooms ? (
          <LoadingGrid count={3} />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {publicRooms.map((room) => (
              <RoomCard
                key={room.id}
                room={room}
                onJoin={(id) => void handleJoinPublic(id)}
                joining={joiningId === room.id}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
