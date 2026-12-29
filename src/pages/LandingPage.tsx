import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Compass,
  ExternalLink,
  Heart,
  Lock,
  MessageSquare,
  Music2,
  Play,
  Radio,
  Sparkles,
  Tv,
  Waves,
} from 'lucide-react';
import { AnimatedMusicBackdrop } from '@/components/common/AnimatedMusicBackdrop';
import { Badge } from '@/components/common/Badge';
import { LinkButton } from '@/components/common/Button';
import { MusicIllustration } from '@/components/common/MusicIllustration';
import { TAMIL_DISCOVERY_CATEGORIES } from '@/components/media/TamilMusicDiscoverySection';
import { PageTransition, Tilt3DCard } from '@/components/motion/MotionPrimitives';
import { useOptionalAuth } from '@/context/AuthContext';
import { useOptionalPlayer } from '@/context/PlayerContext';
import {
  allowDemoMode,
  hasYouTubeSearchProxy,
  isProductionMissingSupabase,
  isSupabaseConfigured,
} from '@/lib/env';
import { PLATFORM_PILLARS, ROOM_TEMPLATE_PREVIEWS } from '@/data/landingPreview';
import { searchYouTubeMusic } from '@/services/youtubeSearchService';
import type { PlayerTrack } from '@/types';

const PILLAR_ICONS = [Waves, Lock, MessageSquare, Tv];
const HERO_TAMIL_CATS = TAMIL_DISCOVERY_CATEGORIES.slice(0, 4);

