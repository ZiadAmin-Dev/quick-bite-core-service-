import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { ResponseInterceptor } from '../src/lib/http/response';

const interceptor = new ResponseInterceptor();

describe('ResponseInterceptor (Nest equivalent of sendSuccess / sendPaginated)', () => {
  it('wraps plain controller values', async () => {
    const result = await firstValueFrom(
      interceptor.intercept({} as never, { handle: () => of({ id: 'u1' }) }),
    );
    expect(result).toEqual({ success: true, data: { id: 'u1' } });
  });

  it('wraps paginated results with meta', async () => {
    const result = await firstValueFrom(
      interceptor.intercept({} as never, {
        handle: () => of({ data: [{ id: 'u1' }], meta: { nextCursor: null, hasMore: false, count: 1 } }),
      }),
    );
    expect(result).toEqual({
      success: true,
      data: [{ id: 'u1' }],
      meta: { nextCursor: null, hasMore: false, count: 1 },
    });
  });

  it('normalizes empty responses to data: null', async () => {
    const result = await firstValueFrom(
      interceptor.intercept({} as never, { handle: () => of(undefined) }),
    );
    expect(result).toEqual({ success: true, data: null });
  });
});
