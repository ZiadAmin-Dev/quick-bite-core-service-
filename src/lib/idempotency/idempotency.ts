import {
  applyDecorators,
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  NestInterceptor,
  SetMetadata,
  UseInterceptors,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { Observable, of } from 'rxjs';
import { finalize, tap } from 'rxjs/operators';
import type { ICacheProvider } from '../../pkg/cache/cache.interface';
import { TOKENS } from '../di/tokens';
import { AppError, ConflictError, DependencyError } from '../error/errors';
import type { AppLogger } from '../logger/logger';

const DEFAULT_TTL_SECONDS = 24 * 60 * 60; // blueprint §12.3: 24-48 h
const INFLIGHT_TTL_SECONDS = 60;
const IDEMPOTENCY_META_KEY = 'core:idempotent';

export interface IdempotencyOptions {
  /** Require Idempotency-Key (default: true when the decorator is applied). */
  strict?: boolean;
  /** Scope the key to the authenticated user (default: true, blueprint §12.3). */
  userScope?: boolean;
  /** How long to keep the finished response (default: 24 h). */
  ttlSeconds?: number;
}

interface IdempotencyRecord {
  requestHash: string;
  value: unknown;
}

/** Marks a write endpoint as exactly-once (order placement, payment, refund — §12.3). */
export const Idempotent = (options: IdempotencyOptions = {}): MethodDecorator & ClassDecorator =>
  applyDecorators(SetMetadata(IDEMPOTENCY_META_KEY, options), UseInterceptors(IdempotencyInterceptor));

/**
 * NestJS equivalent of Express `idempotency()` middleware: an interceptor around the handler,
 * no res.json patching. Uses atomic SET NX for in-flight detection and a request-body hash to
 * reject key reuse with a different body. Production hardening later: persist in Postgres
 * idempotency_keys in the same transaction as the effect (§12.3).
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    @Inject(TOKENS.CacheProvider) private readonly cache: ICacheProvider,
    @Inject(TOKENS.Logger) private readonly logger: AppLogger,
    private readonly reflector: Reflector,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const options =
      this.reflector.get<IdempotencyOptions>(IDEMPOTENCY_META_KEY, context.getHandler()) ??
      this.reflector.get<IdempotencyOptions>(IDEMPOTENCY_META_KEY, context.getClass()) ??
      {};
    const strict = options.strict ?? true;
    const userScope = options.userScope ?? true;

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    if (!['POST', 'PUT', 'PATCH'].includes(req.method)) return next.handle();

    const idempotencyKey = req.header('idempotency-key');
    if (!idempotencyKey) {
      if (strict) throw new AppError('IDEMPOTENCY_KEY_REQUIRED', 'Missing Idempotency-Key header', 400);
      return next.handle();
    }
    const user = req.user;
    if (userScope && !user?.userId) {
      throw new AppError('IDEMPOTENCY_USER_REQUIRED', 'Authenticated user required for idempotency', 401);
    }

    const baseKey = this.buildKey(req, idempotencyKey, userScope);
    const recordKey = `${baseKey}:record`;
    const inflightKey = `${baseKey}:inflight`;
    const requestHash = this.hashBody(req.body);

    try {
      const cached = await this.cache.get<IdempotencyRecord>(recordKey);
      if (cached) {
        if (cached.requestHash !== requestHash) {
          throw new AppError(
            'IDEMPOTENCY_KEY_REUSED',
            'Idempotency-Key was already used with a different request body',
            422,
          );
        }
        res.setHeader('X-Idempotency', 'HIT');
        return of(cached.value);
      }
      const acquired = await this.cache.setNx(inflightKey, requestHash, INFLIGHT_TTL_SECONDS);
      if (!acquired) {
        throw new ConflictError(
          'IDEMPOTENCY_IN_PROGRESS',
          'A request with this Idempotency-Key is still in progress',
        );
      }
    } catch (err) {
      if (err instanceof AppError) throw err; // 409 / 422 are real conflicts, not cache outages
      if (strict) throw new DependencyError('IDEMPOTENCY_UNAVAILABLE', 'Idempotency store unavailable');
      this.logger.error('idempotency_check_failed', { message: (err as Error).message });
      return next.handle();
    }

    res.setHeader('X-Idempotency', 'MISS');
    return next.handle().pipe(
      tap((value) => {
        void this.safeSet(
          recordKey,
          { requestHash, value },
          options.ttlSeconds ?? DEFAULT_TTL_SECONDS,
        );
      }),
      finalize(() => {
        void this.safeDel(inflightKey);
      }),
    );
  }

  private buildKey(req: Request, idempotencyKey: string, userScope: boolean): string {
    const query = req.query as Record<string, unknown> | undefined;
    const sortedQuery = query
      ? Object.keys(query)
          .sort()
          .map((k) => `${k}=${String(query[k])}`)
          .join('&')
      : '';
    const user = req.user;
    const tenantId = user && 'tenantId' in user ? user.tenantId : undefined;
    const parts = [
      'idempotency',
      req.method,
      req.path,
      sortedQuery,
      `tenant:${tenantId ?? req.header('x-tenant-id') ?? ''}`,
      `key:${idempotencyKey}`,
    ];
    if (userScope) parts.push(`user:${user?.userId ?? ''}`);
    return parts.join(':');
  }

  private hashBody(body: unknown): string {
    return createHash('sha256').update(this.canonicalJson(body)).digest('hex');
  }

  private canonicalJson(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map((v) => this.canonicalJson(v)).join(',')}]`;
    if (value && typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj).sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${this.canonicalJson(obj[k])}`).join(',')}}`;
    }
    return JSON.stringify(value) ?? 'undefined';
  }

  private async safeSet(key: string, value: IdempotencyRecord, ttlSeconds: number): Promise<void> {
    try {
      await this.cache.set(key, value, ttlSeconds);
    } catch (err) {
      this.logger.error('idempotency_store_failed', { message: (err as Error).message });
    }
  }

  private async safeDel(key: string): Promise<void> {
    try {
      await this.cache.del(key);
    } catch (err) {
      this.logger.error('idempotency_release_failed', { message: (err as Error).message });
    }
  }
}
