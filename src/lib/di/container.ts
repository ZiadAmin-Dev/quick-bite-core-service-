import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import knex, { type Knex } from 'knex';
import { TOKENS } from './tokens';
import { knexConfig } from '../knex/knexfile';
import { cacheProvider } from '../cache/init';
import type { ICacheProvider } from '../../pkg/cache/cache.interface';
import { logger, type AppLogger } from '../logger/logger';
import { ResponseInterceptor } from '../http/response';
import { AppValidationPipe } from '../validation/validate';
import { GlobalExceptionFilter } from '../error/filter';

/**
 * Composition root / DI container for shared infrastructure.
 * Per blueprint §16.1 this is the sole src/lib file allowed to wire injectables from src/app
 * when service modules are added (registerSingleton / registerInstance equivalent in NestJS).
 */
@Global()
@Module({
  providers: [
    { provide: TOKENS.Knex, useFactory: (): Knex => knex(knexConfig) },
    { provide: TOKENS.CacheProvider, useValue: cacheProvider },
    { provide: TOKENS.Logger, useValue: logger },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_PIPE, useClass: AppValidationPipe },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
  exports: [TOKENS.Knex, TOKENS.CacheProvider, TOKENS.Logger],
})
export class CoreContainerModule implements OnApplicationShutdown {
  constructor(
    @Inject(TOKENS.Knex) private readonly db: Knex,
    @Inject(TOKENS.CacheProvider)
    private readonly cache: ICacheProvider & { quit?: () => Promise<void> },
    @Inject(TOKENS.Logger) private readonly log: AppLogger,
  ) {
    // Composition root: route Redis connection errors through the injected logger.
    if (cacheProvider.setOnError) {
      cacheProvider.setOnError((err) => log.error('redis_error', { message: err.message }));
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.db.destroy();
    if (this.cache.quit) await this.cache.quit();
    this.log.info('shutdown_complete');
  }
}
