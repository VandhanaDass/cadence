export interface SampleTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  duration: string;
  durationSeconds: number;
  bpm: number;
  artworkUrl?: string | null;
  audioUrl: string;
  gradientFrom: string;
  gradientTo: string;
  isFavorite?: boolean;
  sourceNote: string;
}

export interface SamplePlaylist {
  id: string;
  name: string;
  description: string;
  trackCount: number;
  totalDuration: string;
  isPublic: boolean;
  gradientFrom: string;
  gradientTo: string;
  updatedAt: string;
}

export interface SampleRoom {
  id: string;
  name: string;
  description: string;
  hostName: string;
  hostInitials: string;
  currentTrack: string;
  currentArtist: string;
  genre: string;
  participantCount: number;
  capacity: number;
  status: 'live' | 'paused';
  isPublic: boolean;
  inviteCode: string;
  gradientFrom: string;
  gradientTo: string;
}

export interface SampleParticipant {
  id: string;
  name: string;
  username: string;
  role: 'host' | 'listener';
  status: 'synced' | 'buffering';
  accent: string;
}

export interface SampleChatEntry {
  id: string;
  sender: string;
  initials: string;
  avatarAccent: string;
  message: string;
  timestamp: string;
  type: 'chat' | 'system' | 'reaction';
}

export interface SampleWatchParty {
  id: string;
  title: string;
  hostName: string;
  videoTitle: string;
  channelName: string;
  inviteCode: string;
  participantCount: number;
  syncStatus: 'Synced' | 'Paused';
  positionLabel: string;
  durationLabel: string;
}

export interface FriendActivityItem {
  id: string;
  friendName: string;
  username: string;
  initials: string;
  avatarAccent: string;
  trackTitle: string;
  artistName: string;
  roomName: string | null;
  timeAgo: string;
  isLive: boolean;
}

export const MUSIC_CATEGORIES = [
  'All',
  'Lo-Fi Beats',
  'Synthwave',
  'Ambient',
  'Indie Electronic',
  'Deep Focus',
  'Chillhop',
] as const;

export const SAMPLE_TRACKS: SampleTrack[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    title: 'Moonlit Cassette',
    artist: 'Kaito & Solis',
    album: 'Analog Hours',
    genre: 'Lo-Fi Beats',
    duration: '00:16',
    durationSeconds: 16,
    bpm: 84,
    audioUrl: '/audio/moonlit-cassette.wav',
    gradientFrom: '#7c3aed',
    gradientTo: '#38bdf8',
    isFavorite: true,
    sourceNote: 'Self-Created Original Synth WAV',
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    title: 'Orbital Drift',
    artist: 'Vesper Wave',
    album: 'Midnight Telemetry',
    genre: 'Synthwave',
    duration: '00:16',
    durationSeconds: 16,
    bpm: 108,
    audioUrl: '/audio/orbital-drift.wav',
    gradientFrom: '#4f46e5',
    gradientTo: '#c084fc',
    isFavorite: true,
    sourceNote: 'Self-Created Original Synth WAV',
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    title: 'Glass Horizon',
    artist: 'Nora Halcyon',
    album: 'Stillwater Sketches',
    genre: 'Ambient',
    duration: '00:18',
    durationSeconds: 18,
    bpm: 72,
    audioUrl: '/audio/glass-horizon.wav',
    gradientFrom: '#0284c7',
    gradientTo: '#6366f1',
    isFavorite: false,
    sourceNote: 'Self-Created Original Synth WAV',
  },
  {
    id: '00000000-0000-4000-8000-000000000004',
    title: 'Velvet Rain',
    artist: 'Milo Park',
    album: 'Late Train Home',
    genre: 'Chillhop',
    duration: '00:15',
    durationSeconds: 15,
    bpm: 90,
    audioUrl: '/audio/velvet-rain.wav',
    gradientFrom: '#9333ea',
    gradientTo: '#2563eb',
    isFavorite: true,
    sourceNote: 'Self-Created Original Synth WAV',
  },
  {
    id: '00000000-0000-4000-8000-000000000005',
    title: 'Subtle Parallax',
    artist: 'Aether Unit',
    album: 'Signal & Form',
    genre: 'Indie Electronic',
    duration: '00:16',
    durationSeconds: 16,
    bpm: 118,
    audioUrl: '/audio/subtle-parallax.wav',
    gradientFrom: '#0ea5e9',
    gradientTo: '#8b5cf6',
    isFavorite: false,
    sourceNote: 'Self-Created Original Synth WAV',
  },
  {
    id: '00000000-0000-4000-8000-000000000006',
    title: 'Quiet Architecture',
    artist: 'Sora Lind',
    album: 'Monolith Study',
    genre: 'Deep Focus',
    duration: '00:18',
    durationSeconds: 18,
    bpm: 68,
    audioUrl: '/audio/quiet-architecture.wav',
    gradientFrom: '#312e81',
    gradientTo: '#06b6d4',
    isFavorite: false,
    sourceNote: 'Self-Created Original Synth WAV',
  },
];

