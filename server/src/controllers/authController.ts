import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { USERNAME_REGEX } from '../models/schemas.js';
import {
  getAuthenticatedUser,
  isUsernameAvailable,
  loginUser,
  logoutUser,
  requestPasswordReset,
  resetPasswordWithToken,
  rotateRefreshToken,
  signUpUser,
} from '../services/authService.js';
import { BadRequestError } from '../utils/errors.js';

export async function signUpController(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await signUpUser(req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function loginController(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await loginUser(req.body);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function refreshController(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await rotateRefreshToken(req.body.refreshToken);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function logoutController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const refreshToken =
      typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined;
    await logoutUser(req.userId!, refreshToken);
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function forgotPasswordController(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await requestPasswordReset(req.body.email);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function resetPasswordController(req: Request, res: Response, next: NextFunction) {
  try {
    await resetPasswordWithToken(req.body.token, req.body.newPassword);
    res.status(200).json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
}

export async function meController(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = await getAuthenticatedUser(req.userId!);
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
}

export async function usernameAvailableController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const raw = typeof req.query.username === 'string' ? req.query.username.trim().toLowerCase() : '';
    if (!USERNAME_REGEX.test(raw)) {
      throw new BadRequestError(
        'Username must be 3-24 lowercase letters, numbers, or underscores.',
        'invalid_username'
      );
    }
    const available = await isUsernameAvailable(raw);
    res.status(200).json({ username: raw, available });
  } catch (err) {
    next(err);
  }
}
