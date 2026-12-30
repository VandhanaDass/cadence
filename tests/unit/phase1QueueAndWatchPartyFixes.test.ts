import { describe, expect, it } from 'vitest';
import { sanitizeRoomQueue } from '@/hooks/useRoomSync';
import {
  mergeWatchPartyPlaybackUpdate,
  resolveWatchPartyControlPermissions,
  type WatchPartyPlaybackUpdate,
} from '@/services/watchPartyService';
import type {
  PlayerTrack,
  RoomMemberDetail,
  RoomQueueItem,
  WatchParty,
  WatchPartyDetailData,
} from '@/types';

const VALID_TRACK: PlayerTrack = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Valid Track',
  artist: 'Valid Artist',
  album: 'Room Queue',
  genre: 'Lo-Fi Beats',
  durationSeconds: 180,
  duration: '3:00',
  bpm: 100,
  artworkUrl: null,
  audioUrl: '/audio/valid.wav',
  gradientFrom: '#ec4899',
  gradientTo: '#8b5cf6',
  sourceNote: 'Test',
};

const VALID_QUEUE_ITEM: RoomQueueItem = {
  id: 'queue-item-1',
  roomId: '22222222-2222-4222-8222-222222222222',
  trackId: VALID_TRACK.id,
  track: VALID_TRACK,
  position: 0,
  status: 'queued',
  addedByName: 'Host',
};

describe('Phase 1 listening room queue safeguards', () => {
  it('filters malformed queue payloads without throwing and keeps hydrated items', () => {
    const malformedPayload = [
      null,
      undefined,
      'not-an-item',
      {},
      { id: 'missing-track', trackId: 'track-1' },
      { id: 'null-track', trackId: 'track-2', track: null },
      { id: 'raw-db-doc', _id: 'raw-1', trackId: 'track-3', position: 0, status: 'queued' },
      { id: 'partial-track', trackId: 'track-4', track: { id: 'track-4', title: 'No audio' } },
      VALID_QUEUE_ITEM,
    ];

    expect(() => sanitizeRoomQueue(malformedPayload)).not.toThrow();
    expect(sanitizeRoomQueue(malformedPayload)).toEqual([VALID_QUEUE_ITEM]);
    expect(sanitizeRoomQueue(null)).toEqual([]);
    expect(sanitizeRoomQueue(undefined)).toEqual([]);
    expect(sanitizeRoomQueue({ queue: [VALID_QUEUE_ITEM] })).toEqual([]);
  });
});

