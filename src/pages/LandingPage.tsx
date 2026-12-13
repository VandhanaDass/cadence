import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Compass,
  Headphones,
  Heart,
  Lock,
  MessageSquare,
  Pause,
  Play,
  Radio,
  Sparkles,
  Tv,
  Users,
  Waves,
} from 'lucide-react';
import { AnimatedMusicBackdrop } from '@/components/common/AnimatedMusicBackdrop';
import { Badge } from '@/components/common/Badge';
import { LinkButton } from '@/components/common/Button';
import { EqualizerBars } from '@/components/common/EqualizerBars';
import { MusicIllustration } from '@/components/common/MusicIllustration';
import { PageTransition, Tilt3DCard } from '@/components/motion/MotionPrimitives';
import {
  PLATFORM_PILLARS,
  SAMPLE_CHAT_PREVIEW,
  SHOWCASE_ROOMS,
} from '@/data/landingPreview';

const PILLAR_ICONS = [Waves, Lock, MessageSquare, Tv];

export function LandingPage() {
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [selectedRoomId, setSelectedRoomId] = useState(SHOWCASE_ROOMS[0].id);

  const activeShowcase =
    SHOWCASE_ROOMS.find((room) => room.id === selectedRoomId) ?? SHOWCASE_ROOMS[0];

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

            {/* Interactive Simulated Room Preview */}
            <div className="lg:col-span-6">
              <Tilt3DCard maxTiltDeg={4}>
                <div className="glass-panel relative rounded-3xl p-5 shadow-[var(--cadence-shadow-elevated)] sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cadence-divider)] pb-4">
                    <div className="flex items-center gap-3">
                      <span className="relative flex h-3 w-3">
                        <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                        <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-[var(--cadence-text)]">{activeShowcase.name}</p>
                        <p className="text-xs text-[var(--cadence-text-muted)]">
                          Host: {activeShowcase.host} &middot; Code{' '}
                          <span className="font-mono text-pink-500">{activeShowcase.inviteCode}</span>
                        </p>
                      </div>
                    </div>

                    <Badge variant="slate">Simulated Preview</Badge>
                  </div>

                  {/* Track card inside preview */}
                  <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] p-4 sm:flex-row sm:items-center">
                    <div
                      className="relative flex h-24 w-full shrink-0 items-center justify-center overflow-hidden rounded-2xl sm:w-24"
                      style={{
                        background: `linear-gradient(135deg, ${activeShowcase.accentFrom}, ${activeShowcase.accentTo})`,
                      }}
                    >
                      <Headphones className="h-9 w-9 text-white/95" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-pink-500">
                          {activeShowcase.genre}
                        </span>
                        <EqualizerBars active={previewPlaying} />
                      </div>
                      <h2 className="mt-1 truncate font-display text-lg font-bold text-[var(--cadence-text)]">
                        {activeShowcase.trackTitle}
                      </h2>
                      <p className="truncate text-xs text-[var(--cadence-text-muted)]">{activeShowcase.artist}</p>

                      <div className="mt-3 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setPreviewPlaying((prev) => !prev)}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-rose-500 text-white shadow-sm transition hover:scale-105 active:scale-95 cursor-pointer"
                          aria-label={previewPlaying ? 'Pause preview' : 'Play preview'}
                        >
                          {previewPlaying ? (
                            <Pause className="h-3.5 w-3.5 fill-current" />
                          ) : (
                            <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                          )}
                        </button>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--cadence-surface-muted)]">
                          <div className="h-full w-3/5 rounded-full bg-gradient-to-r from-pink-500 to-purple-500" />
                        </div>
                        <span className="font-mono text-[11px] text-[var(--cadence-text-muted)]">02:14 / 03:42</span>
                      </div>
                    </div>
                  </div>

                  {/* Mini chat stream preview */}
                  <div className="mt-4 space-y-2 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] p-3.5">
                    <div className="flex items-center justify-between text-[11px] text-[var(--cadence-text-muted)]">
                      <span className="font-semibold uppercase tracking-wider">Room Feed</span>
                      <span className="inline-flex items-center gap-1 text-[var(--cadence-text-secondary)]">
                        <Users className="h-3.5 w-3.5 text-pink-500" />
                        {activeShowcase.listeners} listening
                      </span>
                    </div>
                    {SAMPLE_CHAT_PREVIEW.map((msg) => (
                      <div
                        key={msg.id}
                        className="flex items-start justify-between gap-3 rounded-xl bg-[var(--cadence-surface-muted)] px-3 py-2 text-xs"
                      >
                        <p className="text-[var(--cadence-text)]">
                          <span className="font-semibold text-pink-500">{msg.user}: </span>
                          {msg.text}
                        </p>
                        <span className="shrink-0 font-mono text-[10px] text-[var(--cadence-text-muted)]">{msg.time}</span>
                      </div>
                    ))}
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

      {/* LIVE ROOMS SHOWCASE */}
      <section id="rooms-preview" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <Badge variant="violet">Listening Rooms</Badge>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[var(--cadence-text)]">
              Jump into a room or host your own
            </h2>
          </div>
          <LinkButton to="/rooms/create" variant="secondary" size="md">
            Create Listening Room
          </LinkButton>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {SHOWCASE_ROOMS.map((room) => {
            const isSelected = room.id === selectedRoomId;
            return (
              <Tilt3DCard key={room.id} maxTiltDeg={5}>
                <div
                  onClick={() => setSelectedRoomId(room.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedRoomId(room.id);
                    }
                  }}
                  className={`glass-card h-full cursor-pointer rounded-3xl p-5 transition-all duration-200 ${
                    isSelected
                      ? 'border-pink-400/60 ring-2 ring-pink-400/25 shadow-[var(--cadence-shadow-glow)]'
                      : 'hover:border-pink-400/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="slate">{room.genre}</Badge>
                    <span className="font-mono text-xs text-pink-500">{room.inviteCode}</span>
                  </div>

                  <h3 className="mt-4 font-display text-lg font-bold text-[var(--cadence-text)]">
                    {room.name}
                  </h3>
                  <p className="mt-1 text-xs text-[var(--cadence-text-muted)]">
                    Now playing:{' '}
                    <span className="font-medium text-[var(--cadence-text-secondary)]">
                      {room.trackTitle}
                    </span>{' '}
                    &mdash; {room.artist}
                  </p>

                  <div className="mt-5 flex items-center justify-between border-t border-[var(--cadence-divider)] pt-4">
                    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--cadence-text-secondary)]">
                      <Users className="h-3.5 w-3.5 text-pink-500" />
                      {room.listeners} in room
                    </span>
                    <Link
                      to={`/rooms/${room.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-pink-500 hover:text-rose-500"
                    >
                      Open Room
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
                IFrame Player API alongside live chat and skip votes.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <LinkButton to="/watch/demo-party" variant="primary" size="md">
                  Preview Watch Party Route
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
