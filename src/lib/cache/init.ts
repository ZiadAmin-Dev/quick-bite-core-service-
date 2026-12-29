import { RedisCacheProvider } from '../../pkg/cache/redis';
import { env } from '../config/env';

/** Singleton cache provider instance, wired into the DI container (same pattern as the Express service). */
export const cacheProvider = new RedisCacheProvider(env.redis);
