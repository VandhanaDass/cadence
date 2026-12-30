import { Router } from 'express';
import {
  getProfileController,
  getSettingsController,
  onboardingController,
  updateProfileController,
  updateSettingsController,
} from '../controllers/profileController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  onboardingSchema,
  updateProfileSchema,
  updateSettingsSchema,
} from '../models/schemas.js';

export const profileRouter = Router();

profileRouter.get('/profile', requireAuth, getProfileController);
profileRouter.patch('/profile', requireAuth, validateBody(updateProfileSchema), updateProfileController);
profileRouter.get('/settings', requireAuth, getSettingsController);
profileRouter.patch('/settings', requireAuth, validateBody(updateSettingsSchema), updateSettingsController);
profileRouter.post('/onboarding', requireAuth, validateBody(onboardingSchema), onboardingController);
