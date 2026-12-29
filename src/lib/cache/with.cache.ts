import {
  applyDecorators,
  CallHandler,
  ExecutionContext,
  HttpException,
  Inject,
  Injectable,
  NestInterceptor,
  SetMetadata,
  UseInterceptors,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { Observable, of, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import type { ICacheProvider } from '../../pkg/cache/cache.interface';
import { TOKENS } from '../di/tokens';
import { NotFoundError } from '../error/errors';
import type { AppLogger } from '../logger/logger';

const DEFAULT_TTL_SECONDS = 3600;
const DEFAULT_NEGATIVE_TTL_SECONDS = 300;
const CACHEABLE_META_KEY = 'core:cacheable';
const NOT_FOUND_SENTINEL = { __notFound: true } as const;

export interface CacheOptions {
  ttlSeconds?: number;
  negativeTtlSeconds?: number;
  /** Include the authenticated user id in the key (default: false). Tenant is always included when present. */
  userScoped?: boolean;
  /** Include the tenant id from X-Tenant-ID when present (default: true). */
  tenantScoped?: boolean;
}

/** Marks a route as cacheable and attaches the cache interceptor. */
export const Cacheable = (options: CacheOptions = {}): MethodDecorator & ClassDecorator =>
  applyDecorators(SetMetadata(CACHEABLE_META_KEY, options), UseInterceptors(CacheInterceptor));

/**
 * NestJS equivalent of Express `withCache`: runs around the handler via RxJS instead of
 * patching res.json. Cache failures are fail-open so Redis outages never break requests.
 */
@Injectable()
export class CacheInterceptor implements NestInterceptor {
  constructor(
    @Inject(TOKENS.CacheProvider) private readonly cache: ICacheProvider,
    @Inject(TOKENS.Logger) private readonly logger: AppLogger,
    private readonly reflector: Reflector,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const options =
      this.reflector.get<CacheOptions>(CACHEABLE_META_KEY, context.getHandler()) ??
      this.reflector.get<CacheOptions>(CACHEABLE_META_KEY, context.getClass()) ??
      {};
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    if (req.method !== 'GET' && req.method !== 'HEAD') return next.handle();

    const key = this.buildKey(req, options);
    try {
      const cached = await this.cache.get(key);
      if (cached !== null && cached !== undefined) {
        res.setHeader('X-Cache', 'HIT');
        if (this.isNotFoundSentinel(cached)) return throwError(() => new NotFoundError('Not found'));
        return of(cached);
      }
    } catch (err) {
      this.logger.error('cache_read_failed', { message: (err as Error).message });
    }

    res.setHeader('X-Cache', 'MISS');
    return next.handle().pipe(
      tap((value) => {
        void this.safeSet(key, value, options.ttlSeconds ?? DEFAULT_TTL_SECONDS, 'cache_set_failed');
      }),
      catchError((err: unknown) => {
        if (this.isNotFound(err)) {
          void this.safeSet(
            key,
            NOT_FOUND_SENTINEL,
            options.negativeTtlSeconds ?? DEFAULT_NEGATIVE_TTL_SECONDS,
            'cache_negative_set_failed',
          );
        }
        return throwError(() => err);
      }),
    );
  }

  private buildKey(req: Request, options: CacheOptions): string {
    const query = req.query as Record<string, unknown> | undefined;
    const sortedQuery = query
      ? Object.keys(query)
          .sort()
          .map((k) => `${k}=${String(query[k])}`)
          .join('&')
      : '';
    const user = req.user;
    const tenantId = user && 'tenantId' in user ? user.tenantId : undefined;
    const parts = [req.method, req.path, sortedQuery];
    if (options.tenantScoped !== false) {
      parts.push(`tenant:${tenantId ?? req.header('x-tenant-id') ?? ''}`);
    }
    if (options.userScoped) parts.push(`user:${user?.userId ?? ''}`);
    return parts.join(':');
  }

  private isNotFound(err: unknown): boolean {
    return (
      (err instanceof HttpException && err.getStatus() === 404) ||
      (err instanceof Error && 'status' in err && (err as { status: number }).status === 404)
    );
  }

  private isNotFoundSentinel(value: unknown): boolean {
    return (
      typeof value === 'object' &&
      value !== null &&
      '__notFound' in value &&
      (value as { __notFound: unknown }).__notFound === true
    );
  }

  private async safeSet(key: string, value: unknown, ttlSeconds: number, event: string): Promise<void> {
    try {
      await this.cache.set(key, value, ttlSeconds);
    } catch (err) {
      this.logger.error(event, { message: (err as Error).message });
    }
  }
}
