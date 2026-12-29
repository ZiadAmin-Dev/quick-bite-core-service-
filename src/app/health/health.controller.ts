import { Controller, Get, Inject } from '@nestjs/common';
import type { Knex } from 'knex';
import type { ICacheProvider } from '../../pkg/cache/cache.interface';
import { TOKENS } from '../../lib/di/tokens';
import { pingDb } from '../../lib/knex/ping-db';
import { pingRedis } from '../../lib/cache/ping-redis';
import { DependencyError } from '../../lib/error/errors';
import type { AppLogger } from '../../lib/logger/logger';

@Controller('v1/health')
export class HealthController {
  constructor(
    @Inject(TOKENS.Knex) private readonly db: Knex,
    @Inject(TOKENS.CacheProvider) private readonly cache: ICacheProvider,
    @Inject(TOKENS.Logger) private readonly logger: AppLogger,
  ) {}

  /** Liveness: process is up (no dependency checks, blueprint §14). */
  @Get()
  check() {
    this.logger.debug('health_liveness_ok');
    return { status: 'ok' };
  }

  /** Alias for liveness. */
  @Get('live')
  live() {
    this.logger.debug('health_live_ok');
    return { status: 'ok' };
  }

  /** Postgres connectivity only. */
  @Get('db')
  async dbPing() {
    if (!(await pingDb(this.db, this.logger))) {
      this.logger.error('health_db_ping_failed');
      throw new DependencyError('DB_UNAVAILABLE', 'Database is not reachable');
    }
    this.logger.debug('health_db_ping_ok');
    return { status: 'ok', db: 'ok' };
  }

  /** Redis connectivity only. */
  @Get('redis')
  async redisPing() {
    if (!(await pingRedis(this.cache))) {
      this.logger.error('health_redis_ping_failed');
      throw new DependencyError('CACHE_UNAVAILABLE', 'Cache is not reachable');
    }
    this.logger.debug('health_redis_ping_ok');
    return { status: 'ok', redis: 'ok' };
  }

  /** Readiness: can serve requests, including Postgres and Redis connectivity. */
  @Get('ready')
  async ready() {
    if (!(await pingDb(this.db, this.logger))) {
      this.logger.error('health_ready_db_failed');
      throw new DependencyError('DB_UNAVAILABLE', 'Database is not reachable');
    }
    if (!(await pingRedis(this.cache))) {
      this.logger.error('health_ready_redis_failed');
      throw new DependencyError('CACHE_UNAVAILABLE', 'Cache is not reachable');
    }
    this.logger.debug('health_ready_ok');
    return { status: 'ready', db: 'ok', redis: 'ok' };
  }
}
