import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { firstValueFrom, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { ICacheProvider } from '../src/pkg/cache/cache.interface';
import { Idempotent, IdempotencyInterceptor } from '../src/lib/idempotency/idempotency';

class DummyController {
  @Idempotent()
  placeOrder() {
    return { orderId: 'o1' };
  }

  @Idempotent({ strict: false })
  optional() {
    return { ok: true };
  }

  @Idempotent({ userScope: false })
  publicEndpoint() {
    return { ok: true };
  }
}

function makeContext(overrides: Record<string, unknown> = {}): {
  ctx: ExecutionContext;
  res: { setHeader: ReturnType<typeof vi.fn> };
} {
  const res = { setHeader: vi.fn() };
  const req = {
    method: 'POST',
    path: '/v1/orders',
    query: {},
    body: { items: [{ productId: 'p1', qty: 2 }] },
    header: (name: string) =>
      name.toLowerCase() === 'idempotency-key'
        ? (overrides.idempotencyKey as string | undefined)
        : undefined,
    user: { userId: 'user-1', tenantId: 'tenant-1' },
    ...overrides,
    setHeader: undefined,
  };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    getHandler: () => DummyController.prototype.placeOrder,
    getClass: () => DummyController,
  } as unknown as ExecutionContext;
  return { ctx, res };
}

function makeCache() {
  const store = new Map<string, unknown>();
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

describe('IdempotencyInterceptor (blueprint §12.3)', () => {
  it('requires Idempotency-Key by default (400)', async () => {
    const { cache } = makeCache();
    const { ctx } = makeContext({ idempotencyKey: undefined });
    await expect(
      new IdempotencyInterceptor(cache, logger, reflector).intercept(ctx, { handle: () => of({}) }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REQUIRED', status: 400 });
  });

  it('passes through when strict: false and no key is provided', async () => {
    const { cache } = makeCache();
    const { ctx } = makeContext({ idempotencyKey: undefined });
    const handler = { handle: () => of({ ok: true }) };
    const ctxObj = {
      ...ctx,
      getHandler: () => DummyController.prototype.optional,
    } as unknown as ExecutionContext;
    expect(await firstValueFrom(await new IdempotencyInterceptor(cache, logger, reflector).intercept(ctxObj, handler))).toEqual({ ok: true });
  });

  it('requires an authenticated user for userScope (401)', async () => {
    const { cache } = makeCache();
    const { ctx } = makeContext({ idempotencyKey: 'k1', user: undefined });
    await expect(
      new IdempotencyInterceptor(cache, logger, reflector).intercept(ctx, { handle: () => of({}) }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_USER_REQUIRED', status: 401 });
  });

  it('executes once on MISS, stores the response and releases the in-flight lock', async () => {
    const { cache, store } = makeCache();
    const { ctx, res } = makeContext({ idempotencyKey: 'k1' });
    const handler = vi.fn(() => of({ orderId: 'o1' }));

    const result = await firstValueFrom(
      await new IdempotencyInterceptor(cache, logger, reflector).intercept(ctx, { handle: handler }),
    );
    expect(result).toEqual({ orderId: 'o1' });
    expect(handler).toHaveBeenCalledOnce();
    expect(res.setHeader).toHaveBeenCalledWith('X-Idempotency', 'MISS');
    expect(cache.setNx).toHaveBeenCalledOnce();
    expect(cache.del).toHaveBeenCalledOnce(); // in-flight released
    expect([...store.keys()].some((k) => k.endsWith(':record'))).toBe(true);
  });

  it('replays stored response on HIT without calling the handler', async () => {
    const { cache, store } = makeCache();
    const { ctx } = makeContext({ idempotencyKey: 'k1' });
    const first = new IdempotencyInterceptor(cache, logger, reflector);
    await firstValueFrom(await first.intercept(ctx, { handle: () => of({ orderId: 'o1' }) }));
    // restore in-flight lock cleared on completion
    store.delete([...store.keys()].find((k) => k.endsWith(':inflight'))!);

    const handler = vi.fn(() => of({ orderId: 'o2' }));
    const { ctx: ctx2, res: res2 } = makeContext({ idempotencyKey: 'k1' });
    const result = await firstValueFrom(
      await new IdempotencyInterceptor(cache, logger, reflector).intercept(ctx2, { handle: handler }),
    );
    expect(result).toEqual({ orderId: 'o1' });
    expect(handler).not.toHaveBeenCalled();
    expect(res2.setHeader).toHaveBeenCalledWith('X-Idempotency', 'HIT');
  });

  it('rejects same key with a different body (422)', async () => {
    const { cache, store } = makeCache();
    const { ctx } = makeContext({ idempotencyKey: 'k1' });
    await firstValueFrom(
      await new IdempotencyInterceptor(cache, logger, reflector).intercept(ctx, { handle: () => of({ orderId: 'o1' }) }),
    );
    store.delete([...store.keys()].find((k) => k.endsWith(':inflight'))!);

    const { ctx: ctx2 } = makeContext({
      idempotencyKey: 'k1',
      body: { items: [{ productId: 'p2', qty: 1 }] },
    });
    await expect(
      new IdempotencyInterceptor(cache, logger, reflector).intercept(ctx2, { handle: () => of({}) }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', status: 422 });
  });

  it('returns 409 when an identical key is still in progress', async () => {
    const { cache } = makeCache();
    const { ctx } = makeContext({ idempotencyKey: 'k1' });
    vi.mocked(cache.setNx).mockResolvedValueOnce(false);
    await expect(
      new IdempotencyInterceptor(cache, logger, reflector).intercept(ctx, { handle: () => of({}) }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_IN_PROGRESS', status: 409 });
  });

  it('releases the in-flight lock when the handler fails', async () => {
    const { cache } = makeCache();
    const { ctx } = makeContext({ idempotencyKey: 'k1' });
    await expect(
      firstValueFrom(
        await new IdempotencyInterceptor(cache, logger, reflector).intercept(ctx, {
          handle: () => throwError(() => new Error('handler failed')),
        }),
      ),
    ).rejects.toThrow('handler failed');
    expect(cache.del).toHaveBeenCalledOnce();
    expect(cache.set).not.toHaveBeenCalled();
  });

  it('fails open on Redis outage unless strict', async () => {
    const { cache } = makeCache();
    vi.mocked(cache.get).mockRejectedValueOnce(new Error('redis down'));
    const { ctx } = makeContext({ idempotencyKey: 'k1' });
    await expect(
      new IdempotencyInterceptor(cache, logger, reflector).intercept(ctx, { handle: () => of({ ok: true }) }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_UNAVAILABLE', status: 503 });
  });
});
