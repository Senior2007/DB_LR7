import pg from 'pg';
import type { PoolClient } from 'pg';

const max = Number(process.env.DB_POOL_MAX ?? 10);
if (!Number.isInteger(max) || max < 1 || max > 50) {
  throw new Error('DB_POOL_MAX должен быть целым числом от 1 до 50.');
}

export const pool = new pg.Pool({
  ...(process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : { host: process.env.PGHOST ?? '127.0.0.1', database: process.env.PGDATABASE ?? 'tochka_prokata' }),
  application_name: 'tochka-prokata',
  max,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 4_000,
});

pool.on('error', (error) => console.error('Соединение с PostgreSQL:', error.message));

export async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      releaseError = rollbackError as Error;
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}
