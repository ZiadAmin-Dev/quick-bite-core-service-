import { IsEmail, IsInt, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { describe, expect, it, vi } from 'vitest';
import { FieldValidationError } from '../src/lib/error/errors';
import { GlobalExceptionFilter } from '../src/lib/error/filter';
import { AppValidationPipe, toFieldErrors, validateDto } from '../src/lib/validation/validate';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';

class AddressDto {
  @IsInt()
  floor!: number;
}

class RegisterDto {
  @IsEmail()
  email!: string;

  @MinLength(8)
  password!: string;

  @ValidateNested()
  @Type(() => AddressDto)
  address?: AddressDto;
}

describe('multi-field validation (blueprint §12.4)', () => {
  it('returns one FieldError per failing field (email + weak password)', async () => {
    const pipe = new AppValidationPipe();
    await expect(
      pipe.transform(
        { email: 'not-an-email', password: 'short' },
        { type: 'body', metatype: RegisterDto },
      ),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      status: 400,
      message: 'Validation failed',
      errors: [
        { field: 'email', message: expect.stringContaining('email') },
        { field: 'password', message: expect.stringContaining('8 characters') },
      ],
    });
  });

  it('rejects unknown fields alongside other errors', async () => {
    const pipe = new AppValidationPipe();
    try {
      await pipe.transform(
        { email: 'a@b.com', password: 'strongpassword', role: 'admin' },
        { type: 'body', metatype: RegisterDto },
      );
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(FieldValidationError);
      expect((err as FieldValidationError).errors).toEqual([
        { field: 'role', message: expect.stringContaining('should not exist') },
      ]);
    }
  });

  it('flattens nested DTO field errors', async () => {
    const instance = plainToInstance(RegisterDto, {
      email: 'a@b.com',
      password: 'strongpassword',
      address: { floor: 'second' },
    });
    const errors = toFieldErrors(await validate(instance));
    expect(errors).toEqual([
      { field: 'floor', message: expect.stringContaining('number') },
    ]);
  });

  it('validateDto works for non-HTTP boundaries', async () => {
    await expect(validateDto(RegisterDto, { email: 'bad', password: 'x' })).rejects.toBeInstanceOf(
      FieldValidationError,
    );
    await expect(
      validateDto(RegisterDto, { email: 'a@b.com', password: 'strongpassword' }),
    ).resolves.toBeInstanceOf(RegisterDto);
  });

  it('GlobalExceptionFilter emits all field errors in RFC 9457 shape', () => {
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'POST', path: '/v1/auth/register' }),
        getResponse: () => ({ status }),
      }),
    } as never;

    const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    new GlobalExceptionFilter(logger).catch(
      new FieldValidationError([
        { field: 'email', message: 'email must be an email' },
        { field: 'password', message: 'password must be longer than or equal to 8 characters' },
      ]),
      host,
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      type: 'https://api.example.com/errors/validation_error',
      title: 'Validation failed',
      status: 400,
      code: 'VALIDATION_ERROR',
      correlationId: undefined,
      errors: [
        { field: 'email', message: 'email must be an email' },
        { field: 'password', message: 'password must be longer than or equal to 8 characters' },
      ],
    });
  });
});
