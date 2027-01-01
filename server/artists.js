// Artist catalog: independent artist entities with stable IDs, discography, popular tracks,
// albums, singles and collaborations.
import { cleanText, normKey, dedupeTracks } from './catalog.js';
import { sameArtist } from './artist.js';
import * as itunes from './providers/itunes.js';
import * as deezer from './providers/deezer.js';
import { getEntity, saveEntity } from './catalogStore.js';

const cache = new Map();
const TTL = 6 * 60 * 60 * 1000;
const ID_RE = /^(it|dz):artist:(\d+)$/;

function bestByName(list, name) {
  const target = cleanText(name);
  let best = null;
  for (const a of list || []) {
    const n = cleanText(a.name);
    if (!n) continue;
    // Every word of the requested name must appear as a whole word in the candidate name
    // (so text like "Artist B" never matches an unrelated artist whose name starts with "artist b").
    const tt = target.split(' ').filter(Boolean);
    const nt = n.split(' ').filter(Boolean);
    if (tt.length && !tt.every((t) => nt.some((w) => w === t || (t.length >= 4 && w.startsWith(t))))) continue;
    let sc = 0;
    if (n === target) sc += 6;
    else if (n.startsWith(target) || target.startsWith(n)) sc += 3;
    else if (n.includes(target) || target.includes(n)) sc += 2;
    else sc += 1;
    sc += Math.min(2, Math.log10(Math.max(10, a.fans || 1)) / 3);
    if (!best || sc > best.sc) best = { sc, a };
  }
  return best?.a || null;
}

async function biography(name) {
  try {
    const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name.replace(/\s+/g, '_'))}?redirect=true`, {
      headers: { 'User-Agent': 'CatMusic/1.0 (music catalog)' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const d = await res.json();
    if (d?.type !== 'standard' || !d.extract) return null;
    if (!/singer|musician|rapper|band|musical|composer|songwriter|record producer|dj|duo|group/i.test(d.description || d.extract || '')) return null;
    return { text: d.extract, url: d.content_urls?.desktop?.page || null, source: 'wikipedia' };
  } catch {
    return null;
  }
}

// Alternate-script name (Persian <-> English) from Wikipedia interlanguage links (en <-> fa).
// Only real linked page titles are used; nothing is transliterated or guessed locally.
async function altName(name) {
  const src = String(name || '').trim();
  if (!src) return '';
  const isFa = /[\u0600-\u06FF]/.test(src);
  const pairs = isFa ? [['fa', 'en']] : [['en', 'fa']];
  for (const [from, to] of pairs) {
    try {
      const api = `https://${from}.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(src)}&prop=langlinks&lllang=${to}&redirects=1&format=json`;
      const res = await fetch(api, {
        headers: { 'User-Agent': 'CatMusic/1.0 (https://github.com/mazodimobinhost-creator/cat-mus)' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) continue;
      const d = await res.json();
      const pages = d?.query?.pages || {};
      for (const p of Object.values(pages)) {
        const ll = p?.langlinks?.[0]?.title || p?.langlinks?.[0]?.['*'];
        if (!ll) continue;
        const otherFa = /[\u0600-\u06FF]/.test(ll);
        if (otherFa !== isFa) return String(ll).trim();
      }
    } catch {
      /* try the next direction */
    }
  }
  return '';
}

/** Locate the artist entity by stable ID or by name. Never creates an artist from arbitrary text: the name must match a real provider artist. */
export async function findArtist(q) {
  const query = String(q || '').trim().slice(0, 120);
  if (!query) return null;
  const idMatch = query.match(ID_RE);
  if (idMatch) {
    const [, src, id] = idMatch;
    const saved = await getEntity(query);
    if (saved) return saved;
    const info = src === 'dz' ? await deezer.artistInfo(id) : await itunes.artistInfo(id);
    if (!info) return null;
    return { ...info, ids: src === 'dz' ? { deezer: id } : { itunes: id } };
  }
  const [dzList, itList] = await Promise.allSettled([deezer.searchArtists(query, 8), itunes.searchArtists(query, 8)]);
  // The requested name itself must match a real provider artist (no artist is invented from arbitrary text).
  const dz = dzList.status === 'fulfilled' ? bestByName(dzList.value, query) : null;
  const it = itList.status === 'fulfilled' ? bestByName(itList.value, query) : null;
  if (!dz && !it) return null;
  const displayName = dz?.name || it?.name || query;
  const ids = {};
  if (dz) ids.deezer = String(dz.id).replace(/^dz:artist:/, '');
  if (it) ids.itunes = String(it.id).replace(/^it:artist:/, '');
  return {
    id: dz?.id || it.id,
    kind: 'artist',
    name: displayName,
    artwork: dz?.artwork || it?.artwork || '',
    genre: it?.genre || '',
    source: dz ? 'deezer' : 'itunes',
    ids,
  };
}

