import { Injectable, ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError as ClassValidatorError } from 'class-validator';
import { FieldValidationError, type FieldError } from '../error/errors';

/** Flattens class-validator errors (constraints + nested children) into one FieldError per message. */
export function toFieldErrors(errors: ClassValidatorError[]): FieldError[] {
  return errors.flatMap((e) => {
    const own: FieldError[] = Object.values(e.constraints ?? {}).map((message) => ({
      field: e.property,
      message: String(message),
    }));
    const nested: FieldError[] = e.children?.length ? toFieldErrors(e.children) : [];
    return [...own, ...nested];
  });
}

/**
 * Global HTTP validation pipe (NestJS equivalent of validateBody/Params/Query).
 * Rejects unknown fields (§12.4) and throws FieldValidationError with all field errors at once.
 */
@Injectable()
export class AppValidationPipe extends ValidationPipe {
  constructor() {
    super({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => new FieldValidationError(toFieldErrors(errors)),
    });
  }
}

/** Explicit validation for non-HTTP boundaries (jobs, gRPC, internal calls). */
export async function validateDto<T extends object>(
  cls: new () => T,
  source: unknown,
  coercePrimitives = false,
): Promise<T> {
  const instance = plainToInstance(
    cls,
    source,
    coercePrimitives ? { enableImplicitConversion: true } : undefined,
  );
  const errors = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length > 0) throw new FieldValidationError(toFieldErrors(errors));
  return instance;
}
