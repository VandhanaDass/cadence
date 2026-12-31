import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { ThemeProvider } from '@/context/ThemeContext';
import { ListeningRoomPage } from '@/pages/social/ListeningRoomPage';
import { closeRoom, fetchRoomDetail } from '@/services/roomsService';
import type { PlayerTrack, RoomDetailData } from '@/types';

const socketState = vi.hoisted(() => ({
  handlers: new Map<string, Set<(payload: unknown) => void>>(),
  emitted: [] as Array<{ event: string; payload: unknown }>,
  syncApplyCalls: [] as Array<{ trackId: string | null; pos: number; play: boolean }>,
  detailRole: 'host' as 'host' | 'listener',
  detailUserId: 'host-1',
  roomActive: true,
}));

vi.mock('@/lib/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/env')>();
  return { ...actual, isBackendConfigured: true };
});

vi.mock('@/lib/socketClient', () => ({
  getSocketClient: () => ({
    connected: true,
    on: (event: string, cb: (payload: unknown) => void) => {
      if (!socketState.handlers.has(event)) socketState.handlers.set(event, new Set());
      socketState.handlers.get(event)!.add(cb);
    },
    off: (event: string, cb: (payload: unknown) => void) => {
      socketState.handlers.get(event)?.delete(cb);
    },
    emit: (event: string, payload: unknown, ack?: (res: unknown) => void) => {
      socketState.emitted.push({ event, payload });
      if (event === 'room:join') ack?.({ ok: true });
    },
  }),
  disconnectSocketClient: vi.fn(),
}));

vi.mock('@/context/PlayerContext', () => ({
  useOptionalPlayer: () => null,
  usePlayer: () => ({
    catalog: [],
    isLoading: false,
    error: null,
    isPlaying: false,
    currentTime: 0,
    duration: 200,
    syncApplyState: vi.fn(async (track: PlayerTrack | null, pos: number, play: boolean) => {
      socketState.syncApplyCalls.push({ trackId: track?.id ?? null, pos, play });
    }),
    syncSeekOnly: vi.fn(),
    getAudioPosition: () => 0,
    setRoomEndedHandler: vi.fn(),
  }),
}));

vi.mock('@/services/roomSyncService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/roomSyncService')>();
  return {
    ...actual,
    fetchServerClockOffsetMs: vi.fn(async () => 0),
    fetchLatestRoomSyncSnapshot: vi.fn(async () => ({
      state: {
        roomId: 'room-sync-1',
        currentTrackId: null,
        status: 'paused',
        positionSeconds: 0,
        serverTimestamp: '2026-01-01T00:00:00.000Z',
        hostId: 'host-1',
        updatedBy: 'host-1',
        version: 1,
      },
      queue: [],
      currentTrack: null,
    })),
  };
});

vi.mock('@/services/roomsService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/roomsService')>();
  return {
    ...actual,
    fetchRoomDetail: vi.fn(async (): Promise<RoomDetailData> => ({
      room: {
        id: 'room-sync-1',
        name: 'Sync Test Room',
        description: 'Testing Socket.IO sync and deletion',
        artworkUrl: null,
        hostId: 'host-1',
        hostName: 'Room Owner',
        hostUsername: 'owner',
        hostAvatarUrl: null,
        isPublic: true,
        isActive: socketState.roomActive,
        inviteCode: 'CAD-SYNC01',
        maxMembers: 50,
        participantCount: 2,
        currentTrackTitle: 'Waiting',
        currentTrackArtist: 'Queue',
        playbackStatus: 'paused',
        gradientFrom: '#1E1B4B',
        gradientTo: '#F59E0B',
        themeId: 'late-night',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      state: {
        roomId: 'room-sync-1',
        currentTrackId: null,
        status: 'paused',
        positionSeconds: 0,
        serverTimestamp: '2026-01-01T00:00:00.000Z',
        hostId: 'host-1',
        updatedBy: 'host-1',
        version: 1,
      },
      members: [
        {
          id: 'room-sync-1:host-1',
          roomId: 'room-sync-1',
          userId: 'host-1',
          displayName: 'Room Owner',
          username: 'owner',
          avatarUrl: null,
          role: 'host',
          joinedAt: '2026-01-01T00:00:00.000Z',
          isOnline: true,
        },
        {
          id: 'room-sync-1:member-2',
          roomId: 'room-sync-1',
          userId: 'member-2',
          displayName: 'Participant Two',
          username: 'member2',
          avatarUrl: null,
          role: 'listener',
          joinedAt: '2026-01-01T00:00:02.000Z',
          isOnline: true,
        },
      ],
      queue: [],
      currentUserId: socketState.detailUserId,
      currentUserRole: socketState.detailRole,
      isMember: true,
      source: 'supabase',
    })),
    closeRoom: vi.fn(async () => {}),
  };
});

