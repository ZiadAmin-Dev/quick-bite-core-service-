import { Injectable, NestMiddleware } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { CORRELATION_HEADER, runWithCorrelationId } from './correlation';

@Injectable()
export class CorrelationMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.header(CORRELATION_HEADER);
    const id = incoming && /^[\w-]{8,128}$/.test(incoming) ? incoming : undefined; //e.g. 8-128 chars, alphanumeric + dash/underscore
    const correlationId = id ?? require('node:crypto').randomUUID();
    res.setHeader(CORRELATION_HEADER, correlationId);
    // ALS context propagates to the whole downstream request chain via next().
    runWithCorrelationId(correlationId, () => next());
  }
}
