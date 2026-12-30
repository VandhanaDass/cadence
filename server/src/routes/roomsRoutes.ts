import { Router } from 'express';
import {
  advanceRoomQueueController,
  closeRoomController,
  createRoomController,
  createRoomDedicationController,
  getRoomDetailController,
  joinRoomController,
  leaveRoomController,
  listPublicRoomsController,
  listRoomDedicationsController,
  listRoomMessagesController,
  manageRoomQueueController,
  promoteRoomHostController,
  removeRoomMemberController,
  sendRoomMessageController,
  updateRoomPlaybackController,
  updateRoomSettingsController,
  updateRoomThemeController,
} from '../controllers/roomsController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  createDedicationSchema,
  createRoomSchema,
  joinRoomSchema,
  promoteHostSchema,
  roomPlaybackSchema,
  roomQueueActionSchema,
  sendMessageSchema,
  updateRoomSettingsSchema,
  updateRoomThemeSchema,
} from '../models/schemas.js';

export const roomsRouter = Router();

roomsRouter.get('/rooms/public', listPublicRoomsController);
roomsRouter.post('/rooms', requireAuth, validateBody(createRoomSchema), createRoomController);
roomsRouter.post('/rooms/join', requireAuth, validateBody(joinRoomSchema), joinRoomController);
roomsRouter.get('/rooms/:id', requireAuth, getRoomDetailController);
roomsRouter.post('/rooms/:id/leave', requireAuth, leaveRoomController);
roomsRouter.patch('/rooms/:id/settings', requireAuth, validateBody(updateRoomSettingsSchema), updateRoomSettingsController);
roomsRouter.patch('/rooms/:id/theme', requireAuth, validateBody(updateRoomThemeSchema), updateRoomThemeController);
roomsRouter.post('/rooms/:id/promote', requireAuth, validateBody(promoteHostSchema), promoteRoomHostController);
roomsRouter.delete('/rooms/:id/members/:userId', requireAuth, removeRoomMemberController);
roomsRouter.post('/rooms/:id/close', requireAuth, closeRoomController);

roomsRouter.post('/rooms/:id/playback', requireAuth, validateBody(roomPlaybackSchema), updateRoomPlaybackController);
roomsRouter.post('/rooms/:id/queue', requireAuth, validateBody(roomQueueActionSchema), manageRoomQueueController);
roomsRouter.post('/rooms/:id/queue/advance', requireAuth, advanceRoomQueueController);

roomsRouter.get('/rooms/:id/messages', requireAuth, listRoomMessagesController);
roomsRouter.post('/rooms/:id/messages', requireAuth, validateBody(sendMessageSchema), sendRoomMessageController);
roomsRouter.get('/rooms/:id/dedications', requireAuth, listRoomDedicationsController);
roomsRouter.post('/rooms/:id/dedications', requireAuth, validateBody(createDedicationSchema), createRoomDedicationController);
