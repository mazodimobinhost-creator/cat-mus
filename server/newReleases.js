// Daily new-release scan: iTunes Search API + iTunes RSS (top songs) + Deezer chart tracks.
// Runs on server start and then every 24 hours. Result is cached in data/new-releases.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fetchJson, fromItunes, fromDeezer, dedupeTracks, normKey, ITUNES, DEEZER } from './catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'new-releases.json');
const DAY = 24 * 60 * 60 * 1000;

let cache = null;
let running = null;
let timer = null;

function readDisk() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (raw && Array.isArray(raw.tracks)) return raw;
  } catch {
    /* no data yet */
  }
  return null;
}

function writeDisk(data) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, FILE);
  } catch (e) {
    // read-only filesystem (serverless): keep the data in memory only
  }
}

function isFresh(data) {
  return !!data && Date.now() - Date.parse(data.updatedAt || 0) < DAY;
}

/** iTunes Search API: search terms for this year / next year and keep the newest releases. */
async function itunesSearchNew() {
  const year = new Date().getFullYear();
  const terms = [String(year + 1), String(year), 'new single', 'new music', 'album'];
  const settled = await Promise.allSettled(
    terms.map((term) =>
      fetchJson(`${ITUNES}/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=100&country=us`, { timeout: 10000 })
    )
  );
  const cutoff = Date.now() - 120 * DAY;
  const out = [];
  for (const r of settled) {
    if (r.status !== 'fulfilled') continue;
    for (const raw of r.value?.results || []) {
      const t = fromItunes(raw);
      if (!t || !t.preview) continue;
      const ts = Date.parse(t.releaseDate || '');
      if (!ts || ts < cutoff) continue;
      out.push(t);
    }
  }
  out.sort((a, b) => Date.parse(b.releaseDate) - Date.parse(a.releaseDate));
  return dedupeTracks(out).slice(0, 45);
}

/** iTunes RSS: top songs per country (current, freshly dated) enriched with preview URLs via lookup. */
async function itunesRssNew() {
  const countries = ['us', 'gb', 'ca', 'au', 'de', 'fr', 'es', 'it', 'nl', 'se', 'br', 'mx', 'in', 'jp', 'kr', 'tr', 'ae'];
  const settled = await Promise.allSettled(
    countries.map((c) => fetchJson(`https://itunes.apple.com/${c}/rss/topsongs/limit=12/json`, { timeout: 8000 }))
  );
  const ids = [];
  const seen = new Set();
  for (const r of settled) {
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
  const cutoff = Date.now() - 180 * DAY;
  const out = [];
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    try {
      const data = await fetchJson(`${ITUNES}/lookup?id=${batch.join(',')}&entity=song&country=us`, { timeout: 10000 });
      for (const raw of data?.results || []) {
        const t = fromItunes(raw);
        if (!t || !t.preview) continue;
        const ts = Date.parse(t.releaseDate || '');
        if (!ts || ts < cutoff) continue;
        out.push(t);
      }
    } catch (e) {
      console.warn('[scan] itunes lookup failed:', e.message);
    }
  }
  out.sort((a, b) => Date.parse(b.releaseDate) - Date.parse(a.releaseDate));
  return dedupeTracks(out).slice(0, 30);
}

/** Deezer chart: current chart tracks, the closest keyless "new releases" chart Deezer offers. */
async function deezerChartNew() {
  const data = await fetchJson(`${DEEZER}/chart/0/tracks?limit=40`, { timeout: 10000 });
  return (data?.data || []).map(fromDeezer).filter((t) => t && t.preview);
}

export async function runScan() {
  if (running) return running;
  running = (async () => {
    const started = Date.now();
    const [a, b, c] = await Promise.allSettled([itunesSearchNew(), itunesRssNew(), deezerChartNew()]);
    const counts = {
      itunesSearch: a.status === 'fulfilled' ? a.value.length : 0,
      itunesRss: b.status === 'fulfilled' ? b.value.length : 0,
      deezerChart: c.status === 'fulfilled' ? c.value.length : 0,
    };
    if (a.status === 'rejected') console.warn('[scan] itunes search failed:', a.reason?.message);
    if (b.status === 'rejected') console.warn('[scan] itunes rss failed:', b.reason?.message);
    if (c.status === 'rejected') console.warn('[scan] deezer chart failed:', c.reason?.message);

    const itunesLists = [];
    if (a.status === 'fulfilled') itunesLists.push(a.value);
    if (b.status === 'fulfilled') itunesLists.push(b.value);
    // Keep iTunes previews first (they do not expire); Deezer chart tracks fill the rest.
    const merged = dedupeTracks([...itunesLists.flat(), ...(c.status === 'fulfilled' ? c.value : [])]).slice(0, 90);

    if (merged.length < 3) {
      const old = cache || readDisk();
      if (old && old.tracks?.length) {
        console.warn('[scan] too few fresh tracks, keeping previous data');
        return old;
      }
      throw new Error('New-release scan returned no tracks');
    }
    const data = {
      updatedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      sources: counts,
      tracks: merged,
    };
    writeDisk(data);
    cache = data;
    console.log(`[scan] new releases updated: ${merged.length} tracks (itunes ${counts.itunesSearch + counts.itunesRss}, deezer ${counts.deezerChart}) in ${Date.now() - started}ms`);
    return data;
  })();
  try {
    return await running;
  } finally {
    running = null;
  }
}

/** Return the cached new releases; refresh when the data is older than 24 hours. */
export async function getNewReleases() {
  if (!cache) cache = readDisk();
  if (isFresh(cache)) return cache;
  if (cache && cache.tracks?.length) {
    // Stale: serve immediately and refresh in the background.
    runScan().catch((e) => console.warn('[scan] background refresh failed:', e.message));
    return cache;
  }
  try {
    return await runScan();
  } catch (e) {
    console.warn('[scan] failed:', e.message);
    return cache || { updatedAt: new Date(0).toISOString(), tracks: [], error: e.message };
  }
}

/** Start the scheduler: scan now, then every 24 hours. */
export function startScheduler() {
  if (timer) return;
  runScan().catch((e) => console.warn('[scan] startup scan failed:', e.message));
  timer = setInterval(() => {
    runScan().catch((e) => console.warn('[scan] scheduled scan failed:', e.message));
  }, DAY);
  timer.unref?.();
}

// Allow: node server/newReleases.js --once
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runScan()
    .then((d) => {
      console.log(`Done. ${d.tracks.length} tracks, updatedAt=${d.updatedAt}`);
      process.exit(0);
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
