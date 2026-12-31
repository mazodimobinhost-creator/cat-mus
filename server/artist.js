// Artist discography: real tracks by one exact artist, most popular first.
// Deezer artist top tracks + iTunes artist lookup (up to 200 songs). No unrelated artists.
import { fetchJson, fromItunes, fromDeezer, dedupeTracks, cleanText, ITUNES, DEEZER } from './catalog.js';

const cache = new Map();
const TTL = 6 * 60 * 60 * 1000;

function artistNorm(s) {
  return cleanText(String(s || '').replace(/\s*(feat\.?|ft\.?|featuring|with|&|x|,)\s+.*$/i, ''));
}

/** True when a track's artist line is this artist (not a random "feat." or cover act). */
export function sameArtist(trackArtist, target) {
  const ta = cleanText(trackArtist);
  const tg = cleanText(target);
  if (!ta || !tg) return false;
  if (ta === tg) return true;
  const tn = artistNorm(trackArtist);
  const gn = artistNorm(target);
  if (tn === gn) return true;
  // The target must be the FIRST artist on the line: "Eminem & Dina Rae" / "Eminem, ..." / "Eminem feat. X".
  // "Nicki Minaj & Labrinth" is not an Eminem track even though Eminem is featured in the title.
  const raw = String(trackArtist || '').trim();
  const want = String(target || '').trim();
  if (raw.toLowerCase().startsWith(want.toLowerCase())) {
    const after = raw.slice(want.length).trim();
    if (!after) return true;
    if (/^(&|,|،|و|feat\b|ft\b|featuring\b|with\b|and\b|x\b|vs\b)/i.test(after)) return true;
  }
  return false;
}

async function deezerArtist(name) {
  const s = await fetchJson(`${DEEZER}/search/artist?q=${encodeURIComponent(name)}&limit=6`, { timeout: 9000 });
  const target = cleanText(name);
  const list = s?.data || [];
  let best = null;
  for (const a of list) {
    const an = cleanText(a.name);
    let sc = 0;
    if (an === target) sc += 4;
    else if (an.includes(target) || target.includes(an)) sc += 2;
    else continue;
    if (a.nb_fan) sc += Math.min(2, Math.log10(Math.max(10, a.nb_fan)) / 2);
    if (!best || sc > best.sc) best = { sc, a };
  }
  if (!best) return { artist: null, tracks: [] };
  const a = best.a;
  const top = await fetchJson(`${DEEZER}/artist/${a.id}/top?limit=100`, { timeout: 9000 }).catch(() => null);
  const tracks = (top?.data || []).map(fromDeezer).filter((t) => t && t.preview && sameArtist(t.artist, name));
  return {
    artist: { id: a.id, name: a.name, artwork: a.picture_xl || a.picture_big || '' },
    tracks,
  };
}

async function itunesArtist(name) {
  const s = await fetchJson(
    `${ITUNES}/search?term=${encodeURIComponent(name)}&media=music&entity=musicArtist&limit=6&country=us`,
    { timeout: 9000 }
  );
  const target = cleanText(name);
  let best = null;
  for (const a of s?.results || []) {
    const an = cleanText(a.artistName);
    let sc = 0;
    if (an === target) sc += 4;
    else if (an.includes(target) || target.includes(an)) sc += 2;
    else continue;
    if (!best || sc > best.sc) best = { sc, a };
  }
  if (!best) return { artist: null, tracks: [] };
  const a = best.a;
  const look = await fetchJson(`${ITUNES}/lookup?id=${a.artistId}&entity=song&limit=200&country=us`, { timeout: 10000 }).catch(() => null);
  const tracks = (look?.results || []).map(fromItunes).filter((t) => t && t.preview && sameArtist(t.artist, name));
  return { artist: { id: a.artistId, name: a.artistName, artwork: '' }, tracks };
}

/** Full discography list for one artist, popular tracks first. */
export async function getArtist(name) {
  const q = String(name || '').trim().slice(0, 100);
  if (!q) return { name: '', artwork: '', tracks: [] };
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const [dz, it] = await Promise.allSettled([deezerArtist(q), itunesArtist(q)]);
  const dzTracks = dz.status === 'fulfilled' ? dz.value.tracks : [];
  const itTracks = it.status === 'fulfilled' ? it.value.tracks : [];
  if (dz.status === 'rejected') console.warn('[artist] deezer failed:', dz.reason?.message);
  if (it.status === 'rejected') console.warn('[artist] itunes failed:', it.reason?.message);
  if (!dzTracks.length && !itTracks.length && dz.status === 'rejected' && it.status === 'rejected') {
    throw new Error('artist lookup failed');
  }
  // Deezer top tracks come in popularity order; iTunes lookup follows.
  const merged = dedupeTracks([...dzTracks, ...itTracks]).slice(0, 120);
  const artwork =
    (dz.status === 'fulfilled' && dz.value.artist?.artwork) ||
    (it.status === 'fulfilled' && it.value.artist?.artwork) ||
    merged.find((t) => t.artwork)?.artwork ||
    '';
  const displayName =
    (it.status === 'fulfilled' && it.value.artist?.name) ||
    (dz.status === 'fulfilled' && dz.value.artist?.name) ||
    q;
  const data = { name: displayName || q, artwork, tracks: merged };
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return data;
}
