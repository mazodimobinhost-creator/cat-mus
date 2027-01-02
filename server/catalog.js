// Catalog helpers: iTunes Search API + Deezer API, normalized into one track shape.
// Every track: { id, title, artist, album, artwork, preview, previewStandard, quality, source,
//                releaseDate, duration, explicit, itunesId, deezerId, genre, videoOnly, videoId }

import { scSearch } from './providers/soundcloud.js';

export const ITUNES = 'https://itunes.apple.com';
export const DEEZER = 'https://api.deezer.com';
const UA = 'Mozilla/5.0 (compatible; CatMusic/1.0; +https://catmusic.example)';

export async function fetchJson(url, { timeout = 9000, headers = {} } = {}) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeout),
    headers: { 'User-Agent': UA, Accept: 'application/json', ...headers },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

export function cleanText(s) {
  return (s || '')
    .toLowerCase()
    .replace(/\((?:feat|ft|with|from)[^)]*\)|\[(?:feat|ft)[^\]]*\]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function normKey(title, artist) {
  return `${cleanText(title)}|${cleanText(artist)}`;
}

export function upgradeArtwork(url) {
  if (!url) return '';
  return String(url)
    .replace(/\/\d+x\d+(?:bb|sr)?\.(jpg|png|jpeg)$/i, '/600x600bb.jpg')
    .replace('100x100bb', '600x600bb');
}

export function fromItunes(raw) {
  if (!raw || raw.kind !== 'song' || !raw.trackId) return null;
  return {
    id: `it-${raw.trackId}`,
    title: raw.trackName || '',
    artist: raw.artistName || '',
    album: raw.collectionName || '',
    artwork: upgradeArtwork(raw.artworkUrl100 || raw.artworkUrl60 || raw.artworkUrl30 || ''),
    preview: raw.previewUrl || '',
    previewStandard: '',
    quality: raw.previewUrl ? 'high' : 'standard', // iTunes previews are 256 kbps AAC
    source: 'itunes',
    releaseDate: raw.releaseDate || null,
    duration: raw.trackTimeMillis ? Math.round(raw.trackTimeMillis / 1000) : 0,
    explicit: raw.trackExplicitness === 'explicit' || raw.collectionExplicitness === 'explicit',
    itunesId: raw.trackId,
    deezerId: null,
    genre: raw.primaryGenreName || '',
    videoOnly: false,
    videoId: null,
  };
}

export function fromDeezer(raw) {
  if (!raw || !raw.id || !raw.title) return null;
  if (raw.type && raw.type !== 'track') return null;
  return {
    id: `dz-${raw.id}`,
    title: raw.title || raw.title_short || '',
    artist: raw.artist?.name || '',
    album: raw.album?.title || '',
    artwork: raw.album?.cover_xl || raw.album?.cover_big || raw.album?.cover_medium || '',
    preview: raw.preview || '',
    previewStandard: '',
    quality: 'standard', // Deezer previews are 128 kbps MP3
    source: 'deezer',
    releaseDate: null,
    duration: raw.duration || 0,
    explicit: !!raw.explicit_lyrics,
    itunesId: null,
    deezerId: raw.id,
    genre: '',
    videoOnly: false,
    videoId: null,
  };
}

/** YouTube items become video-only tracks that play in video mode. */
export function fromYoutube(c, extra = {}) {
  if (!c || !c.videoId) return null;
  return {
    id: `yt-${c.videoId}`,
    title: c.title || 'موزیک ویدیو',
    artist: c.channel || 'YouTube',
    album: 'YouTube',
    artwork: `https://i.ytimg.com/vi/${c.videoId}/hqdefault.jpg`,
    preview: '',
    previewStandard: '',
    quality: 'high',
    source: 'youtube',
    releaseDate: null,
    duration: c.length || 0,
    explicit: false,
    itunesId: null,
    deezerId: null,
    genre: '',
    videoOnly: true,
    videoId: c.videoId,
    channel: c.channel || '',
    ...extra,
  };
}

/**
 * When the same song exists on both catalogs, keep the higher-quality iTunes preview as the main
 * stream and the Deezer preview as the standard-quality alternative (and as a fallback link).
 */
