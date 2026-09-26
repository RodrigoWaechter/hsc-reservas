import pg from 'pg';
import '../env';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL_APP,
  max: 10,
});

export async function dbPing(): Promise<{ ok: boolean; version?: string }> {
  try {
    const result = await pool.query<{ version: string }>('select version()');
    return { ok: true, version: result.rows[0]?.version };
  } catch {
    return { ok: false };
  }
}
