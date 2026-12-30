import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationsService.js';
import { storeImageUpload, type ImageUploadKind } from '../services/uploadService.js';

export async function listNotificationsController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const notifications = await listNotifications(req.userId!);
    res.status(200).json({ notifications });
  } catch (err) {
    next(err);
  }
}

export async function markNotificationReadController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await markNotificationRead(req.userId!, String(req.params.id));
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function markAllNotificationsReadController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await markAllNotificationsRead(req.userId!);
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export function serverTimeController(_req: Request, res: Response) {
  res.status(200).json({ serverTime: new Date().toISOString() });
}

async function handleImageUpload(
  kind: ImageUploadKind,
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const publicUrl = await storeImageUpload({
      userId: req.userId!,
      kind,
      contentTypeHeader: req.headers['content-type'],
      body: req.body,
    });
    res.status(200).json(kind === 'avatar' ? { avatarUrl: publicUrl } : { coverUrl: publicUrl });
  } catch (err) {
    next(err);
  }
}

export function uploadAvatarController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  void handleImageUpload('avatar', req, res, next);
}

export function uploadPlaylistCoverController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  void handleImageUpload('playlist-cover', req, res, next);
}
