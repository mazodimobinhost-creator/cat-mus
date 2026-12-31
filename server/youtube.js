// YouTube search without an API key: reads the public results page, scores the
// matches for an "official video" and keeps only embeddable videos (oEmbed check).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanText } from './catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_FILE = path.resolve(__dirname, '..', 'data', 'video-cache.json');
const TTL = 7 * 24 * 60 * 60 * 1000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// key -> { at, data: { videoId, candidates } | null }
const cache = new Map();
let saveTimer = null;

(function loadCache() {
  try {
    const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    for (const [k, v] of Object.entries(raw || {})) cache.set(k, v);
  } catch {
    /* no cache yet */
  }
})();

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
      const obj = Object.fromEntries(cache.entries());
      fs.writeFileSync(CACHE_FILE, JSON.stringify(obj));
    } catch (e) {
      console.warn('[video] cache save failed:', e.message);
    }
  }, 1500);
  saveTimer.unref?.();
}

function unescapeJson(s) {
  try {
    return JSON.parse(`"${s}"`);
  } catch {
    return s;
  }
}

function parseLength(text) {
  if (!text) return 0;
  const parts = text.split(':').map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** Extract videoRenderer entries from the YouTube results HTML. */
export function parseSearchResults(html) {
  const out = [];
  const seen = new Set();
  const re = /"videoRenderer":\{"videoId":"([\w-]{11})"/g;
  let m;
  while ((m = re.exec(html))) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const chunk = html.slice(m.index, m.index + 6000);
    const titleM = chunk.match(/"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/);
    const ownerM = chunk.match(/"ownerText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/);
    const lenIdx = chunk.indexOf('"lengthText"');
    const lenM = lenIdx >= 0 ? chunk.slice(lenIdx, lenIdx + 260).match(/"simpleText":"(\d+(?::\d+)+)"/) : null;
    const title = titleM ? unescapeJson(titleM[1]) : '';
    const channel = ownerM ? unescapeJson(ownerM[1]) : '';
    const lengthText = lenM ? lenM[1] : '';
    out.push({ videoId: id, title, channel, length: parseLength(lengthText), lengthText });
    if (out.length >= 25) break;
  }
  return out;
}

function scoreCandidate(c, artist, title) {
  const t = (c.title || '').toLowerCase();
  const ch = (c.channel || '').toLowerCase();
  const aWords = cleanText(artist).split(' ').filter((w) => w.length > 1);
  const tWords = cleanText(title).split(' ').filter((w) => w.length > 1);
  let score = 0;
  const cleanArtist = cleanText(artist);
  const cleanChannel = cleanText(c.channel || '');
  // The channel is the strongest signal of an official upload.
  if (aWords.some((w) => ch.includes(w))) score += 6;
  if (cleanChannel === cleanArtist) score += 3;
  else if (ch.includes('vevo') || ch.includes('topic') || ch.includes('official')) score += 2;
  else score -= 2;
  if (aWords.some((w) => t.includes(w))) score += 3;
  if (tWords.length && tWords.every((w) => t.includes(w))) score += 2;
  const expected = cleanText(artist).length + cleanText(title).length;
  if (expected > 0 && t.length > expected + 42) score -= 2;
  if ((t.match(/oficial|official/g) || []).length > 1) score -= 1.5;
  if (t.includes('official video') || t.includes('official music video')) score += 3;
  else if (t.includes('official')) score += 1.5;
  if (t.includes('music video')) score += 1;
  if (t.includes('audio')) score -= 0.5;
  if (t.includes('live')) score -= 2;
  if (t.includes('cover')) score -= 4;
  if (t.includes('remix') || t.includes('mashup')) score -= 2.5;
  if (t.includes('lyric')) score -= 1.5;
  if (t.includes('reaction')) score -= 5;
  if (t.includes('karaoke') || t.includes('instrumental')) score -= 4;
  if (t.includes('slowed') || t.includes('nightcore') || t.includes('sped up')) score -= 3;
  if (t.includes('teaser') || t.includes('trailer') || t.includes('interview')) score -= 4;
  if (t.includes('#shorts') || c.length < 50) score -= 8;
  if (c.length >= 75 && c.length <= 900) score += 2;
  else if (c.length > 900) score -= 1.5;
  return score;
}

async function isEmbeddable(videoId) {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      { signal: AbortSignal.timeout(6000), headers: { 'User-Agent': UA } }
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function searchYouTube(artist, title) {
  const base = String(title || '').replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ').trim() || title;
  const q = `${artist} ${base} official video`;
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=en&gl=US&sp=EgIQAQ%3D%3D`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(9000),
    headers: {
      'User-Agent': UA,
      'Accept-Language': 'en-US,en;q=0.9',
      Accept: 'text/html,application/xhtml+xml',
    },
  });
  if (!res.ok) throw new Error(`YouTube HTTP ${res.status}`);
  const html = await res.text();
  const parsed = parseSearchResults(html);
  if (!parsed.length) return [];
  const ranked = parsed
    .map((c) => ({ ...c, score: scoreCandidate(c, artist, title) }))
    .filter((c) => c.length >= 40)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  // Check embeddability of the best candidates in parallel, then keep the ranked order.
  const checks = await Promise.all(ranked.map((c) => isEmbeddable(c.videoId)));
  return ranked
    .filter((_, i) => checks[i])
    .slice(0, 3)
    .map((c) => ({ videoId: c.videoId, title: c.title, channel: c.channel, length: c.length }));
}

function cacheKey(artist, title) {
  return `${cleanText(artist)}|${cleanText(title)}`;
}

/** Find up to 3 embeddable video candidates for a track (cached 7 days, in memory + data/video-cache.json). */
export async function findVideos(artist, title) {
  const key = cacheKey(artist, title);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  let data = null;
  try {
    const candidates = await searchYouTube(artist, title);
    data = candidates.length ? { videoId: candidates[0].videoId, candidates } : null;
  } catch (e) {
    console.warn('[video] search failed:', e.message);
    return hit ? hit.data : null;
  }
  cache.set(key, { at: Date.now(), data });
  scheduleSave();
  return data;
}

/** Batch availability check for track lists: returns [{ key, videoId|null }]. */
export async function checkVideos(items) {
  const list = (Array.isArray(items) ? items : []).slice(0, 16);
  const out = new Array(list.length);
  let next = 0;
  async function worker() {
    while (next < list.length) {
      const i = next++;
      const it = list[i] || {};
      const data = await findVideos(String(it.artist || ''), String(it.title || ''));
      out[i] = { key: it.key, videoId: data?.videoId || null };
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
  return out.filter((x) => x && x.key);
}

export function cachedVideo(artist, title) {
  const hit = cache.get(cacheKey(artist, title));
  return hit?.data?.videoId || null;
}

// ---- Free-form video/music list search (used for remixes, trends, links) ----
const listCache = new Map(); // query -> { at, items }
const LIST_TTL = 3 * 60 * 60 * 1000;

async function fetchSearchPage(query, { region = 'US', lang = 'en' } = {}) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=${lang}&gl=${region}&sp=EgIQAQ%3D%3D`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(9000),
    headers: {
      'User-Agent': UA,
      'Accept-Language': lang === 'fa' ? 'fa-IR,fa;q=0.9,en;q=0.8' : 'en-US,en;q=0.9',
      Accept: 'text/html,application/xhtml+xml',
    },
  });
  if (!res.ok) throw new Error(`YouTube HTTP ${res.status}`);
  return res.text();
}

/**
 * Search YouTube for a free-form query (no artist/title scoring).
 * Returns up to `limit` embeddable videos with length between minLen and maxLen.
 */
export async function searchVideoList(query, { limit = 4, minLen = 45, maxLen = 1500, region = 'US', lang = 'en' } = {}) {
  const q = String(query || '').trim().slice(0, 140);
  if (!q) return [];
  const key = `${q}|${region}|${lang}`;
  const hit = listCache.get(key);
  if (hit && Date.now() - hit.at < LIST_TTL) return hit.items.slice(0, limit);
  let items = [];
  try {
    const html = await fetchSearchPage(q, { region, lang });
    const parsed = parseSearchResults(html)
      .filter((c) => c.length >= minLen && c.length <= maxLen && !/#shorts/i.test(c.title))
      .slice(0, 6);
    if (parsed.length) {
      const checks = await Promise.all(parsed.map((c) => isEmbeddable(c.videoId)));
      items = parsed.filter((_, i) => checks[i]).map((c) => ({ videoId: c.videoId, title: c.title, channel: c.channel, length: c.length }));
    }
  } catch (e) {
    console.warn('[yt] list search failed:', e.message);
    if (hit) return hit.items.slice(0, limit);
    return [];
  }
  listCache.set(key, { at: Date.now(), items });
  return items.slice(0, limit);
}

/** Video metadata via the public oEmbed endpoint (title, author, thumbnail). */
export async function videoOEmbed(videoId) {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`, {
      signal: AbortSignal.timeout(6000),
      headers: { 'User-Agent': UA },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
