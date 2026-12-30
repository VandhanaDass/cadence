import { Router } from 'express';
import {
  createWatchPartyController,
  endWatchPartyController,
  getWatchPartyDetailController,
  joinWatchPartyController,
  leaveWatchPartyController,
  listPublicWatchPartiesController,
  updateWatchPartyPlaybackController,
} from '../controllers/watchPartyController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  createWatchPartySchema,
  joinWatchPartySchema,
  watchPartyPlaybackSchema,
} from '../models/schemas.js';

export const watchPartyRouter = Router();

watchPartyRouter.get('/watch-parties/public', listPublicWatchPartiesController);
watchPartyRouter.post('/watch-parties', requireAuth, validateBody(createWatchPartySchema), createWatchPartyController);
watchPartyRouter.post('/watch-parties/join', requireAuth, validateBody(joinWatchPartySchema), joinWatchPartyController);
watchPartyRouter.get('/watch-parties/:id', requireAuth, getWatchPartyDetailController);
watchPartyRouter.post(
  '/watch-parties/:id/playback',
  requireAuth,
  validateBody(watchPartyPlaybackSchema),
  updateWatchPartyPlaybackController
);
watchPartyRouter.post('/watch-parties/:id/leave', requireAuth, leaveWatchPartyController);
watchPartyRouter.post('/watch-parties/:id/end', requireAuth, endWatchPartyController);
