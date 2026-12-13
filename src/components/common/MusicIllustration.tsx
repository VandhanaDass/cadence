import { cn } from '@/lib/cn';

interface MusicIllustrationProps {
  variant: 'discover' | 'empty' | 'error';
  className?: string;
}

/**
 * Friendly cartoon-inspired inline SVG music illustrations tuned to Cadence's
 * blush/rose pink identity with pastel supporting highlights.
 */
export function MusicIllustration({ variant, className }: MusicIllustrationProps) {
  if (variant === 'empty') {
    return (
      <svg
        viewBox="0 0 180 140"
        fill="none"
        aria-hidden="true"
        className={cn('h-28 w-36 select-none', className)}
      >
        <circle cx="90" cy="74" r="54" fill="#FCE7F3" />
        <circle cx="140" cy="36" r="10" fill="#FDE68A" className="animate-float-slow" />
        <circle cx="38" cy="48" r="7" fill="#E9D5FF" />
        {/* Smiling Blush Pink Cassette Buddy */}
        <rect
          x="44"
          y="46"
          width="92"
          height="60"
          rx="14"
          fill="#FFFFFF"
          stroke="#EC4899"
          strokeWidth="3.5"
        />
        <rect x="54" y="56" width="72" height="22" rx="7" fill="#FDF2F8" />
        <circle cx="72" cy="67" r="6" fill="#F43F8E" />
        <circle cx="108" cy="67" r="6" fill="#A855F7" />
        <path d="M80 92 Q90 99 100 92" stroke="#DB2777" strokeWidth="3" strokeLinecap="round" />
        {/* Floating music note */}
        <g className="animate-float-note">
          <path
            d="M146 58V34L162 30V52"
            stroke="#EC4899"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="141" cy="59" r="5" fill="#EC4899" />
          <circle cx="157" cy="53" r="5" fill="#A855F7" />
        </g>
      </svg>
    );
  }

  if (variant === 'error') {
    return (
      <svg
        viewBox="0 0 180 140"
        fill="none"
        aria-hidden="true"
        className={cn('h-24 w-32 select-none', className)}
      >
        <circle cx="90" cy="70" r="50" fill="#FFE4E6" />
        <path
          d="M52 76C52 53 69 36 90 36C111 36 128 53 128 76"
          stroke="#E11D48"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <rect
          x="42"
          y="70"
          width="18"
          height="32"
          rx="9"
          fill="#FB7185"
          stroke="#9F1239"
          strokeWidth="2.5"
        />
        <rect
          x="120"
          y="70"
          width="18"
          height="32"
          rx="9"
          fill="#FB7185"
          stroke="#9F1239"
          strokeWidth="2.5"
        />
        <circle cx="78" cy="78" r="3.5" fill="#2A1226" />
        <circle cx="102" cy="78" r="3.5" fill="#2A1226" />
        <path d="M82 95 Q90 89 98 95" stroke="#9F1239" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 220 150"
      fill="none"
      aria-hidden="true"
      className={cn('h-28 w-44 shrink-0 select-none', className)}
    >
      <ellipse cx="110" cy="78" rx="88" ry="58" fill="#FCE7F3" />
      <circle cx="42" cy="40" r="10" fill="#FDE68A" className="animate-float-slow" />
      <circle cx="182" cy="46" r="13" fill="#FBCFE8" />
      <circle cx="174" cy="116" r="9" fill="#DDD6FE" />
      {/* Cheerful Pink Headphones Vinyl Mascot */}
      <path
        d="M62 72C62 44 83 24 110 24C137 24 158 44 158 72"
        stroke="#EC4899"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <circle cx="110" cy="80" r="38" fill="#3B0764" stroke="#FFFFFF" strokeWidth="3" />
      <circle cx="110" cy="80" r="18" fill="#F472B6" />
      <circle cx="110" cy="80" r="6" fill="#FFFFFF" />
      <circle cx="96" cy="74" r="3" fill="#FFFFFF" />
      <circle cx="124" cy="74" r="3" fill="#FFFFFF" />
      <path d="M101 102 Q110 110 119 102" stroke="#F9A8D4" strokeWidth="3" strokeLinecap="round" />
      <rect
        x="48"
        y="64"
        width="20"
        height="36"
        rx="10"
        fill="#F43F8E"
        stroke="#FFFFFF"
        strokeWidth="2.5"
      />
      <rect
        x="152"
        y="64"
        width="20"
        height="36"
        rx="10"
        fill="#A855F7"
        stroke="#FFFFFF"
        strokeWidth="2.5"
      />
      <g className="animate-float-note">
        <path d="M174 34V18L188 15V29" stroke="#EC4899" strokeWidth="3" strokeLinecap="round" />
        <circle cx="170" cy="35" r="4" fill="#EC4899" />
        <circle cx="184" cy="30" r="4" fill="#A855F7" />
      </g>
    </svg>
  );
}
