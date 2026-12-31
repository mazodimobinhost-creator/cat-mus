// SoundCloud lookups for full-length tracks.
// Uses the public SoundCloud API with the same public client id that the SoundCloud web player uses
// (read at runtime from soundcloud.com, cached, with a fallback). Nothing is downloaded to disk:
// the app plays tracks through the official SoundCloud widget (SoundCloud's own player/CDN).
import { cleanText, normKey } from './catalog.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
// Public client id used by the SoundCloud web player. Refreshed from soundcloud.com when possible.
const FALLBACK_CLIENT_ID = 'wWpjnJprPZHR7iMxKjkXiVEcOEGPrC6t';
const API = 'https://api-v2.soundcloud.com';

let clientCache = { id: '', at: 0 };
let clientJob = null;

async function refreshClientId() {
  try {
    const res = await fetch('https://soundcloud.com/', {
      headers: { 'User-Agent': UA, Accept: 'text/html' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const scripts = [...html.matchAll(/src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g)].map((m) => m[1]).slice(0, 25);
    for (const src of scripts) {
      try {
        const js = await (await fetch(src, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) })).text();
        const m = js.match(/client_id\s*[:=]\s*["']([a-zA-Z0-9]{20,40})["']/);
        if (m) return m[1];
      } catch {
        /* try the next bundle */
      }
    }
  } catch (e) {
    console.warn('[soundcloud] client id refresh failed:', e.message);
  }
  return '';
}

async function clientId() {
  if (clientCache.id && Date.now() - clientCache.at < 12 * 60 * 60 * 1000) return clientCache.id;
  if (!clientJob) {
    clientJob = refreshClientId()
      .then((id) => {
        const use = id || clientCache.id || FALLBACK_CLIENT_ID;
        clientCache = { id: use, at: Date.now() };
        return use;
      })
      .finally(() => {
        clientJob = null;
      });
  }
  return clientJob;
}

// Light rate limit: at most ~3 SoundCloud API calls per second, serialized.
let chain = Promise.resolve();
let lastCall = 0;
function throttled(fn) {
  const run = async () => {
    const wait = Math.max(0, 320 - (Date.now() - lastCall));
    if (wait) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    return fn();
  };
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}

async function scGet(pathAndQuery, { timeout = 9000 } = {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const cid = await clientId();
    const url = `${API}${pathAndQuery}${pathAndQuery.includes('?') ? '&' : '?'}client_id=${cid}`;
    const res = await throttled(() =>
      fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'application/json', Origin: 'https://soundcloud.com' },
        signal: AbortSignal.timeout(timeout),
      })
    );
    if (res.status === 401 || res.status === 403) {
      // client id went stale: refresh once and retry
      clientCache = { id: '', at: 0 };
      try {
        await res.body?.cancel();
      } catch {
        /* ignore */
      }
      continue;
    }
    if (!res.ok) throw new Error(`SoundCloud HTTP ${res.status}`);
    return res.json();
  }
  throw new Error('SoundCloud unauthorized');
}

function upscaleArt(url) {
  if (!url) return '';
  return String(url).replace(/-large\.(jpg|png|jpeg)$/i, '-t500x500.$1').replace(/-badge\.(jpg|png)$/i, '-t500x500.jpg');
}

/** SoundCloud track -> Cat Music track shape (played through the official SoundCloud widget). */
function fromSc(raw) {
  if (!raw || !raw.id || !raw.title) return null;
  if (raw.streamable === false) return null;
  if (raw.policy === 'SNIP' || raw.policy === 'BLOCK') return null;
  if (raw.access && raw.access !== 'playable') return null;
  const permalink = raw.permalink_url || '';
  if (!permalink) return null;
  return {
    id: `sc-${raw.id}`,
    title: raw.title,
    artist: raw.user?.username || raw.user?.full_name || 'SoundCloud',
    album: 'SoundCloud',
    artwork: upscaleArt(raw.artwork_url) || upscaleArt(raw.user?.avatar_url) || '',
    preview: '',
    previewStandard: '',
    quality: 'high',
    source: 'soundcloud',
    releaseDate: raw.display_date || raw.created_at || null,
    duration: raw.duration ? Math.round(raw.duration / 1000) : 0,
    explicit: raw.title?.toLowerCase().includes('explicit') || false,
    itunesId: null,
    deezerId: null,
    genre: raw.genre || '',
    videoOnly: false,
    videoId: null,
    scId: raw.id,
    scUrl: permalink,
    scFull: true,
    scPlaybackCount: raw.playback_count || 0,
  };
}

const searchCache = new Map(); // q|limit -> { at, tracks }
const matchCache = new Map(); // title|artist -> { at, match }
const TTL = 6 * 60 * 60 * 1000;
const MATCH_TTL = 12 * 60 * 60 * 1000;

