// API layer. In the hosted app every call goes to the same-origin server.
// In the single-file build (__CAT_SINGLE__) calls need a configured server base URL;
// without one we run in "no-server" mode and fall back to the public iTunes Search API.
import { cleanText, normKey } from './utils.js';
import { seedSearch, findSeedArtist, seedArtistProfile, findSeedAlbum, aliasNames, normText, tokenMatch } from './seed.js';

const API_LS = 'catmusic.apiBase.v1';
const RELAY_LS = 'catmusic.relayBase.v1';

export const SINGLE_BUILD = typeof __CAT_SINGLE__ !== 'undefined' ? !!__CAT_SINGLE__ : false;

export function isSingleBuild() {
  return SINGLE_BUILD;
}
export function getApiBase() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('api');
    if (fromUrl) return fromUrl.replace(/\/+$/, '');
    const v = localStorage.getItem(API_LS);
    if (v) return String(v).replace(/\/+$/, '');
  } catch {
    /* ignore */
  }
  // Single-file build / Android APK: the baked relay is also the default server address,
  // so search, artist pages, remixes and full tracks work out of the box.
  if (SINGLE_BUILD) return bakedRelay().replace(/\/+$/, '');
  return '';
}
export function setApiBase(value) {
  try {
    const v = String(value || '').trim().replace(/\/+$/, '');
    if (v && !/^https?:\/\//i.test(v)) return false;
    if (v) localStorage.setItem(API_LS, v);
    else localStorage.removeItem(API_LS);
    return true;
  } catch {
    return false;
  }
}
/** True when this is the single-file build and no server address is configured. */
export function serverlessMode() {
  return SINGLE_BUILD && !getApiBase();
}
/** Accounts are device-local in the single-file build / Android APK (no cookies across origins). */
export function deviceAccountsMode() {
  return SINGLE_BUILD;
}
function apiUrl(path) {
  const base = SINGLE_BUILD ? getApiBase() : '';
  return base ? base + path : path;
}

function bakedRelay() {
  try {
    return typeof __CAT_RELAY__ !== 'undefined' ? String(__CAT_RELAY__ || '') : '';
  } catch {
    return '';
  }
}
/**
 * Relay base: the server that resolves full audio streams, stream proxy and video lookups.
 * Order: ?relay= URL parameter -> relay saved in Settings -> server address from Settings
 * -> relay baked in at build time (CAT_RELAY_URL). Empty = same origin (hosted app).
 */
export function getRelayBase() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('relay');
    if (fromUrl) return fromUrl.replace(/\/+$/, '');
    const v = localStorage.getItem(RELAY_LS);
    if (v) return String(v).replace(/\/+$/, '');
  } catch {
    /* ignore */
  }
  return getApiBase() || bakedRelay().replace(/\/+$/, '');
}
export function setRelayBase(value) {
  try {
    const v = String(value || '').trim().replace(/\/+$/, '');
    if (v && !/^https?:\/\//i.test(v)) return false;
    if (v) localStorage.setItem(RELAY_LS, v);
    else localStorage.removeItem(RELAY_LS);
    return true;
  } catch {
    return false;
  }
}
/** True there is a server/relay configured for single-file builds. */
export function hasRelay() {
  return !SINGLE_BUILD || !!getRelayBase();
}
function relayUrl(path) {
  if (!SINGLE_BUILD) return path;
  const base = getRelayBase();
  return base ? base + path : path;
}

export function serverNeededError() {
  const e = new Error('This feature needs the Cat Music server.');
  e.serverNeeded = true;
  return e;
}

async function json(url, opts, relay = false) {
  let res;
  try {
    res = await fetch(relay ? relayUrl(url) : apiUrl(url), opts);
  } catch (e) {
    const err = new Error('network');
    err.code = 'network';
    err.network = true;
    throw err;
  }
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    let code = null;
    try {
      const body = await res.json();
      if (body?.code) code = body.code;
      const text = body?.error || body?.message;
      if (text && text !== 'server_error') msg = text;
    } catch {
      /* ignore */
    }
    const err = new Error(msg);
    err.status = res.status;
    err.code = code;
    throw err;
  }
  return res.json();
}

const post = (url, body, relay = false) => json(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }, relay);

// ---------- small localStorage cache (instant repeat opens) ----------
const CACHE_PREFIX = 'catmusic.cache.v3:';
function cacheGet(key, ttl) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o || typeof o.at !== 'number' || Date.now() - o.at > ttl) return null;
    return o.v;
  } catch {
    return null;
  }
}
function cacheSet(key, value) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), v: value }));
    // keep the cache small: drop old keys when there are too many
    if (localStorage.length > 220) {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(CACHE_PREFIX)) keys.push(k);
      }
      if (keys.length > 120) keys.slice(0, keys.length - 100).forEach((k) => localStorage.removeItem(k));
    }
  } catch {
    /* quota / private mode */
  }
  return value;
}

/** True when `text` contains every word of at least one candidate name (typed or alias). */
function matchesNames(text, names) {
  const hay = normText(text);
  if (!hay) return false;
  return names.some((n) => {
    const words = normText(n).split(' ').filter(Boolean);
    return words.length > 0 && words.every((w) => hay.includes(w));
  });
}
function isExactName(text, names) {
  const t = normText(text);
  return names.some((n) => normText(n) === t);
}

// ---------- direct iTunes fallback (works from a plain file, CORS-enabled) ----------
const ITUNES = 'https://itunes.apple.com';

