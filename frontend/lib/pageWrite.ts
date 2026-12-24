import { Pool } from 'pg';

import { databaseConfig } from './db';

// Separate connections so waiting writers cannot exhaust the pool used by revision metadata.
const writers = new Pool({ ...databaseConfig, max: 4 });
export async function withPageLocks<T>(
  ids: (number | undefined)[],
  write: () => Promise<T>
): Promise<T> {
  const keys = [...new Set(ids.filter((id): id is number => id !== undefined))].sort(
    (a, b) => a - b
  );
  if (!keys.length) return write();
  const client = await writers.connect();
  try {
    await client.query('BEGIN');
    for (const id of keys)
      await client.query('SELECT pg_advisory_xact_lock(172901,$1::integer)', [id]);
    return await write();
  } finally {
    try {
      await client.query('ROLLBACK');
      client.release();
    } catch {
      client.release(true);
    }
  }
}
