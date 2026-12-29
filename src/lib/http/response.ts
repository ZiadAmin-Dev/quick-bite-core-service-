import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import type { PaginationMeta } from './pagination/cursor-pagination';

export interface APIResponse<T = unknown> {
  success: boolean;
  data?: T | T[] | null;
  meta?: PaginationMeta | Record<string, unknown>;
}

/** Service/controller return shape for paginated endpoints; the interceptor wraps it. */
export interface PaginatedResult<T> {
  data: T[];
  meta: PaginationMeta;
}

/** NestJS equivalent of sendSuccess/sendPaginated: wraps controller return values once, globally. */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<APIResponse<unknown>> {
    return next.handle().pipe(
      map((value: unknown) => {
        if (
          value !== null &&
          typeof value === 'object' &&
          'data' in value &&
          'meta' in value &&
          Array.isArray((value as PaginatedResult<unknown>).data)
        ) {
          const result = value as PaginatedResult<unknown>;
          return { success: true, data: result.data, meta: result.meta };
        }
        return { success: true, data: value ?? null };
      }),
    );
  }
}
