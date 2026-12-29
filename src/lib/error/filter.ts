import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Inject } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppError, FieldValidationError, ValidationError } from './errors';
import { getCorrelationId } from '../correlation/correlation';
import { TOKENS } from '../di/tokens';
import type { AppLogger } from '../logger/logger';

/** Maps every error to RFC 9457 Problem Details; logs once at the boundary, never leaks stack traces. */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(@Inject(TOKENS.Logger) private readonly logger: AppLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();

    const err = this.normalize(exception);
    this.logger.error('request_failed', {
      status: err.status,
      code: err.code,
      method: req.method,
      path: req.path,
    });

    res.status(err.status).json({
      type: `https://api.example.com/errors/${err.code.toLowerCase()}`,
      title: err.message,
      status: err.status,
      code: err.code,
      correlationId: getCorrelationId(),
      ...(err instanceof FieldValidationError ? { errors: err.errors } : {}),
      ...(err.details ? { details: err.details } : {}),
    });
  }

  private normalize(exception: unknown): AppError {
    if (exception instanceof AppError) return exception;
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const details =
        typeof response === 'object' && response !== null && 'message' in response
          ? (response as { message: unknown }).message
          : exception.message;
      if (status === 400) return new ValidationError('Invalid request', details);
      if (status === 404) return new AppError('NOT_FOUND', exception.message, 404);
      return new AppError('HTTP_ERROR', exception.message, status);
    }
    return new AppError('INTERNAL_ERROR', 'Internal server error', 500);
  }
}
