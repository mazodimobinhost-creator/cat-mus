// Lyrics from LRCLIB (synced LRC when available) + Persian translation of foreign lines via the free Google translate endpoint.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchJson } from './catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'lyrics-cache.json');
const TTL = 7 * 24 * 60 * 60 * 1000;
const UA = 'Mozilla/5.0 (compatible; CatMusic/1.0)';
const LRCLIB = 'https://lrclib.net/api';

const cache = new Map();
let saveTimer = null;

(function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const [k, v] of Object.entries(raw || {})) cache.set(k, v);
  } catch {
    /* none */
  }
})();
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const obj = Object.fromEntries(cache.entries());
      fs.writeFileSync(FILE, JSON.stringify(obj));
    } catch (e) {
      console.warn('[lyrics] cache save failed:', e.message);
    }
  }, 1500);
  saveTimer.unref?.();
}

const FA_RE = /[\u0600-\u06FF]/;
const AR_RE = /[\u0600-\u06FF\u0750-\u077F]/; // Arabic script includes Persian

function cleanTitle(title) {
  return String(title || '')
    .replace(/\s*[([].*?[)\]]\s*/g, ' ')
    .replace(/\s+(feat\.?|ft\.?|with)\s+.*$/i, '')
    .trim();
}
function cleanArtist(artist) {
  return String(artist || '')
    .split(/\s*(?:,|&|feat\.?|ft\.?|×|x)\s*/i)[0]
    .replace(/\s*-\s*Topic$/i, '')
    .trim();
}

/** Parse LRC text into [{time, text}] sorted by time. */
export function parseLrc(lrc) {
  const out = [];
  const lines = String(lrc || '').split(/\r?\n/);
  for (const line of lines) {
    const stamps = [...line.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    if (!stamps.length) continue;
    const text = line.replace(/\[[^\]]*\]/g, '').trim();
    for (const st of stamps) {
      const min = parseInt(st[1], 10);
      const sec = parseFloat(String(st[2]).replace(':', '.'));
      if (!Number.isFinite(min) || !Number.isFinite(sec)) continue;
      out.push({ time: min * 60 + sec, text });
    }
  }
  out.sort((a, b) => a.time - b.time);
  // Drop pure metadata lines like [00:00.00] 1 contributor... only when text is empty.
  const cleaned = out.filter((l, i) => l.text.length > 0 || i > 0);
  // If the first line has a big offset and is noise, keep it simple.
  return cleaned.filter((l) => l.text.length > 0);
}

function hasPersian(text) {
  return AR_RE.test(text);
}

async function translateChunk(text) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=fa&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`translate HTTP ${res.status}`);
  const data = await res.json();
  const segs = Array.isArray(data?.[0]) ? data[0] : [];
  return segs.map((s) => (Array.isArray(s) && typeof s[0] === 'string' ? s[0] : '')).join('');
}

/** Translate an array of lines to Persian in chunks; returns array aligned to input (or null on failure). */
async function translateLines(texts) {
  try {
    const out = new Array(texts.length).fill('');
    let i = 0;
    let guard = 0;
    while (i < texts.length && guard < 14) {
      guard += 1;
      const idx = [];
      let chunk = '';
      while (i < texts.length && chunk.length + texts[i].length < 900) {
        idx.push(i);
        chunk += (chunk ? '\n' : '') + texts[i];
        i += 1;
      }
      if (!idx.length) break;
      const translated = await translateChunk(chunk);
      const parts = translated.split(/\r?\n/);
      if (parts.length === idx.length) {
        idx.forEach((lineIdx, k) => {
          out[lineIdx] = parts[k].trim();
        });
      } else {
        // Fallback: single joined string spread on first line of the chunk.
        idx.forEach((lineIdx, k) => {
          out[lineIdx] = k === 0 ? translated.replace(/\s*\n\s*/g, ' ').trim() : '';
        });
      }
    }
    return out.some(Boolean) ? out : null;
  } catch (e) {
    console.warn('[lyrics] translation failed:', e.message);
    return null;
  }
}

async function findOnLrclib(artist, title, duration) {
  const a = cleanArtist(artist);
  const t = cleanTitle(title);
  const wantT = t.toLowerCase();
  const wantA = a.toLowerCase();
  let candidates = [];
  try {
    const data = await fetchJson(`${LRCLIB}/search?track_name=${encodeURIComponent(t)}&artist_name=${encodeURIComponent(a)}`, { timeout: 8000, headers: { 'User-Agent': UA } });
    if (Array.isArray(data)) candidates = data;
  } catch (e) {
    console.warn('[lyrics] lrclib search failed:', e.message);
  }
  if (!candidates.length) {
    try {
      const data = await fetchJson(`${LRCLIB}/search?q=${encodeURIComponent(`${a} ${t}`)}`, { timeout: 8000, headers: { 'User-Agent': UA } });
      if (Array.isArray(data)) candidates = data;
    } catch {
      /* ignore */
    }
  }
  if (!candidates.length) return null;
  const dur = Number(duration) || 0;
  let best = null;
  for (const c of candidates) {
    if (!c) continue;
    if (!c.syncedLyrics && !c.plainLyrics) continue;
    let score = 0;
    if (c.syncedLyrics) score += 3;
    if (c.plainLyrics) score += 1;
    const ct = String(c.trackName || c.name || '').toLowerCase();
    const ca = String(c.artistName || '').toLowerCase();
    if (ct === wantT) score += 3;
    else if (ct.includes(wantT) || wantT.includes(ct)) score += 1.5;
    if (ca.includes(wantA) || wantA.includes(ca)) score += 2.5;
    if (c.instrumental) score -= 2;
    if (dur && c.duration) {
      const diff = Math.abs(c.duration - dur);
      if (diff < 3) score += 2.5;
      else if (diff < 10) score += 1;
    }
    if (!best || score > best.score) best = { c, score };
  }
  return best && best.score >= 3 ? best.c : null;
}

function cacheKey(artist, title, duration) {
  return `${cleanArtist(artist).toLowerCase()}|${cleanTitle(title).toLowerCase()}|${Math.round((Number(duration) || 0) / 5) * 5}`;
}

export async function getLyrics(artist, title, duration) {
  if (!artist || !title) return null;
  const key = cacheKey(artist, title, duration);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  const found = await findOnLrclib(artist, title, duration);
  let data = null;
  if (found) {
    let lines;
    let synced = false;
    if (found.syncedLyrics) {
      const parsed = parseLrc(found.syncedLyrics);
      if (parsed.length >= 2) {
        lines = parsed;
        synced = true;
      }
    }
    if (!lines && found.plainLyrics) {
      lines = String(found.plainLyrics)
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((text) => ({ time: null, text }));
    }
    if (lines && lines.length) {
      let translation = null;
      const sample = lines.map((l) => l.text).join(' ');
      if (!hasPersian(sample)) {
        const tr = await translateLines(lines.map((l) => l.text));
        if (tr) translation = tr;
      }
      data = {
        synced,
        instrumental: !!found.instrumental,
        source: 'LRCLIB',
        lines: lines.map((l, i) => ({ time: l.time, text: l.text, tr: translation ? translation[i] || '' : '' })),
        translation: !!translation,
      };
    }
  }
  cache.set(key, { at: Date.now(), data });
  scheduleSave();
  return data;
}

export function warmNoop() {}