describe('Phase 1 watch party playback metadata preservation', () => {
  it('merges playback update fields into the existing full party object', () => {
    const current: WatchParty = {
      id: 'party-1',
      roomId: 'room-1',
      title: 'Live Concert Night',
      hostId: 'host-1',
      hostName: 'Rhea Kapoor',
      hostAvatarUrl: 'https://example.com/rhea.png',
      inviteCode: 'CAD-ABC123',
      youtubeVideoId: 'oldVideo123',
      isPublic: false,
      isActive: true,
      playbackStatus: 'paused',
      playbackPosition: 12,
      serverTimestamp: '2026-01-01T00:00:00.000Z',
      updatedBy: 'host-1',
      version: 4,
      viewerCount: 7,
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const update: WatchPartyPlaybackUpdate = {
      partyId: 'party-1',
      roomId: 'room-1',
      youtubeVideoId: 'newVideo456',
      playbackStatus: 'playing',
      playbackPosition: 5,
      serverTimestamp: '2026-01-01T00:05:00.000Z',
      updatedBy: 'mod-2',
      version: 5,
    };

    const merged = mergeWatchPartyPlaybackUpdate(current, update, 'viewer-3');

    expect(merged).toMatchObject({
      id: 'party-1',
      roomId: 'room-1',
      title: 'Live Concert Night',
      hostId: 'host-1',
      hostName: 'Rhea Kapoor',
      hostAvatarUrl: 'https://example.com/rhea.png',
      inviteCode: 'CAD-ABC123',
      isPublic: false,
      isActive: true,
      viewerCount: 7,
      createdAt: '2026-01-01T00:00:00.000Z',
      youtubeVideoId: 'newVideo456',
      playbackStatus: 'playing',
      playbackPosition: 5,
      serverTimestamp: '2026-01-01T00:05:00.000Z',
      updatedBy: 'mod-2',
      version: 5,
    });

    const fallbackUpdatedBy = mergeWatchPartyPlaybackUpdate(
      current,
      { ...update, updatedBy: null },
      'viewer-3'
    );
    expect(fallbackUpdatedBy.updatedBy).toBe('viewer-3');
    expect(fallbackUpdatedBy.title).toBe('Live Concert Night');
  });
});

function makeWatchPartyDetail(
  overrides: Partial<WatchPartyDetailData> = {}
): WatchPartyDetailData {
  const party: WatchParty = {
    id: 'party-1',
    roomId: 'party-1',
    title: 'Phase 1 Party',
    hostId: 'host-1',
    hostName: 'Party Host',
    inviteCode: 'WP-TEST01',
    youtubeVideoId: 'jfKfPfyJRdk',
    isPublic: true,
    isActive: true,
    playbackStatus: 'paused',
    playbackPosition: 0,
    serverTimestamp: '2026-01-01T00:00:00.000Z',
    updatedBy: 'host-1',
    version: 3,
    viewerCount: 2,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  const members: RoomMemberDetail[] = [
    {
      id: 'party-1:host-1',
      roomId: 'party-1',
      userId: 'host-1',
      displayName: 'Party Host',
      username: 'host',
      avatarUrl: null,
      role: 'host',
      joinedAt: '2026-01-01T00:00:00.000Z',
      isOnline: true,
    },
    {
      id: 'party-1:member-1',
      roomId: 'party-1',
      userId: 'member-1',
      displayName: 'Member One',
      username: 'member',
      avatarUrl: null,
      role: 'listener',
      joinedAt: '2026-01-01T00:00:01.000Z',
      isOnline: true,
    },
  ];
  return {
    party,
    members,
    currentUserId: 'member-1',
    currentUserRole: 'listener',
    isMember: true,
    source: 'supabase',
    ...overrides,
  };
}

describe('Phase 1 watch party member playback permissions', () => {
  it('backend mode: any active member can control playback, but only the host can end the party', () => {
    const member = resolveWatchPartyControlPermissions(makeWatchPartyDetail(), 'backend');
    expect(member).toEqual({ canControlPlayback: true, canEndParty: false });

    const moderator = resolveWatchPartyControlPermissions(
      makeWatchPartyDetail({ currentUserId: 'member-1', currentUserRole: 'moderator' }),
      'backend'
    );
    expect(moderator).toEqual({ canControlPlayback: true, canEndParty: false });

    const host = resolveWatchPartyControlPermissions(
      makeWatchPartyDetail({ currentUserId: 'host-1', currentUserRole: 'host' }),
      'backend'
    );
    expect(host).toEqual({ canControlPlayback: true, canEndParty: true });

    // Host of a party whose members array does not include them (e.g. migrated data).
    const hostNotInMembers = resolveWatchPartyControlPermissions(
      makeWatchPartyDetail({
        currentUserId: 'host-1',
        currentUserRole: null,
        isMember: false,
        members: [],
      }),
      'backend'
    );
    expect(hostNotInMembers).toEqual({ canControlPlayback: true, canEndParty: true });
  });

  it('backend mode: non-member viewers are denied playback control and party admin', () => {
    const viewer = resolveWatchPartyControlPermissions(
      makeWatchPartyDetail({ currentUserId: 'outsider-1', currentUserRole: null, isMember: false }),
      'backend'
    );
    expect(viewer).toEqual({ canControlPlayback: false, canEndParty: false });
  });

  it('supabase mode: legacy host/moderator restriction is preserved for listeners', () => {
    const listener = resolveWatchPartyControlPermissions(makeWatchPartyDetail(), 'supabase');
    expect(listener).toEqual({ canControlPlayback: false, canEndParty: false });

    const moderator = resolveWatchPartyControlPermissions(
      makeWatchPartyDetail({ currentUserId: 'member-1', currentUserRole: 'moderator' }),
      'supabase'
    );
    expect(moderator).toEqual({ canControlPlayback: true, canEndParty: true });

    const host = resolveWatchPartyControlPermissions(
      makeWatchPartyDetail({ currentUserId: 'host-1', currentUserRole: 'host' }),
      'supabase'
    );
    expect(host).toEqual({ canControlPlayback: true, canEndParty: true });
  });

  it('sample (demo) mode: keeps existing viewer/host behaviour', () => {
    expect(
      resolveWatchPartyControlPermissions(makeWatchPartyDetail({ source: 'sample' }), 'sample')
    ).toEqual({ canControlPlayback: true, canEndParty: true });

    expect(
      resolveWatchPartyControlPermissions(
        makeWatchPartyDetail({ source: 'sample' }),
        'sample',
        true
      )
    ).toEqual({ canControlPlayback: false, canEndParty: false });
  });
});
