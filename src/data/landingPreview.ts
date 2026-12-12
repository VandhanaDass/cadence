export interface ShowcaseRoom {
  id: string;
  name: string;
  host: string;
  trackTitle: string;
  artist: string;
  genre: string;
  listeners: number;
  inviteCode: string;
  accentFrom: string;
  accentTo: string;
}

export interface ShowcaseFeature {
  title: string;
  description: string;
  tag: string;
}

export const SHOWCASE_ROOMS: ShowcaseRoom[] = [
  {
    id: 'demo-midnight-lofi',
    name: 'Midnight Analog Study',
    host: 'Aarav',
    trackTitle: 'Moonlit Cassette',
    artist: 'Kaito & Solis',
    genre: 'Lo-Fi Beats',
    listeners: 18,
    inviteCode: 'SYN-4821',
    accentFrom: '#7c3aed',
    accentTo: '#38bdf8',
  },
  {
    id: 'demo-synth-drive',
    name: 'Neon Highway FM',
    host: 'Maya',
    trackTitle: 'Orbital Drift',
    artist: 'Vesper Wave',
    genre: 'Synthwave',
    listeners: 34,
    inviteCode: 'SYN-9043',
    accentFrom: '#4f46e5',
    accentTo: '#c084fc',
  },
  {
    id: 'demo-deep-focus',
    name: 'Deep Focus Architecture',
    host: 'Liam',
    trackTitle: 'Glass Horizon',
    artist: 'Nora Halcyon',
    genre: 'Ambient',
    listeners: 12,
    inviteCode: 'SYN-2176',
    accentFrom: '#0284c7',
    accentTo: '#6366f1',
  },
];

export const PLATFORM_PILLARS: ShowcaseFeature[] = [
  {
    title: 'Drift-Corrected Audio Sync',
    description:
      'Host playback broadcasts versioned state with server timestamps so late arrivals and reconnects snap right back into the beat.',
    tag: 'HTML5 Audio + Realtime',
  },
  {
    title: 'Invite-Only & Public Rooms',
    description:
      'Spin up a room in seconds, share a clean invite code, manage the shared queue, and keep playback controls locked to the host.',
    tag: 'Row-Level Security',
  },
  {
    title: 'Instant Chat & Reactions',
    description:
      'Drop live messages, join alerts, track dedications, and floating emoji reactions alongside every song.',
    tag: 'Broadcast & Presence',
  },
  {
    title: 'YouTube Watch Parties',
    description:
      'Switch over to a dedicated watch room powered by the official YouTube IFrame Player API with synced play, pause, and seek.',
    tag: 'Watch Together',
  },
];

export const SAMPLE_CHAT_PREVIEW = [
  { id: '1', user: 'Maya', text: 'That synth drop hit right on cue for everyone!', time: '21:14' },
  { id: '2', user: 'Dev', text: 'Joined from mobile — synced within a fraction of a second.', time: '21:15' },
  { id: '3', user: 'Rhea', text: 'Added two chillwave tracks to the queue next.', time: '21:15' },
];
