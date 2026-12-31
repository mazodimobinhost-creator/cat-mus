// Mood playlists built from the catalogs, cached in data/moods.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchJson, fromDeezer, mergeTracks, ITUNES, DEEZER } from './catalog.js';
import { searchItunes } from './catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'moods.json');
const TTL = 12 * 60 * 60 * 1000;

export const MOODS = [
  {
    key: 'sad',
    title: 'غمگین',
    subtitle: 'برای لحظه‌های دلتنگی',
    colors: ['#3b4a7a', '#6b5b95'],
    terms: ['sad songs', 'غمگین', 'دلتنگی', 'sad piano', 'Adele someone like you', 'lonely acoustic'],
  },
  {
    key: 'energetic',
    title: 'انگیزشی',
    subtitle: 'برای شروع با انرژی',
    colors: ['#ff8a3d', '#ff4d8d'],
    terms: ['motivational songs', 'انگیزشی', 'power songs', 'rise up', 'قهرمان', 'empowering pop'],
  },
  {
    key: 'workout',
    title: 'ورزش',
    subtitle: 'ضربان بالا برای تمرین',
    colors: ['#00c2a8', '#3d7bff'],
    terms: ['workout songs', 'ورزش', 'gym music', 'running hits', 'dance workout', 'انرژی'],
  },
  {
    key: 'drive',
    title: 'رانندگی',
    subtitle: 'مسیر طولانی و صدای بلند',
    colors: ['#ff6b3d', '#7a5cff'],
    terms: ['road trip songs', 'رانندگی', 'driving songs', 'night drive', 'highway songs', 'سفر'],
  },
];

let cache = null;
let running = null;

function readDisk() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (raw && Array.isArray(raw.moods) && raw.moods.length) return raw;
  } catch {
    /* none */
  }
  return null;
}
function isFresh(d) {
  return !!d && Date.now() - Date.parse(d.updatedAt || 0) < TTL;
}

async function buildMood(m) {
  const jobs = m.terms.map((term) =>
    searchItunes(term, 12).catch(() => [])
  );
  const dzJobs = m.terms.slice(0, 2).map((term) =>
    fetchJson(`${DEEZER}/search?q=${encodeURIComponent(term)}&limit=10`, { timeout: 8000 })
      .then((d) => (d?.data || []).map(fromDeezer).filter((t) => t && t.preview))
      .catch(() => [])
  );
  const [lists, dz] = await Promise.all([Promise.all(jobs), Promise.all(dzJobs)]);
  // Interleave: one result per term round-robin, then Deezer for variety.
  const mixed = mergeTracks([...lists, ...dz], 26);
  return {
    key: m.key,
    title: m.title,
    subtitle: m.subtitle,
    colors: m.colors,
    cover: mixed[0]?.artwork || '',
    covers: mixed.slice(0, 4).map((t) => t.artwork).filter(Boolean),
    tracks: mixed,
  };
}

export async function buildMoods() {
  if (running) return running;
  running = (async () => {
    const moods = await Promise.all(MOODS.map((m) => buildMood(m)));
    const data = { updatedAt: new Date().toISOString(), moods };
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data));
      fs.renameSync(tmp, FILE);
    } catch {
      /* read-only filesystem (serverless): keep moods in memory only */
    }
    cache = data;
    console.log('[moods] updated:', moods.map((m) => `${m.key}:${m.tracks.length}`).join(', '));
    return data;
  })();
  try {
    return await running;
  } finally {
    running = null;
  }
}

export async function getMoods() {
  if (!cache) cache = readDisk();
  if (isFresh(cache)) return cache;
  if (cache) {
    buildMoods().catch((e) => console.warn('[moods] refresh failed:', e.message));
    return cache;
  }
  return buildMoods();
}

export function warmMoods() {
  getMoods().catch((e) => console.warn('[moods] warm failed:', e.message));
}
