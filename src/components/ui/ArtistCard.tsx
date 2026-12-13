import { ArrowUpRight, Disc3, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/common/Badge';
import { Tilt3DCard } from '@/components/motion/MotionPrimitives';
import { ArtworkCover } from '@/components/ui/ArtworkCover';
import type { ArtistSummary } from '@/services/musicProvider';

interface ArtistCardProps {
  artist: ArtistSummary;
  onSelect?: (artistName: string) => void;
}

export function ArtistCard({ artist, onSelect }: ArtistCardProps) {
  const exploreContent = (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--cadence-accent-primary)] group-hover:underline">
      <span>Explore tracks</span>
      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
    </span>
  );

  return (
    <Tilt3DCard className="rounded-3xl">
      <article className="cadence-surface group flex min-w-0 flex-col justify-between rounded-3xl p-4 shadow-[var(--cadence-shadow-sm)] transition-all duration-200 hover:border-[var(--cadence-accent-soft-border)] hover:shadow-[var(--cadence-shadow-card)]">
        <div>
          <div className="flex items-start justify-between gap-3">
            <ArtworkCover
              from={artist.gradientFrom}
              to={artist.gradientTo}
              src={artist.imageUrl}
              label={`${artist.name} portrait`}
              size="md"
              zoomOnHover
              className="rounded-full"
            />
            <Badge variant={artist.isDemo ? 'amber' : 'violet'}>
              {artist.isDemo ? 'Demo Artist' : artist.primaryGenre}
            </Badge>
          </div>

          <h3 className="mt-3.5 truncate font-display text-base font-bold text-[var(--cadence-text)]">
            {artist.name}
          </h3>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--cadence-text-muted)]">
            {artist.bio}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[var(--cadence-divider)] pt-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-[var(--cadence-text-secondary)]">
            <Disc3 className="h-3.5 w-3.5 text-[var(--cadence-accent-cyan)]" aria-hidden="true" />
            <span>
              {artist.trackCount} {artist.trackCount === 1 ? 'track' : 'tracks'}
            </span>
          </span>

          {onSelect ? (
            <button
              type="button"
              onClick={() => onSelect(artist.name)}
              aria-label={`Filter tracks by ${artist.name}`}
              className="cursor-pointer rounded-lg px-1.5 py-0.5 focus-visible:outline-none"
            >
              {exploreContent}
            </button>
          ) : (
            <Link
              to={`/discover?q=${encodeURIComponent(artist.name)}`}
              aria-label={`Discover tracks by ${artist.name}`}
              className="rounded-lg px-1.5 py-0.5 focus-visible:outline-none"
            >
              {exploreContent}
            </Link>
          )}
        </div>
      </article>
    </Tilt3DCard>
  );
}

export function GenrePillCard({
  name,
  trackCount,
  gradientFrom,
  gradientTo,
  active = false,
  onClick,
}: {
  name: string;
  trackCount: number;
  gradientFrom: string;
  gradientTo: string;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group flex min-w-0 items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
        active
          ? 'border-[var(--cadence-accent-primary)] bg-[var(--cadence-accent-soft)] shadow-[var(--cadence-shadow-sm)]'
          : 'border-[var(--cadence-border)] bg-[var(--cadence-surface)] hover:-translate-y-0.5 hover:border-[var(--cadence-accent-soft-border)]'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
          style={{ background: `linear-gradient(135deg, ${gradientFrom}, ${gradientTo})` }}
        >
          <Sparkles className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-bold text-[var(--cadence-text)]">
            {name}
          </p>
          <p className="text-[11px] text-[var(--cadence-text-muted)]">
            {trackCount} {trackCount === 1 ? 'track' : 'tracks'}
          </p>
        </div>
      </div>
    </button>
  );
}