function mapItunes(raw) {
  if (!raw || !raw.trackId || raw.kind !== 'song') return null;
  const art = raw.artworkUrl100 ? String(raw.artworkUrl100).replace('100x100bb', '600x600bb').replace('100x100', '600x600') : '';
  return {
    id: `it-${raw.trackId}`,
    title: raw.trackName || '',
    artist: raw.artistName || '',
    album: raw.collectionName || '',
    artwork: art,
    preview: raw.previewUrl || '',
    previewStandard: '',
    quality: 'high',
    source: 'itunes',
    releaseDate: raw.releaseDate || null,
    duration: raw.trackTimeMillis ? Math.round(raw.trackTimeMillis / 1000) : 0,
    explicit: raw.trackExplicitness === 'explicit',
    itunesId: raw.trackId,
    deezerId: null,
    genre: raw.primaryGenreName || '',
    videoOnly: false,
    videoId: null,
  };
}

// ---------- Deezer direct fallback via JSONP (Deezer has no CORS headers; JSONP works from the web and the APK) ----------
const DEEZER = 'https://api.deezer.com';
let dzSeq = 0;
function deezerJsonp(path, timeoutMs = 7000) {
  return new Promise((resolve) => {
    try {
      if (typeof document === 'undefined') return resolve(null);
      const cb = `__catDz${Date.now()}_${++dzSeq}`;
      const s = document.createElement('script');
      let done = false;
      let timer = null;
      const finish = (v) => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        try { delete window[cb]; } catch { window[cb] = undefined; }
        try { s.remove(); } catch { /* ignore */ }
        resolve(v);
      };
      window[cb] = (d) => finish(d);
      s.onerror = () => finish(null);
      timer = setTimeout(() => finish(null), timeoutMs);
      s.async = true;
      s.src = `${DEEZER}${path}${path.includes('?') ? '&' : '?'}output=jsonp&callback=${cb}`;
      (document.head || document.documentElement).appendChild(s);
    } catch {
      resolve(null);
    }
  });
}
function mapDzArtist(a) {
  if (!a || !a.id || !a.name) return null;
  return { id: `dz:artist:${a.id}`, kind: 'artist', name: a.name, artwork: a.picture_xl || a.picture_big || a.picture_medium || '', genre: '', source: 'deezer', providerId: String(a.id) };
}
function mapDzAlbum(a) {
  if (!a || !a.id || !a.title) return null;
  return {
    id: `dz:album:${a.id}`,
    kind: 'album',
    title: a.title,
    artist: a.artist?.name || '',
    artwork: a.cover_xl || a.cover_big || a.cover_medium || '',
    releaseDate: a.release_date || null,
    trackCount: a.nb_tracks || 0,
    type: a.record_type === 'single' ? 'single' : 'album',
    source: 'deezer',
    providerId: String(a.id),
  };
}
function mapDzTrack(t) {
  if (!t || !t.id || !t.title) return null;
  const art = t.album?.cover_xl || t.album?.cover_big || t.album?.cover_medium || '';
  return {
    id: `dz-${t.id}`,
    title: t.title,
    artist: t.artist?.name || '',
    album: t.album?.title || '',
    artwork: art,
    preview: t.preview || '',
    previewStandard: '',
    quality: 'high',
    source: 'deezer',
    releaseDate: null,
    duration: t.duration || 0,
    explicit: !!t.explicit_lyrics,
    itunesId: null,
    deezerId: String(t.id),
    albumId: t.album?.id ? `dz:album:${t.album.id}` : null,
    genre: '',
    videoOnly: false,
    videoId: null,
  };
}
function dzSearchAll(term, signal) {
  const q = encodeURIComponent(term);
  return Promise.all([
    deezerJsonp(`/search/artist?q=${q}&limit=10`).then((d) => (d?.data || []).map(mapDzArtist).filter(Boolean)),
    deezerJsonp(`/search/album?q=${q}&limit=10`).then((d) => (d?.data || []).map(mapDzAlbum).filter(Boolean)),
    deezerJsonp(`/search?q=${q}&limit=30`).then((d) => (d?.data || []).map(mapDzTrack).filter(Boolean)),
  ]).catch(() => [[], [], []]);
}

