// Categorized search: separate entity types (tracks, artists, albums, playlists) with persistent IDs.
import { searchAll, cleanText, normKey } from './catalog.js';
import * as itunes from './providers/itunes.js';
import * as deezer from './providers/deezer.js';

const cache = new Map();
const TTL = 5 * 60 * 1000;

function queryTokens(q) {
  return cleanText(q).split(/\s+/).filter((t) => t.length > 1);
}

function entityMatches(text, tokens) {
  const hay = cleanText(text);
  if (!hay) return false;
  return tokens.every((t) => hay.includes(t));
}

export async function searchEntities(q, { limit = 40 } = {}) {
  const query = String(q || '').trim().slice(0, 120);
  if (!query) return { query: '', tracks: [], artists: [], albums: [], playlists: [] };
  const key = `${query.toLowerCase()}|${limit}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  const tokens = queryTokens(query);
  const [tracksR, dzArtistsR, itArtistsR, dzAlbumsR, itAlbumsR] = await Promise.allSettled([
    searchAll(query, Math.min(100, Math.max(20, limit))),
    deezer.searchArtists(query, 10),
    itunes.searchArtists(query, 10),
    deezer.searchAlbums(query, 10),
    itunes.searchAlbums(query, 10),
  ]);

  const tracks = tracksR.status === 'fulfilled' ? tracksR.value : [];
  const tracksWithAlbum = tracks.map((t) => ({ ...t, albumId: albumIdOf(t) }));

  // Artists: only real provider artists whose name matches the query tokens.
  const artistsMap = new Map();
  for (const r of [dzArtistsR, itArtistsR]) {
    if (r.status !== 'fulfilled') continue;
    for (const a of r.value) {
      if (!entityMatches(a.name, tokens)) continue;
      const k = normKey(a.name);
      const prev = artistsMap.get(k);
      if (!prev) artistsMap.set(k, { ...a, ids: a.source === 'deezer' ? { deezer: a.id.split(':').pop() } : { itunes: a.id.split(':').pop() } });
      else {
        // merge provider ids under one persistent entity id
        prev.ids = { ...prev.ids, ...(a.source === 'deezer' ? { deezer: a.id.split(':').pop() } : { itunes: a.id.split(':').pop() }) };
        if (!prev.artwork && a.artwork) prev.artwork = a.artwork;
        if (a.source === 'deezer') {
          prev.id = a.id;
          prev.artwork = a.artwork || prev.artwork;
          prev.fans = a.fans || prev.fans;
        }
      }
    }
  }
  const artists = [...artistsMap.values()].sort((a, b) => (b.fans || 0) - (a.fans || 0));

  // Albums: merge both providers, keep ones whose title or artist match.
  const albumsMap = new Map();
  for (const r of [dzAlbumsR, itAlbumsR]) {
    if (r.status !== 'fulfilled') continue;
    for (const al of r.value) {
      if (!al) continue;
      if (!entityMatches(al.title, tokens) && !entityMatches(al.artist, tokens)) continue;
      const k = normKey(al.title, al.artist);
      const prev = albumsMap.get(k);
      if (!prev) albumsMap.set(k, al);
      else if (al.source === 'deezer' && prev.source !== 'deezer') albumsMap.set(k, al);
    }
  }
  const albums = [...albumsMap.values()].slice(0, 16);

  const data = { query, tracks: tracksWithAlbum, artists: artists.slice(0, 12), albums, playlists: [] };
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return data;
}

function albumIdOf(t) {
  if (t.source === 'deezer' && t.deezerId) return `dz:album:${t.deezerId}`;
  if (t.source === 'itunes' && t.itunesId) return `it:album:${t.itunesId}`;
  return null;
}