export function attachAlt(kept, dup) {
  if (!kept || !dup) return;
  if (kept.source === 'itunes' && dup.source === 'deezer') {
    if (!kept.previewStandard && dup.preview) kept.previewStandard = dup.preview;
    if (!kept.deezerId && dup.deezerId) kept.deezerId = dup.deezerId;
  } else if (kept.source === 'deezer' && dup.source === 'itunes') {
    if (dup.preview && dup.preview !== kept.preview) {
      if (!kept.previewStandard && kept.preview) kept.previewStandard = kept.preview;
      kept.preview = dup.preview;
      kept.quality = 'high';
    }
    if (!kept.itunesId && dup.itunesId) kept.itunesId = dup.itunesId;
    if (!kept.releaseDate && dup.releaseDate) kept.releaseDate = dup.releaseDate;
  }
  if (!kept.artwork && dup.artwork) kept.artwork = dup.artwork;
  if (!kept.releaseDate && dup.releaseDate) kept.releaseDate = dup.releaseDate;
  if (!kept.duration && dup.duration) kept.duration = dup.duration;
  if (!kept.album && dup.album) kept.album = dup.album;
}

/** Round-robin merge of result lists, de-duplicated by normalized title + artist. */
export function mergeTracks(lists, limit = 60) {
  const seen = new Map();
  const out = [];
  const arrays = lists.map((l) => (Array.isArray(l) ? l : []).filter(Boolean));
  const max = arrays.reduce((n, a) => Math.max(n, a.length), 0);
  for (let i = 0; i < max && out.length < limit; i++) {
    for (const arr of arrays) {
      const t = arr[i];
      if (!t || out.length >= limit) continue;
      const key = normKey(t.title, t.artist);
      if (!key || key === '|') continue;
      if (seen.has(key)) {
        attachAlt(seen.get(key), t);
        continue;
      }
      seen.set(key, t);
      out.push(t);
    }
  }
  return out;
}

export function dedupeTracks(list) {
  const seen = new Map();
  const out = [];
  for (const t of list) {
    if (!t) continue;
    const key = normKey(t.title, t.artist);
    if (!key || key === '|') continue;
    if (seen.has(key)) {
      attachAlt(seen.get(key), t);
      continue;
    }
    seen.set(key, t);
    out.push(t);
  }
  return out;
}

async function searchItunes(q, limit) {
  const url = `${ITUNES}/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=${limit}&country=us`;
  const data = await fetchJson(url);
  return (data?.results || []).map(fromItunes).filter((t) => t && t.preview);
}

async function searchDeezer(q, limit) {
  const url = `${DEEZER}/search?q=${encodeURIComponent(q)}&limit=${limit}`;
  const data = await fetchJson(url);
  return (data?.data || []).map(fromDeezer).filter((t) => t && t.preview);
}

export { searchItunes, searchDeezer };

/** True when the track really matches the query: every query word is in the title, artist or album line. */
export function matchesQuery(track, query) {
  const tokens = cleanText(query)
    .split(' ')
    .filter((w) => w.length > 0);
  if (!tokens.length) return true;
  const hay = `${cleanText(track.title)} ${cleanText(track.artist)} ${cleanText(track.album)}`;
  return tokens.every((tok) => hay.includes(tok));
}

/** Unified search across iTunes + Deezer. One source failing does not break the other. */
export async function searchAll(q, limit = 50) {
  const query = String(q || '').trim().slice(0, 120);
  if (!query) return [];
  const want = Math.min(100, Math.max(limit, 30));
  const [it, dz] = await Promise.allSettled([searchItunes(query, Math.min(50, want)), searchDeezer(query, Math.min(50, want))]);
  const lists = [];
  if (it.status === 'fulfilled') lists.push(it.value);
  else console.warn('[search] itunes failed:', it.reason?.message);
  if (dz.status === 'fulfilled') lists.push(dz.value);
  else console.warn('[search] deezer failed:', dz.reason?.message);
  if (!lists.length) throw new Error('All catalog sources failed');
  // Only real matches: no random unrelated artists mixed into the list.
  const filtered = mergeTracks(lists, Math.min(200, want * 2)).filter((t) => matchesQuery(t, query));
  return filtered.slice(0, want);
}

// ---- Remix discovery ----

const REMIX_MARKER =
  /(remix|rmx|ریمیکس|bootleg|slowed|reverb|sped\s*up|speed\s*up|cover|کاور|karaoke|instrumental|mashup|flip|nightcore|extended|club\s*mix|radio\s*edit|edit|version|ورژن|نسخه)/i;
