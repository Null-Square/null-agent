import { Client } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';

import { closeDb, getPool } from '@/db/client';

const connectionString = process.env.TEST_DATABASE_URL;
const maybeDescribe = connectionString ? describe : describe.skip;

maybeDescribe('the database connections of the server', () => {
  afterAll(() => closeDb());

  it('go on after the database closed an idle one', async () => {
    const pool = getPool();
    const { rows } = await pool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');

    const removed = new Promise((resolve) => pool.once('remove', resolve));
    const other = new Client({ connectionString });
    await other.connect();
    await other.query('SELECT pg_terminate_backend($1)', [rows[0].pid]);
    await other.end();
    await removed;

    const after = await pool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
    expect(after.rows[0].pid).not.toBe(rows[0].pid);
  });
});
