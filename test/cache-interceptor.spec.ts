import { ExecutionContext, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { firstValueFrom, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { ICacheProvider } from '../src/pkg/cache/cache.interface';
import { Cacheable, CacheInterceptor } from '../src/lib/cache/with.cache';

class DummyController {
  @Cacheable({ ttlSeconds: 600, userScoped: true })
  getMenu() {
    return { items: ['pizza'] };
  }

  @Cacheable()
  getDefault() {
    return { ok: true };
  }
}

function makeContext(overrides: Record<string, unknown> = {}): {
  ctx: ExecutionContext;
  res: { setHeader: ReturnType<typeof vi.fn> };
} {
  const res = { setHeader: vi.fn() };
  const req = {
    method: 'GET',
    path: '/v1/branches/b1/menu',
    query: { lang: 'ar' },
    header: (name: string) => (name.toLowerCase() === 'x-tenant-id' ? 'tenant-1' : undefined),
    user: { userId: 'user-1', tenantId: 'tenant-1' },
    ...overrides,
  };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    getHandler: () => DummyController.prototype.getMenu,
    getClass: () => DummyController,
  } as unknown as ExecutionContext;
  return { ctx, res };
}

function makeCache(initial = new Map<string, unknown>()): {
  cache: ICacheProvider;
  store: Map<string, unknown>;
} {
  const store = initial;
  const cache: ICacheProvider = {
    get: vi.fn(async (k: string) => (store.has(k) ? (store.get(k) as never) : null)),
    set: vi.fn(async <T>(k: string, v: T): Promise<T> => {
      store.set(k, v);
      return v;
    }),
    setNx: vi.fn(async (k: string, v: string) => {
      if (store.has(k)) return false;
      store.set(k, v);
      return true;
    }),
    del: vi.fn(async (k: string) => store.delete(k)),
    ping: vi.fn(async () => true),
  };
  return { cache, store };
}

const reflector = new Reflector();
const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };

describe('CacheInterceptor (NestJS equivalent of withCache)', () => {
  it('caches MISS results with TTL and sets X-Cache: MISS', async () => {
    const { cache, store } = makeCache();
    const { ctx, res } = makeContext();
    const handler = vi.fn(() => of({ items: ['pizza'] }));
    const interceptor = new CacheInterceptor(cache, logger, reflector);

    const result = await firstValueFrom(await interceptor.intercept(ctx, { handle: handler }));
    expect(result).toEqual({ items: ['pizza'] });
    expect(handler).toHaveBeenCalledOnce();
    expect(res.setHeader).toHaveBeenCalledWith('X-Cache', 'MISS');
    expect(cache.set).toHaveBeenCalledWith(
      'GET:/v1/branches/b1/menu:lang=ar:tenant:tenant-1:user:user-1',
      { items: ['pizza'] },
      600,
    );
    expect(store.size).toBe(1);
  });

  it('returns HIT without calling the handler', async () => {
    const key = 'GET:/v1/branches/b1/menu:lang=ar:tenant:tenant-1:user:user-1';
    const { cache } = makeCache(new Map([[key, { items: ['cached'] }]]));
    const { ctx, res } = makeContext();
    const handler = vi.fn(() => of({ items: ['from-db'] }));

    const result = await firstValueFrom(
      await new CacheInterceptor(cache, logger, reflector).intercept(ctx, { handle: handler }),
    );
    expect(result).toEqual({ items: ['cached'] });
    expect(handler).not.toHaveBeenCalled();
    expect(res.setHeader).toHaveBeenCalledWith('X-Cache', 'HIT');
  });

  it('does not leak across users when userScoped is set', async () => {
    const { cache } = makeCache();
    const other = makeContext({ user: { userId: 'user-2', tenantId: 'tenant-1' } });
    const interceptor = new CacheInterceptor(cache, logger, reflector);
    await firstValueFrom(await interceptor.intercept(other.ctx, { handle: () => of({ v: 1 }) }));
    expect(vi.mocked(cache.set).mock.calls[0][0]).toContain('user:user-2');
  });

  it('negatively caches 404 for a shorter TTL and replays 404 on next hit', async () => {
    const { cache, store } = makeCache();
    const { ctx } = makeContext();
    const interceptor = new CacheInterceptor(cache, logger, reflector);

    await expect(
      firstValueFrom(await interceptor.intercept(ctx, { handle: () => throwError(() => new NotFoundException()) })),
    ).rejects.toThrow(NotFoundException);
    expect(cache.set).toHaveBeenCalledWith(
      expect.any(String),
      { __notFound: true },
      300,
    );

    const { ctx: ctx2 } = makeContext();
    await expect(
      firstValueFrom(await new CacheInterceptor(cache, logger, reflector).intercept(ctx2, { handle: () => of({}) })),
    ).rejects.toThrow(/Not found/);
    expect(store.size).toBe(1);
  });

  it('fails open when Redis get or set throws', async () => {
    const cache: ICacheProvider = {
      get: vi.fn(async () => {
        throw new Error('redis down');
      }),
      set: vi.fn(async () => {
        throw new Error('redis down');
      }),
      setNx: vi.fn(async () => false),
      del: vi.fn(async () => false),
      ping: vi.fn(async () => false),
    };
    const { ctx } = makeContext();
    const result = await firstValueFrom(
      await new CacheInterceptor(cache, logger, reflector).intercept(ctx, { handle: () => of({ ok: true }) }),
    );
    expect(result).toEqual({ ok: true });
  });

  it('bypasses cache for non-GET methods', async () => {
    const { cache } = makeCache();
    const { ctx } = makeContext({ method: 'POST' });
    const result = await firstValueFrom(
      await new CacheInterceptor(cache, logger, reflector).intercept(ctx, { handle: () => of({ ok: true }) }),
    );
    expect(result).toEqual({ ok: true });
    expect(cache.get).not.toHaveBeenCalled();
  });
});
