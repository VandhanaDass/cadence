import { Router } from 'express';
import {
  addFavoriteController,
  addPlaylistTrackController,
  addSavedTrackController,
  createPlaylistController,
  deletePlaylistController,
  getLibrarySnapshotController,
  getPlaylistController,
  listPlaylistsController,
  recordHistoryController,
  removeFavoriteController,
  removePlaylistTrackController,
  removeSavedTrackController,
  reorderPlaylistTracksController,
  updatePlaylistController,
} from '../controllers/libraryController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  createPlaylistSchema,
  historyRecordSchema,
  playlistTrackSchema,
  reorderPlaylistSchema,
  updatePlaylistSchema,
} from '../models/schemas.js';

export const libraryRouter = Router();

libraryRouter.get('/library/snapshot', requireAuth, getLibrarySnapshotController);
libraryRouter.post('/library/favorites/:trackId', requireAuth, addFavoriteController);
libraryRouter.delete('/library/favorites/:trackId', requireAuth, removeFavoriteController);
libraryRouter.post('/library/saved/:trackId', requireAuth, addSavedTrackController);
libraryRouter.delete('/library/saved/:trackId', requireAuth, removeSavedTrackController);
libraryRouter.post('/library/history', requireAuth, validateBody(historyRecordSchema), recordHistoryController);

libraryRouter.get('/playlists', requireAuth, listPlaylistsController);
libraryRouter.post('/playlists', requireAuth, validateBody(createPlaylistSchema), createPlaylistController);
libraryRouter.get('/playlists/:id', requireAuth, getPlaylistController);
libraryRouter.patch('/playlists/:id', requireAuth, validateBody(updatePlaylistSchema), updatePlaylistController);
libraryRouter.delete('/playlists/:id', requireAuth, deletePlaylistController);
libraryRouter.post('/playlists/:id/tracks', requireAuth, validateBody(playlistTrackSchema), addPlaylistTrackController);
libraryRouter.delete('/playlists/:id/tracks/:trackId', requireAuth, removePlaylistTrackController);
libraryRouter.put('/playlists/:id/tracks/reorder', requireAuth, validateBody(reorderPlaylistSchema), reorderPlaylistTracksController);
