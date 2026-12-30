import { Router } from 'express';
import {
  listTracksController,
  upsertYouTubeTrackController,
  youtubeSearchController,
} from '../controllers/tracksController.js';
import { requireAuth } from '../middleware/auth.js';
import { youtubeSearchRateLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { youtubeUpsertSchema } from '../models/schemas.js';

export const tracksRouter = Router();

tracksRouter.get('/youtube/search', youtubeSearchRateLimiter, youtubeSearchController);
tracksRouter.get('/tracks', listTracksController);
tracksRouter.post(
  '/tracks/youtube-upsert',
  requireAuth,
  validateBody(youtubeUpsertSchema),
  upsertYouTubeTrackController
);