export const SAMPLE_PLAYLISTS: SamplePlaylist[] = [
  {
    id: 'pl-01',
    name: 'Late Night Coding Flow',
    description: 'Warm analog synth textures and steady downtempo grooves for deep work.',
    trackCount: 14,
    totalDuration: '52 min',
    isPublic: true,
    gradientFrom: '#6d28d9',
    gradientTo: '#0284c7',
    updatedAt: 'Updated 2h ago',
  },
  {
    id: 'pl-02',
    name: 'Weekend Watch & Chill',
    description: 'Pre-show ambient warmups before switching to watch-together mode.',
    trackCount: 9,
    totalDuration: '34 min',
    isPublic: false,
    gradientFrom: '#4338ca',
    gradientTo: '#a855f7',
    updatedAt: 'Updated yesterday',
  },
  {
    id: 'pl-03',
    name: 'Neon Drive Session',
    description: 'High-contrast synthwave and indie electronic picks for group rooms.',
    trackCount: 18,
    totalDuration: '1 hr 11 min',
    isPublic: true,
    gradientFrom: '#0369a1',
    gradientTo: '#7c3aed',
    updatedAt: 'Updated 3d ago',
  },
];

export const SAMPLE_ROOMS: SampleRoom[] = [
  {
    id: 'demo-midnight-lofi',
    name: 'Midnight Analog Study',
    description: 'Steady lo-fi instrumentals & quiet co-working chat.',
    hostName: 'Aarav',
    hostInitials: 'AA',
    currentTrack: 'Moonlit Cassette',
    currentArtist: 'Kaito & Solis',
    genre: 'Lo-Fi Beats',
    participantCount: 18,
    capacity: 50,
    status: 'live',
    isPublic: true,
    inviteCode: 'SYN-4821',
    gradientFrom: '#7c3aed',
    gradientTo: '#38bdf8',
  },
  {
    id: 'demo-synth-drive',
    name: 'Neon Highway FM',
    description: 'Night-drive synthwave with synchronized track drops.',
    hostName: 'Maya',
    hostInitials: 'MY',
    currentTrack: 'Orbital Drift',
    currentArtist: 'Vesper Wave',
    genre: 'Synthwave',
    participantCount: 34,
    capacity: 60,
    status: 'live',
    isPublic: true,
    inviteCode: 'SYN-9043',
    gradientFrom: '#4f46e5',
    gradientTo: '#c084fc',
  },
  {
    id: 'demo-deep-focus',
    name: 'Deep Focus Architecture',
    description: 'Invite-only ambient soundscapes for design sprints.',
    hostName: 'Liam',
    hostInitials: 'LM',
    currentTrack: 'Glass Horizon',
    currentArtist: 'Nora Halcyon',
    genre: 'Ambient',
    participantCount: 12,
    capacity: 25,
    status: 'paused',
    isPublic: false,
    inviteCode: 'SYN-2176',
    gradientFrom: '#0284c7',
    gradientTo: '#6366f1',
  },
];

