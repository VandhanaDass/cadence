import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface AnimatedMusicBackdropProps {
  children: ReactNode;
  className?: string;
  enableCursorGlow?: boolean;
}

const FLOATING_NOTES = [
  { glyph: '♪', left: '6%', top: '16%', delay: '0s', color: 'text-pink-400/70' },
  { glyph: '♫', left: '88%', top: '18%', delay: '0.9s', color: 'text-rose-400/70' },
  { glyph: '✦', left: '16%', top: '76%', delay: '1.6s', color: 'text-fuchsia-400/65' },
  { glyph: '♩', left: '80%', top: '74%', delay: '0.5s', color: 'text-purple-400/65' },
  { glyph: '★', left: '52%', top: '10%', delay: '1.2s', color: 'text-amber-400/75' },
] as const;

/**
 * Lightweight pink-themed floating musical backdrop with optional desktop cursor glow.
 * Pointer-events disabled on all decorative layers so scrolling, text selection, and clicks stay crisp.
 */
export function AnimatedMusicBackdrop({
  children,
  className,
  enableCursorGlow = false,
}: AnimatedMusicBackdropProps) {
  const [cursor, setCursor] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!enableCursorGlow || prefersReducedMotion || e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setCursor({ x, y, active: true });
  }

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={() => {
        if (cursor.active) setCursor((prev) => ({ ...prev, active: false }));
      }}
      className={cn('relative overflow-hidden', className)}
    >
      {/* Pastel pink & lavender ambient orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-pink-300/25 blur-3xl dark:bg-pink-600/18"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -right-16 h-56 w-56 rounded-full bg-fuchsia-300/20 blur-3xl dark:bg-violet-600/18"
      />

      {/* Subtle desktop cursor highlight */}
      {enableCursorGlow && !prefersReducedMotion && cursor.active && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            background: `radial-gradient(360px circle at ${cursor.x}% ${cursor.y}%, rgba(244, 114, 182, 0.16), transparent 72%)`,
          }}
        />
      )}

      {/* Floating notes & stars */}
      {!prefersReducedMotion && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {FLOATING_NOTES.map((item, idx) => (
            <span
              key={idx}
              className={cn(
                'animate-float-note absolute select-none text-base font-bold',
                item.color
              )}
              style={{
                left: item.left,
                top: item.top,
                animationDelay: item.delay,
              }}
            >
              {item.glyph}
            </span>
          ))}
        </div>
      )}

      <div className="relative z-10">{children}</div>
    </div>
  );
}
