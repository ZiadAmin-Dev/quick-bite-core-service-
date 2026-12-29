import path from 'node:path';
import { config } from 'dotenv';
import { z } from 'zod';

config({ path: path.resolve(__dirname, '../../../.env') });

const schema = z.object({
  PORT: z.coerce.number().default(3000),
  NODE_ENV: z.string().default('development'),
  LOG_LEVEL: z.string().default('info'),

  DB_HOST: z.string().default('localhost'),
  DB_PORT: z.coerce.number().default(5432),
  DB_USER: z.string().default('postgres'),
  DB_PASSWORD: z.string(),
  DB_NAME: z.string(),
  DB_POOL_MIN: z.coerce.number().default(0),
  DB_POOL_MAX: z.coerce.number().default(10),
  DB_MIGRATION_DIRECTORY: z.string().default('src/migrations'),
  DB_MIGRATION_EXTENSION: z.string().default('ts'),

  ACCESS_SECRET: z.string().min(16),
  REFRESH_SECRET: z.string().min(16),
  ACCESS_EXPIRES_IN: z.coerce.number().default(900),
  REFRESH_EXPIRES_IN: z.coerce.number().default(2592000),
  OTP_TTL_MINUTES: z.coerce.number().default(5),
  INVITE_TTL_HOURS: z.coerce.number().default(72),

  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().optional(),

  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  COUNTRY_CODE: z.string().default('EG'),
  CURRENCY: z.string().default('EGP'),

  BCRYPT_SALT_ROUNDS: z.coerce.number().default(10),
});

const parsed = schema.parse(process.env);

export const env = {
  PORT: Number(parsed.PORT),
  NODE_ENV: parsed.NODE_ENV,
  isProduction: parsed.NODE_ENV === 'production',
  logLevel: parsed.LOG_LEVEL,
  db: {
    host: parsed.DB_HOST,
    port: Number(parsed.DB_PORT),
    username: parsed.DB_USER,
    password: parsed.DB_PASSWORD,
    name: parsed.DB_NAME,
    poolMin: Number(parsed.DB_POOL_MIN),
    poolMax: Number(parsed.DB_POOL_MAX),
    migrationDirectory: path.resolve(__dirname, '../../../', parsed.DB_MIGRATION_DIRECTORY),
    migrationExtension: parsed.DB_MIGRATION_EXTENSION,
  },
  jwt: {
    accessSecret: parsed.ACCESS_SECRET,
    refreshSecret: parsed.REFRESH_SECRET,
    accessExpiresIn: Number(parsed.ACCESS_EXPIRES_IN),
    refreshExpiresIn: Number(parsed.REFRESH_EXPIRES_IN),
  },
  auth: {
    otpTtlMinutes: Number(parsed.OTP_TTL_MINUTES),
    inviteTtlHours: Number(parsed.INVITE_TTL_HOURS),
  },
  redis: {
    host: parsed.REDIS_HOST,
    port: Number(parsed.REDIS_PORT),
    password: parsed.REDIS_PASSWORD || undefined,
  },
  cors: {
    origins: parsed.CORS_ORIGINS.split(','),
  },
  country: {
    code: parsed.COUNTRY_CODE,
    currency: parsed.CURRENCY,
  },
  bcrypt: {
    saltRounds: Number(parsed.BCRYPT_SALT_ROUNDS) || 10,
  },
};
