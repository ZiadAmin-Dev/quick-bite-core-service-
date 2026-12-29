import Redis from 'ioredis';
import type { ICacheProvider } from './cache.interface';

export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
  onError?: (error: Error) => void;
}

const UNDEFINED_SENTINEL = 'undefined';

/**
 * Framework-agnostic Redis provider. Config (host/port/password/onError) is injected by
 * src/lib — this file stays free of runtime env access and lib/app imports.
 */
export class RedisCacheProvider implements ICacheProvider {
  private readonly client: Redis;

  private onError?: (error: Error) => void;

  constructor(config: RedisConfig) {
    this.onError = config.onError;
    this.client = new Redis({
      host: config.host,
      port: config.port,
      password: config.password,
      lazyConnect: true,
      maxRetriesPerRequest: 3,
    });
    this.client.on('error', (err: Error) => this.onError?.(err));
    this.client.connect().catch((err: Error) => this.onError?.(err));
  }

  /** Wired by the composition root to route connection errors to the injected logger. */
  setOnError(handler: (error: Error) => void): void {
    this.onError = handler;
  }

  async get<T = unknown>(key: string): Promise<T | null> {
    const value = await this.client.get(key);
    if (value === null) return null;
    return this.deserializeValue<T>(value);
  }

  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<T> {
    const serialized = this.serializeValue(value);
    if (ttlSeconds) {
      await this.client.set(key, serialized, 'EX', this.applyJitter(ttlSeconds));
    } else {
      await this.client.set(key, serialized);
    }
    return value;
  }

  async setNx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.client.set(key, value, 'EX', this.applyJitter(ttlSeconds), 'NX');
    return result === 'OK';
  }

  async del(key: string): Promise<boolean> {
    const deleted = await this.client.del(key);
    return deleted > 0;
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.client.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async quit(): Promise<void> {
    await this.client.quit();
  }

  /** ±10% TTL jitter for TTLs >= 10 s to reduce cache stampede (blueprint §9.7, §23 lab 8). */
  private applyJitter(ttlSeconds: number, jitterPercentage = 0.1): number {
    if (ttlSeconds < 10) return ttlSeconds;
    const maxJitter = ttlSeconds * jitterPercentage;
    const jitter = Math.random() * maxJitter * 2 - maxJitter;
    return Math.max(1, ttlSeconds + Math.round(jitter));
  }

  /** Strings are stored raw; other JSON-safe values are serialized. BigInt becomes a decimal string. */
  private serializeValue(value: unknown): string {
    if (value === undefined) return UNDEFINED_SENTINEL;
    if (typeof value === 'string') return value;
    return JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? v.toString() : v));
  }

  /** JSON.parse on hits, falling back to the raw string for plain cached strings. */
  private deserializeValue<T = unknown>(raw: string): T | null {
    if (raw === UNDEFINED_SENTINEL) return undefined as unknown as T;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return raw as unknown as T;
    }
  }
}
