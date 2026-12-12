export type LivingRoomThemeId =
  | 'late-night'
  | 'road-trip'
  | 'study'
  | 'throwback'
  | 'chill';

export interface LivingRoomThemeConfig {
  id: LivingRoomThemeId;
  name: string;
  tagline: string;
  badgeVariant: 'violet' | 'amber' | 'cyan' | 'emerald' | 'slate';
  gradientFrom: string;
  gradientVia: string;
  gradientTo: string;
  orbPrimary: string;
  orbSecondary: string;
  particleColor: string;
  auraColor: string;
  accentText: string;
  borderTint: string;
  surfaceTint: string;
}

export const LIVING_ROOM_THEMES: Record<LivingRoomThemeId, LivingRoomThemeConfig> = {
  'late-night': {
    id: 'late-night',
    name: 'Late Night',
    tagline: 'Purple and midnight atmosphere',
    badgeVariant: 'violet',
    gradientFrom: '#7c3aed',
    gradientVia: '#312e81',
    gradientTo: '#060814',
    orbPrimary: 'rgba(124, 58, 237, 0.42)',
    orbSecondary: 'rgba(56, 189, 248, 0.28)',
    particleColor: 'rgba(192, 132, 252, 0.55)',
    auraColor: 'rgba(139, 92, 246, 0.6)',
    accentText: 'text-violet-300',
    borderTint: 'border-violet-400/35',
    surfaceTint: 'from-violet-950/55 via-indigo-950/35 to-[#060814]/85',
  },
  'road-trip': {
    id: 'road-trip',
    name: 'Road Trip',
    tagline: 'Warm orange and sunset atmosphere',
    badgeVariant: 'amber',
    gradientFrom: '#f97316',
    gradientVia: '#db2777',
    gradientTo: '#1c0b12',
    orbPrimary: 'rgba(249, 115, 22, 0.40)',
    orbSecondary: 'rgba(236, 72, 153, 0.30)',
    particleColor: 'rgba(251, 146, 60, 0.58)',
    auraColor: 'rgba(249, 115, 22, 0.6)',
    accentText: 'text-orange-300',
    borderTint: 'border-orange-400/35',
    surfaceTint: 'from-orange-950/45 via-rose-950/35 to-[#12070c]/85',
  },
  study: {
    id: 'study',
    name: 'Study',
    tagline: 'Calm blue atmosphere',
    badgeVariant: 'cyan',
    gradientFrom: '#0284c7',
    gradientVia: '#1d4ed8',
    gradientTo: '#051224',
    orbPrimary: 'rgba(14, 165, 233, 0.36)',
    orbSecondary: 'rgba(59, 130, 246, 0.28)',
    particleColor: 'rgba(56, 189, 248, 0.5)',
    auraColor: 'rgba(56, 189, 248, 0.55)',
    accentText: 'text-sky-300',
    borderTint: 'border-sky-400/35',
    surfaceTint: 'from-sky-950/50 via-blue-950/35 to-[#051020]/85',
  },
  throwback: {
    id: 'throwback',
    name: 'Throwback',
    tagline: 'Nostalgic retro atmosphere',
    badgeVariant: 'violet',
    gradientFrom: '#ec4899',
    gradientVia: '#a855f7',
    gradientTo: '#160926',
    orbPrimary: 'rgba(236, 72, 153, 0.42)',
    orbSecondary: 'rgba(20, 184, 166, 0.28)',
    particleColor: 'rgba(244, 114, 182, 0.58)',
    auraColor: 'rgba(236, 72, 153, 0.6)',
    accentText: 'text-pink-300',
    borderTint: 'border-pink-400/35',
    surfaceTint: 'from-fuchsia-950/50 via-purple-950/35 to-[#120820]/85',
  },
  chill: {
    id: 'chill',
    name: 'Chill',
    tagline: 'Soft pastel atmosphere',
    badgeVariant: 'emerald',
    gradientFrom: '#2dd4bf',
    gradientVia: '#818cf8',
    gradientTo: '#0c1622',
    orbPrimary: 'rgba(45, 212, 191, 0.32)',
    orbSecondary: 'rgba(167, 139, 250, 0.28)',
    particleColor: 'rgba(167, 243, 208, 0.52)',
    auraColor: 'rgba(45, 212, 191, 0.55)',
    accentText: 'text-teal-300',
    borderTint: 'border-teal-400/35',
    surfaceTint: 'from-teal-950/45 via-indigo-950/30 to-[#0a131f]/85',
  },
};

export const LIVING_ROOM_THEME_LIST: LivingRoomThemeConfig[] = [
  LIVING_ROOM_THEMES['late-night'],
  LIVING_ROOM_THEMES['road-trip'],
  LIVING_ROOM_THEMES.study,
  LIVING_ROOM_THEMES.throwback,
  LIVING_ROOM_THEMES.chill,
];

export function isLivingRoomThemeId(value: string | null | undefined): value is LivingRoomThemeId {
  return Boolean(value && value in LIVING_ROOM_THEMES);
}

export function getLivingRoomTheme(id: string | null | undefined): LivingRoomThemeConfig {
  if (isLivingRoomThemeId(id)) {
    return LIVING_ROOM_THEMES[id];
  }
  return LIVING_ROOM_THEMES['late-night'];
}
