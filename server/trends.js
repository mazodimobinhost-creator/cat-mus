// Trending section: Deezer chart + iTunes top songs (RSS) + YouTube trending searches + Iranian pop trend list.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchJson, fromItunes, fromDeezer, fromYoutube, mergeTracks, dedupeTracks, ITUNES, DEEZER } from './catalog.js';
import { searchVideoList } from './youtube.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'trends.json');
const TTL = 3 * 60 * 60 * 1000;

let cache = null;
let running = null;

function readDisk() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (raw && Array.isArray(raw.tracks) && raw.tracks.length) return raw;
  } catch {
    /* none yet */
  }
  return null;
}
function writeDisk(data) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, FILE);
  } catch (e) {
    // read-only filesystem (serverless): keep the data in memory only
  }
}
function isFresh(d) {
  return !!d && Date.now() - Date.parse(d.updatedAt || 0) < TTL;
}

async function deezerChart() {
  const data = await fetchJson(`${DEEZER}/chart/0/tracks?limit=24`, { timeout: 9000 });
  return (data?.data || []).map(fromDeezer).filter((t) => t && t.preview).map((t) => ({ ...t, trendSource: 'deezer' }));
}

async function itunesTop() {
  const countries = ['us', 'gb', 'de', 'fr', 'tr', 'ae'];
  const feeds = await Promise.allSettled(countries.map((c) => fetchJson(`https://itunes.apple.com/${c}/rss/topsongs/limit=10/json`, { timeout: 8000 })));
  const ids = [];
  const seen = new Set();
  for (const r of feeds) {
    if (r.status !== 'fulfilled') continue;
    let entries = r.value?.feed?.entry || [];
    if (!Array.isArray(entries)) entries = [entries];
    for (const e of entries) {
      const id = e?.id?.attributes?.['im:id'];
      if (id && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
  }
  if (!ids.length) return [];
  const out = [];
  try {
    const data = await fetchJson(`${ITUNES}/lookup?id=${ids.slice(0, 100).join(',')}&entity=song&country=us`, { timeout: 10000 });
    const cutoff = Date.now() - 540 * 24 * 60 * 60 * 1000;
    for (const raw of data?.results || []) {
      const t = fromItunes(raw);
      if (!t || !t.preview) continue;
      if (t.releaseDate && Date.parse(t.releaseDate) < cutoff) continue;
      out.push({ ...t, trendSource: 'itunes' });
    }
  } catch (e) {
    console.warn('[trends] itunes lookup failed:', e.message);
  }
  out.sort((a, b) => Date.parse(b.releaseDate || 0) - Date.parse(a.releaseDate || 0));
  return out.slice(0, 20);
}

async function youtubeTrending() {
  const jobs = [
    searchVideoList('trending music 2026', { limit: 3 }),
    searchVideoList('آهنگ ترند', { limit: 3, lang: 'fa', region: 'IR' }),
    searchVideoList('top songs this week', { limit: 2 }),
  ];
  const res = await Promise.allSettled(jobs);
  const out = [];
  const seen = new Set();
  for (const r of res) {
    if (r.status !== 'fulfilled') continue;
    for (const c of r.value) {
      if (seen.has(c.videoId)) continue;
      seen.add(c.videoId);
      const t = fromYoutube(c, { trendSource: 'youtube' });
      if (t) out.push(t);
    }
  }
  return out;
}

const IRAN_TERMS = ['آهنگ جدید', 'پاپ ایرانی', 'رپ فارسی', 'موسیقی سنتی ایرانی', 'محسن یگانه', 'سیروان خسروی', 'رضا صادقی', 'معین', 'شادمهر', 'مرتضی پاشایی'];

async function iranTrends() {
  const jobs = IRAN_TERMS.map((term) =>
    fetchJson(`${ITUNES}/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=12&country=us`, { timeout: 9000 })
      .then((d) => (d?.results || []).map(fromItunes).filter((t) => t && t.preview))
      .catch(() => [])
  );
  const dzJob = fetchJson(`${DEEZER}/search?q=${encodeURIComponent('persian pop')}&limit=12`, { timeout: 9000 })
    .then((d) => (d?.data || []).map(fromDeezer).filter((t) => t && t.preview))
    .catch(() => []);
  const [lists, dz] = await Promise.all([Promise.all(jobs), dzJob]);
  const merged = mergeTracks([...lists, dz], 22);
  return merged.map((t) => ({ ...t, trendSource: 'iran' }));
}

export async function buildTrends() {
  if (running) return running;
  running = (async () => {
    const [dz, it, yt, ir] = await Promise.allSettled([deezerChart(), itunesTop(), youtubeTrending(), iranTrends()]);
    const counts = {
      deezer: dz.status === 'fulfilled' ? dz.value.length : 0,
      itunes: it.status === 'fulfilled' ? it.value.length : 0,
      youtube: yt.status === 'fulfilled' ? yt.value.length : 0,
      iran: ir.status === 'fulfilled' ? ir.value.length : 0,
    };
    for (const [name, r] of [['deezer', dz], ['itunes', it], ['youtube', yt], ['iran', ir]]) {
      if (r.status === 'rejected') console.warn(`[trends] ${name} failed:`, r.reason?.message);
    }
    const lists = [dz, it, yt, ir].filter((r) => r.status === 'fulfilled').map((r) => r.value);
    const tracks = mergeTracks(lists, 58);
    if (tracks.length < 5) {
      const old = cache || readDisk();
      if (old) return old;
      throw new Error('Trend scan returned no tracks');
    }
    const data = { updatedAt: new Date().toISOString(), region: 'IR', counts, tracks };
    writeDisk(data);
    cache = data;
    console.log(`[trends] updated: ${tracks.length} tracks`, counts);
    return data;
  })();
  try {
    return await running;
  } finally {
    running = null;
  }
}

export async function getTrends() {
  if (!cache) cache = readDisk();
  if (isFresh(cache)) return cache;
  if (cache) {
    buildTrends().catch((e) => console.warn('[trends] background refresh failed:', e.message));
    return cache;
  }
  try {
    return await buildTrends();
  } catch (e) {
    console.warn('[trends] failed:', e.message);
    return { updatedAt: new Date(0).toISOString(), region: 'IR', counts: {}, tracks: [] };
  }
}
