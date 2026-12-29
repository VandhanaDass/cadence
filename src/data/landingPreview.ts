export interface RoomTemplatePreview {
  id: string;
  name: string;
  vibeTag: string;
  description: string;
  capabilities: string[];
  createTo: string;
  exploreTo: string;
  accentFrom: string;
  accentTo: string;
}

export interface ShowcaseFeature {
  title: string;
  description: string;
  tag: string;
}

export const ROOM_TEMPLATE_PREVIEWS: RoomTemplatePreview[] = [
  {
    id: 'tamil-lounge',
    name: 'Tamil Hits & Melody Room',
    vibeTag: 'Tamil Discovery',
    description:
      'Start a Tamil listening session and queue real Tamil songs directly from YouTube Data API v3.',
    capabilities: ['YouTube Tamil Search', 'Shared Queue', 'Added-By Labels'],
    createTo: '/rooms/create?vibe=tamil&name=Tamil%20Hits%20%26%20Melody%20Room',
    exploreTo: '/discover?lang=ta',
    accentFrom: '#ec4899',
    accentTo: '#a855f7',
  },
  {
    id: 'friends-sync',
    name: 'Private Friends Sync Room',
    vibeTag: 'Invite Code Access',
    description:
      'Generate a private invite code, see live room presence, chat in real time, and dedicate tracks.',
    capabilities: ['Server Timestamp Sync', 'Realtime Presence', 'Live Chat & Reactions'],
    createTo: '/rooms/create',
    exploreTo: '/rooms',
    accentFrom: '#f43f8e',
    accentTo: '#6366f1',
  },
  {
    id: 'watch-together',
    name: 'YouTube Watch Together',
    vibeTag: 'Video Sync Mode',
    description:
      'Load supported YouTube music videos and watch in sync with host controls and participant chat.',
    capabilities: ['Official IFrame API', 'Play / Pause / Seek Sync', 'Instant Resync'],
    createTo: '/watch',
    exploreTo: '/watch',
    accentFrom: '#8b5cf6',
    accentTo: '#0ea5e9',
  },
];

export const PLATFORM_PILLARS: ShowcaseFeature[] = [
  {
    title: 'Drift-Corrected Audio Sync',
    description:
      'Host playback broadcasts versioned state with server timestamps so late arrivals and reconnects snap right back into the beat.',
    tag: 'HTML5 Audio + YouTube Sync',
  },
  {
    title: 'Invite-Only & Public Rooms',
    description:
      'Spin up a room in seconds, share a clean invite code, manage the shared queue, and protect private rooms with RLS.',
    tag: 'Row-Level Security',
  },
  {
    title: 'Instant Chat & Dedications',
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
