import { ExecutionContext } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { env } from '../src/lib/config/env';
import { AccessTokenGuard } from '../src/lib/auth/guard';

describe('AccessTokenGuard (src/lib/types/express.d.ts contract)', () => {
  it('populates req.user with userId and optional email from the JWT', () => {
    const token = jwt.sign({ sub: '019a2b3c-0000-7000-8000-000000000001', email: 'owner@example.com' }, env.jwt.accessSecret);
    const req = {
      header: (name: string) => (name.toLowerCase() === 'authorization' ? `Bearer ${token}` : undefined),
      user: undefined as Express.Request['user'],
    };
    const ctx = { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;

    expect(new AccessTokenGuard().canActivate(ctx)).toBe(true);
    expect(req.user).toEqual({
      userId: '019a2b3c-0000-7000-8000-000000000001',
      email: 'owner@example.com',
    });
  });
});
