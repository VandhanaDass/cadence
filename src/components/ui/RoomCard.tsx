import { ArrowRight, Globe, Lock, Radio, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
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
  const isLive = room.playbackStatus === 'playing';
  const hostInitials = room.hostName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <article className="glass-card flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl p-5 transition-all duration-300 hover:-translate-y-1 hover:border-violet-400/35">
      <div>
        <div className="flex items-center justify-between gap-2">
          <Badge variant={isLive ? 'emerald' : 'amber'}>
            <span
              className={`h-1.5 w-1.5 rounded-full ${isLive ? 'bg-emerald-400' : 'bg-amber-400'}`}
            />
            {isLive ? 'Live' : 'Paused'}
          </Badge>

          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-300">
              {room.isPublic ? (
                <>
                  <Globe className="h-3 w-3 text-sky-400" />
                  Public
                </>
              ) : (
                <>
                  <Lock className="h-3 w-3 text-violet-300" />
                  Private
                </>
              )}
            </span>
            {room.isPublic && (
              <span className="font-mono text-xs text-sky-300">{room.inviteCode}</span>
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
          />
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-display text-lg font-bold text-white">{room.name}</h3>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
              <Avatar initials={hostInitials || 'HS'} size="sm" />
              <span className="truncate">
                {room.hostName} <span className="text-slate-500">@{room.hostUsername}</span>
              </span>
            </div>
          </div>
        </div>

        <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-400">
          {room.description || 'Synchronized social listening room.'}
        </p>

        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#080c19]/80 p-3">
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
              <p className="truncate text-xs font-semibold text-white">{room.currentTrackTitle}</p>
              <p className="truncate text-[11px] text-slate-400">{room.currentTrackArtist}</p>
            </div>
          </div>
          <EqualizerBars active={isLive} />
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-white/[0.07] pt-4">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <Users className="h-3.5 w-3.5 text-violet-400" />
          <span>
            {room.participantCount}/{room.maxMembers} participants
          </span>
        </div>

        {onJoin ? (
          <button
            type="button"
            disabled={joining}
            onClick={() => onJoin(room.id)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600/25 px-3 py-1.5 text-xs font-semibold text-violet-200 transition hover:bg-violet-600 hover:text-white disabled:opacity-50 cursor-pointer"
          >
            {joining ? 'Joining...' : 'Join Room'}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <Link
            to={`/rooms/${room.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-semibold text-violet-300 transition hover:bg-violet-600 hover:text-white"
          >
            Join Room
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </article>
  );
}