const REMIX_WORDS =
  /\b(remix|rmx|ریمیکس|bootleg|slowed|reverb|sped\s*up|speed\s*up|cover|کاور|karaoke|instrumental|edit|mashup|flip|version|ورژن|نسخه|lyrics|lyric|audio|official|video|hd|4k|8d|bass\s*boosted|nightcore|extended|club\s*mix|radio\s*edit)\b/gi;

/** Key that ignores remix suffixes so near-duplicates collapse into one entry. */
export function remixKey(title, artist) {
  let t = String(title || '')
    .toLowerCase()
    .replace(/[([【][^)\]】]*[)\]】]/g, ' ')
    .replace(REMIX_WORDS, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const a = cleanText(String(artist || '').replace(REMIX_WORDS, ' '));
  return `${t}|${a}`;
}

export function dedupeRemixes(list, limit = 40) {
  const seen = new Set();
  const out = [];
  const marked = [];
  const rest = [];
  for (const t of list) {
    if (!t) continue;
    const key = remixKey(t.title, t.artist) || t.id;
    if (seen.has(key)) continue;
    seen.add(key);
    if (REMIX_MARKER.test(t.title || '')) marked.push(t);
    else rest.push(t);
  }
  for (const t of [...marked, ...rest]) {
    if (out.length >= limit) break;
    out.push(t);
  }
  return out;
}

const REMIX_SUFFIXES = ['remix', 'ریمیکس', 'bootleg', 'slowed + reverb', 'sped up', 'cover'];

/** Search remix versions of a query across iTunes, Deezer and YouTube. */
export async function searchRemixes(q, ytSearch) {
  const base = String(q || '').trim().slice(0, 90);
  if (!base) return [];
  const terms = REMIX_SUFFIXES.map((s) => `${base} ${s}`);
  const itunesJobs = terms.map((t) => searchItunes(t, 8).catch(() => []));
  const deezerJobs = terms.map((t) => searchDeezer(t, 8).catch(() => []));
  const scJobs = [
    scSearch(`${base} remix`, 30).catch(() => []),
    scSearch(`${base} ریمیکس`, 30).catch(() => []),
    scSearch(`${base} remix ریمیکس`, 20).catch(() => []),
  ];
  const ytJobs = [
    ytSearch ? ytSearch(`${base} remix`, { limit: 4 }).catch(() => []) : Promise.resolve([]),
    ytSearch ? ytSearch(`${base} ریمیکس`, { limit: 4 }).catch(() => []) : Promise.resolve([]),
  ];
  const [itRes, dzRes, scRes, ytRes] = await Promise.all([Promise.all(itunesJobs), Promise.all(deezerJobs), Promise.all(scJobs), Promise.all(ytJobs)]);
  const lists = [];
  terms.forEach((_, i) => lists.push(itRes[i], dzRes[i]));
  // SoundCloud remixes (many unknown Persian remixes only exist there).
  const scRemixes = (scRes.flat() || []).filter((t) => t && REMIX_MARKER.test(`${t.title || ''} ${t.album || ''}`));
  const audio = dedupeRemixes([...scRemixes, ...mergeTracks(lists, 60)], 34).sort(
    (a, b) => (REMIX_MARKER.test(b.title || '') ? 1 : 0) - (REMIX_MARKER.test(a.title || '') ? 1 : 0)
  );
  const ytItems = dedupeRemixes(
    (ytRes.flat() || []).map((c) => fromYoutube(c, { remix: true })),
    8
  ).filter((v) => v);
  // Do not repeat a video whose base title already exists as an audio remix.
  const keys = new Set(audio.map((t) => remixKey(t.title, t.artist)));
  const videos = ytItems.filter((v) => !keys.has(remixKey(v.title, v.artist)));
  return dedupeRemixes([...audio, ...videos], 42);
}

/** Deezer preview URLs expire. Ask Deezer for a fresh URL for a stored track id. */
export async function freshDeezerPreview(id) {
  const data = await fetchJson(`${DEEZER}/track/${encodeURIComponent(id)}`, { timeout: 8000 });
  if (!data || !data.preview) throw new Error('No preview');
  return data.preview;
}
