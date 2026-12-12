import { useEffect, useRef, type ReactNode } from 'react';
import { sampleFrequencyBins } from '@/services/audioAnalyser';
import { cn } from '@/lib/cn';

interface MusicReactiveBackdropProps {
  gradientFrom: string;
  gradientTo: string;
  isPlaying: boolean;
  children: ReactNode;
  className?: string;
}

/**
 * Reusable atmospheric backdrop driven directly via CSS custom properties on a DOM node
 * so audio energy updates never trigger React re-renders. Prepares foundation for Living Rooms.
 */
export function MusicReactiveBackdrop({
  gradientFrom,
  gradientTo,
  isPlaying,
  children,
  className,
}: MusicReactiveBackdropProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scratchBins = useRef<Uint8Array>(new Uint8Array(32));

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!isPlaying || prefersReducedMotion) {
      el.style.setProperty('--cadence-reactive-scale', '1');
      el.style.setProperty('--cadence-reactive-opacity', isPlaying ? '0.24' : '0.14');
      return;
    }

    let rafId: number | null = null;
    const tick = () => {
      if (!document.hidden) {
        const sample = sampleFrequencyBins(scratchBins.current);
        const energy = sample.hasSignal ? Math.min(1, sample.averageEnergy * 2.2) : 0.18;
        el.style.setProperty('--cadence-reactive-scale', (1 + energy * 0.16).toFixed(3));
        el.style.setProperty('--cadence-reactive-opacity', (0.16 + energy * 0.24).toFixed(3));
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying]);

  return (
    <div ref={containerRef} className={cn('relative overflow-hidden', className)}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full blur-3xl transition-transform duration-300"
        style={{
          background: `radial-gradient(circle, ${gradientFrom}, ${gradientTo})`,
          opacity: 'var(--cadence-reactive-opacity, 0.16)',
          transform: 'scale(var(--cadence-reactive-scale, 1))',
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