export function LandingPage() {
  const auth = useOptionalAuth();
  const player = useOptionalPlayer();
  const isDemoMode = auth
    ? auth.isDemoMode
    : allowDemoMode && !isSupabaseConfigured && !isProductionMissingSupabase;

  const [selectedCategoryId, setSelectedCategoryId] = useState(HERO_TAMIL_CATS[0].id);
  const [selectedTemplateId, setSelectedTemplateId] = useState(ROOM_TEMPLATE_PREVIEWS[0].id);
  const [tamilTracks, setTamilTracks] = useState<PlayerTrack[]>([]);
  const [tamilLoading, setTamilLoading] = useState(false);

  const activeCategory =
    HERO_TAMIL_CATS.find((c) => c.id === selectedCategoryId) ?? HERO_TAMIL_CATS[0];

  useEffect(() => {
    if (!hasYouTubeSearchProxy) {
      setTamilTracks([]);
      setTamilLoading(false);
      return;
    }

    const controller = new AbortController();
    setTamilLoading(true);
    void searchYouTubeMusic({
      query: activeCategory.query,
      language: 'ta',
      maxResults: 3,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setTamilTracks(res.items);
          setTamilLoading(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setTamilTracks([]);
          setTamilLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [activeCategory.query]);

  return (
    <PageTransition className="relative overflow-hidden">
      {/* HERO SECTION WITH FLOATING NOTES & PASTEL GLOW */}
      <AnimatedMusicBackdrop enableCursorGlow className="relative">
        <section className="mx-auto max-w-7xl px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:px-8 lg:pb-24 lg:pt-20">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="mb-5 flex items-center gap-3">
                <Badge variant="violet">
                  <Sparkles className="h-3.5 w-3.5" />
                  Social Listening &amp; Watch Parties
                </Badge>
                <MusicIllustration variant="discover" className="hidden h-11 w-11 sm:block" />
              </div>

              <h1 className="font-display text-4xl font-bold tracking-tight text-[var(--cadence-text)] sm:text-5xl lg:text-6xl lg:leading-[1.08]">
                Hear every beat in{' '}
                <span className="bg-gradient-to-r from-pink-500 via-rose-500 to-fuchsia-500 bg-clip-text text-transparent">
                  real-time sync
                </span>
                .
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--cadence-text-secondary)] sm:text-lg">
                Host private or public listening rooms, share invite codes, chat live as tracks drop,
                and switch into synchronized YouTube watch parties with friends across desktop and
                mobile.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <LinkButton to="/rooms/create" variant="primary" size="lg">
                  <Radio className="h-4 w-4" />
                  Create a Room
                  <ArrowRight className="h-4 w-4" />
                </LinkButton>
                <LinkButton to="/rooms/join" variant="secondary" size="lg">
                  Join via Code
                </LinkButton>
                <Link
                  to="/discover"
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-[var(--cadence-text-secondary)] transition-colors hover:text-[var(--cadence-text)]"
                >
                  <Compass className="h-4 w-4 text-pink-500" />
                  Explore App Shell
                </Link>
              </div>

              <div className="mt-10 grid grid-cols-3 gap-4 border-t border-[var(--cadence-divider)] pt-6 sm:max-w-lg">
                <div>
                  <p className="font-display text-xl font-bold text-[var(--cadence-text)] sm:text-2xl">Host Sync</p>
                  <p className="mt-0.5 text-xs text-[var(--cadence-text-muted)]">Versioned room state</p>
                </div>
                <div>
                  <p className="font-display text-xl font-bold text-[var(--cadence-text)] sm:text-2xl">Live Chat</p>
                  <p className="mt-0.5 text-xs text-[var(--cadence-text-muted)]">Broadcast &amp; presence</p>
                </div>
                <div>
                  <p className="font-display text-xl font-bold text-[var(--cadence-text)] sm:text-2xl">Watch Mode</p>
                  <p className="mt-0.5 text-xs text-[var(--cadence-text-muted)]">YouTube IFrame API</p>
                </div>
              </div>
            </div>

            {/* Interactive Real Tamil Discovery & Architecture Preview */}
            <div className="lg:col-span-6">
              <Tilt3DCard maxTiltDeg={4}>
                <div className="glass-panel relative rounded-3xl p-5 shadow-[var(--cadence-shadow-elevated)] sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cadence-divider)] pb-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-pink-500 to-purple-500 text-white shadow-sm">
                        <Music2 className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[var(--cadence-text)]">
                          Tamil Music Discovery Preview
                        </p>
                        <p className="text-xs text-[var(--cadence-text-muted)]">
                          Powered by official YouTube Data API v3
                        </p>
                      </div>
                    </div>

                    <Badge variant={hasYouTubeSearchProxy ? 'emerald' : 'violet'}>
                      {hasYouTubeSearchProxy ? 'Live YouTube Feed' : 'YouTube Sync Ready'}
                    </Badge>
                  </div>

                  {/* Category Switcher */}
                  <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Landing Tamil categories">
                    {HERO_TAMIL_CATS.map((cat) => {
                      const active = cat.id === selectedCategoryId;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setSelectedCategoryId(cat.id)}
                          className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                            active
                              ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-sm'
                              : 'border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-secondary)] hover:text-[var(--cadence-text)]'
                          }`}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Real YouTube Tamil Results OR Truthful Category Showcase */}
                  <div className="mt-4 space-y-2.5">
                    {hasYouTubeSearchProxy && tamilLoading && (
                      <div className="space-y-2.5">
                        {[0, 1, 2].map((idx) => (
                          <div
                            key={idx}
                            className="h-16 animate-pulse rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)]"
                          />
                        ))}
                      </div>
                    )}

                    {hasYouTubeSearchProxy && !tamilLoading && tamilTracks.length > 0 && (
                      <div className="space-y-2.5">
                        {tamilTracks.map((track) => (
                          <div
                            key={track.id}
                            className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] p-3"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              {track.artworkUrl && (
                                <img
                                  src={track.artworkUrl}
                                  alt={track.title}
                                  className="h-12 w-16 shrink-0 rounded-xl object-cover border border-[var(--cadence-border)]"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-[var(--cadence-text)]">
                                  {track.title}
                                </p>
                                <p className="truncate text-[11px] text-[var(--cadence-text-muted)]">
                                  {track.artist} &middot; {track.duration}
                                </p>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {track.embeddable !== false && player ? (
                                <button
                                  type="button"
                                  onClick={() => player.playTrack(track, tamilTracks)}
                                  aria-label={`Play ${track.title}`}
                                  className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-rose-500 text-white shadow-sm hover:scale-105 cursor-pointer"
                                >
                                  <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                                </button>
                              ) : (
                                track.youtubeUrl && (
                                  <a
                                    href={track.youtubeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Open ${track.title} on YouTube`}
                                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-accent-primary)]"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  </a>
                                )
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {(!hasYouTubeSearchProxy || (!tamilLoading && tamilTracks.length === 0)) && (
                      <div className="rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[var(--cadence-text)]">
                            {activeCategory.label} &middot; {activeCategory.tamilLabel}
                          </span>
                          <Link
                            to={`/discover?lang=ta&tamil=${encodeURIComponent(activeCategory.id)}`}
                            className="text-xs font-semibold text-pink-500 hover:underline"
                          >
                            Explore Category &rarr;
                          </Link>
                        </div>
                        <p className="text-xs leading-relaxed text-[var(--cadence-text-muted)]">
                          Search Tamil film songs, melodies, and independent releases in Tamil script
                          or English transliteration — no pre-scripted tracks or fabricated listener
                          counts.
                        </p>
                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div className="rounded-xl bg-[var(--cadence-surface-muted)] px-3 py-2 text-[var(--cadence-text-secondary)]">
                            Tamil Hits &middot; Classic &middot; Indie
                          </div>
                          <div className="rounded-xl bg-[var(--cadence-surface-muted)] px-3 py-2 text-[var(--cadence-text-secondary)]">
                            Official YouTube IFrame Player
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cadence-divider)] pt-3 text-xs">
                    <span className="text-[var(--cadence-text-muted)]">
                      Supports தமிழ் &amp; English transliteration search
                    </span>
                    <Link
                      to="/discover?lang=ta"
                      className="inline-flex items-center gap-1 font-semibold text-pink-500 hover:text-rose-500"
                    >
                      Open Tamil Discovery
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </Tilt3DCard>
            </div>
          </div>
        </section>
      </AnimatedMusicBackdrop>

      {/* FEATURES SECTION */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <Badge variant="cyan">Architecture &amp; Experience</Badge>
          <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-[var(--cadence-text)] sm:text-4xl">
            Built for synchronized social playback
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[var(--cadence-text-secondary)] sm:text-base">
            Every layer of Cadence is designed around shared timing, host authority, and responsive
            real-time interaction across desktop, tablet, and mobile.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PLATFORM_PILLARS.map((pillar, index) => {
            const Icon = PILLAR_ICONS[index];
            return (
              <Tilt3DCard key={pillar.title} maxTiltDeg={5}>
                <article className="glass-card group h-full rounded-3xl p-6 transition-all duration-300 hover:border-pink-400/45 hover:shadow-[var(--cadence-shadow-glow)]">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--cadence-border)] bg-gradient-to-br from-pink-500/20 to-purple-500/15 text-pink-500 transition-transform duration-300 group-hover:scale-105">
                    <Icon className="h-5 w-5" />
                  </div>
                  <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-pink-500">
                    {pillar.tag}
                  </p>
                  <h3 className="mt-1.5 font-display text-lg font-bold text-[var(--cadence-text)]">
                    {pillar.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--cadence-text-muted)]">
                    {pillar.description}
                  </p>
                </article>
              </Tilt3DCard>
            );
          })}
        </div>
      </section>

      {/* LISTENING ROOM MODES */}
      <section id="rooms-preview" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <Badge variant="violet">Listening Rooms</Badge>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[var(--cadence-text)]">
              Start a room for friends or browse live public sessions
            </h2>
          </div>
          <LinkButton to="/rooms/create" variant="secondary" size="md">
            Create Listening Room
          </LinkButton>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {ROOM_TEMPLATE_PREVIEWS.map((tpl) => {
            const isSelected = tpl.id === selectedTemplateId;
            return (
              <Tilt3DCard key={tpl.id} maxTiltDeg={5}>
                <div
                  onClick={() => setSelectedTemplateId(tpl.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedTemplateId(tpl.id);
                    }
                  }}
                  className={`glass-card flex h-full cursor-pointer flex-col justify-between rounded-3xl p-5 transition-all duration-200 ${
                    isSelected
                      ? 'border-pink-400/60 ring-2 ring-pink-400/25 shadow-[var(--cadence-shadow-glow)]'
                      : 'hover:border-pink-400/35'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="slate">{tpl.vibeTag}</Badge>
                      <span className="text-[11px] font-medium text-pink-500">Room Mode</span>
                    </div>

                    <h3 className="mt-4 font-display text-lg font-bold text-[var(--cadence-text)]">
                      {tpl.name}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--cadence-text-muted)]">
                      {tpl.description}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {tpl.capabilities.map((cap) => (
                        <span
                          key={cap}
                          className="rounded-full border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--cadence-text-secondary)]"
                        >
                          {cap}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[var(--cadence-divider)] pt-4">
                    <Link
                      to={tpl.exploreTo}
                      onClick={(e) => e.stopPropagation()}
                      className="text-xs font-medium text-[var(--cadence-text-secondary)] hover:text-[var(--cadence-text)]"
                    >
                      Explore
                    </Link>
                    <Link
                      to={tpl.createTo}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-pink-500 hover:text-rose-500"
                    >
                      Launch Setup
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </Tilt3DCard>
            );
          })}
        </div>
      </section>

      {/* WATCH TOGETHER SPOTLIGHT */}
      <section id="watch-together" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="glass-panel relative overflow-hidden rounded-3xl p-7 sm:p-10 lg:p-12">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-pink-500/15 blur-3xl" />
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <Badge variant="cyan">
                <Tv className="h-3.5 w-3.5" />
                Watch Together
              </Badge>
              <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-[var(--cadence-text)] sm:text-4xl">
                Dedicated YouTube Watch Parties
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--cadence-text-secondary)] sm:text-base">
                Create a dedicated video session, invite friends with a one-click room code, and
                keep play, pause, and timeline seeks synchronized through the official YouTube
                IFrame Player API alongside live chat, emoji reactions, and song dedications.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <LinkButton
                  to={isDemoMode ? '/watch/demo-party' : '/watch'}
                  variant="primary"
                  size="md"
                >
                  {isDemoMode ? 'Preview Watch Party Route' : 'Explore Watch Parties'}
                </LinkButton>
                <LinkButton to="/signup" variant="secondary" size="md">
                  <Heart className="h-4 w-4 text-pink-500" />
                  Create Free Account
                </LinkButton>
              </div>
            </div>

            <div className="lg:col-span-5">
              <Tilt3DCard maxTiltDeg={4}>
                <div className="rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] p-5 shadow-[var(--cadence-shadow-card)]">
                  <div className="flex aspect-video items-center justify-center rounded-xl border border-pink-300/35 bg-gradient-to-br from-pink-500/15 via-purple-500/10 to-rose-400/15">
                    <div className="text-center">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-rose-500 text-white shadow-md shadow-pink-500/30 transition-transform hover:scale-105">
                        <Play className="h-5 w-5 fill-current ml-0.5" />
                      </div>
                      <p className="mt-3 text-xs font-semibold text-[var(--cadence-text)]">
                        YouTube IFrame Sync Container
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--cadence-text-muted)]">
                        Ready inside Watch Parties &amp; Listening Rooms
                      </p>
                    </div>
                  </div>
                </div>
              </Tilt3DCard>
            </div>
          </div>
        </div>
      </section>
    </PageTransition>
  );
}
