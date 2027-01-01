// Applies the SQL files in server/migrations/ in name order, each inside a transaction, when
// DATABASE_URL is configured. Non-destructive and idempotent. Without a database this is a no-op
// (the JSON file fallback keeps working).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(__dirname, 'migrations');

let pool = null;
let applied = false;

export async function getDbPool() {
  if (pool) return pool;
  if (!process.env.DATABASE_URL) return null;
  try {
    const { default: pg } = await import('pg');
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false },
    });
    pool.on('error', (e) => console.warn('[db] pool error:', e.message));
    return pool;
  } catch (e) {
    console.warn('[db] pg unavailable:', e.message);
    return null;
  }
}

export async function runMigrations() {
  if (applied) return { ok: true, skipped: true };
  const p = await getDbPool();
  if (!p) {
    applied = true;
    return { ok: true, skipped: true, reason: 'no_database_url' };
  }
  const done = [];
  try {
    await p.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort() : [];
    for (const f of files) {
      const has = await p.query('SELECT 1 FROM schema_migrations WHERE name = $1', [f]);
      if (has.rows.length) continue;
      const sql = fs.readFileSync(path.join(DIR, f), 'utf8');
      const client = await p.connect();
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING', [f]);
        await client.query('COMMIT');
        done.push(f);
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    }
    applied = true;
    if (done.length) console.log('[db] migrations applied:', done.join(', '));
    return { ok: true, applied: done };
  } catch (e) {
    console.warn('[db] migration failed:', e.message);
    return { ok: false, error: e.message };
  }
}