/** Full artist profile: entity, biography, popular tracks, albums, singles, collaborations. */
export async function getArtistProfile(q) {
  const key = String(q || '').trim().toLowerCase();
  if (!key) return null;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  let artist = await findArtist(q);
  if (!artist) return null;
  // If we found one provider only, try to cross-link the other one by name for richer data.
  if (!artist.ids?.deezer || !artist.ids?.itunes) {
    const [dzList, itList] = await Promise.allSettled([deezer.searchArtists(artist.name, 5), itunes.searchArtists(artist.name, 5)]);
    if (!artist.ids?.deezer && dzList.status === 'fulfilled') {
      const dz = bestByName(dzList.value, artist.name);
      if (dz) artist = { ...artist, ids: { ...artist.ids, deezer: String(dz.id).replace(/^dz:artist:/, '') }, artwork: artist.artwork || dz.artwork };
    }
    if (!artist.ids?.itunes && itList.status === 'fulfilled') {
      const it = bestByName(itList.value, artist.name);
      if (it) artist = { ...artist, ids: { ...artist.ids, itunes: String(it.id).replace(/^it:artist:/, '') }, artwork: artist.artwork || it.artwork };
    }
  }

  const [dzTop, itTracks, dzAlbums, itAlbums, bio, nameAlt] = await Promise.all([
    artist.ids?.deezer ? deezer.artistTop(artist.ids.deezer, 100) : Promise.resolve([]),
    artist.ids?.itunes ? itunes.artistTracks(artist.ids.itunes, 200) : Promise.resolve([]),
    artist.ids?.deezer ? deezer.artistAlbums(artist.ids.deezer) : Promise.resolve([]),
    artist.ids?.itunes ? itunes.artistAlbums(artist.ids.itunes) : Promise.resolve([]),
    getEntity(`${artist.id}:bio`).catch(() => null).then((saved) => saved?.text ? saved : biography(artist.name)),
    altName(artist.name),
  ]);

  const allTracks = dedupeTracks([...dzTop, ...itTracks]).filter((t) => sameArtist(t.artist, artist.name));
  const popular = allTracks.slice(0, 10);
  const collaborations = allTracks.filter((t) => /(feat\.?|ft\.?|featuring|&|,| with | x | vs\.?)/i.test(t.artist) && sameArtist(t.artist, artist.name)).slice(0, 20);

  // Merge albums from Deezer and iTunes (dedupe by title, keep the entry with more info).
  const seen = new Map();
  for (const al of [...dzAlbums, ...itAlbums]) {
    if (!al) continue;
    if (al.artist && !sameArtist(al.artist, artist.name) && cleanText(al.artist) !== cleanText(artist.name)) {
      // Deezer/iTunes sometimes list featured albums; keep only when artist line starts with our artist.
      if (!cleanText(al.artist).startsWith(cleanText(artist.name))) continue;
    }
    const k = normKey(al.title);
    const prev = seen.get(k);
    if (!prev || (al.source === 'deezer' && !prev.source?.includes('deezer'))) seen.set(k, al);
  }
  const albumsAll = [...seen.values()].sort((a, b) => String(b.releaseDate || '').localeCompare(String(a.releaseDate || '')));
  const singles = albumsAll.filter((al) => al.type === 'single');
  const albums = albumsAll.filter((al) => al.type !== 'single');

  const data = {
    id: artist.id,
    kind: 'artist',
    name: artist.name,
    nameAlt: nameAlt && nameAlt.toLowerCase() !== String(artist.name).toLowerCase() ? nameAlt : '',
    artwork: artist.artwork || popular.find((t) => t.artwork)?.artwork || '',
    genre: artist.genre || '',
    biography: bio || null,
    source: artist.source || 'catalog',
    ids: artist.ids || {},
    popular,
    tracks: allTracks.slice(0, 120),
    albums: albums.slice(0, 40),
    singles: singles.slice(0, 40),
    collaborations,
  };
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  saveEntity(artist.id, 'artist', { id: data.id, name: data.name, artwork: data.artwork, genre: data.genre, biography: data.biography, source: data.source }).catch(() => {});
  if (bio) saveEntity(`${artist.id}:bio`, 'bio', bio).catch(() => {});
  return data;
}