function cacheSet(map, key, value, max = 1500) {
  map.set(key, value);
  if (map.size > max) {
    const first = map.keys().next().value;
    map.delete(first);
  }
}

/** Search SoundCloud for full tracks. */
export async function scSearch(q, limit = 24) {
  const query = String(q || '').trim().slice(0, 120);
  if (!query) return [];
  const key = `${query.toLowerCase()}|${limit}`;
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.tracks;
  try {
    const data = await scGet(`/search/tracks?q=${encodeURIComponent(query)}&limit=${Math.min(50, Math.max(1, limit))}&app_locale=en`);
    const tracks = (data?.collection || []).map(fromSc).filter(Boolean);
    cacheSet(searchCache, key, { at: Date.now(), tracks });
    return tracks;
  } catch (e) {
    console.warn('[soundcloud] search failed:', e.message);
    throw e;
  }
}

const NOISE = /\b(official|video|audio|lyrics?|visuali[sz]er|hd|hq|4k|explicit|remaster(ed)?|full song|prod\.?|by)\b/gi;

function titleKey(s) {
  return cleanText(String(s || '').replace(NOISE, ' '));
}

function scoreMatch(raw, wantTitle, wantArtist, wantDuration) {
  const dur = raw.duration ? raw.duration / 1000 : 0;
  if (dur < 45) return -99; // a snippet, not a full track
  const t = titleKey(raw.title);
  const wt = titleKey(wantTitle);
  let score = 0;
  if (!t || !wt) return -99;
  if (t === wt) score += 5;
  else if (t.startsWith(wt) || (t.includes(wt) && t.length <= wt.length + 28)) score += 3.5;
  else if (t.includes(wt)) score += 2;
  else if (wt.includes(t) && t.length >= Math.max(4, wt.length - 12)) score += 1.5;
  else return -99;

  const uploader = cleanText(raw.user?.username);
  const fullName = cleanText(raw.user?.full_name);
  const wa = cleanText(wantArtist);
  if (wa) {
    if (uploader === wa || fullName === wa) score += 4;
    else if (uploader.includes(wa) || wa.includes(uploader) || (fullName && (fullName.includes(wa) || wa.includes(fullName)))) score += 3;
    else score -= 0.5;
  }
  if (wantDuration > 0) {
    const diff = Math.abs(dur - wantDuration);
    if (diff <= 5) score += 4;
    else if (diff <= 15) score += 2.5;
    else if (diff <= 30) score += 1;
    else if (diff > 75) score -= 3;
  }
  const rawTitle = String(raw.title || '').toLowerCase();
  const wantLow = String(wantTitle || '').toLowerCase();
  if (/(remix|ریمیکس|slowed|sped up|nightcore|cover|karaoke|instrumental|mashup|8d)/i.test(rawTitle) && !/(remix|ریمیکس|slowed|sped up|nightcore|cover|karaoke|instrumental|mashup|8d)/i.test(wantLow)) score -= 2.5;
  if (raw.streamable && raw.policy !== 'SNIP') score += 1;
  if (raw.playback_count > 1000) score += 0.4;
  return score;
}

/** Find the best full-length SoundCloud upload for a catalog track (title + artist + duration). */
export async function scMatch({ title, artist, duration }) {
  const t = String(title || '').trim();
  const a = String(artist || '').trim();
  if (!t) return { match: null };
  const key = normKey(t, a);
  const hit = matchCache.get(key);
  if (hit && Date.now() - hit.at < MATCH_TTL) return { match: hit.match };
  const wantDur = Number(duration) || 0;
  const queries = [`${a} ${t}`.trim()];
  const shortTitle = t.replace(/\s*[([].*?[)\]]\s*/g, ' ').trim();
  if (shortTitle && shortTitle !== t) queries.push(`${a} ${shortTitle}`.trim());
  let best = null;
  try {
    for (const q of queries) {
      const data = await scGet(`/search/tracks?q=${encodeURIComponent(q.slice(0, 100))}&limit=12&app_locale=en`);
      for (const raw of data?.collection || []) {
        const sc = scoreMatch(raw, t, a, wantDur);
        if (!best || sc > best.score) best = { score: sc, raw };
      }
      if (best && best.score >= 9) break;
    }
    const match = best && best.score >= 5.5 ? fromSc(best.raw) : null;
    cacheSet(matchCache, key, { at: Date.now(), match }, 3000);
    if (!match) console.log(`[soundcloud] no full match for "${a} - ${t}" (best ${best ? best.score.toFixed(1) : 'none'})`);
    return { match };
  } catch (e) {
    console.warn('[soundcloud] match failed for', `${a} - ${t}:`, e.message);
    return { match: null };
  }
}

export async function scHealth() {
  try {
    const cid = await clientId();
    return { ok: !!cid, clientIdResolved: !!cid };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
