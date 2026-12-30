import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  completeUserOnboarding,
  getUserProfile,
  getUserSettings,
  updateUserProfile,
  updateUserSettings,
} from '../services/profileService.js';

export async function getProfileController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const profile = await getUserProfile(req.userId!);
    res.status(200).json({ profile });
  } catch (err) {
    next(err);
  }
}

export async function updateProfileController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const profile = await updateUserProfile(req.userId!, req.body);
    res.status(200).json({ profile });
  } catch (err) {
    next(err);
  }
}

export async function getSettingsController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const settings = await getUserSettings(req.userId!);
    res.status(200).json({ settings });
  } catch (err) {
    next(err);
  }
}

export async function updateSettingsController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const settings = await updateUserSettings(req.userId!, req.body);
    res.status(200).json({ settings });
  } catch (err) {
    next(err);
  }
}

export async function onboardingController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const result = await completeUserOnboarding(req.userId!, req.body);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