async function itunesSearch(term, limit = 30, signal) {
  const url = `${ITUNES}/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=${Math.min(80, limit * 2)}&country=US`;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`iTunes HTTP ${r.status}`);
  const data = await r.json();
  const out = [];
  const seen = new Set();
  for (const raw of data?.results || []) {
    const t = mapItunes(raw);
    if (!t || !t.preview || seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}

const REMIX_SUFFIXES = ['remix', 'ریمیکس', 'bootleg', 'slowed + reverb', 'sped up', 'cover'];
const REMIX_HINT = /remix|ریمیکس|bootleg|slowed|sped\s?up|cover|version|میکس|reverb/i;

async function itunesRemixes(q, signal) {
  const base = cleanText(q);
  const jobs = REMIX_SUFFIXES.map((s) => itunesSearch(`${q} ${s}`, 10, signal).catch(() => []));
  const lists = await Promise.all(jobs);
  const out = [];
  const seen = new Set();
  for (const t of lists.flat()) {
    if (seen.has(t.id)) continue;
    const titleKey = cleanText(t.title);
    const looksRemix = REMIX_HINT.test(t.title) || REMIX_HINT.test(t.album || '');
    if (!looksRemix && titleKey === base) continue;
    seen.add(t.id);
    out.push({ ...t, trendSource: 'remix' });
  }
  return out.sort((a, b) => (REMIX_HINT.test(b.title) ? 1 : 0) - (REMIX_HINT.test(a.title) ? 1 : 0)).slice(0, 40);
}

// ---------- Catalog ----------
export function searchTracks(q, signal, limit = 60) {
  if (serverlessMode()) return itunesSearch(q, Math.min(100, limit), signal).then((tracks) => ({ query: q, tracks: filterMatches(tracks, q) }));
  return json(`/api/search?q=${encodeURIComponent(q)}&limit=${Math.min(100, limit)}`, { signal });
}

// Serverless filter: keep only real matches (every query word in title/artist/album).
function filterMatches(tracks, q) {
  const tokens = cleanText(q).split(' ').filter(Boolean);
  if (!tokens.length) return tracks;
  return tracks.filter((t) => {
    const hay = `${cleanText(t.title)} ${cleanText(t.artist)} ${cleanText(t.album || '')}`;
    return tokens.every((tok) => hay.includes(tok));
  });
}

// ---------- SoundCloud full-length tracks (needs the Cat Music server: SoundCloud API has no CORS) ----------
export function scMatchTrack(track) {
  if (serverlessMode()) return Promise.reject(serverNeededError());
  const u = `/api/sc/match?title=${encodeURIComponent(track.title || '')}&artist=${encodeURIComponent(track.artist || '')}&duration=${encodeURIComponent(Math.round(Number(track.duration) || 0))}`;
  return json(u);
}
export function scSearchTracks(q, limit = 24) {
  if (serverlessMode()) return needsServer();
  return json(`/api/sc/search?q=${encodeURIComponent(q)}&limit=${encodeURIComponent(limit)}`);
}

// ---------- Artist discography ----------
function sameArtist(a, b) {
  const ta = cleanText(a);
  const tb = cleanText(b);
  if (!ta || !tb) return false;
  if (ta === tb) return true;
  return ta.startsWith(tb + ' ') || tb.startsWith(ta + ' ');
}

async function itunesArtist(name) {
  const s = await fetch(`${ITUNES}/search?term=${encodeURIComponent(name)}&media=music&entity=musicArtist&limit=6&country=us`);
  const found = await s.json();
  const artists = (found?.results || []).filter((a) => {
    const an = normText(a.artistName);
    const words = normText(name).split(' ').filter(Boolean);
    if (!an || !words.length) return false;
    const aw = an.split(' ').filter(Boolean);
    // every word of the requested name must be a word in the candidate name (no unrelated artists)
    return words.every((w) => aw.some((x) => x === w || (w.length >= 4 && x.startsWith(w))));
  });
  if (!artists.length) return { name, artwork: '', tracks: [] };
  const a = artists[0];
  const lr = await fetch(`${ITUNES}/lookup?id=${a.artistId}&entity=song&limit=200&country=us`);
  const look = await lr.json();
  const seen = new Set();
  const tracks = [];
  for (const raw of look?.results || []) {
    const t = mapItunes(raw);
    if (!t || !t.preview || seen.has(t.id)) continue;
    if (!sameArtist(t.artist, name)) continue;
    seen.add(t.id);
    tracks.push(t);
  }
  return { name: a.artistName || name, artwork: tracks.find((t) => t.artwork)?.artwork || '', tracks };
}

export function getArtist(name) {
  if (serverlessMode()) return itunesArtist(name);
  return json(`/api/artist?name=${encodeURIComponent(name || '')}`);
}

// ---------- v1.0.6: SoundCloud relay fallbacks (work even with a relay that only has /api/sc/search) ----------
const SC_SKIP = /\b(type beat|instrumental|karaoke|reaction|mashup|mixtape|compilation|best of|podcast|slowed|sped up|nightcore|8d|bass boosted)\b|کاور|میکس ?خفن|گلچین/i;
const REMIX_WORD = /remix|rmx|ریمیکس|ريميكس|bootleg|slowed|sped\s?up|nightcore|cover|کاور|میکس|reverb|edit/i;

async function relayScSearch(term, limit = 40) {
  const q = String(term || '').trim();
  if (!q) return [];
  try {
    const d = await json(`/api/sc/search?q=${encodeURIComponent(q)}&limit=${limit}`, undefined, true);
    return Array.isArray(d?.tracks) ? d.tracks : [];
  } catch {
    return [];
  }
}

/** Whole-word match: every word of one candidate name appears in the text. */
function scHayHit(text, names) {
  const tw = normText(text).split(' ').filter(Boolean);
  if (!tw.length) return false;
  return names.some((n) => {
    const qw = normText(n).split(' ').filter(Boolean);
    return qw.length > 0 && qw.every((w) => tw.includes(w));
  });
}
/** Looser match for long titles: every word of a candidate name appears somewhere in the text. */
function scTextHit(text, names) {
  const hay = normText(text);
  if (!hay) return false;
  return names.some((n) => {
    const qw = normText(n).split(' ').filter(Boolean);
    return qw.length > 0 && qw.every((w) => hay.includes(w));
  });
}

/** Merge SoundCloud tracks and SoundCloud artist cards into a search result (client side). */
async function withSoundCloudEntities(data, q) {
  if (!data) return data;
  const already = (data.tracks || []).some((t) => t.source === 'soundcloud') && (data.artists || []).some((a) => a.source === 'soundcloud');
  if (already) return data;
  const names = aliasNames(q);
  // 1) Merge the bundled catalog (client side) so new seed artists show even on an older relay.
  const artists = [...(data.artists || [])];
  const albums = [...(data.albums || [])];
  const tracks = [...(data.tracks || [])];
  const taken = new Set(artists.flatMap((a) => [normText(a.name), normText(a.nameAlt || '')]));
  const seenAl = new Set(albums.map((a) => normKey(a.title)));
  const seenIds = new Set(tracks.map((t) => t.id));
  const seenKeys = new Set(tracks.map((t) => normKey(t.title, t.artist)));
  const seedLists = [seedSearch(q, { limit: 40 }), ...names.slice(1).map((n) => seedSearch(n, { limit: 40 }))];
  for (const s of seedLists) {
    for (const a of s.artists || []) {
      const k = normText(a.name);
      if (taken.has(k) || taken.has(normText(a.nameAlt || ''))) continue;
      taken.add(k);
      if (artists.length < 14) artists.unshift(a);
    }
    for (const al of s.albums || []) {
      const k = normKey(al.title);
      if (seenAl.has(k)) continue;
      seenAl.add(k);
      albums.push(al);
    }
    for (const t of s.tracks || []) {
      const k = normKey(t.playTitle || t.title, t.playArtist || t.artist);
      if (seenIds.has(t.id) || seenKeys.has(k)) continue;
      seenIds.add(t.id);
      seenKeys.add(k);
      tracks.unshift(t);
    }
  }
  // 2) Merged SoundCloud tracks and SoundCloud artist cards.
  const lists = await Promise.all(names.slice(0, 2).map((n) => relayScSearch(n, 40)));
  const sc = lists.flat();
  if (!sc.length) return { ...data, artists, albums, tracks: tracks.slice(0, 80) };
  const scOk = sc.filter((t) => t && t.title && !SC_SKIP.test(t.title) && (scTextHit(t.title, names) || scHayHit(t.uploader || t.artist || '', names)));
  const extraTracks = [];
  for (const t of scOk) {
    const k = normKey(t.title, t.artist);
    if (seenIds.has(t.id) || seenKeys.has(k)) continue;
    seenIds.add(t.id);
    seenKeys.add(k);
    extraTracks.push(t);
  }
  const uploaders = new Map();
  for (const t of scOk) {
    const u = t.uploader || t.artist || '';
    const nk = normText(u);
    if (!u || !scHayHit(u, names) || taken.has(nk)) continue;
    if (!uploaders.has(nk)) uploaders.set(nk, { id: u, kind: 'artist', name: u, nameAlt: '', artwork: t.artwork || '', genre: '', source: 'soundcloud', ids: {}, fans: 0, rank: 1 });
  }
  for (const a of uploaders.values()) {
    if (artists.length >= 14) break;
    artists.push(a);
    taken.add(normText(a.name));
  }
  if (artists.length === 0 && scOk.length) {
    const label = String(q || '').trim();
    artists.push({ id: label, kind: 'artist', name: label, nameAlt: '', artwork: scOk[0].artwork || '', genre: '', source: 'soundcloud', ids: {}, fans: 0, rank: 1 });
  }
  return { ...data, artists, albums, tracks: [...tracks, ...extraTracks].slice(0, 80) };
}

/** Build / extend an artist profile with SoundCloud uploads (unknown artists included). */
async function withSoundCloudArtist(base, idOrName) {
  const raw = String(idOrName || '').trim();
  if (!raw || /^sc:artist:\d+$/.test(raw)) return base;
  if (base && (base.tracks || []).some((t) => t.source === 'soundcloud')) return base;
  const names = [...new Set([raw, base?.name, base?.nameAlt, base?.nameFa, base?.nameEn, ...(base?.seed ? aliasNames(raw) : [])].filter(Boolean))];
  const own = base?.source === 'soundcloud' || !base;
  const scLists = await Promise.all([raw, ...(base?.name ? [base.name] : [])].slice(0, 2).map((n) => relayScSearch(n, 50)));
  const scAll = scLists.flat().filter((t) => t && t.title && !SC_SKIP.test(t.title));
  const seenSc = new Set();
  const scUnique = [];
  for (const t of scAll) {
    if (seenSc.has(t.id)) continue;
    seenSc.add(t.id);
    scUnique.push(t);
  }
  const byUser = scUnique.filter((t) => scHayHit(t.uploader || t.artist || '', names));
  const byTitle = scUnique.filter((t) => scTextHit(t.title || '', names));
  let scTracks = own ? (byUser.length ? byUser : byTitle) : [...byUser, ...byTitle];
  if (own && byUser.length) {
    // Own channel found: also keep the tracks it uploaded that the search returned without the name.
    const uploaders = new Set(byUser.map((t) => t.uploader || t.artist || ''));
    const extra = scUnique.filter((t) => uploaders.has(t.uploader || t.artist || ''));
    const seen = new Set();
    scTracks = [...byUser, ...extra].filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)));
  }
  if (!base) {
    const seedA = findSeedArtist(raw);
    if (seedA) base = seedArtistProfile(seedA);
  }
  const albums = [...(base?.albums || [])];
  const singles = [...(base?.singles || [])];
  if (base && !(base.tracks || []).length) {
    // Seed artist with an album title query: still show its albums.
    for (const al of [...albums, ...singles]) {
      for (const t of al.tracks || []) if (!base.tracks.some((x) => x.id === t.id)) base.tracks.push(t);
    }
  }
  if (!base && !scTracks.length) return null;
  if (!base) {
    if (!scTracks.length) return null;
  }
  const merged = [...(base?.tracks || [])];
  const seenIds = new Set(merged.map((t) => t.id));
  const seenKeys = new Set(merged.map((t) => normKey(t.playTitle || t.title, t.playArtist || t.artist)));
  for (const t of scTracks) {
    const k = normKey(t.title, t.artist);
    if (seenIds.has(t.id) || seenKeys.has(k)) continue;
    seenIds.add(t.id);
    seenKeys.add(k);
    merged.push(t);
  }
  if (!base) {
    return {
      id: raw,
      kind: 'artist',
      name: raw,
      nameAlt: '',
      artwork: scTracks.find((t) => t.artwork)?.artwork || '',
      genre: '',
      biography: null,
      source: 'soundcloud',
      ids: {},
      popular: scTracks.slice(0, 10),
      tracks: merged.slice(0, 220),
      albums: [],
      singles: [],
      collaborations: [],
      seed: false,
    };
  }
  const baseIds = new Set((base.popular || []).map((t) => t.id));
  const popular = [...(base.popular || []), ...scTracks.filter((t) => !baseIds.has(t.id))].slice(0, 10);
  return {
    ...base,
    artwork: base.artwork || scTracks.find((t) => t.artwork)?.artwork || '',
    popular,
    tracks: merged.slice(0, 220),
  };
}

