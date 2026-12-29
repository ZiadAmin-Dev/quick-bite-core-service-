import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { ForbiddenError } from '../error/errors';

/** Stateless JWT access token guard (§13, ADR 0004). Lives in src/lib, no src/app imports. */
@Injectable()
export class AccessTokenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const header = req.header('authorization');
    if (!header?.startsWith('Bearer ')) {
      throw new ForbiddenError('UNAUTHENTICATED', 'Bearer access token required');
    }
    try {
      const payload = jwt.verify(header.slice(7), env.jwt.accessSecret) as {
        sub: string;
        email?: string;
      };
      req.user = { userId: payload.sub, email: payload.email };
      return true;
    } catch {
      throw new ForbiddenError('INVALID_ACCESS_TOKEN', 'Invalid or expired access token');
    }
  }
}