export const SAMPLE_PARTICIPANTS: SampleParticipant[] = [
  { id: 'u1', name: 'Aarav Mehta', username: '@aarav', role: 'host', status: 'synced', accent: 'from-violet-500 to-sky-400' },
  { id: 'u2', name: 'Maya Chen', username: '@mayachen', role: 'listener', status: 'synced', accent: 'from-indigo-500 to-fuchsia-400' },
  { id: 'u3', name: 'Liam Brooks', username: '@liamb', role: 'listener', status: 'synced', accent: 'from-sky-500 to-cyan-400' },
  { id: 'u4', name: 'Rhea Kapoor', username: '@rheak', role: 'listener', status: 'buffering', accent: 'from-purple-500 to-pink-400' },
  { id: 'u5', name: 'Dev Patel', username: '@devp', role: 'listener', status: 'synced', accent: 'from-blue-500 to-violet-400' },
];

export const SAMPLE_CHAT_MESSAGES: SampleChatEntry[] = [
  {
    id: 'm1',
    sender: 'System',
    initials: 'SY',
    avatarAccent: 'from-slate-600 to-slate-500',
    message: 'Rhea Kapoor joined the listening room.',
    timestamp: '21:12',
    type: 'system',
  },
  {
    id: 'm2',
    sender: 'Maya Chen',
    initials: 'MC',
    avatarAccent: 'from-indigo-500 to-fuchsia-400',
    message: 'That warm Rhodes intro on Moonlit Cassette sounds super clean.',
    timestamp: '21:13',
    type: 'chat',
  },
  {
    id: 'm3',
    sender: 'Aarav Mehta',
    initials: 'AM',
    avatarAccent: 'from-violet-500 to-sky-400',
    message: 'Queued Orbital Drift right after this one!',
    timestamp: '21:14',
    type: 'chat',
  },
  {
    id: 'm4',
    sender: 'Dev Patel',
    initials: 'DP',
    avatarAccent: 'from-blue-500 to-violet-400',
    message: 'Reacted with 🔥 to Moonlit Cassette',
    timestamp: '21:15',
    type: 'reaction',
  },
];

export const SAMPLE_WATCH_PARTIES: SampleWatchParty[] = [
  {
    id: 'demo-party',
    title: 'Indie Synth Live Session & Visuals',
    hostName: 'Aarav Mehta',
    videoTitle: 'Modular Synth Jam — Live Studio Set (4K)',
    channelName: 'Cadence Featured Creators',
    inviteCode: 'WCH-7730',
    participantCount: 14,
    syncStatus: 'Synced',
    positionLabel: '12:48',
    durationLabel: '28:15',
  },
];

export const SAMPLE_PROFILE = {
  displayName: 'Aarav Mehta',
  username: 'aarav.wav',
  bio: 'Building late-night playlists, ambient loops, and weekend watch parties.',
  memberSince: 'Preview Profile',
  stats: {
    playlists: 3,
    favorites: 24,
    roomsHosted: 9,
  },
};

export const SAMPLE_FRIEND_ACTIVITY: FriendActivityItem[] = [
  {
    id: 'fa-1',
    friendName: 'Maya Chen',
    username: '@mayachen',
    initials: 'MC',
    avatarAccent: 'from-indigo-500 to-fuchsia-400',
    trackTitle: 'Orbital Drift',
    artistName: 'Vesper Wave',
    roomName: 'Neon Highway FM',
    timeAgo: 'Listening now',
    isLive: true,
  },
  {
    id: 'fa-2',
    friendName: 'Liam Brooks',
    username: '@liamb',
    initials: 'LB',
    avatarAccent: 'from-sky-500 to-cyan-400',
    trackTitle: 'Moonlit Cassette',
    artistName: 'Kaito & Solis',
    roomName: 'Midnight Analog Study',
    timeAgo: 'Listening now',
    isLive: true,
  },
  {
    id: 'fa-3',
    friendName: 'Rhea Kapoor',
    username: '@rheak',
    initials: 'RK',
    avatarAccent: 'from-purple-500 to-pink-400',
    trackTitle: 'Velvet Rain',
    artistName: 'Milo Park',
    roomName: null,
    timeAgo: '14m ago',
    isLive: false,
  },
  {
    id: 'fa-4',
    friendName: 'Dev Patel',
    username: '@devp',
    initials: 'DP',
    avatarAccent: 'from-blue-500 to-violet-400',
    trackTitle: 'Glass Horizon',
    artistName: 'Nora Halcyon',
    roomName: null,
    timeAgo: '38m ago',
    isLive: false,
  },
];
