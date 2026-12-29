import { beforeEach, describe, expect, it, vi } from 'vitest';

const { store, client } = vi.hoisted(() => {
  const store = new Map<string, string>();
  const client = {
    on: vi.fn(),
    connect: vi.fn().mockResolvedValue(undefined),
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
      return 'OK';
    }),
    del: vi.fn(async (key: string) => (store.delete(key) ? 1 : 0)),
    ping: vi.fn(async () => 'PONG'),
    quit: vi.fn(async () => undefined),
  };
  return { store, client };
});

vi.mock('ioredis', () => ({
  default: class {
    constructor() {
      return client;
    }
  },
}));

import { RedisCacheProvider } from '../src/pkg/cache/redis';

const provider = new RedisCacheProvider({ host: 'localhost', port: 6379 });

describe('RedisCacheProvider serialization / deserialization (black-box)', () => {
  beforeEach(() => {
    store.clear();
    client.set.mockClear();
    vi.restoreAllMocks();
  });

  it('stores plain strings raw and reads them back as strings', async () => {
    await provider.set('k', 'hello');
    expect(store.get('k')).toBe('hello');
    expect(await provider.get('k')).toBe('hello');
  });

  it('round-trips objects, arrays, numbers and booleans', async () => {
    const value = { priceMinor: 1250, available: true, tags: ['ar', 'en'] };
    await provider.set('k', value);
    expect(await provider.get('k')).toEqual(value);
    await provider.set('num', 42);
    expect(await provider.get('num')).toBe(42);
    await provider.set('bool', false);
    expect(await provider.get('bool')).toBe(false);
  });

  it('handles undefined with an explicit sentinel', async () => {
    await provider.set('k', undefined);
    expect(store.get('k')).toBe('undefined');
    expect(await provider.get('k')).toBeUndefined();
  });

  it('keeps null as null', async () => {
    await provider.set('k', null);
    expect(await provider.get('k')).toBeNull();
  });

  it('converts bigint minor units to decimal strings', async () => {
    await provider.set('k', { totalMinor: 1250n });
    expect(store.get('k')).toBe('{"totalMinor":"1250"}');
    expect(await provider.get('k')).toEqual({ totalMinor: '1250' });
  });

  it('returns null on cache miss and boolean on del', async () => {
    expect(await provider.get('missing')).toBeNull();
    expect(await provider.del('missing')).toBe(false);
    await provider.set('k', 'v');
    expect(await provider.del('k')).toBe(true);
  });
});

describe('RedisCacheProvider TTL jitter (§9.7, lab 8)', () => {
  beforeEach(() => {
    client.set.mockClear();
    vi.restoreAllMocks();
  });

  it('does not jitter TTLs under 10 seconds', async () => {
    await provider.set('k', 'v', 5);
    expect(client.set).toHaveBeenCalledWith('k', 'v', 'EX', 5);
  });

  it('keeps jitter within ±10% (at +10% and -10% bounds)', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(1);
    await provider.set('k', 'v', 600);
    expect(client.set).toHaveBeenLastCalledWith('k', 'v', 'EX', 660);

    vi.spyOn(Math, 'random').mockReturnValue(0);
    await provider.set('k', 'v', 600);
    expect(client.set).toHaveBeenLastCalledWith('k', 'v', 'EX', 540);
  });
});
