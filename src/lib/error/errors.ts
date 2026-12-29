/** Error hierarchy from blueprint §14: stable code + retryable flag, mapped once at the boundary. */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly retryable = false,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export interface FieldError {
  field: string;
  message: string;
}

/** Single-message validation failure (e.g. malformed cursor). */
export class ValidationError extends AppError {
  constructor(message: string, details?: unknown, code = 'VALIDATION_ERROR') {
    super(code, message, 400, false, details);
  }
}

/** Multi-field DTO validation failure: reports every failing field, not just the first (§12.4). */
export class FieldValidationError extends AppError {
  public readonly errors: FieldError[];

  constructor(errors: FieldError[]) {
    super('VALIDATION_ERROR', 'Validation failed', 400, false);
    this.errors = errors;
  }
}

export class NotFoundError extends AppError {
  constructor(message: string, code = 'NOT_FOUND') {
    super(code, message, 404);
  }
}

export class ConflictError extends AppError {
  constructor(code: string, message: string, details?: unknown) {
    super(code, message, 409, false, details);
  }
}

export class ForbiddenError extends AppError {
  constructor(code: string, message: string) {
    super(code, message, 403);
  }
}

export class DependencyError extends AppError {
  constructor(code: string, message: string) {
    super(code, message, 503, true);
  }
}
