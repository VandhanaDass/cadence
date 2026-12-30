import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  advanceRoomQueue,
  closeRoom,
  createListeningRoom,
  createRoomDedication,
  getRoomDetail,
  joinRoomByIdentifier,
  leaveRoom,
  listPublicRooms,
  listRoomDedications,
  listRoomMessages,
  manageRoomQueue,
  promoteRoomHost,
  removeRoomMember,
  sendRoomMessage,
  updateRoomPlaybackState,
  updateRoomSettings,
  updateRoomTheme,
} from '../services/roomsService.js';

export async function listPublicRoomsController(_req: Request, res: Response, next: NextFunction) {
  try {
    const rooms = await listPublicRooms();
    res.status(200).json({ rooms });
  } catch (err) {
    next(err);
  }
}

export async function createRoomController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const detail = await createListeningRoom(req.userId!, req.body);
    res.status(201).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function joinRoomController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const detail = await joinRoomByIdentifier(req.userId!, req.body.identifier);
    res.status(200).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function getRoomDetailController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const detail = await getRoomDetail(String(req.params.id), req.userId!);
    res.status(200).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function leaveRoomController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await leaveRoom(String(req.params.id), req.userId!);
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function updateRoomSettingsController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const detail = await updateRoomSettings(String(req.params.id), req.userId!, req.body);
    res.status(200).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function updateRoomThemeController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const result = await updateRoomTheme(String(req.params.id), req.userId!, req.body.themeId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function promoteRoomHostController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const detail = await promoteRoomHost(String(req.params.id), req.userId!, req.body.newHostId);
    res.status(200).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function removeRoomMemberController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await removeRoomMember(String(req.params.id), req.userId!, String(req.params.userId));
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function closeRoomController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await closeRoom(String(req.params.id), req.userId!);
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function updateRoomPlaybackController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const state = await updateRoomPlaybackState(String(req.params.id), req.userId!, req.body);
    res.status(200).json({ state });
  } catch (err) {
    next(err);
  }
}

export async function manageRoomQueueController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const queue = await manageRoomQueue(String(req.params.id), req.userId!, req.body);
    res.status(200).json({ queue });
  } catch (err) {
    next(err);
  }
}

export async function advanceRoomQueueController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const result = await advanceRoomQueue(String(req.params.id), req.userId!);
    res.status(200).json({ state: result.state, queue: result.queue });
  } catch (err) {
    next(err);
  }
}

export async function listRoomMessagesController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const messages = await listRoomMessages(String(req.params.id), req.userId!);
    res.status(200).json({ messages });
  } catch (err) {
    next(err);
  }
}

export async function sendRoomMessageController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const message = await sendRoomMessage(String(req.params.id), req.userId!, req.body.content);
    res.status(201).json({ message });
  } catch (err) {
    next(err);
  }
}

export async function listRoomDedicationsController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const dedications = await listRoomDedications(String(req.params.id), req.userId!);
    res.status(200).json({ dedications });
  } catch (err) {
    next(err);
  }
}

export async function createRoomDedicationController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const dedication = await createRoomDedication(String(req.params.id), req.userId!, req.body);
    res.status(201).json({ dedication });
  } catch (err) {
    next(err);
  }
}
