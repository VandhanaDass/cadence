import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { Disc3 } from 'lucide-react';

const HeroVinylStage3D = lazy(() => import('./HeroVinylStage3D'));

interface HeroVinylStageProps {
  isPlaying: boolean;
  accentColor?: string;
  size?: 'md' | 'lg';
}

function canUse3DStage(): boolean {
  if (typeof window === 'undefined') return false;

  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return false;
  }

  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 2) {
    return false;
  }
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) {
    return false;
  }

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

class WebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function HeroVinylFallback({ isPlaying }: { isPlaying: boolean }) {
  return (
    <div className="relative flex h-full w-full items-center justify-center">
      <div
        className={`relative flex h-44 w-44 items-center justify-center rounded-full border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] shadow-[var(--cadence-shadow-elevated)] transition-transform duration-500 sm:h-52 sm:w-52 ${
          isPlaying ? 'animate-spin-vinyl ring-2 ring-[var(--cadence-accent-soft-border)]' : ''
        }`}
      >
        <div className="absolute inset-3 rounded-full border border-[var(--cadence-border)]" />
        <div className="absolute inset-7 rounded-full border border-[var(--cadence-border)]" />
        <div className="absolute inset-11 rounded-full border border-[var(--cadence-border)]" />
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--cadence-accent-primary)] text-[var(--cadence-text-inverse)] shadow-[var(--cadence-shadow-glow)]">
          <Disc3 className="h-6 w-6" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}

export function HeroVinylStage({
  isPlaying,
  accentColor = '#e11d74',
  size = 'md',
}: HeroVinylStageProps) {
  const [enable3D, setEnable3D] = useState(false);

  useEffect(() => {
    setEnable3D(canUse3DStage());
  }, []);

  const fallback = <HeroVinylFallback isPlaying={isPlaying} />;
  const sizeClass =
    size === 'lg'
      ? 'h-60 max-w-[320px] sm:h-72 sm:max-w-[360px]'
      : 'h-52 max-w-[260px] sm:h-60 sm:max-w-[300px]';

  return (
    <div
      aria-hidden="true"
      className={`relative mx-auto w-full shrink-0 ${sizeClass}`}
    >
      {enable3D ? (
        <WebGLErrorBoundary fallback={fallback}>
          <Suspense fallback={fallback}>
            <HeroVinylStage3D isPlaying={isPlaying} accentColor={accentColor} />
          </Suspense>
        </WebGLErrorBoundary>
      ) : (
        fallback
      )}
    </div>
  );
}
