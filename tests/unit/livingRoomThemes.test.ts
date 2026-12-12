import { beforeEach, describe, expect, it } from 'vitest';
import {
  getLivingRoomTheme,
  isLivingRoomThemeId,
  LIVING_ROOM_THEME_LIST,
} from '@/lib/livingRoomThemes';
import {
  closeRoom,
  createListeningRoom,
  fetchActivePublicRooms,
  fetchRoomDetail,
  joinRoomByInviteCode,
  updateRoomThemeRpc,
} from '@/services/roomsService';

describe('Living Room themes & Demo Mode room flows', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('provides all 5 official Living Room themes and safe fallback handling', () => {
    expect(LIVING_ROOM_THEME_LIST.map((t) => t.name)).toEqual([
      'Late Night',
      'Road Trip',
      'Study',
      'Throwback',
      'Chill',
    ]);
    expect(isLivingRoomThemeId('road-trip')).toBe(true);
    expect(isLivingRoomThemeId('nonexistent')).toBe(false);
    expect(getLivingRoomTheme('chill').name).toBe('Chill');
    expect(getLivingRoomTheme(undefined).id).toBe('late-night');
  });

  it('creates public/private demo rooms, joins by invite code, updates theme, and closes room', async () => {
    const publicRoom = await createListeningRoom({
      name: 'Sunset Synth Lounge',
      description: 'Evening chill session',
      isPublic: true,
      maxMembers: 15,
      themeId: 'road-trip',
    });
    expect(publicRoom.id).toMatch(/^demo-room-/);
    expect(publicRoom.inviteCode).toMatch(/^DEMO-/);
    expect(publicRoom.themeId).toBe('road-trip');

    const privateRoom = await createListeningRoom({
      name: 'Private Study Vault',
      description: 'Invite only',
      isPublic: false,
      maxMembers: 8,
      themeId: 'study',
    });

    // Public list includes publicRoom but hides privateRoom
    const listed = await fetchActivePublicRooms();
    expect(listed.rooms.some((r) => r.id === publicRoom.id)).toBe(true);
    expect(listed.rooms.some((r) => r.id === privateRoom.id)).toBe(false);

    // Join private room by invite code
    const resolvedId = await joinRoomByInviteCode(privateRoom.inviteCode.toLowerCase());
    expect(resolvedId).toBe(privateRoom.id);

    // Join sample room by code
    const sampleResolved = await joinRoomByInviteCode('SYN-4821');
    expect(sampleResolved).toBe('demo-midnight-lofi');

    // Invalid code rejects
    await expect(joinRoomByInviteCode('INVALID-999')).rejects.toThrow(/Invalid or expired/i);

    // Update theme persists in Demo Mode
    await updateRoomThemeRpc(publicRoom.id, 'throwback');
    const detail = await fetchRoomDetail(publicRoom.id);
    expect(detail.room.themeId).toBe('throwback');

    // Closing room prevents re-entry
    await closeRoom(publicRoom.id);
    await expect(fetchRoomDetail(publicRoom.id)).rejects.toThrow(/closed/i);
  });
});
