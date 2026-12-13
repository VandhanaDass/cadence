import { Globe, ListMusic, Lock, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Tilt3DCard } from '@/components/motion/MotionPrimitives';
import { ArtworkCover } from './ArtworkCover';
import { Badge } from '../common/Badge';

export interface PlaylistCardModel {
  id: string;
  name: string;
  description: string;
  trackCount: number;
  isPublic: boolean;
  gradientFrom: string;
  gradientTo: string;
  coverUrl?: string | null;
  creatorName?: string;
  subtitleRight?: string;
}

interface PlaylistCardProps {
  playlist: PlaylistCardModel;
  to?: string;
  onPlay?: () => void;
}

export function PlaylistCard({ playlist, to, onPlay }: PlaylistCardProps) {
  const titleNode = to ? (
    <Link to={to} className="hover:text-[var(--cadence-accent-primary)] transition-colors">
      {playlist.name}
    </Link>
  ) : (
    playlist.name
  );

  return (
    <Tilt3DCard className="rounded-3xl">
      <article className="glass-card group flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl p-5 transition-all duration-300 hover:border-[var(--cadence-accent-soft-border)] hover:shadow-[var(--cadence-shadow-card)]">
        <div>
          <div className="flex items-start justify-between gap-4">
            <div className="relative">
              <ArtworkCover
                from={playlist.gradientFrom}
                to={playlist.gradientTo}
                src={playlist.coverUrl}
                label={playlist.name}
                size="md"
                zoomOnHover
              />
              {onPlay && playlist.trackCount > 0 && (
                <button
                  type="button"
                  onClick={onPlay}
                  aria-label={`Play ${playlist.name}`}
                  className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-white text-pink-600 shadow-md shadow-pink-500/20 transition hover:scale-110 active:scale-95 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                </button>
              )}
            </div>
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
          </div>

          <h3 className="mt-4 font-display text-lg font-bold text-[var(--cadence-text)]">{titleNode}</h3>
          {playlist.creatorName && (
            <p className="mt-0.5 text-[11px] font-medium text-[var(--cadence-accent-primary)]">
              By {playlist.creatorName}
            </p>
          )}
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--cadence-text-muted)]">
            {playlist.description || 'No description added yet.'}
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-[var(--cadence-divider)] pt-3.5 text-xs text-[var(--cadence-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <ListMusic className="h-3.5 w-3.5 text-[var(--cadence-accent-primary)]" />
            {playlist.trackCount} {playlist.trackCount === 1 ? 'track' : 'tracks'}
          </span>
          {to ? (
            <Link to={to} className="text-xs font-semibold text-[var(--cadence-accent-primary)] hover:underline">
              Open &rarr;
            </Link>
          ) : (
            <span className="text-[11px] text-[var(--cadence-text-muted)]">{playlist.subtitleRight ?? ''}</span>
          )}
        </div>
      </article>
    </Tilt3DCard>
  );
}
