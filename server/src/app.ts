import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { authRouter } from './routes/authRoutes.js';
import { libraryRouter } from './routes/libraryRoutes.js';
import { notificationsRouter } from './routes/notificationsRoutes.js';
import { profileRouter } from './routes/profileRoutes.js';
import { roomsRouter } from './routes/roomsRoutes.js';
import { tracksRouter } from './routes/tracksRoutes.js';
import { watchPartyRouter } from './routes/watchPartyRoutes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by CORS policy.'));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true, service: 'cadence-server' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', profileRouter);
  app.use('/api', tracksRouter);
  app.use('/api', libraryRouter);
  app.use('/api', roomsRouter);
  app.use('/api', watchPartyRouter);
  app.use('/api', notificationsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
