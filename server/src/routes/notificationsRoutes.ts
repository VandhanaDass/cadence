import express, { Router } from 'express';
import {
  listNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController,
  serverTimeController,
  uploadAvatarController,
  uploadPlaylistCoverController,
} from '../controllers/notificationsController.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadRateLimiter } from '../middleware/rateLimit.js';
import { SUPPORTED_IMAGE_MIMES } from '../services/storageService.js';
import { MAX_UPLOAD_BYTES } from '../services/uploadService.js';

export const notificationsRouter = Router();

const rawImageBodyParser = express.raw({
  type: [...SUPPORTED_IMAGE_MIMES],
  limit: MAX_UPLOAD_BYTES,
});

notificationsRouter.get('/notifications', requireAuth, listNotificationsController);
notificationsRouter.patch('/notifications/read-all', requireAuth, markAllNotificationsReadController);
notificationsRouter.patch('/notifications/:id/read', requireAuth, markNotificationReadController);
notificationsRouter.get('/server-time', serverTimeController);
notificationsRouter.post(
  '/uploads/avatar',
  requireAuth,
  uploadRateLimiter,
  rawImageBodyParser,
  uploadAvatarController
);
notificationsRouter.post(
  '/uploads/playlist-cover',
  requireAuth,
  uploadRateLimiter,
  rawImageBodyParser,
  uploadPlaylistCoverController
);
