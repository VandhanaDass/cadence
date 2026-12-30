import { Router } from 'express';
import {
  forgotPasswordController,
  loginController,
  logoutController,
  meController,
  refreshController,
  resetPasswordController,
  signUpController,
  usernameAvailableController,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  resetPasswordSchema,
  signUpSchema,
} from '../models/schemas.js';

export const authRouter = Router();

authRouter.post('/signup', authRateLimiter, validateBody(signUpSchema), signUpController);
authRouter.post('/login', authRateLimiter, validateBody(loginSchema), loginController);
authRouter.post('/refresh', authRateLimiter, validateBody(refreshSchema), refreshController);
authRouter.post('/logout', requireAuth, logoutController);
authRouter.post(
  '/forgot-password',
  authRateLimiter,
  validateBody(forgotPasswordSchema),
  forgotPasswordController
);
authRouter.post(
  '/reset-password',
  authRateLimiter,
  validateBody(resetPasswordSchema),
  resetPasswordController
);
authRouter.get('/me', requireAuth, meController);
authRouter.get('/username-available', authRateLimiter, usernameAvailableController);
