import { Globe, ListMusic, Lock, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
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
    <Link to={to} className="hover:text-violet-300 transition-colors">
      {playlist.name}
    </Link>
  ) : (
    playlist.name
  );

  return (
    <article className="glass-card group flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl p-5 transition-all duration-300 hover:-translate-y-1 hover:border-violet-400/35">
      <div>
        <div className="flex items-start justify-between gap-4">
          <div className="relative">
            <ArtworkCover
              from={playlist.gradientFrom}
              to={playlist.gradientTo}
              src={playlist.coverUrl}
              label={playlist.name}
              size="md"
            />
            {onPlay && playlist.trackCount > 0 && (
              <button
                type="button"
                onClick={onPlay}
                aria-label={`Play ${playlist.name}`}
                className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#060812] shadow-md transition hover:scale-105 cursor-pointer"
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

        <h3 className="mt-4 font-display text-lg font-bold text-white">{titleNode}</h3>
        {playlist.creatorName && (
          <p className="mt-0.5 text-[11px] font-medium text-sky-300">
            By {playlist.creatorName}
          </p>
        )}
        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-400">
          {playlist.description || 'No description added yet.'}
        </p>
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-white/[0.07] pt-3.5 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <ListMusic className="h-3.5 w-3.5 text-violet-400" />
          {playlist.trackCount} {playlist.trackCount === 1 ? 'track' : 'tracks'}
        </span>
        {to ? (
          <Link to={to} className="text-xs font-semibold text-violet-300 hover:text-white">
            Open &rarr;
          </Link>
        ) : (
          <span className="text-[11px] text-slate-500">{playlist.subtitleRight ?? ''}</span>
        )}
      </div>
    </article>
  );
}
