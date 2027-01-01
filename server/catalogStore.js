// Persistent catalog store for artist and album entities (stable IDs survive restarts).
// Uses Postgres when DATABASE_URL is set (table catalog_entities, created by migrations); otherwise a
// JSON file under data/. Never destructive: rows are upserted, existing data is kept.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(path.resolve(__dirname, '..'), 'data');
const FILE = path.join(DATA, 'catalog-store.json');
const memory = new Map();
let loaded = false;
let pool = null;
let poolTried = false;

async function getPool() {
  if (poolTried) return pool;
  poolTried = true;
  if (!process.env.DATABASE_URL) return null;
  try {
    const { default: pg } = await import('pg');
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false } });
    pool.on('error', () => {});
  } catch (e) {
    console.warn('[catalog-store] pg unavailable:', e.message);
    pool = null;
  }
  return pool;
}

function loadFile() {
  if (loaded) return;
  loaded = true;
  try {
    if (fs.existsSync(FILE)) {
      const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      for (const [k, v] of Object.entries(raw || {})) memory.set(k, v);
    }
  } catch (e) {
    console.warn('[catalog-store] read failed:', e.message);
  }
}

function saveFile() {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    const obj = Object.fromEntries(memory.entries());
    fs.writeFileSync(FILE, JSON.stringify(obj));
  } catch (e) {
    console.warn('[catalog-store] write failed:', e.message);
  }
}

const TTL = 12 * 60 * 60 * 1000;

/** Get a saved entity (artist or album) by its stable ID. */
export async function getEntity(id) {
  const p = await getPool();
  if (p) {
    try {
      const r = await p.query('SELECT data, updated_at FROM catalog_entities WHERE id = $1', [id]);
      if (r.rows[0] && Date.now() - new Date(r.rows[0].updated_at).getTime() < TTL) return r.rows[0].data;
      const r2 = await p.query('SELECT data FROM catalog_entities WHERE id = $1', [id]);
      return r2.rows[0]?.data || null;
    } catch (e) {
      console.warn('[catalog-store] pg get failed:', e.message);
    }
  }
  loadFile();
  return memory.get(id) || null;
}

/** Save an entity (artist profile or album) under its stable ID. */
export async function saveEntity(id, kind, data) {
  if (!id || !data) return;
  const p = await getPool();
  if (p) {
    try {
      await p.query(
        `INSERT INTO catalog_entities (id, kind, data, updated_at) VALUES ($1, $2, $3::jsonb, now())
         ON CONFLICT (id) DO UPDATE SET kind = EXCLUDED.kind, data = EXCLUDED.data, updated_at = now()`,
        [id, kind, JSON.stringify(data)]
      );
      // mirror the main artist row so SQL queries can join artists/albums
      if (kind === 'artist') {
        await p.query(
          `INSERT INTO artists (id, name, artwork, genre, biography, source, updated_at) VALUES ($1, $2, $3, $4, $5, $6, now())
           ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, artwork = EXCLUDED.artwork, biography = COALESCE(EXCLUDED.biography, artists.biography), updated_at = now()`,
          [id, data.name || '', data.artwork || '', data.genre || '', data.biography || null, data.source || '']
        );
      } else if (kind === 'album') {
        await p.query(
          `INSERT INTO albums (id, title, artist, artist_id, artwork, release_date, album_type, track_count, source, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
           ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, artwork = EXCLUDED.artwork, track_count = EXCLUDED.track_count, updated_at = now()`,
          [id, data.title || '', data.artist || '', data.artistId || null, data.artwork || '', data.releaseDate || null, data.type || 'album', data.trackCount || 0, data.source || '']
        );
      }
      return;
    } catch (e) {
      console.warn('[catalog-store] pg save failed:', e.message);
    }
  }
  loadFile();
  memory.set(id, data);
  if (memory.size > 400) {
    const first = memory.keys().next().value;
    memory.delete(first);
  }
  saveFile();
}
