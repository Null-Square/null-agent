import { Pool, type PoolClient } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'path';
import fs from 'fs';
import * as schema from '@/db/schema';

export type TestDb = {
  pool: Pool;
  db: ReturnType<typeof drizzle<typeof schema>>;
  truncateAll: () => Promise<void>;
  dispose: () => Promise<void>;
};

const MIGRATIONS_FOLDER = path.resolve(__dirname, '../../drizzle');
const migrations = (JSON.parse(fs.readFileSync(path.join(MIGRATIONS_FOLDER, 'meta/_journal.json'), 'utf8')) as {
  entries: Array<{ when: number }>;
}).entries;
const TEST_DB_SETUP_MAX_ATTEMPTS = 30;

type SqlClient = Pick<PoolClient, 'query'>;

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isRetryableTestDbSetupError = (error: unknown): boolean => {
  const candidate = error as { code?: unknown; message?: unknown };
  const code = typeof candidate.code === 'string' ? candidate.code : '';
  const message = typeof candidate.message === 'string' ? candidate.message.toLowerCase() : '';
  return (
    code === '57P03' ||
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    message.includes('database system is starting up') ||
    message.includes('database system is in recovery mode') ||
    message.includes('connection terminated unexpectedly')
  );
};

/** Empty, or migrated exactly as far as this checkout. Test files share a database, so a current one is left alone. */
const isCurrentOrEmpty = async (client: SqlClient): Promise<boolean> => {
  const state = await client.query(
    `SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS migrated,
            EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public') AS "hasTables"`,
  );
  if (!state.rows[0]?.migrated) return !state.rows[0]?.hasTables;
  const applied = await client.query(
    'SELECT COUNT(*)::int AS count, COALESCE(MAX(created_at), 0)::bigint AS last FROM drizzle.__drizzle_migrations',
  );
  return applied.rows[0]?.count === migrations.length && Number(applied.rows[0]?.last) === migrations.at(-1)?.when;
};

const emptyTestDatabase = async (client: SqlClient) => {
  await client.query(`
    DROP SCHEMA IF EXISTS public CASCADE;
    DROP SCHEMA IF EXISTS drizzle CASCADE;
    CREATE SCHEMA public;
    GRANT ALL ON SCHEMA public TO public;
    CREATE EXTENSION IF NOT EXISTS pgcrypto;
  `);
};

/**
 * A real Postgres test database (requires TEST_DATABASE_URL), migrated to this checkout. One left by
 * another version is emptied first. Provides a truncate helper.
 * Returns undefined if TEST_DATABASE_URL is not set (for graceful skipping).
 */
export async function setupTestDb(): Promise<TestDb | undefined> {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) {
    // Return undefined instead of throwing - allows tests to gracefully skip
    return undefined;
  }

  const pool = new Pool({ connectionString });
  pool.on('error', (err) => {
    // Prevent unhandled pool errors from crashing the test runner.
    console.warn('[testDb] Postgres pool error', err);
  });
  const db = drizzle(pool, { schema });

  let migrated = false;
  let attempts = 0;
  while (!migrated && attempts < TEST_DB_SETUP_MAX_ATTEMPTS) {
    // Multiple integration test files can call setupTestDb concurrently.
    // Guard migrations behind a global advisory lock to avoid DDL races
    // (e.g. two workers creating the same table at the same time).
    let migrationClient: PoolClient | null = null;
    try {
      attempts += 1;
      migrationClient = await pool.connect();
      await migrationClient.query('SELECT pg_advisory_lock(12346);');

      if (!(await isCurrentOrEmpty(migrationClient))) await emptyTestDatabase(migrationClient);
      const migrationDb = drizzle(migrationClient, { schema });
      await migrate(migrationDb, { migrationsFolder: MIGRATIONS_FOLDER });
      migrated = true;
    } catch (err) {
      if (attempts >= TEST_DB_SETUP_MAX_ATTEMPTS || !isRetryableTestDbSetupError(err)) {
        throw err;
      }
      await delay(Math.min(1_000, 200 * attempts));
    } finally {
      if (migrationClient) {
        // Best-effort unlock. If the lock was never acquired, Postgres returns false.
        try {
          await migrationClient.query('SELECT pg_advisory_unlock(12346);');
        } catch {
          // ignore
        }
        migrationClient.release();
      }
    }
  }

  const truncateAll = async () => {
    // Use advisory lock to prevent deadlocks when multiple tests try to truncate simultaneously
    await pool.query(`
      SELECT pg_advisory_lock(12345);
      TRUNCATE TABLE
        tool_execution_records,
        agent_messages,
        agent_artifacts,
        agent_checkpoints,
        agent_sessions
      RESTART IDENTITY CASCADE;
      SELECT pg_advisory_unlock(12345);
    `);
  };

  const dispose = async () => {
    await pool.end();
  };

  return { pool, db, truncateAll, dispose };
}
