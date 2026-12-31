import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/feedback/ToastProvider';
import { MotionRoot } from '@/components/motion/MotionPrimitives';
import { ThemeProvider } from '@/context/ThemeContext';
import { ListeningRoomPage } from '@/pages/social/ListeningRoomPage';

vi.mock('@/context/PlayerContext', () => ({
  useOptionalPlayer: () => null,
  usePlayer: () => ({
    catalog: [],
    isLoading: false,
    error: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    syncApplyState: vi.fn(async () => {}),
    syncSeekOnly: vi.fn(),
    getAudioPosition: () => 0,
    setRoomEndedHandler: vi.fn(),
  }),
}));

vi.mock('@/services/roomsService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/roomsService')>();
  return {
    ...actual,
    fetchRoomDetail: vi.fn(async () => ({
      room: {
        id: 'room-empty-1',
        name: 'Empty Invited Room',
        description: 'Fresh room with no queued tracks yet',
        artworkUrl: null,
        hostId: 'host-1',
        hostName: 'Host User',
        hostUsername: 'hostuser',
        hostAvatarUrl: null,
        isPublic: true,
        isActive: true,
        inviteCode: 'CAD-EMPTY1',
        maxMembers: 50,
        participantCount: 2,
        currentTrackTitle: 'Waiting for track',
        currentTrackArtist: 'Host queue',
        playbackStatus: 'paused',
        gradientFrom: '#1E1B4B',
        gradientTo: '#F59E0B',
        themeId: 'late-night',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      state: {
        roomId: 'room-empty-1',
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
          id: 'room-empty-1:host-1',
          roomId: 'room-empty-1',
          userId: 'host-1',
          displayName: 'Host User',
          username: 'hostuser',
          avatarUrl: null,
          role: 'host',
          joinedAt: '2026-01-01T00:00:00.000Z',
          isOnline: true,
        },
        {
          id: 'room-empty-1:guest-2',
          roomId: 'room-empty-1',
          userId: 'guest-2',
          displayName: 'Invited Guest',
          username: 'guest2',
          avatarUrl: null,
          role: 'listener',
          joinedAt: '2026-01-01T00:00:05.000Z',
          isOnline: true,
        },
      ],
      queue: [],
      currentUserId: 'guest-2',
      currentUserRole: 'listener',
      isMember: true,
      source: 'supabase',
    })),
  };
});

vi.mock('@/hooks/useRoomPresence', () => ({
  useRoomPresence: () => ({
    onlineUserIds: new Set(['host-1', 'guest-2']),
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

describe('Shared room invitation link with empty queue and empty catalog', () => {
  it('renders ListeningRoomPage safely without crashing on undefined stageTrack.gradientFrom', async () => {
    render(
      <ThemeProvider>
        <MotionRoot>
          <ToastProvider>
            <MemoryRouter initialEntries={['/rooms/room-empty-1']}>
              <Routes>
                <Route path="/rooms/:roomId" element={<ListeningRoomPage />} />
              </Routes>
            </MemoryRouter>
          </ToastProvider>
        </MotionRoot>
      </ThemeProvider>
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Empty Invited Room')
    );
    expect(screen.getByText('No track queued yet')).toBeInTheDocument();
  });
});
