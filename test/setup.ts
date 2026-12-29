// Required by src/lib/config/env.ts when tests import modules that use env/logger.
process.env.DB_PASSWORD ??= 'test-password';
process.env.DB_NAME ??= 'core_service_test';
process.env.ACCESS_SECRET ??= 'test-access-secret-at-least-16-chars';
process.env.REFRESH_SECRET ??= 'test-refresh-secret-at-least-16-chars';
