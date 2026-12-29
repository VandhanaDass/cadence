import { ArrowRight, Globe, Lock, Radio, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Tilt3DCard } from '@/components/motion/MotionPrimitives';
import type { SampleRoom } from '@/data/mockUiData';
import type { RoomSummary } from '@/types';
import { Avatar } from './Avatar';
import { ArtworkCover } from './ArtworkCover';
import { Badge } from '../common/Badge';
import { EqualizerBars } from '../common/EqualizerBars';

type RoomCardInput = RoomSummary | SampleRoom;

function normalizeRoom(room: RoomCardInput): RoomSummary {
  if ('hostId' in room) return room;
  return {
    id: room.id,
    name: room.name,
    description: room.description,
    artworkUrl: null,
    hostId: 'sample-host',
    hostName: room.hostName,
    hostUsername: room.hostName.toLowerCase(),
    hostAvatarUrl: null,
    isPublic: room.isPublic,
    isActive: true,
    inviteCode: room.inviteCode,
    maxMembers: room.capacity,
    participantCount: room.participantCount,
    currentTrackTitle: room.currentTrack,
    currentTrackArtist: room.currentArtist,
    playbackStatus: room.status === 'live' ? 'playing' : 'paused',
    gradientFrom: room.gradientFrom,
    gradientTo: room.gradientTo,
    createdAt: '',
    isSamplePreview: true,
  };
}

interface RoomCardProps {
  room: RoomCardInput;
  onJoin?: (roomId: string) => void;
  joining?: boolean;
}

export function RoomCard({ room: rawRoom, onJoin, joining = false }: RoomCardProps) {
  const room = normalizeRoom(rawRoom);
  const isIdleTrack =
    !room.currentTrackTitle ||
    room.currentTrackTitle === 'No track currently playing' ||
    room.currentTrackTitle === 'Waiting for playback' ||
    room.currentTrackTitle === 'Ready for YouTube Tamil Search';
  const isLive = room.playbackStatus === 'playing' && !isIdleTrack;
  const hostInitials = room.hostName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <Tilt3DCard className="rounded-3xl">
      <article className="glass-card group flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl p-5 transition-all duration-300 hover:border-[var(--cadence-accent-soft-border)] hover:shadow-[var(--cadence-shadow-card)]">
        <div>
          <div className="flex items-center justify-between gap-2">
            <Badge variant={isLive ? 'emerald' : 'amber'}>
              <span className="relative flex h-2 w-2 items-center justify-center">
                {isLive && <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />}
                <span
                  className={`relative h-1.5 w-1.5 rounded-full ${isLive ? 'bg-emerald-400' : 'bg-amber-400'}`}
                />
              </span>
              {isLive ? 'Live' : 'Standby'}
            </Badge>

            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {room.isSamplePreview && (
                <Badge variant="amber">Demo Sandbox</Badge>
              )}
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-2.5 py-0.5 text-[11px] text-[var(--cadence-text-secondary)]">
                {room.isPublic ? (
                  <>
                    <Globe className="h-3 w-3 text-[var(--cadence-accent-cyan)]" />
                    Public
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3 text-[var(--cadence-accent-primary)]" />
                    Private
                  </>
                )}
              </span>
              {room.isPublic && (
                <span className="font-mono text-xs text-[var(--cadence-accent-primary)]">{room.inviteCode}</span>
              )}
            </div>
          </div>

          <div className="mt-4 flex items-start gap-3">
            <ArtworkCover
              from={room.gradientFrom}
              to={room.gradientTo}
              src={room.artworkUrl}
              label={room.name}
              size="sm"
              zoomOnHover
            />
            <div className="min-w-0 flex-1">
              <h3 className="truncate font-display text-lg font-bold text-[var(--cadence-text)]">{room.name}</h3>
              <div className="mt-1 flex items-center gap-2 text-xs text-[var(--cadence-text-muted)]">
                <Avatar initials={hostInitials || 'HS'} src={room.hostAvatarUrl} size="sm" />
                <span className="truncate">
                  {room.hostName} <span className="opacity-75">@{room.hostUsername}</span>
                </span>
              </div>
            </div>
          </div>

        <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[var(--cadence-text-muted)]">
          {room.description || 'Synchronized social listening room.'}
        </p>

        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
              style={{
                background: `linear-gradient(135deg, ${room.gradientFrom}, ${room.gradientTo})`,
              }}
            >
              <Radio className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[var(--cadence-text)]">{room.currentTrackTitle}</p>
              <p className="truncate text-[11px] text-[var(--cadence-text-muted)]">{room.currentTrackArtist}</p>
            </div>
          </div>
          <EqualizerBars active={isLive} />
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-[var(--cadence-divider)] pt-4">
        <div className="flex items-center gap-2 text-xs text-[var(--cadence-text-secondary)]">
          <Users className="h-3.5 w-3.5 text-[var(--cadence-accent-primary)]" />
          <span>
            {room.participantCount !== null
              ? `${room.participantCount}/${room.maxMembers} participants`
              : `Up to ${room.maxMembers} members`}
          </span>
        </div>

        {onJoin ? (
          <button
            type="button"
            disabled={joining}
            onClick={() => onJoin(room.id)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--cadence-accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--cadence-accent-primary)] transition hover:bg-[var(--cadence-accent-primary)] hover:text-white disabled:opacity-50 cursor-pointer"
          >
            {joining ? 'Joining...' : 'Join Room'}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <Link
            to={`/rooms/${room.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--cadence-surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--cadence-accent-primary)] transition hover:bg-[var(--cadence-accent-primary)] hover:text-white"
          >
            Join Room
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
        </div>
      </article>
    </Tilt3DCard>
  );
}
