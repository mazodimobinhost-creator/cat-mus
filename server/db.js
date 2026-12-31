// Small database layer for accounts on serverless hosts (Vercel).
// When DATABASE_URL is set (Postgres), the whole users+sessions store lives in one JSONB row of
// the `catmusic_kv` table (see server/schema.sql). Without DATABASE_URL the server falls back to
// the local JSON file data/users.json, exactly as before.
import pg from 'pg';

let pool = null;
let unavailable = false;

export function hasDb() {
  return !!process.env.DATABASE_URL && !unavailable;
}

function getPool() {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL;
  const local = /localhost|127\.0\.0\.1/.test(connectionString);
  pool = new pg.Pool({
    connectionString,
    max: 2,
    idleTimeoutMillis: 10000,
    ssl: local ? false : { rejectUnauthorized: false },
  });
  pool.on('error', (e) => console.warn('[db] pool error:', e?.message || e));
  return pool;
}

async function ensureSchema() {
  await getPool().query(
    'create table if not exists catmusic_kv (key text primary key, value jsonb not null, updated_at timestamptz not null default now())'
  );
}

export async function loadUsersStore() {
  if (!hasDb()) return null;
  try {
    await ensureSchema();
    const r = await getPool().query('select value from catmusic_kv where key = $1', ['users']);
    return r.rows[0]?.value || null;
  } catch (e) {
    console.warn('[db] load failed:', e?.message || e);
    return null;
  }
}

export async function saveUsersStore(snapshot) {
  if (!hasDb()) return;
  try {
    await ensureSchema();
    await getPool().query(
      'insert into catmusic_kv (key, value, updated_at) values ($1, $2::jsonb, now()) on conflict (key) do update set value = excluded.value, updated_at = now()',
      ['users', JSON.stringify(snapshot)]
    );
  } catch (e) {
    console.warn('[db] save failed:', e?.message || e);
  }
}
