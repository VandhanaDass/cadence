import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Palette, Sparkles } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { cn } from '@/lib/cn';
import {
  LIVING_ROOM_THEME_LIST,
  getLivingRoomTheme,
  type LivingRoomThemeId,
} from '@/lib/livingRoomThemes';
import { sampleFrequencyBins } from '@/services/audioAnalyser';
import type { LiveReaction } from '@/types';

interface LivingRoomStageProps {
  themeId: LivingRoomThemeId;
  isPlaying: boolean;
  canChangeTheme: boolean;
  onChangeTheme?: (themeId: LivingRoomThemeId) => void;
  reactions?: LiveReaction[];
  children: ReactNode;
  className?: string;
}

const PARTICLE_SEEDS = [
  { left: '8%', top: '22%', size: 6, delay: '0s', duration: '7s' },
  { left: '18%', top: '70%', size: 8, delay: '1.1s', duration: '9s' },
  { left: '31%', top: '34%', size: 5, delay: '0.6s', duration: '8s' },
  { left: '44%', top: '76%', size: 7, delay: '2.0s', duration: '10s' },
  { left: '57%', top: '20%', size: 9, delay: '0.4s', duration: '7.5s' },
  { left: '68%', top: '62%', size: 6, delay: '1.5s', duration: '8.5s' },
  { left: '79%', top: '28%', size: 7, delay: '0.9s', duration: '9.5s' },
  { left: '90%', top: '72%', size: 5, delay: '1.9s', duration: '8s' },
  { left: '24%', top: '12%', size: 4, delay: '2.4s', duration: '11s' },
  { left: '74%', top: '86%', size: 6, delay: '1.3s', duration: '9s' },
] as const;

export function LivingRoomStage({
  themeId,
  isPlaying,
  canChangeTheme,
  onChangeTheme,
  reactions = [],
  children,
  className,
}: LivingRoomStageProps) {
  const theme = useMemo(() => getLivingRoomTheme(themeId), [themeId]);
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const binsRef = useRef<Uint8Array>(new Uint8Array(32));
  const [hasAudioSignal, setHasAudioSignal] = useState(false);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    if (!isPlaying || prefersReducedMotion) {
      el.style.setProperty('--living-scale', '1');
      el.style.setProperty('--living-glow', isPlaying ? '0.42' : '0.24');
      el.style.setProperty('--living-shift', '0px');
      setHasAudioSignal(false);
      return;
    }

    let rafId: number | null = null;
    let tickCount = 0;

    const tick = (now: number) => {
      if (!document.hidden) {
        const { averageEnergy, hasSignal } = sampleFrequencyBins(binsRef.current);
        tickCount += 1;
        if (tickCount % 12 === 0) {
          setHasAudioSignal(hasSignal);
        }

        const energy = hasSignal
          ? Math.min(1, averageEnergy * 2.4)
          : 0.22 + Math.sin(now * 0.0022) * 0.12;
        el.style.setProperty('--living-scale', (1 + energy * 0.16).toFixed(3));
        el.style.setProperty('--living-glow', (0.28 + energy * 0.45).toFixed(3));
        el.style.setProperty('--living-shift', `${(Math.sin(now * 0.0014) * 14 * (0.5 + energy)).toFixed(1)}px`);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, prefersReducedMotion, themeId]);

  const visibleReactions = reactions.slice(0, 6);

  return (
    <section
      ref={stageRef}
      data-living-theme={theme.id}
      className={cn(
        'relative overflow-hidden rounded-[2rem] border p-5 sm:p-7 transition-colors duration-500 shadow-[var(--cadence-shadow-elevated)] bg-[#070b18]',
        theme.borderTint,
        className
      )}
    >
      {/* Layered Theme Gradient Surface */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-0 bg-gradient-to-br transition-all duration-700',
          theme.surfaceTint
        )}
      />

      {/* Audio-Reactive Glowing Orbs (CSS variables updated off-thread without React re-renders) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-16 h-72 w-72 rounded-full blur-3xl transition-transform duration-300"
        style={{
          background: theme.orbPrimary,
          opacity: 'var(--living-glow, 0.3)',
          transform:
            'translateY(var(--living-shift, 0px)) scale(var(--living-scale, 1))',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-12 h-80 w-80 rounded-full blur-3xl transition-transform duration-300"
        style={{
          background: theme.orbSecondary,
          opacity: 'var(--living-glow, 0.25)',
          transform:
            'translateY(calc(var(--living-shift, 0px) * -1)) scale(var(--living-scale, 1))',
        }}
      />

      {/* Subtle Ambient Particles */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {PARTICLE_SEEDS.map((p, idx) => (
          <span
            key={idx}
            className="absolute rounded-full transition-opacity duration-500"
            style={{
              left: p.left,
              top: p.top,
              width: `${p.size}px`,
              height: `${p.size}px`,
              backgroundColor: theme.particleColor,
              opacity: isPlaying ? 0.55 : 0.2,
              boxShadow: `0 0 12px ${theme.particleColor}`,
              animation:
                isPlaying && !prefersReducedMotion
                  ? `float-slow ${p.duration} ease-in-out ${p.delay} infinite`
                  : undefined,
            }}
          />
        ))}
      </div>

      {/* Floating Visual Reactions Inside Living Room */}
      {visibleReactions.length > 0 && (
        <div
          aria-live="polite"
          aria-label="Live room reactions"
          className="pointer-events-none absolute right-4 bottom-4 z-20 flex flex-col items-end gap-1.5"
        >
          {visibleReactions.map((r) => (
            <div
              key={r.id}
              className="animate-reaction-bounce inline-flex items-center gap-1.5 rounded-full border border-pink-300/35 bg-black/55 px-3 py-1 text-xs text-white shadow-lg shadow-pink-500/15 backdrop-blur-md"
            >
              <span className="text-sm">{r.emoji}</span>
              <span className="font-medium text-pink-100">{r.senderName}</span>
            </div>
          ))}
        </div>
      )}

      {/* Top Living Room Atmosphere Bar & Theme Picker */}
      <div className="relative z-10 mb-5 flex flex-col gap-3 border-b border-white/10 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={theme.badgeVariant}>
            <Sparkles className="h-3 w-3" />
            Living Room &middot; {theme.name}
          </Badge>
          <span className="text-[11px] text-slate-300">
            {hasAudioSignal && isPlaying
              ? 'Web Audio frequency-reactive atmosphere'
              : theme.tagline}
          </span>
        </div>

        <div
          role="group"
          aria-label="Living Room atmosphere themes"
          className="flex flex-wrap items-center gap-1.5"
        >
          <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
            <Palette className="h-3.5 w-3.5" />
            Theme:
          </span>
          {LIVING_ROOM_THEME_LIST.map((item) => {
            const active = item.id === theme.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!canChangeTheme}
                aria-pressed={active}
                onClick={() => onChangeTheme?.(item.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:cursor-not-allowed',
                  active
                    ? 'border-white/35 bg-white/15 text-white shadow-sm'
                    : 'border-white/10 bg-black/25 text-slate-300 hover:border-white/25 hover:text-white',
                  !canChangeTheme && !active && 'opacity-60'
                )}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{
                    background: `linear-gradient(135deg, ${item.gradientFrom}, ${item.gradientTo})`,
                  }}
                />
                {item.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Room Stage Content */}
      <div className="relative z-10">{children}</div>
    </section>
  );
}