vi.mock('@/hooks/useRoomPresence', () => ({
  useRoomPresence: () => ({
    onlineUserIds: new Set(['host-1', 'member-2']),
    listeningUserIds: new Set<string>(),
    presenceConnected: true,
  }),
}));

vi.mock('@/hooks/useRoomSocial', () => ({
  useRoomSocial: () => ({
    messages: [],
    reactions: [],
    dedications: [],
    loadingMessages: false,
    socialError: null,
    sendMessage: vi.fn(async () => {}),
    sendReaction: vi.fn(async () => {}),
    sendDedication: vi.fn(async () => {}),
    clearSocialError: vi.fn(),
  }),
}));

function emitSocket(event: string, payload: unknown) {
  for (const cb of socketState.handlers.get(event) ?? []) {
    cb(payload);
  }
}

function renderRoomPage() {
  return render(
    <ThemeProvider>
      <MotionRoot>
        <ToastProvider>
          <MemoryRouter initialEntries={['/rooms/room-sync-1']}>
            <Routes>
              <Route path="/rooms/:roomId" element={<ListeningRoomPage />} />
              <Route path="/rooms" element={<h1>Rooms Directory</h1>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </MotionRoot>
    </ThemeProvider>
  );
}

describe('ListeningRoom Socket.IO sync and owner room deletion', () => {
  beforeEach(() => {
    socketState.handlers.clear();
    socketState.emitted = [];
    socketState.syncApplyCalls = [];
    socketState.detailRole = 'host';
    socketState.detailUserId = 'host-1';
    socketState.roomActive = true;
    vi.clearAllMocks();
  });

  it('synchronises Socket.IO track & playback updates for participant, handles room:closed, and emits room:leave on unmount', async () => {
    socketState.detailRole = 'listener';
    socketState.detailUserId = 'member-2';

    const view = renderRoomPage();

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sync Test Room')
    );
    expect(screen.queryByRole('button', { name: /End Room/i })).not.toBeInTheDocument();
    expect(
      socketState.emitted.some(
        (e) => e.event === 'room:join' && (e.payload as { roomId: string }).roomId === 'room-sync-1'
      )
    ).toBe(true);

    const ytTrack: PlayerTrack = {
      id: 'track-yt-99',
      title: 'Synced YouTube Track',
      artist: 'Anirudh',
      album: 'YouTube Music',
      genre: 'Tamil Hits',
      duration: '3:30',
      durationSeconds: 210,
      bpm: 120,
      artworkUrl: null,
      audioUrl: '',
      gradientFrom: '#1E1B4B',
      gradientTo: '#F59E0B',
      sourceNote: 'YouTube',
      provider: 'youtube',
      youtubeVideoId: 'dQw4w9WgXcQ',
      embeddable: true,
    };

    await act(async () => {
      emitSocket('room:state_updated', {
        roomId: 'room-sync-1',
        currentTrackId: ytTrack.id,
        playbackStatus: 'playing',
        playbackPosition: 25,
        serverTimestamp: new Date().toISOString(),
        updatedBy: 'host-1',
        version: 2,
        track: ytTrack,
      });
    });

    await waitFor(() =>
      expect(socketState.syncApplyCalls.some((c) => c.trackId === 'track-yt-99' && c.play)).toBe(
        true
      )
    );
    expect(await screen.findByText('Synced YouTube Track')).toBeInTheDocument();

    // Host deletes/closes the room -> participant receives room:closed banner
    socketState.roomActive = false;
    await act(async () => {
      emitSocket('room:closed', { roomId: 'room-sync-1' });
    });

    expect(
      await screen.findByText('This listening room has been closed by the host.')
    ).toBeInTheDocument();

    view.unmount();
    expect(
      socketState.emitted.some(
        (e) =>
          e.event === 'room:leave' && (e.payload as { roomId: string }).roomId === 'room-sync-1'
      )
    ).toBe(true);
  });

  it('allows only the room owner to end/delete the room after confirmation', async () => {
    renderRoomPage();

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sync Test Room')
    );

    fireEvent.click(screen.getByRole('button', { name: /End Room/i }));
    expect(await screen.findByText(/End "Sync Test Room"\?/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm End Room/i }));
    await waitFor(() => expect(closeRoom).toHaveBeenCalledWith('room-sync-1'));
    expect(await screen.findByRole('heading', { name: 'Rooms Directory' })).toBeInTheDocument();
    expect(fetchRoomDetail).toHaveBeenCalled();
  });
});
