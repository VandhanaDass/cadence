import { createServer } from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeDatabase, connectDatabase } from './database/mongo.js';
import { initSocketServer } from './realtime/socketServer.js';

async function bootstrap() {
  await connectDatabase();
  const app = createApp();
  const httpServer = createServer(app);
  initSocketServer(httpServer);

  const server = httpServer.listen(env.PORT, () => {
    console.log(`[cadence-server] listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[cadence-server] received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[cadence-server] failed to start:', err);
  process.exit(1);
});
