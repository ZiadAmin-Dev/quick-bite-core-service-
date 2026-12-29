import knex, { type Knex } from 'knex';
import { knexConfig } from './knexfile';
import type { AppLogger } from '../logger/logger';

/**
 * Verifies the Postgres connection with SELECT 1.
 * Reuses an injected Knex instance and logger; otherwise opens and destroys a temporary connection.
 */
export async function pingDb(db?: Knex, log?: AppLogger): Promise<boolean> {
  const ownsConnection = !db;
  const client = db ?? knex(knexConfig);
  try {
    await client.raw('SELECT 1');
    log?.debug('Database ping successful');
    return true;
  } catch (error) {
    log?.error('Database ping failed', { message: (error as Error).message });
    return false;
  } finally {
    if (ownsConnection) await client.destroy();
  }
}