// ---------- 1.0.3: entities (artists / albums / categorized search) + audio asset resolution ----------
function absolutePlayback(a) {
  if (!a) return null;
  let playbackUrl = a.playbackUrl || '';
  if (playbackUrl && playbackUrl.startsWith('/api/')) playbackUrl = `${SINGLE_BUILD ? relayUrl(playbackUrl) : apiUrl(playbackUrl)}`;
  let widgetUrl = a.widgetUrl || '';
  return { ...a, playbackUrl, widgetUrl };
}

/** Resolve the best audio asset for a catalog track (full own-engine stream / SoundCloud widget / 30s preview). */
export function getPlayback(track) {
  if (serverlessMode()) return Promise.resolve(null);
  const u = `/api/playback?title=${encodeURIComponent(track?.playTitle || track?.title || '')}&artist=${encodeURIComponent(track?.playArtist || track?.artist || '')}&duration=${encodeURIComponent(Math.round(Number(track?.duration) || 0))}`;
  return json(u, undefined, true).then(absolutePlayback).catch((e) => {
    if (e?.serverNeeded) return null;
    throw e;
  });
}

async function serverlessEntities(q, signal) {
  // Bundled seed catalog works in both scripts with no network at all.
  const names = aliasNames(q);
  const seed = seedSearch(q, { limit: 40 });
  const seedTracks = [...seed.tracks];
  const seedArtists = [...seed.artists];
  const seedAlbums = [...seed.albums];
  const jobs = names.map((n) =>
    Promise.allSettled([
      itunesSearch(n, 30, signal),
      dzSearchAll(n, signal),
      fetch(`${ITUNES}/search?term=${encodeURIComponent(n)}&media=music&entity=musicArtist&limit=12&country=us`, { signal })
        .then((r) => r.json())
        .then((d) => (d?.results || []).map((a) => ({ id: `it:artist:${a.artistId}`, kind: 'artist', name: a.artistName || '', artwork: (a.artworkUrl100 || '').replace('100x100bb', '600x600bb'), genre: a.primaryGenreName || '', source: 'itunes' })))
        .catch(() => []),
      fetch(`${ITUNES}/search?term=${encodeURIComponent(n)}&media=music&entity=album&limit=12&country=us`, { signal })
        .then((r) => r.json())
        .then((d) =>
          (d?.results || []).map((a) => ({
            id: `it:album:${a.collectionId}`,
            kind: 'album',
            title: a.collectionName || '',
            artist: a.artistName || '',
            artwork: (a.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
            releaseDate: a.releaseDate || null,
            trackCount: a.trackCount || 0,
            type: a.trackCount && a.trackCount <= 3 ? 'single' : 'album',
            source: 'itunes',
          }))
        )
        .catch(() => []),
    ])
  );
  const results = await Promise.all(jobs);
  const tr = [];
  const ar = [];
  const al = [];
  for (const group of results) {
    if (group[0].status === 'fulfilled') tr.push(...group[0].value);
    if (group[1].status === 'fulfilled' && Array.isArray(group[1].value)) {
      // [dzArtists, dzAlbums, dzTracks]
      ar.push(...(group[1].value[0] || []));
      al.push(...(group[1].value[1] || []));
      tr.push(...(group[1].value[2] || []));
    }
    if (group[2].status === 'fulfilled') ar.push(...group[2].value);
    if (group[3].status === 'fulfilled') al.push(...group[3].value);
  }
  // Artists: only real name matches, merged and de-duplicated.
  const artistsMap = new Map();
  for (const a of seedArtists) artistsMap.set(normText(a.name), { ...a, rank: isExactName(a.name, names) || isExactName(a.nameAlt, names) ? 0 : 1 });
  for (const a of ar) {
    // Only artists whose name really is the searched name (typed or alias): no unrelated look-alikes.
    if (!a.name || !isExactName(a.name, names)) continue;
    const k = normText(a.name);
    const prev = artistsMap.get(k);
    if (prev) {
      prev.ids = { ...(prev.ids || {}), ...(a.ids || {}) };
      if (a.source === 'deezer' && a.providerId) prev.ids.deezer = a.providerId;
      if (!prev.artwork && a.artwork) prev.artwork = a.artwork;
      if (String(prev.id || '').startsWith('seed:') && a.source === 'deezer' && a.providerId && !prev.providerId) prev.providerId = a.providerId;
    } else {
      const ids = a.ids || {};
      if (a.source === 'deezer' && a.providerId) ids.deezer = a.providerId;
      artistsMap.set(k, { ...a, nameAlt: '', ids, rank: isExactName(a.name, names) ? 0 : 1 });
    }
  }
  const artists = [...artistsMap.values()].sort((x, y) => x.rank - y.rank).slice(0, 12);

  // Albums: merge by title+artist.
  const albumsMap = new Map();
  for (const a of seedAlbums) albumsMap.set(normKey(a.title), { ...a, rank: isExactName(a.title, names) ? 0 : 1 });
  for (const a of al) {
    if (!a.title) continue;
    const byArtist = artists.some((x) => tokenMatch(x.name, a.artist || '') || (x.nameAlt && tokenMatch(x.nameAlt, a.artist || '')) || tokenMatch(a.artist || '', x.name) || (x.nameAlt && tokenMatch(a.artist || '', x.nameAlt)));
    const byTitle = names.some((c) => tokenMatch(c, a.title));
    if (!byArtist && !byTitle) continue;
    const k = normKey(a.title);
    if (!albumsMap.has(k)) albumsMap.set(k, { ...a, rank: isExactName(a.title, names) ? 0 : 1 });
  }
  const albums = [...albumsMap.values()].sort((x, y) => x.rank - y.rank).slice(0, 16);

  // Tracks: seed first, then iTunes matches; strict match; dedupe by id and title+artist.
  const artistNames = new Set(artists.flatMap((a) => [a.name, a.nameAlt].filter(Boolean)));
  const seenIds = new Set();
  const seenKeys = new Set();
  const tracks = [];
  const add = (t, rank) => {
    if (!t || !t.title || seenIds.has(t.id)) return;
    const k = normKey(t.title, t.artist);
    if (seenKeys.has(k)) return;
    seenIds.add(t.id);
    seenKeys.add(k);
    tracks.push({ ...t, albumId: t.albumId || (t.itunesId ? `it:album:${t.itunesId}` : null), _rank: rank });
  };
  for (const t of seedTracks) {
    const byArtist = [...artistNames].some((n) => tokenMatch(n, t.artist || '') || tokenMatch(t.artist || '', n));
    add(t, byArtist || isExactName(t.title, names) ? 0 : 1);
  }
  for (const t of tr) {
    const byArtist = [...artistNames].some((n) => tokenMatch(n, t.artist || '') || tokenMatch(t.artist || '', n));
    const byTitle = names.some((c) => tokenMatch(c, t.title));
    if (!byArtist && !byTitle) continue;
    add(t, byArtist || isExactName(t.title, names) ? 0 : 1);
  }
  tracks.sort((x, y) => x._rank - y._rank);
  return {
    query: q,
    aliases: names,
    tracks: tracks.slice(0, 60).map(({ _rank, ...t }) => t),
    artists,
    albums,
    playlists: [],
  };
}

/** Categorized search: tracks, artists, albums, playlists (cached for instant repeat opens). */
export function searchEntities(q, signal) {
  const key = `search:${normText(q)}`;
  const cached = cacheGet(key, 15 * 60 * 1000);
  if (cached) return Promise.resolve(cached);
  if (serverlessMode()) return serverlessEntities(q, signal).then((d) => cacheSet(key, d));
  return json(`/api/search/entities?q=${encodeURIComponent(q)}`, { signal })
    .then((d) => withSoundCloudEntities(d, q))
    .then((d) => cacheSet(key, d));
}

async function serverlessArtistProfile(idOrName) {
  const rawId = String(idOrName || '').trim();
  const dzm = rawId.match(/^dz:artist:(\d+)$/);
  if (dzm) {
    const [info, alb, top] = await Promise.all([
      deezerJsonp(`/artist/${dzm[1]}`),
      deezerJsonp(`/artist/${dzm[1]}/albums?limit=100`),
      deezerJsonp(`/artist/${dzm[1]}/top?limit=50`),
    ]);
    if (!info || !info.id) return null;
    const albums = [];
    const singles = [];
    for (const a of alb?.data || []) {
      const e = mapDzAlbum(a);
      if (!e) continue;
      if (e.type === 'single') singles.push(e);
      else albums.push(e);
    }
    const tracks = (top?.data || []).map(mapDzTrack).filter(Boolean);
    return {
      id: rawId,
      kind: 'artist',
      name: info.name || rawId,
      nameAlt: '',
      artwork: info.picture_xl || info.picture_big || '',
      genre: '',
      biography: null,
      source: 'deezer',
      ids: { deezer: String(info.id) },
      popular: tracks.slice(0, 10),
      tracks,
      albums,
      singles,
      collaborations: [],
      seed: false,
    };
  }
  const m = rawId.match(/^it:artist:(\d+)$/);
  const seedA = !m ? findSeedArtist(rawId) : null;
  const seedProf = seedA ? seedArtistProfile(seedA) : null;
  let d = null;
  if (m) {
    const [infoR, lookR] = await Promise.all([
      fetch(`${ITUNES}/lookup?id=${m[1]}&country=us`).then((r) => r.json()).catch(() => null),
      fetch(`${ITUNES}/lookup?id=${m[1]}&entity=song&limit=200&country=us`).then((r) => r.json()).catch(() => null),
    ]);
    const info = (infoR?.results || [])[0] || {};
    const tracks = [];
    const seen = new Set();
    for (const r of lookR?.results || []) {
      const t = mapItunes(r);
      if (!t || !t.preview || seen.has(t.id)) continue;
      seen.add(t.id);
      tracks.push(t);
    }
    d = { name: info.artistName || '', artwork: (info.artworkUrl100 || '').replace('100x100bb', '600x600bb'), tracks };
  } else {
    // Look up the Latin (or seed) name so Persian queries still reach iTunes.
    const names = aliasNames(rawId);
    const latin = seedA?.name || names.find((n) => !/[\u0600-\u06FF]/.test(n)) || rawId;
    d = await itunesArtist(latin).catch(() => null);
  }
  const tracks = d?.tracks || [];
  if (!seedProf && !d && !m) return null;
  const merged = [...(seedProf?.tracks || [])];
  const seenIds = new Set(merged.map((t) => t.id));
  const seenKeys = new Set(merged.map((t) => normKey(t.playTitle || t.title, t.playArtist || t.artist)));
  for (const t of tracks) {
    const k = normKey(t.title, t.artist);
    if (seenIds.has(t.id) || seenKeys.has(k)) continue;
    seenIds.add(t.id);
    seenKeys.add(k);
    merged.push(t);
  }
  return {
    id: m ? rawId : seedProf?.id || `it:artist:${rawId}`,
    kind: 'artist',
    name: seedProf?.name || d?.name || rawId,
    nameAlt: seedProf?.nameAlt || '',
    artwork: d?.artwork || seedProf?.artwork || merged.find((t) => t.artwork)?.artwork || '',
    genre: seedProf?.genre || '',
    biography: null,
    source: seedProf ? 'seed' : 'itunes',
    ids: {},
    popular: [...(seedProf?.popular || []), ...merged.filter((t) => !String(t.id).startsWith('seed:'))].slice(0, 10),
    tracks: merged,
    albums: seedProf?.albums || [],
    singles: seedProf?.singles || [],
    collaborations: [],
    seed: !!seedProf,
  };
}

/** Artist profile entity by stable ID (`it:artist:…` / `dz:artist:…` / `seed:artist:…`) or name. Instantly served from cache. */
export function getArtistProfile(idOrName) {
  const key = `artist:${String(idOrName || '').toLowerCase()}`;
  const cached = cacheGet(key, 24 * 60 * 60 * 1000);
  if (cached) return Promise.resolve(cached);
  if (serverlessMode()) return serverlessArtistProfile(idOrName).then((d) => (d && d.id ? cacheSet(key, d) : d));
  const run = json(`/api/artists/${encodeURIComponent(idOrName || '')}`).catch((e) => {
    if (e && e.status === 404) return null;
    throw e;
  });
  return run
    .then((d) => withSoundCloudArtist(d, idOrName))
    .then((d) => (d && d.id ? cacheSet(key, d) : d));
}

async function serverlessAlbum(id) {
  const dzm = String(id || '').match(/^dz:album:(\d+)$/);
  if (dzm) {
    const d = await deezerJsonp(`/album/${dzm[1]}`);
    if (!d || !d.id) return null;
    const tracks = (d.tracks?.data || []).map(mapDzTrack).filter(Boolean);
    return {
      id,
      kind: 'album',
      title: d.title || '',
      artist: d.artist?.name || '',
      artwork: d.cover_xl || d.cover_big || '',
      releaseDate: d.release_date || null,
      trackCount: tracks.length,
      type: d.record_type === 'single' ? 'single' : 'album',
      source: 'deezer',
      tracks,
      duration: tracks.reduce((n, t) => n + (t.duration || 0), 0),
    };
  }
  const m = String(id || '').match(/^it:album:(\d+)$/);
  if (!m) return null;
  const data = await fetch(`${ITUNES}/lookup?id=${m[1]}&entity=song&limit=200&country=us`).then((r) => r.json());
  const results = data?.results || [];
  const first = results.find((r) => r.collectionId);
  if (!first) return null;
  const tracks = [];
  const seen = new Set();
  for (const r of results) {
    const t = mapItunes(r);
    if (!t || !t.preview || seen.has(t.id)) continue;
    seen.add(t.id);
    tracks.push(t);
  }
  return {
    id,
    kind: 'album',
    title: first.collectionName || '',
    artist: first.artistName || '',
    artwork: (first.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
    releaseDate: first.releaseDate || null,
    trackCount: tracks.length,
    type: first.trackCount && first.trackCount <= 3 ? 'single' : 'album',
    tracks,
    duration: tracks.reduce((n, t) => n + (t.duration || 0), 0),
  };
}

/** Album entity + track listing by stable ID (`it:album:…` / `dz:album:…` / `seed:album:…`). Cached. */
export function getAlbum(id) {
  const raw = String(id || '');
  const seedAlbum = raw.startsWith('seed:album:') ? findSeedAlbum(raw) : null;
  if (seedAlbum) return Promise.resolve(seedAlbum);
  const key = `album:${raw.toLowerCase()}`;
  const cached = cacheGet(key, 24 * 60 * 60 * 1000);
  if (cached) return Promise.resolve(cached);
  const run = serverlessMode() ? serverlessAlbum(raw) : json(`/api/albums/${encodeURIComponent(raw)}`);
  return run.then((d) => (d && d.tracks ? cacheSet(key, d) : d));
}
// Resolve a 30-second preview for tracks that have no stored preview URL (bundled seed catalog tracks).
// Searches iTunes by the Latin title/artist with CORS (works from the phone and the web).
const previewMem = new Map();
export async function previewForTrack(track) {
  if (!track) return '';
  const have = track.preview || track.previewStandard || '';
  if (have) return have;
  const artist = track.playArtist || track.artist || '';
  const title = track.playTitle || track.title || '';
  if (!artist && !title) return '';
  const key = `${normText(artist)}|${normText(title)}`;
  if (previewMem.has(key)) return previewMem.get(key);
  try {
    const r = await fetch(`${ITUNES}/search?term=${encodeURIComponent(`${artist} ${title}`)}&media=music&entity=song&limit=8&country=US`);
    if (!r.ok) return '';
    const d = await r.json();
    const want = normText(title);
    const aw = normText(artist).split(' ').filter(Boolean);
    let url = '';
    for (const raw of d?.results || []) {
      if (raw.kind !== 'song' || !raw.previewUrl) continue;
      const nt = normText(raw.trackName);
      const na = normText(raw.artistName);
      const titleOk = nt === want || nt.includes(want) || want.includes(nt);
      const artistOk = !aw.length || aw.every((w) => na.includes(w));
      if (titleOk && artistOk) {
        url = raw.previewUrl;
        break;
      }
    }
    previewMem.set(key, url);
    return url;
  } catch {
    return '';
  }
}

export function searchRemixes(q, signal) {
  if (serverlessMode()) return itunesRemixes(q, signal).then((tracks) => ({ query: q, tracks }));
  return json(`/api/remixes?q=${encodeURIComponent(q)}`, { signal })
    .catch(() => ({ query: q, tracks: [] }))
    .then(async (d) => {
      const base = Array.isArray(d?.tracks) ? d.tracks : [];
      if (base.some((t) => t.source === 'soundcloud')) return { ...d, tracks: base };
      // Old relay without SoundCloud remixes: add them from the relay's SoundCloud search.
      const names = aliasNames(q);
      const terms = [`${q} remix`, `${q} ریمیکس`];
      const lists = await Promise.all(terms.map((t) => relayScSearch(t, 30)));
      const sc = lists.flat().filter((t) => t && t.title && !SC_SKIP.test(t.title) && REMIX_WORD.test(`${t.title} ${t.album || ''}`));
      const qWords = cleanText(q).split(' ').filter((w) => w.length >= 3);
      const scOk = sc.filter((t) => {
        const hay = `${cleanText(t.title)} ${cleanText(t.artist)} ${cleanText(t.uploader || '')}`;
        if (/ریمیکس|remix/i.test(q)) return REMIX_WORD.test(t.title) && (qWords.length ? qWords.every((w) => hay.includes(w)) : true);
        return scTextHit(`${t.title} ${t.uploader || t.artist || ''}`, names) || !qWords.length || qWords.some((w) => hay.includes(w));
      });
      const seen = new Set();
      const out = [];
      for (const t of [...scOk, ...base]) {
        if (!t) continue;
        const k = remixDedupeKey(t.title, t.artist);
        if (seen.has(t.id) || seen.has(k)) continue;
        seen.add(t.id);
        seen.add(k);
        out.push(t);
      }
      return { ...d, query: q, tracks: out.slice(0, 42) };
    });
}
function remixDedupeKey(title, artist) {
  const cut = (s) => cleanText(String(s || '').replace(/remix|rmx|ریمیکس|ريميكس|bootleg|slowed|sped\s?up|nightcore|cover|کاور|edit/gi, ' '));
  return `${cut(title)}|${cut(artist)}`;
}
function needsServer() {
  return Promise.reject(serverNeededError());
}
export function getNewReleases() {
  if (serverlessMode()) return needsServer();
  return json('/api/new-releases');
}
export function getTrends() {
  if (serverlessMode()) return needsServer();
  return json('/api/trends');
}
export function getMoods() {
  if (serverlessMode()) return needsServer();
  return json('/api/moods');
}
export function getMix(seeds) {
  if (serverlessMode()) return needsServer();
  return post('/api/mix', { seeds });
}
export function getRadio(body) {
  if (serverlessMode()) return needsServer();
  return post('/api/radio', body);
}
export function getArtistNew(artist) {
  if (serverlessMode()) return needsServer();
  return json(`/api/artist-new?artist=${encodeURIComponent(artist)}`);
}
export function getLyrics({ artist, title, duration }) {
  if (serverlessMode()) return needsServer();
  return json(`/api/lyrics?artist=${encodeURIComponent(artist || '')}&title=${encodeURIComponent(title || '')}&duration=${encodeURIComponent(Math.round(Number(duration) || 0))}`);
}
export function resolveLink(url) {
  if (serverlessMode()) return needsServer();
  return post('/api/resolve-link', { url });
}
export function getVideo(track) {
  if (serverlessMode()) return serverlessVideoSearch(track);
  const u = `/api/video?artist=${encodeURIComponent(track.playArtist || track.artist || '')}&title=${encodeURIComponent(track.playTitle || track.title || '')}`;
  return json(u, undefined, true);
}

// No-server build: search YouTube through public front-end mirrors (they allow browser CORS), so the
// music video still plays inside the app. If every mirror fails the caller falls back to opening YouTube.
const VIDEO_MIRRORS = [
  { kind: 'piped', base: 'https://pipedapi.ducks.party' },
  { kind: 'piped', base: 'https://pipedapi.kavin.rocks' },
  { kind: 'piped', base: 'https://pipedapi.adminforge.de' },
  { kind: 'invidious', base: 'https://inv.nadeko.net' },
  { kind: 'invidious', base: 'https://invidious.nerdvpn.de' },
  { kind: 'invidious', base: 'https://yewtu.be' },
];
export async function serverlessVideoSearch(track) {
  const q = `${track.playArtist || track.artist || ''} ${track.playTitle || track.title || ''}`.trim();
  if (!q) throw new Error('empty_query');
  for (const m of VIDEO_MIRRORS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      let url;
      if (m.kind === 'piped') url = `${m.base}/search?q=${encodeURIComponent(q)}&filter=videos`;
      else url = `${m.base}/api/v1/search?q=${encodeURIComponent(q)}&type=video`;
      const r = await fetch(url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!r.ok) continue;
      const body = await r.json();
      const list = Array.isArray(body) ? body : Array.isArray(body?.items) ? body.items : [];
      const out = [];
      for (const it of list) {
        if (out.length >= 6) break;
        let id = '';
        if (it.videoId) id = String(it.videoId);
        else if (it.url) id = String(it.url).split('v=')[1] || String(it.url).split('/').pop();
        if (!id || !/^[A-Za-z0-9_-]{8,16}$/.test(id)) continue;
        const title = String(it.title || '').slice(0, 180);
        const channel = String(it.author || it.uploaderName || it.uploader || '').slice(0, 120);
        out.push({ videoId: id, title, channel });
      }
      if (out.length) return { candidates: out };
    } catch {
      /* try the next mirror */
    }
  }
  const err = new Error('video_mirrors_failed');
  err.serverNeeded = true;
  throw err;
}
export function checkVideos(items) {
  if (serverlessMode()) return needsServer();
  return post('/api/videos/check', { items });
}
export function refreshPreview(track) {
  if (serverlessMode()) return needsServer();
  const source = track.deezerId ? 'deezer' : track.source;
  const id = track.deezerId || track.itunesId;
  return json(`/api/preview?source=${encodeURIComponent(source)}&id=${encodeURIComponent(id || '')}`);
}

// ---------- Accounts (optional, server only) ----------
export function apiMe() {
  if (serverlessMode()) return needsServer();
  return json('/api/auth/me');
}
export function apiRegister(username, password, data) {
  if (serverlessMode()) return needsServer();
  return post('/api/auth/register', { username, password, data });
}
export function apiLogin(username, password, data) {
  if (serverlessMode()) return needsServer();
  return post('/api/auth/login', { username, password, data });
}
export function apiMerge(data) {
  if (serverlessMode()) return needsServer();
  return post('/api/auth/merge', { data });
}
export function apiSync(data) {
  if (serverlessMode()) return needsServer();
  return json('/api/auth/sync', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) });
}
export function apiLogout() {
  if (serverlessMode()) return needsServer();
  return post('/api/auth/logout', {});
}

/** Same-origin proxy URL in the hosted app; direct URL in the no-server build. */
export function proxyAudioUrl(raw) {
  if (serverlessMode()) return raw;
  return relayUrl(`/api/audio?url=${encodeURIComponent(raw)}`);
}

export function normKeyClient(title, artist) {
  return normKey(title, artist);
}
