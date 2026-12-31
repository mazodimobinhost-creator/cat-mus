// "Mix for you" (from liked songs + history), Radio mode (similar tracks indefinitely) and followed-artist releases.
import { fetchJson, fromItunes, fromDeezer, fromYoutube, mergeTracks, dedupeTracks, normKey, cleanText, ITUNES, DEEZER } from './catalog.js';
import { getTrends } from './trends.js';

const UA = 'Mozilla/5.0 (compatible; CatMusic/1.0)';

async function deezerTrackId(seed) {
  if (seed.deezerId) return seed.deezerId;
  try {
    const title = String(seed.title || '').replace(/\s*[([].*?[)\]]\s*/g, ' ').trim();
    const data = await fetchJson(`${DEEZER}/search?q=${encodeURIComponent(`${seed.artist} ${title}`)}&limit=5`, { timeout: 8000 });
    const list = data?.data || [];
    const wantT = cleanText(title);
    const wantA = cleanText(seed.artist);
    let best = null;
    for (const t of list) {
      if (!t || !t.id) continue;
      const ct = cleanText(t.title);
      const ca = cleanText(t.artist?.name);
      let score = 0;
      if (ct === wantT) score += 3;
      else if (ct.includes(wantT) || wantT.includes(ct)) score += 1.5;
      if (wantA && (ca.includes(wantA) || wantA.includes(ca))) score += 2;
      if (!best || score > best.score) best = { id: t.id, score };
    }
    return best && best.score >= 3 ? best.id : best?.id || null;
  } catch {
    return null;
  }
}

/** Collect similar tracks for one seed: Deezer related + artist top + iTunes artist search. */
async function poolForSeed(seed) {
  const out = [];
  const dzId = await deezerTrackId(seed);
  const jobs = [];
  if (dzId) {
    jobs.push(
      fetchJson(`${DEEZER}/track/${dzId}/related?limit=14`, { timeout: 8000 })
        .then((d) => (d?.data || []).map(fromDeezer).filter((t) => t && t.preview))
        .catch(() => [])
    );
    jobs.push(
      fetchJson(`${DEEZER}/track/${dzId}`, { timeout: 8000 })
        .then((tr) => {
          const artistId = tr?.artist?.id;
          if (!artistId) return [];
          return fetchJson(`${DEEZER}/artist/${artistId}/top?limit=6`, { timeout: 8000 }).then((d) =>
            (d?.data || []).map(fromDeezer).filter((t) => t && t.preview)
          );
        })
        .catch(() => [])
    );
  }
  if (seed.artist) {
    jobs.push(
      fetchJson(`${ITUNES}/search?term=${encodeURIComponent(seed.artist)}&media=music&entity=song&limit=14&country=us`, { timeout: 8000 })
        .then((d) => (d?.results || []).map(fromItunes).filter((t) => t && t.preview))
        .catch(() => [])
    );
  }
  const res = await Promise.allSettled(jobs);
  for (const r of res) if (r.status === 'fulfilled') out.push(...r.value);
  return { dzId, tracks: out.filter((t) => t && t.preview) };
}

