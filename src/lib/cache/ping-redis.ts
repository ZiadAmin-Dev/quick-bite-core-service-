import type { ICacheProvider } from '../../pkg/cache/cache.interface';
import { cacheProvider } from './init';

/**
 * Verifies the Redis connection with PING.
 * Reuses an injected cache provider if provided; otherwise uses the shared singleton from ./init.
 */
export async function pingRedis(cache: ICacheProvider = cacheProvider): Promise<boolean> {
  try {
    return await cache.ping();
  } catch {
    return false;
  }
}
