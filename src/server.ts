import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { createApp } from './app';
import { env } from './lib/config/env';
import { logger } from './lib/logger/logger';

const FORCE_EXIT_MS = 10_000;

/** Graceful shutdown: stop accepting requests, run Nest shutdown hooks (DB/Redis cleanup), then exit. */
async function shutdown(app: INestApplication, signal: 'SIGINT' | 'SIGTERM'): Promise<void> {
  logger.info('shutdown_signal_received', { signal });

  // Safety net if a connection or cleanup hangs (blueprint §14 graceful shutdown).
  const forceExit = setTimeout(() => {
    logger.error('forced_shutdown_due_to_timeout', { timeoutMs: FORCE_EXIT_MS });
    process.exit(1);
  }, FORCE_EXIT_MS);
  forceExit.unref();

  try {
    await app.close(); // triggers CoreContainerModule.onApplicationShutdown → Knex.destroy + Redis.quit
    clearTimeout(forceExit);
    logger.info('shutdown_complete');
    process.exit(0);
  } catch (err) {
    clearTimeout(forceExit);
    logger.error('shutdown_failed', { message: (err as Error).message });
    process.exit(1);
  }
}

/** Explicit signal handlers with a guard so duplicate signals don't run shutdown twice. */
function registerSignalHandlers(app: INestApplication): void {
  let shuttingDown = false;
  const once = (signal: 'SIGINT' | 'SIGTERM') => {
    if (shuttingDown) return;
    shuttingDown = true;
    void shutdown(app, signal);
  };
  process.on('SIGINT', () => once('SIGINT'));
  process.on('SIGTERM', () => once('SIGTERM'));
}

async function bootstrap(): Promise<void> {
  const app = await createApp();
  registerSignalHandlers(app);
  await app.listen(env.PORT);
  logger.info('service_started', { port: env.PORT });
}

// Only start listening when executed directly, never when imported by tests.
if (require.main === module) {
  void bootstrap().catch((err: unknown) => {
    logger.error('startup_failed', { message: (err as Error).message });
    process.exit(1);
  });
}
