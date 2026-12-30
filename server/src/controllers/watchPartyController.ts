import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  createWatchParty,
  endWatchParty,
  getWatchPartyDetail,
  joinWatchPartyByCode,
  leaveWatchParty,
  listPublicWatchParties,
  updateWatchPartyPlayback,
} from '../services/watchPartyService.js';

export async function listPublicWatchPartiesController(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const parties = await listPublicWatchParties();
    res.status(200).json({ parties });
  } catch (err) {
    next(err);
  }
}

export async function createWatchPartyController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const detail = await createWatchParty(req.userId!, req.body);
    res.status(201).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function joinWatchPartyController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const detail = await joinWatchPartyByCode(req.userId!, req.body.inviteCode);
    res.status(200).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function getWatchPartyDetailController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const detail = await getWatchPartyDetail(String(req.params.id), req.userId!);
    res.status(200).json(detail);
  } catch (err) {
    next(err);
  }
}

export async function updateWatchPartyPlaybackController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const state = await updateWatchPartyPlayback(String(req.params.id), req.userId!, req.body);
    res.status(200).json({ state });
  } catch (err) {
    next(err);
  }
}

export async function endWatchPartyController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await endWatchParty(String(req.params.id), req.userId!);
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function leaveWatchPartyController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await leaveWatchParty(String(req.params.id), req.userId!);
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}
