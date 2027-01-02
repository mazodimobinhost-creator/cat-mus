// SoundCloud provider.
// - Search / matching uses the public SoundCloud API (public web-player client id read at runtime).
// - Many uploads expose a plain (non-encrypted) HLS or progressive transcoding: those are relayed
//   through this server and played by the app's OWN audio engine (hls.js / <audio>) so EQ, visualizer,
//   queue, mini player, MediaSession and background playback all work.
// - Label uploads that only expose DRM-encrypted HLS (Widevine/FairPlay) are never decrypted: they fall
//   back to the official SoundCloud widget (SoundCloud's own player) as a full-length fallback.
// - Nothing is downloaded to disk.
import { cleanText, normKey } from '../catalog.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const FALLBACK_CLIENT_ID = 'wWpjnJprPZHR7iMxKjkXiVEcOEGPrC6t';
const API = 'https://api-v2.soundcloud.com';

export const SC_PROXY_HOSTS = ['soundcloud.cloud', 'sndcdn.com', 'soundcloud.com'];

export function scHostAllowed(hostname) {
  const h = String(hostname || '').toLowerCase();
  return SC_PROXY_HOSTS.some((d) => h === d || h.endsWith(`.${d}`));
}

let clientCache = { id: '', at: 0 };
let clientJob = null;

