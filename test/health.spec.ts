import type { Knex } from 'knex';
import { describe, expect, it, vi } from 'vitest';
import { HealthController } from '../src/app/health/health.controller';
import { DependencyError } from '../src/lib/error/errors';
import type { AppLogger } from '../src/lib/logger/logger';
import type { ICacheProvider } from '../src/pkg/cache/cache.interface';

function makeDeps(redisOk = true, dbOk = true) {
  const db = {
    raw: vi.fn(async () =>
      dbOk ? { rows: [{ '?column?': 1 }] } : Promise.reject(new Error('db down')),
    ),
  } as unknown as Knex;
  const cache: ICacheProvider = {
    get: vi.fn(async () => null),
    set: vi.fn(async <T>(_k: string, v: T): Promise<T> => v),
    setNx: vi.fn(async () => true),
    del: vi.fn(async () => false),
    ping: vi.fn(async () => redisOk),
  };
  const logger: AppLogger = {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
  return { db, cache, logger, controller: new HealthController(db, cache, logger) };
}

describe('HealthController (blueprint §14: liveness vs readiness)', () => {
  it('liveness does not touch dependencies', () => {
    const { db, cache, logger, controller } = makeDeps(false, false);
    expect(controller.check()).toEqual({ status: 'ok' });
    expect(controller.live()).toEqual({ status: 'ok' });
    expect(db.raw).not.toHaveBeenCalled();
    expect(cache.ping).not.toHaveBeenCalled();
    expect(logger.debug).toHaveBeenCalledWith('health_liveness_ok');
    expect(logger.debug).toHaveBeenCalledWith('health_live_ok');
  });

  it('readiness checks both Postgres and Redis', async () => {
    const { db, cache, logger, controller } = makeDeps();
    expect(await controller.ready()).toEqual({ status: 'ready', db: 'ok', redis: 'ok' });
    expect(db.raw).toHaveBeenCalledWith('SELECT 1');
    expect(cache.ping).toHaveBeenCalledOnce();
    expect(logger.debug).toHaveBeenCalledWith('health_ready_ok');
  });

  it('dbPing checks Postgres only', async () => {
    const { db, cache, controller } = makeDeps(false, true);
    expect(await controller.dbPing()).toEqual({ status: 'ok', db: 'ok' });
    expect(db.raw).toHaveBeenCalledWith('SELECT 1');
    expect(cache.ping).not.toHaveBeenCalled();
  });

  it('redisPing checks Redis only', async () => {
    const { db, cache, controller } = makeDeps(true, false);
    expect(await controller.redisPing()).toEqual({ status: 'ok', redis: 'ok' });
    expect(cache.ping).toHaveBeenCalledOnce();
    expect(db.raw).not.toHaveBeenCalled();
  });

  it('reports DB_UNAVAILABLE when Postgres is down', async () => {
    const { logger, controller } = makeDeps(true, false);
    await expect(controller.ready()).rejects.toThrowError(
      new DependencyError('DB_UNAVAILABLE', 'Database is not reachable'),
    );
    expect(logger.error).toHaveBeenCalledWith('health_ready_db_failed');
  });

  it('reports CACHE_UNAVAILABLE when Redis is down', async () => {
    const { logger, controller } = makeDeps(false, true);
    await expect(controller.ready()).rejects.toThrowError(
      new DependencyError('CACHE_UNAVAILABLE', 'Cache is not reachable'),
    );
    expect(logger.error).toHaveBeenCalledWith('health_ready_redis_failed');
  });
});
