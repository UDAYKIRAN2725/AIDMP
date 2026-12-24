import fs from 'node:fs/promises';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { startReaper } from './services/recovery.service';

async function main() {
  await fs.mkdir(env.workspacesDir, { recursive: true });
  await prisma.$connect();

  const app = createApp();
  // A WebSocket gateway can attach to this http.Server later (see src/realtime/event-bus.ts).
  const stopReaper = startReaper();
  const server = app.listen(env.PORT, () => logger.info(`AIDMP API listening on http://localhost:${env.PORT}`));

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    stopReaper();
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start server');
  process.exit(1);
});