function shuffle(a) {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

function seedKey(seed) {
  return normKey(seed.title, seed.artist);
}

async function buildPool(seeds) {
  const seedKeys = new Set(seeds.map(seedKey));
  const settled = await Promise.allSettled(seeds.map((s) => poolForSeed(s)));
  const lists = settled.filter((r) => r.status === 'fulfilled').map((r) => shuffle(r.value.tracks));
  const merged = mergeTracks(lists, 70);
  return merged.filter((t) => !seedKeys.has(normKey(t.title, t.artist)) && !t.videoOnly);
}

// ---- Mix for you ----
const mixCache = new Map(); // sig -> { at, data }
const MIX_TTL = 20 * 60 * 1000;

export async function buildMix({ seeds = [], size = 24 } = {}) {
  const clean = [];
  const seen = new Set();
  for (const s of Array.isArray(seeds) ? seeds : []) {
    if (!s || !s.title || !s.artist) continue;
    const k = seedKey(s);
    if (seen.has(k)) continue;
    seen.add(k);
    clean.push({ title: s.title, artist: s.artist, deezerId: s.deezerId || null, itunesId: s.itunesId || null });
    if (clean.length >= 3) break;
  }
  if (!clean.length) {
    // No listening data yet: starter mix from trending tracks.
    try {
      const tr = await getTrends();
      const tracks = (tr.tracks || []).filter((t) => t.preview).slice(0, size);
      return { personalized: false, tracks };
    } catch {
      return { personalized: false, tracks: [] };
    }
  }
  const sig = clean.map(seedKey).sort().join('~');
  const hit = mixCache.get(sig);
  if (hit && Date.now() - hit.at < MIX_TTL) return hit.data;
  const pool = await buildPool(clean);
  const tracks = dedupeTracks(shuffle(pool)).slice(0, size);
  const data = { personalized: true, tracks, seeds: clean.map((s) => `${s.title} — ${s.artist}`) };
  mixCache.set(sig, { at: Date.now(), data });
  return data;
}

// ---- Radio: endless similar tracks ----
const radioCache = new Map(); // key -> { at, pool }
const RADIO_TTL = 60 * 60 * 1000;

export async function getRadio({ artist, title, deezerId, exclude = [], limit = 8 }) {
  if (!title || !artist) return { tracks: [] };
  const key = seedKey({ title, artist });
  let entry = radioCache.get(key);
  if (!entry || Date.now() - entry.at > RADIO_TTL || entry.pool.length < 8) {
    try {
      const pool = await buildPool([{ title, artist, deezerId: deezerId || null }]);
      entry = { at: Date.now(), pool: shuffle(pool) };
      radioCache.set(key, entry);
    } catch (e) {
      console.warn('[radio] failed:', e.message);
      return { tracks: [] };
    }
  }
  const exIds = new Set();
  const exKeys = new Set();
  for (const e of Array.isArray(exclude) ? exclude : []) {
    if (!e) continue;
    if (e.id) exIds.add(e.id);
    if (e.title && e.artist) exKeys.add(normKey(e.title, e.artist));
  }
  exKeys.add(key);
  const out = [];
  for (const t of entry.pool) {
    if (out.length >= limit) break;
    if (exIds.has(t.id) || exKeys.has(normKey(t.title, t.artist))) continue;
    out.push(t);
  }
  return { tracks: out, poolSize: entry.pool.length };
}

// ---- New releases for a followed artist ----
const artistCache = new Map();
const ARTIST_TTL = 6 * 60 * 60 * 1000;

export async function artistNew(artist) {
  const name = String(artist || '').trim().slice(0, 100);
  if (!name) return [];
  const hit = artistCache.get(name.toLowerCase());
  if (hit && Date.now() - hit.at < ARTIST_TTL) return hit.tracks;
  let tracks = [];
  try {
    const data = await fetchJson(`${ITUNES}/search?term=${encodeURIComponent(name)}&media=music&entity=song&limit=30&country=us`, { timeout: 8000 });
    const cutoff = Date.now() - 240 * 24 * 60 * 60 * 1000;
    const target = cleanText(name);
    tracks = (data?.results || [])
      .map(fromItunes)
      .filter((t) => t && t.preview)
      .filter((t) => {
        const a = cleanText(t.artist);
        return a.includes(target) || target.includes(a);
      })
      .filter((t) => t.releaseDate && Date.parse(t.releaseDate) >= cutoff)
      .sort((a, b) => Date.parse(b.releaseDate) - Date.parse(a.releaseDate))
      .slice(0, 4);
  } catch (e) {
    console.warn('[artist-new] failed:', e.message);
  }
  artistCache.set(name.toLowerCase(), { at: Date.now(), tracks });
  return tracks;
}

export { UA };
