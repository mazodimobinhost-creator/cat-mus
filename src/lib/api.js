// API layer. In the hosted app every call goes to the same-origin server.
// In the single-file build (__CAT_SINGLE__) calls need a configured server base URL;
// without one we run in "no-server" mode and fall back to the public iTunes Search API.
import { cleanText, normKey } from './utils.js';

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
  const target = cleanText(name);
  const artists = (found?.results || []).filter((a) => {
    const an = cleanText(a.artistName);
    return an === target || an.includes(target) || target.includes(an);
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
  const u = `/api/playback?title=${encodeURIComponent(track?.title || '')}&artist=${encodeURIComponent(track?.artist || '')}&duration=${encodeURIComponent(Math.round(Number(track?.duration) || 0))}`;
  return json(u, undefined, true).then(absolutePlayback).catch((e) => {
    if (e?.serverNeeded) return null;
    throw e;
  });
}

async function serverlessEntities(q, signal) {
  const [tr, ar, al] = await Promise.all([
    itunesSearch(q, 40, signal).catch(() => []),
    fetch(`${ITUNES}/search?term=${encodeURIComponent(q)}&media=music&entity=musicArtist&limit=12&country=us`, { signal })
      .then((r) => r.json())
      .then((d) => (d?.results || []).map((a) => ({ id: `it:artist:${a.artistId}`, kind: 'artist', name: a.artistName || '', artwork: (a.artworkUrl100 || '').replace('100x100bb', '600x600bb'), genre: a.primaryGenreName || '', source: 'itunes' })))
      .catch(() => []),
    fetch(`${ITUNES}/search?term=${encodeURIComponent(q)}&media=music&entity=album&limit=12&country=us`, { signal })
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
  ]);
  const tokens = cleanText(q).split(' ').filter(Boolean);
  const match = (s) => { const h = cleanText(s); return tokens.every((x) => h.includes(x)); };
  return {
    query: q,
    tracks: filterMatches(tr, q).map((t) => ({ ...t, albumId: t.itunesId ? `it:album:${t.itunesId}` : null })),
    artists: ar.filter((a) => match(a.name)),
    albums: al.filter((a) => match(a.title) || match(a.artist)),
    playlists: [],
  };
}

/** Categorized search: tracks, artists, albums, playlists. */
export function searchEntities(q, signal) {
  if (serverlessMode()) return serverlessEntities(q, signal);
  return json(`/api/search/entities?q=${encodeURIComponent(q)}`, { signal });
}

async function serverlessArtistProfile(idOrName) {
  const rawId = String(idOrName || '');
  const m = rawId.match(/^it:artist:(\d+)$/);
  let d;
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
    d = await itunesArtist(rawId);
  }
  const tracks = d.tracks || [];
  return {
    id: m ? rawId : `it:artist:${rawId}`,
    kind: 'artist',
    name: d.name || rawId,
    artwork: d.artwork || tracks.find((t) => t.artwork)?.artwork || '',
    biography: null,
    popular: tracks.slice(0, 10),
    tracks,
    albums: [],
    singles: [],
    collaborations: [],
  };
}

/** Artist profile entity by stable ID (`it:artist:…` / `dz:artist:…`) or name. */
export function getArtistProfile(idOrName) {
  if (serverlessMode()) return serverlessArtistProfile(idOrName);
  return json(`/api/artists/${encodeURIComponent(idOrName || '')}`);
}

async function serverlessAlbum(id) {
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

/** Album entity + track listing by stable ID (`it:album:…` / `dz:album:…`). */
export function getAlbum(id) {
  if (serverlessMode()) return serverlessAlbum(id);
  return json(`/api/albums/${encodeURIComponent(id || '')}`);
}
export function searchRemixes(q, signal) {
  if (serverlessMode()) return itunesRemixes(q, signal).then((tracks) => ({ query: q, tracks }));
  return json(`/api/remixes?q=${encodeURIComponent(q)}`, { signal });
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
  const u = `/api/video?artist=${encodeURIComponent(track.artist || '')}&title=${encodeURIComponent(track.title || '')}`;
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
  const q = `${track.artist || ''} ${track.title || ''}`.trim();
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
