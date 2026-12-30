import rateLimit from 'express-rate-limit';
import type { AuthenticatedRequest } from './auth.js';

export const authRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'rate_limited',
    message: 'Too many authentication attempts. Please wait a minute and retry.',
  },
});

export const youtubeSearchRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: 'rate_limited',
    message: 'Too many search requests. Please wait a moment and retry.',
  },
});

export const uploadRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => String((req as AuthenticatedRequest).userId ?? 'anonymous'),
  message: {
    error: 'rate_limited',
    message: 'Too many upload attempts. Please wait a minute and retry.',
  },
});
