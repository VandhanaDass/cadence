import { beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_TRACKS } from '@/data/mockUiData';
import {
  addTrackToPlaylistRecord,
  appendDemoListeningHistory,
  createPlaylistRecord,
  deletePlaylistRecord,
  isValidOptionalCoverUrl,
  loadLibrarySnapshot,
  MAX_PLAYLIST_DESC_LENGTH,
  MAX_PLAYLIST_NAME_LENGTH,
  readDemoListeningHistory,
  removeTrackFromPlaylistRecord,
  reorderPlaylistTracksRecord,
  saveFavoriteToggle,
  saveSavedTrackToggle,
  updatePlaylistRecord,
  validatePlaylistInput,
} from '@/services/libraryService';

describe('libraryService validation & Demo Mode persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('validates playlist names, descriptions, and optional cover URLs', () => {
    expect(
      validatePlaylistInput({ name: '   ', description: '', isPublic: true })
    ).toBe('Playlist name is required.');

    expect(
      validatePlaylistInput({
        name: 'A'.repeat(MAX_PLAYLIST_NAME_LENGTH + 1),
        description: '',
        isPublic: true,
      })
    ).toContain(`${MAX_PLAYLIST_NAME_LENGTH}`);

    expect(
      validatePlaylistInput({
        name: 'Valid Name',
        description: 'D'.repeat(MAX_PLAYLIST_DESC_LENGTH + 1),
        isPublic: true,
      })
    ).toContain(`${MAX_PLAYLIST_DESC_LENGTH}`);

    expect(
      validatePlaylistInput({
        name: 'Valid Name',
        description: 'Good',
        coverUrl: 'javascript:alert(1)',
        isPublic: false,
      })
    ).toContain('https://');

    expect(
      validatePlaylistInput({
        name: 'Late Night Vibes',
        description: 'Chill ambient rotation',
        coverUrl: 'https://example.com/cover.jpg',
        isPublic: true,
      })
    ).toBeNull();

    expect(isValidOptionalCoverUrl(null)).toBe(true);
    expect(isValidOptionalCoverUrl('/audio/sample.jpg')).toBe(true);
    expect(isValidOptionalCoverUrl('data:image/png;base64,abc')).toBe(true);
    expect(isValidOptionalCoverUrl('ftp://invalid.test/x.png')).toBe(false);
  });

  it('persists favourites without duplicates and toggles cleanly in Demo Mode', async () => {
    const tFav = SAMPLE_TRACKS[0].id;
    const tUnliked = SAMPLE_TRACKS[2].id;
    const initial = await loadLibrarySnapshot();
    expect(initial.storageMode).toBe('local');
    expect(initial.favoriteIds).toContain(tFav);

    // Adding an already-liked track remains idempotent without duplicates
    await saveFavoriteToggle(tUnliked, false, 'local', null);
    await saveFavoriteToggle(tUnliked, false, 'local', null);
    const afterAdd = await loadLibrarySnapshot();
    expect(afterAdd.favoriteIds).toContain(tUnliked);
    expect(afterAdd.favoriteIds.filter((id) => id === tUnliked)).toHaveLength(1);

    // Removing a favourite persists across snapshot reloads
    await saveFavoriteToggle(tUnliked, true, 'local', null);
    const afterRemove = await loadLibrarySnapshot();
    expect(afterRemove.favoriteIds).not.toContain(tUnliked);
  });

  it('persists saved tracks and listening history in Demo Mode', async () => {
    const tOther = SAMPLE_TRACKS[4].id;
    const t1 = SAMPLE_TRACKS[0].id;
    const t2 = SAMPLE_TRACKS[1].id;
    await saveSavedTrackToggle(tOther, false, 'local', null);
    let snap = await loadLibrarySnapshot();
    expect(snap.savedTrackIds).toContain(tOther);

    await saveSavedTrackToggle(tOther, true, 'local', null);
    snap = await loadLibrarySnapshot();
    expect(snap.savedTrackIds).not.toContain(tOther);

    expect(readDemoListeningHistory()).toEqual([]);
    appendDemoListeningHistory(t2);
    appendDemoListeningHistory(t1);
    appendDemoListeningHistory(t2);
    expect(readDemoListeningHistory()).toEqual([t2, t1]);
  });

  it('supports playlist CRUD, duplicate prevention, and track reordering in Demo Mode', async () => {
    const t1 = SAMPLE_TRACKS[0].id;
    const t2 = SAMPLE_TRACKS[1].id;
    const created = await createPlaylistRecord(
      {
        name: 'Focus Synth',
        description: 'Coding beats',
        coverUrl: null,
        isPublic: false,
      },
      'local',
      null
    );
    expect(created.name).toBe('Focus Synth');
    expect(created.isPublic).toBe(false);
    expect(created.trackIds).toEqual([]);

    await updatePlaylistRecord(
      created.id,
      {
        name: 'Deep Focus Synth',
        description: 'Updated description',
        coverUrl: null,
        isPublic: true,
      },
      'local',
      null
    );
    const afterUpdate = await loadLibrarySnapshot();
    const updatedPl = afterUpdate.playlists.find((p) => p.id === created.id);
    expect(updatedPl?.name).toBe('Deep Focus Synth');
    expect(updatedPl?.isPublic).toBe(true);

    const added1 = await addTrackToPlaylistRecord(created.id, t1, [], 'local');
    expect(added1).toEqual([t1]);

    // Duplicate track addition is prevented
    const addedDup = await addTrackToPlaylistRecord(created.id, t1, added1, 'local');
    expect(addedDup).toEqual([t1]);

    const added2 = await addTrackToPlaylistRecord(created.id, t2, addedDup, 'local');
    expect(added2).toEqual([t1, t2]);

    await reorderPlaylistTracksRecord(created.id, [t2, t1], 'local');
    const afterReorder = await loadLibrarySnapshot();
    expect(afterReorder.playlists.find((p) => p.id === created.id)?.trackIds).toEqual([t2, t1]);

    const afterRemove = await removeTrackFromPlaylistRecord(created.id, t2, [t2, t1], 'local');
    expect(afterRemove).toEqual([t1]);

    await deletePlaylistRecord(created.id, 'local', null);
    const snapAfterDelete = await loadLibrarySnapshot();
    expect(snapAfterDelete.playlists.some((p) => p.id === created.id)).toBe(false);
  });

  it('prevents non-owners from adding, removing, or reordering tracks on shared playlists', async () => {
    window.localStorage.setItem(
      'cadence_demo_playlists_v1',
      JSON.stringify([
        {
          id: 'foreign-demo-pl',
          ownerId: 'other-user',
          creatorName: 'Other User',
          isOwner: false,
          name: 'Shared Mix',
          description: 'Read only',
          coverUrl: null,
          isPublic: true,
          trackIds: [SAMPLE_TRACKS[0].id],
          gradientFrom: '#ec4899',
          gradientTo: '#a855f7',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ])
    );

    await expect(
      addTrackToPlaylistRecord('foreign-demo-pl', SAMPLE_TRACKS[1].id, [SAMPLE_TRACKS[0].id], 'local')
    ).rejects.toThrow(/playlist owner/i);
    await expect(
      removeTrackFromPlaylistRecord('foreign-demo-pl', SAMPLE_TRACKS[0].id, [SAMPLE_TRACKS[0].id], 'local')
    ).rejects.toThrow(/playlist owner/i);
    await expect(
      reorderPlaylistTracksRecord('foreign-demo-pl', [SAMPLE_TRACKS[0].id], 'local')
    ).rejects.toThrow(/playlist owner/i);
  });
});
