import type { Knex } from 'knex';
import { env } from '../config/env';

export const knexConfig: Knex.Config = {
  client: 'pg',
  connection: {
    host: env.db.host,
    port: env.db.port,
    user: env.db.username,
    password: env.db.password,
    database: env.db.name,
  },
  pool: { min: env.db.poolMin, max: env.db.poolMax, acquireTimeoutMillis: 5000 },
  acquireConnectionTimeout: 5000,
  migrations: {
    directory: env.db.migrationDirectory,
    extension: env.db.migrationExtension,
    loadExtensions: ['.ts', '.js'],
  },
};

export default knexConfig;
