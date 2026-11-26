import 'reflect-metadata';
import { PrismaClient } from '@prisma/client';
import { createClient } from 'redis';
import { createApp } from './app';
import { parseConfig } from './config/config';
import { logger } from './modules/common-module/logger';
import { EvidenceTypes } from './modules/common-module/types';
import type { EvidenceInterface } from './modules/evidence-module/evidence.service';
async function main() {
  const config = parseConfig(process.env);
  const prisma = new PrismaClient();
  const redis = createClient({
    url: config.REDIS_URL,
    socket: { connectTimeout: 3000 },
    disableOfflineQueue: true,
  });
  redis.on('error', () => logger.error('Redis unavailable'));
  await Promise.all([prisma.$connect(), redis.connect()]);
  const { app, container } = createApp(prisma, redis, config);
  const server = app.listen(config.PORT, '0.0.0.0', () =>
    logger.info({ port: config.PORT, mode: config.APP_MODE }, 'Orderdesk API ready'),
  );
  server.requestTimeout = 15000;
  server.headersTimeout = 20000;
  const cleanup = setInterval(
    () =>
      container
        .get<EvidenceInterface>(EvidenceTypes.service)
        .cleanup()
        .catch(() => logger.error('Evidence cleanup failed')),
    900000,
  );
  cleanup.unref();
  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    clearInterval(cleanup);
    logger.info('Draining API connections');
    const deadline = setTimeout(() => process.exit(1), 10000);
    deadline.unref();
    server.close(() => {
      void Promise.all([prisma.$disconnect(), redis.quit()])
        .then(() => {
          clearTimeout(deadline);
          process.exit(0);
        })
        .catch(() => process.exit(1));
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
void main().catch(() => {
  logger.fatal('API startup failed. Check validated environment and dependencies.');
  process.exitCode = 1;
});
