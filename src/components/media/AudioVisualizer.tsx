import { useEffect, useRef, useState } from 'react';
import {
  getAnalyserMode,
  sampleFrequencyBins,
  type AnalyserMode,
} from '@/services/audioAnalyser';
import { cn } from '@/lib/cn';

interface AudioVisualizerProps {
  isPlaying: boolean;
  gradientFrom: string;
  gradientTo: string;
  error?: string | null;
  className?: string;
}

const BAR_COUNT = 28;

export function AudioVisualizer({
  isPlaying,
  gradientFrom,
  gradientTo,
  error,
  className,
}: AudioVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const binsRef = useRef<Uint8Array>(new Uint8Array(64));
  const [liveModeLabel, setLiveModeLabel] = useState<'Web Audio Spectrum' | 'Ambient Fallback'>('Ambient Fallback');

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const statusLabel = error
    ? 'Audio Interrupted'
    : !isPlaying
      ? 'Idle'
      : prefersReducedMotion
        ? 'Reduced Motion'
        : liveModeLabel;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId: number | null = null;
    let frameTick = 0;
    let isPageVisible = typeof document === 'undefined' ? true : !document.hidden;

    const drawBars = (mode: AnalyserMode | 'reduced' | 'paused', phase: number, hasRealSignal: boolean) => {
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      const gradient = ctx.createLinearGradient(0, height, width, 0);
      gradient.addColorStop(0, gradientFrom || '#7c3aed');
      gradient.addColorStop(1, gradientTo || '#38bdf8');
      ctx.fillStyle = gradient;

      const gap = 4;
      const barWidth = Math.max(3, (width - gap * (BAR_COUNT - 1)) / BAR_COUNT);

      for (let i = 0; i < BAR_COUNT; i += 1) {
        let ratio = 0.14;
        if (mode === 'realtime' && hasRealSignal) {
          const binVal = binsRef.current[i] ?? 0;
          ratio = Math.max(0.12, Math.min(1, binVal / 255));
        } else if (mode === 'restricted' || mode === 'unsupported' || (mode === 'realtime' && isPlaying && !hasRealSignal)) {
          ratio = 0.18 + 0.28 * Math.abs(Math.sin(phase * 0.05 + i * 0.45));
        } else if (mode === 'reduced') {
          ratio = 0.22 + (i % 4) * 0.08;
        }

        const barH = Math.max(4, Math.round(ratio * (height - 8)));
        const x = i * (barWidth + gap);
        const y = height - barH;
        ctx.beginPath();
        ctx.roundRect?.(x, y, barWidth, barH, 3);
        if (!ctx.roundRect) {
          ctx.rect(x, y, barWidth, barH);
        }
        ctx.fill();
      }
    };

    if (!isPlaying) {
      drawBars('paused', 0, false);
      return;
    }

    if (prefersReducedMotion) {
      drawBars('reduced', 0, false);
      return;
    }

    const renderFrame = () => {
      if (!isPageVisible) return;
      frameTick += 1;

      const sample = sampleFrequencyBins(binsRef.current);
      const nextMode = sample.mode === 'idle' ? getAnalyserMode() : sample.mode;

      if (sample.hasSignal) {
        setLiveModeLabel((prev) => (prev === 'Web Audio Spectrum' ? prev : 'Web Audio Spectrum'));
      } else if (frameTick > 25) {
        setLiveModeLabel((prev) => (prev === 'Ambient Fallback' ? prev : 'Ambient Fallback'));
      }

      drawBars(nextMode === 'idle' ? 'restricted' : nextMode, frameTick, sample.hasSignal);
      rafId = window.requestAnimationFrame(renderFrame);
    };

    const handleVisibility = () => {
      isPageVisible = !document.hidden;
      if (!isPageVisible && rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      } else if (isPageVisible && rafId === null) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [gradientFrom, gradientTo, isPlaying, prefersReducedMotion]);

  return (
    <div
      className={cn(
        'w-full rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] p-3',
        className
      )}
    >
      <div className="mb-2 flex items-center justify-between text-[11px] text-[var(--cadence-text-muted)]">
        <span className="font-semibold text-[var(--cadence-text-secondary)]">Audio Visualizer</span>
        <span>{statusLabel}</span>
      </div>
      <canvas
        ref={canvasRef}
        width={420}
        height={68}
        aria-label={`Audio visualizer (${statusLabel})`}
        className="h-16 w-full rounded-xl"
      />
    </div>
  );
}
