interface EqualizerBarsProps {
  active?: boolean;
  className?: string;
}

export function EqualizerBars({ active = true, className = '' }: EqualizerBarsProps) {
  const delays = ['0ms', '180ms', '340ms', '120ms'];
  const heights = ['h-3', 'h-4', 'h-2.5', 'h-3.5'];

  return (
    <span className={`inline-flex items-end gap-[3px] h-4 ${className}`} aria-hidden="true">
      {delays.map((delay, idx) => (
        <span
          key={idx}
          style={{ animationDelay: delay }}
          className={`w-[3px] rounded-full bg-gradient-to-t from-violet-500 to-sky-400 ${heights[idx]} ${
            active ? 'animate-eq-bar' : 'opacity-50'
          }`}
        />
      ))}
    </span>
  );
}