async function refreshClientId() {
  try {
    const res = await fetch('https://soundcloud.com/', { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(8000) });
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

export async function clientId() {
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

let chain = Promise.resolve();
let lastCall = 0;
function throttled(fn) {
  const run = async () => {
    const wait = Math.max(0, 280 - (Date.now() - lastCall));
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
      fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', Origin: 'https://soundcloud.com' }, signal: AbortSignal.timeout(timeout) })
    );
    if (res.status === 401 || res.status === 403) {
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

/** Free (non-encrypted) transcodings of a raw SoundCloud track, best first. */
export function playableTranscodings(raw) {
  const list = raw?.media?.transcodings || [];
  const rank = { aac_160k: 4, aac_96k: 3, abr_sq: 2, mp3_160k: 4, mp3_128k: 3, mp3_64k: 2, aac_256k: 5 };
  return list
    .filter((t) => !t.snipped && (t.format?.protocol === 'hls' || t.format?.protocol === 'progressive'))
    .filter((t) => !/encrypted/i.test(t.format?.protocol || ''))
    .sort((a, b) => (rank[b.preset] || 0) - (rank[a.preset] || 0) || (b.format?.protocol === 'progressive' ? 1 : 0) - (a.format?.protocol === 'progressive' ? 1 : 0));
}

export function isPlayableRaw(raw) {
  return playableTranscodings(raw).length > 0;
}

/** SoundCloud track -> Cat Music track shape. */
export function fromSc(raw, { playable } = {}) {
  if (!raw || !raw.id || !raw.title) return null;
  if (raw.streamable === false) return null;
  if (raw.policy === 'SNIP' || raw.policy === 'BLOCK') return null;
  if (raw.access && raw.access !== 'playable') return null;
  const permalink = raw.permalink_url || '';
  if (!permalink) return null;
  const canStream = playable == null ? isPlayableRaw(raw) : playable;
  return {
    id: `sc-${raw.id}`,
    title: raw.title,
    artist: raw.user?.username || raw.user?.full_name || 'SoundCloud',
    uploader: raw.user?.username || '',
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
    scPlayable: canStream,
    scPlaybackCount: raw.playback_count || 0,
  };
}

const searchCache = new Map();
const matchCache = new Map();
const TTL = 6 * 60 * 60 * 1000;
const MATCH_TTL = 12 * 60 * 60 * 1000;

function cacheSet(map, key, value, max = 1500) {
  map.set(key, value);
  if (map.size > max) map.delete(map.keys().next().value);
}

export async function scSearch(q, limit = 24) {
  const query = String(q || '').trim().slice(0, 120);
  if (!query) return [];
  const key = `${query.toLowerCase()}|${limit}`;
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.tracks;
  try {
    const data = await scGet(`/search/tracks?q=${encodeURIComponent(query)}&limit=${Math.min(50, Math.max(1, limit))}&app_locale=en`);
    const tracks = (data?.collection || []).map((r) => fromSc(r)).filter(Boolean);
    cacheSet(searchCache, key, { at: Date.now(), tracks });
    return tracks;
  } catch (e) {
    console.warn('[soundcloud] search failed:', e.message);
    throw e;
  }
}

const NOISE = /\b(official|video|audio|lyrics?|visuali[sz]er|hd|hq|4k|explicit|remaster(ed)?|full song|prod\.?|by)\b/gi;

// ---------- SoundCloud users (artist pages for artists that are not in the seed / iTunes / Deezer) ----------
const scNorm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u064A\u0649]/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9')
    .replace(/[\u2019'`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** True when every word of one candidate name is a whole word in the text. */
function scNameHit(text, candidates) {
  const hay = scNorm(text);
  if (!hay) return false;
  const hw = hay.split(' ').filter(Boolean);
  return candidates.some((c) => {
    const words = scNorm(c).split(' ').filter(Boolean);
    return words.length > 0 && words.every((w) => hw.includes(w));
  });
}

/** SoundCloud user search: [{ id, username, fullName, permalinkUrl, avatarUrl, followers }]. */
export async function scSearchUsers(q, limit = 8) {
  const query = String(q || '').trim().slice(0, 120);
  if (!query) return [];
  const key = `users:${query.toLowerCase()}|${limit}`;
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.users;
  try {
    const data = await scGet(`/search/users?q=${encodeURIComponent(query)}&limit=${Math.min(25, Math.max(1, limit))}&app_locale=en`);
    const users = (data?.collection || [])
      .filter((u) => u && u.id && u.username)
      .map((u) => ({
        id: u.id,
        username: u.username,
        fullName: u.full_name || '',
        permalinkUrl: u.permalink_url || '',
        avatarUrl: upscaleArt(u.avatar_url) || '',
        followers: u.followers_count || 0,
      }));
    cacheSet(searchCache, key, { at: Date.now(), users });
    return users;
  } catch (e) {
    console.warn('[soundcloud] user search failed:', e.message);
    return [];
  }
}

/** Raw user profile + uploads (up to `limit` playable tracks). */
export async function scUser(userId, limit = 100) {
  const id = String(userId || '').replace(/^sc:artist:/, '');
  if (!/^\d+$/.test(id)) return null;
  try {
    const [u, tr] = await Promise.all([
      scGet(`/users/${id}`).catch(() => null),
      scGet(`/users/${id}/tracks?limit=${Math.min(100, Math.max(1, limit))}&app_locale=en`).catch(() => null),
    ]);
    if (!u || !u.id) return null;
    const tracks = (tr?.collection || []).map((r) => fromSc(r)).filter(Boolean);
    return {
      user: {
        id: u.id,
        username: u.username || '',
        fullName: u.full_name || '',
        permalinkUrl: u.permalink_url || '',
        avatarUrl: upscaleArt(u.avatar_url) || '',
        followers: u.followers_count || 0,
      },
      tracks,
    };
  } catch (e) {
    console.warn('[soundcloud] user fetch failed:', e.message);
    return null;
  }
}

const SC_JUNK = /\b(type beat|instrumental|karaoke|reaction|mashup|mixtape|compilation|best of|podcast|slowed|sped up|nightcore|8d|bass boosted|cover)\b|کاور|میکس ?خفن|تک ?آهنگ|گلچین/i;

/**
 * Best SoundCloud artist for a name (Persian or Latin): searches users in every alias, picks the
 * user whose name matches and who has real uploads, and falls back to matching track uploads.
 * Returns { user, tracks } or null when SoundCloud has nothing.
 */
export async function scArtist(name, { aliases = [] } = {}) {
  const terms = [];
  for (const v of [name, ...aliases]) {
    const s = String(v || '').trim();
    if (s && !terms.some((x) => x.toLowerCase() === s.toLowerCase())) terms.push(s);
  }
  if (!terms.length) return null;
  const users = new Map();
  for (const t of terms.slice(0, 3)) {
    for (const u of await scSearchUsers(t, 10)) {
      if (scNameHit(u.username, terms) || (u.fullName && scNameHit(u.fullName, terms))) {
        const prev = users.get(u.id);
        if (!prev || (u.followers || 0) > (prev.followers || 0)) users.set(u.id, u);
      }
    }
  }
  const ranked = [...users.values()].sort((a, b) => (b.followers || 0) - (a.followers || 0)).slice(0, 3);
  let best = null;
  for (const u of ranked) {
    const prof = await scUser(u.id, 100);
    if (!prof || !prof.tracks.length) continue;
    const owned = prof.tracks.filter((t) => scNameHit(t.artist, terms) || scNameHit(t.uploader || '', terms) || scNameHit(t.title, terms) || !SC_JUNK.test(t.title)).length;
    const score = prof.tracks.length * 2 + owned + Math.log10(Math.max(10, u.followers || 0));
    if (!best || score > best.score) best = { score, user: prof.user, tracks: prof.tracks };
  }
  if (best) return { user: best.user, tracks: best.tracks };
  // Fallback: uploads that mention the artist in the title or come from a matching uploader.
  const seen = new Set();
  const tracks = [];
  for (const t of terms.slice(0, 2)) {
    const list = await scSearch(t, 40).catch(() => []);
    for (const tr of list) {
      if (!tr || seen.has(tr.id)) continue;
      const byUser = scNameHit(tr.uploader || tr.artist, terms);
      const byTitle = scNameHit(tr.title, terms) && !SC_JUNK.test(tr.title);
      if (!byUser && !byTitle) continue;
      seen.add(tr.id);
      tracks.push(tr);
    }
  }
  if (!tracks.length) return null;
  const counts = new Map();
  for (const t of tracks) counts.set(t.artist, (counts.get(t.artist) || 0) + 1);
  const topUploader = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  const matchedUser = [...users.values()].find((u) => u.username === topUploader) || null;
  const user = matchedUser
    ? { id: matchedUser.id, username: matchedUser.username, fullName: matchedUser.fullName, permalinkUrl: matchedUser.permalinkUrl, avatarUrl: matchedUser.avatarUrl, followers: matchedUser.followers }
    : { id: '', username: topUploader || terms[0], fullName: '', permalinkUrl: '', avatarUrl: '', followers: 0 };
  return { user, tracks };
}
function titleKey(s) {
  return cleanText(String(s || '').replace(NOISE, ' '));
}

function scoreMatch(raw, wantTitle, wantArtist, wantDuration) {
  const out = { score: -99, artistOk: false };
  const dur = raw.duration ? raw.duration / 1000 : 0;
  // Skip 30-second preview clips and snips, but keep short real tracks (skits, interludes).
  if (dur > 0 && dur < 25) return out;
  const t = titleKey(raw.title);
  const wt = titleKey(wantTitle);
  let score = 0;
  if (!t || !wt) return out;
  if (t === wt) score += 5;
  else if (t.startsWith(wt) || (t.includes(wt) && t.length <= wt.length + 28)) score += 3.5;
  else if (t.includes(wt)) score += 2;
  else if (wt.includes(t) && t.length >= Math.max(4, wt.length - 12)) score += 1.5;
  else return out;

  const uploader = cleanText(raw.user?.username);
  const fullName = cleanText(raw.user?.full_name);
  const wa = cleanText(wantArtist);
  let artistOk = false;
  if (wa) {
    if (uploader === wa || fullName === wa) {
      score += 4;
      artistOk = true;
    } else if (uploader.includes(wa) || wa.includes(uploader) || (fullName && (fullName.includes(wa) || wa.includes(fullName)))) {
      score += 3;
      artistOk = uploader.length > 2 && (uploader.includes(wa) || wa.includes(uploader));
    } else score -= 0.5;
  } else artistOk = true;
  // Fan channels upload as "Artist - Song" instead of using the artist's account.
  // When the upload title itself names the wanted artist, treat it as that artist's track.
  if (wa && !artistOk) {
    const rt = titleKey(raw.title);
    if (rt.includes(wa)) {
      score += 5;
      artistOk = true;
    }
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
  const variantRe = /(remix|ریمیکس|slowed|sped up|nightcore|cover|karaoke|instrumental|mashup|8d|bootleg|techno|flip|rework|edit|live)/i;
  if (variantRe.test(rawTitle) && !variantRe.test(wantLow)) score -= 2.5;
  // Covers/karaoke/instrumental versions are not the original recording: reject them for original requests.
  if (/\b(cover|karaoke|instrumental|tribute|bootleg)\b|کاور/i.test(rawTitle) && !/\b(cover|karaoke|instrumental|bootleg)\b|کاور/i.test(wantLow)) score -= 4;
  if (/\b(sped up|speed up|slowed|nightcore|tik ?tok|8d|lofi|live|techno|flip|rework|edit)\b/i.test(rawTitle) && !/\b(sped up|speed up|slowed|nightcore|8d|lofi|live|techno|flip|rework|edit)\b/i.test(wantLow)) score -= 3;
  if (raw.streamable && raw.policy !== 'SNIP') score += 1;
  if (raw.playback_count > 1000) score += 0.4;
  out.score = score;
  out.artistOk = artistOk;
  return out;
}

/**
 * Find full-length SoundCloud uploads for a catalog track.
 * Returns { match, widget, candidates }:
 *  - match: best upload with a FREE (non-encrypted) stream -> plays in the app's own engine.
 *  - widget: best upload overall when it is DRM-only -> full playback via SoundCloud's own widget.
 */
export async function scMatch({ title, artist, duration }) {
  const t = String(title || '').trim();
  const a = String(artist || '').trim();
  if (!t) return { match: null, widget: null };
  const key = normKey(t, a);
  const hit = matchCache.get(key);
  if (hit && Date.now() - hit.at < MATCH_TTL) return hit;
  const wantDur = Number(duration) || 0;
  const queries = [`${a} ${t}`.trim()];
  const shortTitle = t.replace(/\s*[([].*?[)\]]\s*/g, ' ').trim();
  if (shortTitle && shortTitle !== t) queries.push(`${a} ${shortTitle}`.trim());
  const scored = [];
  try {
    for (const q of queries) {
      const data = await scGet(`/search/tracks?q=${encodeURIComponent(q.slice(0, 100))}&limit=16&app_locale=en`);
      for (const raw of data?.collection || []) {
        const sc = scoreMatch(raw, t, a, wantDur);
        if (sc.score >= 5.5) scored.push({ score: sc.score, artistOk: sc.artistOk, raw });
      }
      if (scored.some((s) => s.score >= 9 && s.artistOk)) break;
    }
    scored.sort((x, y) => y.score - x.score);
    // Own-engine (free stream) only when the uploader is the artist or clearly the artist's channel.
    const bestPlayable = scored.find((s) => (s.artistOk || s.score >= 8.5) && isPlayableRaw(s.raw));
    const bestAny = scored[0];
    const match = bestPlayable ? fromSc(bestPlayable.raw, { playable: true }) : null;
    const widget = !bestPlayable && bestAny ? fromSc(bestAny.raw, { playable: false }) : null;
    const out = { at: Date.now(), match, widget };
    cacheSet(matchCache, key, out, 3000);
    if (!match && !widget) console.log(`[soundcloud] no full match for "${a} - ${t}"`);
    return out;
  } catch (e) {
    console.warn('[soundcloud] match failed for', `${a} - ${t}:`, e.message);
    return { match: null, widget: null };
  }
}

const streamCache = new Map(); // trackId -> { at, info }
const STREAM_TTL = 8 * 60 * 1000;

/** Resolve a SoundCloud track id to a free stream URL (plain HLS or progressive). Throws code 'drm_only'. */
export async function resolveStream(trackId) {
  const id = String(trackId || '').replace(/^sc-/, '');
  if (!/^\d+$/.test(id)) throw Object.assign(new Error('bad_track'), { code: 'bad_track' });
  const hit = streamCache.get(id);
  if (hit && Date.now() - hit.at < STREAM_TTL) return hit.info;
  const raw = await scGet(`/tracks/${id}`);
  if (!raw || !raw.id) throw Object.assign(new Error('not_found'), { code: 'not_found' });
  const trs = playableTranscodings(raw);
  if (!trs.length) {
    const enc = (raw.media?.transcodings || []).some((t) => /encrypted/i.test(t.format?.protocol || ''));
    throw Object.assign(new Error(enc ? 'drm_only' : 'no_stream'), { code: enc ? 'drm_only' : 'no_stream' });
  }
  const cid = await clientId();
  let lastErr = null;
  for (const tr of trs) {
    try {
      const url = `${tr.url}${tr.url.includes('?') ? '&' : '?'}client_id=${cid}`;
      const res = await throttled(() =>
        fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', Origin: 'https://soundcloud.com', Referer: 'https://soundcloud.com/' }, signal: AbortSignal.timeout(9000) })
      );
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      if (!data?.url) {
        lastErr = new Error('no_url');
        continue;
      }
      const info = {
        trackId: id,
        kind: tr.format.protocol === 'progressive' ? 'progressive' : 'hls',
        preset: tr.preset,
        quality: tr.preset || 'aac',
        url: data.url,
        duration: Math.round((raw.duration || 0) / 1000),
        license: raw.license || 'all-rights-reserved',
        policy: raw.policy || '',
        title: raw.title || '',
        artist: raw.user?.username || '',
        artwork: upscaleArt(raw.artwork_url) || upscaleArt(raw.user?.avatar_url) || '',
        scUrl: raw.permalink_url || '',
      };
      streamCache.set(id, { at: Date.now(), info });
      return info;
    } catch (e) {
      lastErr = e;
    }
  }
  throw Object.assign(new Error(lastErr?.message || 'resolve_failed'), { code: 'resolve_failed' });
}

/** Rewrite an HLS playlist so every URI goes through our same-origin proxy. */
export function rewriteM3u8(text, baseUrl, proxyPath = '/api/sc/proxy') {
  const abs = (u) => {
    try {
      return new URL(u, baseUrl).href;
    } catch {
      return u;
    }
  };
  const wrap = (u) => `${proxyPath}?u=${encodeURIComponent(abs(u))}`;
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => {
      const s = line.trim();
      if (!s) return line;
      if (s.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_, u) => `URI="${wrap(u)}"`);
      }
      return wrap(s);
    })
    .join('\n');
}

export async function scHealth() {
  try {
    const cid = await clientId();
    return { ok: !!cid, clientIdResolved: !!cid };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
