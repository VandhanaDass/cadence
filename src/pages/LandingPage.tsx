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
import { Badge } from '@/components/common/Badge';
import { LinkButton } from '@/components/common/Button';
import { EqualizerBars } from '@/components/common/EqualizerBars';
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
    <div className="relative overflow-hidden">
      {/* Ambient background radial glows */}
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[620px] overflow-hidden">
        <div className="absolute left-1/2 top-[-140px] h-[520px] w-[760px] -translate-x-1/2 rounded-full bg-violet-600/20 blur-[130px]" />
        <div className="absolute right-[-120px] top-[80px] h-[380px] w-[420px] rounded-full bg-sky-500/15 blur-[120px]" />
      </div>

      {/* HERO SECTION */}
      <section className="mx-auto max-w-7xl px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:px-8 lg:pb-24 lg:pt-20">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <Badge variant="violet" className="mb-5">
              <Sparkles className="h-3.5 w-3.5" />
              Social Listening &amp; Watch Parties
            </Badge>

            <h1 className="font-display text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl lg:leading-[1.08]">
              Hear every beat in{' '}
              <span className="bg-gradient-to-r from-violet-400 via-indigo-300 to-sky-400 bg-clip-text text-transparent">
                real-time sync
              </span>
              .
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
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
                className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:text-white"
              >
                <Compass className="h-4 w-4 text-sky-400" />
                Explore App Shell
              </Link>
            </div>

            <div className="mt-10 grid grid-cols-3 gap-4 border-t border-white/10 pt-6 sm:max-w-lg">
              <div>
                <p className="font-display text-xl font-bold text-white sm:text-2xl">Host Sync</p>
                <p className="mt-0.5 text-xs text-slate-400">Versioned room state</p>
              </div>
              <div>
                <p className="font-display text-xl font-bold text-white sm:text-2xl">Live Chat</p>
                <p className="mt-0.5 text-xs text-slate-400">Broadcast &amp; presence</p>
              </div>
              <div>
                <p className="font-display text-xl font-bold text-white sm:text-2xl">Watch Mode</p>
                <p className="mt-0.5 text-xs text-slate-400">YouTube IFrame API</p>
              </div>
            </div>
          </div>

          {/* Interactive Simulated Room Preview */}
          <div className="lg:col-span-6">
            <div className="glass-panel relative rounded-3xl p-5 shadow-2xl shadow-violet-950/50 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
                <div className="flex items-center gap-3">
                  <span className="relative flex h-3 w-3">
                    <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                    <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-white">{activeShowcase.name}</p>
                    <p className="text-xs text-slate-400">
                      Host: {activeShowcase.host} &middot; Code{' '}
                      <span className="font-mono text-sky-300">{activeShowcase.inviteCode}</span>
                    </p>
                  </div>
                </div>

                <Badge variant="slate">Simulated Preview</Badge>
              </div>

              {/* Track card inside preview */}
              <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#080c1a]/85 p-4 sm:flex-row sm:items-center">
                <div
                  className="relative flex h-24 w-full shrink-0 items-center justify-center overflow-hidden rounded-2xl sm:w-24"
                  style={{
                    background: `linear-gradient(135deg, ${activeShowcase.accentFrom}, ${activeShowcase.accentTo})`,
                  }}
                >
                  <Headphones className="h-9 w-9 text-white/90" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                      {activeShowcase.genre}
                    </span>
                    <EqualizerBars active={previewPlaying} />
                  </div>
                  <h2 className="mt-1 truncate font-display text-lg font-bold text-white">
                    {activeShowcase.trackTitle}
                  </h2>
                  <p className="truncate text-xs text-slate-400">{activeShowcase.artist}</p>

                  <div className="mt-3 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setPreviewPlaying((prev) => !prev)}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#060812] transition hover:scale-105 cursor-pointer"
                      aria-label={previewPlaying ? 'Pause preview' : 'Play preview'}
                    >
                      {previewPlaying ? (
                        <Pause className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                      )}
                    </button>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full w-3/5 rounded-full bg-gradient-to-r from-violet-500 to-sky-400" />
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">02:14 / 03:42</span>
                  </div>
                </div>
              </div>

              {/* Mini chat stream preview */}
              <div className="mt-4 space-y-2 rounded-2xl border border-white/[0.07] bg-[#070a15]/80 p-3.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-semibold uppercase tracking-wider">Room Feed</span>
                  <span className="inline-flex items-center gap-1 text-slate-300">
                    <Users className="h-3.5 w-3.5 text-sky-400" />
                    {activeShowcase.listeners} listening
                  </span>
                </div>
                {SAMPLE_CHAT_PREVIEW.map((msg) => (
                  <div
                    key={msg.id}
                    className="flex items-start justify-between gap-3 rounded-xl bg-white/[0.03] px-3 py-2 text-xs"
                  >
                    <p className="text-slate-200">
                      <span className="font-semibold text-violet-300">{msg.user}: </span>
                      {msg.text}
                    </p>
                    <span className="shrink-0 font-mono text-[10px] text-slate-500">{msg.time}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FEATURES SECTION */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <Badge variant="cyan">Architecture &amp; Experience</Badge>
          <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Built for synchronized social playback
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-400 sm:text-base">
            Every layer of Cadence is designed around shared timing, host authority, and responsive
            real-time interaction across desktop, tablet, and mobile.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PLATFORM_PILLARS.map((pillar, index) => {
            const Icon = PILLAR_ICONS[index];
            return (
              <article
                key={pillar.title}
                className="glass-card group rounded-3xl p-6 transition-all duration-300 hover:-translate-y-1 hover:border-violet-400/35"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600/25 to-sky-500/20 border border-white/10 text-violet-300">
                  <Icon className="h-5 w-5" />
                </div>
                <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-sky-400">
                  {pillar.tag}
                </p>
                <h3 className="mt-1.5 font-display text-lg font-bold text-white">{pillar.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{pillar.description}</p>
              </article>
            );
          })}
        </div>
      </section>

      {/* LIVE ROOMS SHOWCASE */}
      <section id="rooms-preview" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <Badge variant="violet">Listening Rooms</Badge>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-white">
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
              <div
                key={room.id}
                onClick={() => setSelectedRoomId(room.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedRoomId(room.id);
                  }
                }}
                className={`glass-card cursor-pointer rounded-3xl p-5 transition-all duration-200 ${
                  isSelected
                    ? 'border-violet-400/50 ring-1 ring-violet-400/30'
                    : 'hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="slate">{room.genre}</Badge>
                  <span className="font-mono text-xs text-sky-300">{room.inviteCode}</span>
                </div>

                <h3 className="mt-4 font-display text-lg font-bold text-white">{room.name}</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Now playing: <span className="text-slate-200">{room.trackTitle}</span> &mdash;{' '}
                  {room.artist}
                </p>

                <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4">
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                    <Users className="h-3.5 w-3.5 text-violet-400" />
                    {room.listeners} in room
                  </span>
                  <Link
                    to={`/rooms/${room.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-violet-300 hover:text-white"
                  >
                    Open Room
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* WATCH TOGETHER SPOTLIGHT */}
      <section id="watch-together" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="glass-panel relative overflow-hidden rounded-3xl p-7 sm:p-10 lg:p-12">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sky-500/15 blur-3xl" />
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <Badge variant="cyan">
                <Tv className="h-3.5 w-3.5" />
                Watch Together
              </Badge>
              <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Dedicated YouTube Watch Parties
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                Create a dedicated video session, invite friends with a one-click room code, and
                keep play, pause, and timeline seeks synchronized through the official YouTube
                IFrame Player API alongside live chat and skip votes.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <LinkButton to="/watch/demo-party" variant="primary" size="md">
                  Preview Watch Party Route
                </LinkButton>
                <LinkButton to="/signup" variant="secondary" size="md">
                  <Heart className="h-4 w-4 text-fuchsia-400" />
                  Create Free Account
                </LinkButton>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-white/10 bg-[#070a15]/90 p-5">
                <div className="flex aspect-video items-center justify-center rounded-xl border border-white/10 bg-gradient-to-br from-indigo-950 via-[#0a0f24] to-sky-950/60">
                  <div className="text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-sky-300">
                      <Play className="h-5 w-5 fill-current ml-0.5" />
                    </div>
                    <p className="mt-3 text-xs font-medium text-slate-300">
                      YouTube IFrame Sync Container
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">Activates in Phase 6</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
