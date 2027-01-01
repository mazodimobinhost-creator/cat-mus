// Album catalog: independent album entities with stable IDs, release date, main artist, track listing, type.
import * as itunes from './providers/itunes.js';
import * as deezer from './providers/deezer.js';
import { getEntity, saveEntity } from './catalogStore.js';
import { findSeedAlbum } from './seedCatalog.js';

const cache = new Map();
const TTL = 12 * 60 * 60 * 1000;
const ID_RE = /^(it|dz):album:(\d+)$/;

export function albumIdFromTrack(track) {
  if (!track) return null;
  if (track.id && /^(it|dz):album:\d+$/.test(track.id)) return track.id;
  if (track.source === 'deezer' && track.deezerId) return `dz:album:${track.deezerId}`;
  if (track.source === 'itunes' && track.itunesId) return `it:album:${track.itunesId}`;
  return null;
}

/** Get an album entity + track listing by stable ID (it:album:... or dz:album:...). */
export async function getAlbum(id) {
  const raw = String(id || '').trim();
  if (raw.startsWith('seed:album:')) {
    const hitSeed = cache.get(raw);
    if (hitSeed && Date.now() - hitSeed.at < TTL) return hitSeed.data;
    const seedAlbum = findSeedAlbum(raw);
    if (seedAlbum) {
      cache.set(raw, { at: Date.now(), data: seedAlbum });
      saveEntity(seedAlbum.id, 'album', { id: seedAlbum.id, title: seedAlbum.title, artist: seedAlbum.artist, artistId: seedAlbum.artistId || null, artwork: seedAlbum.artwork, releaseDate: seedAlbum.releaseDate, type: seedAlbum.type, trackCount: seedAlbum.trackCount, source: 'seed', seed: true }).catch(() => {});
      return seedAlbum;
    }
    return null;
  }
  const m = raw.match(ID_RE);
  if (!m) return null;
  const hit = cache.get(raw);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const [, src, numId] = m;
  const details = src === 'dz' ? await deezer.albumDetails(numId) : await itunes.albumDetails(numId);
  if (!details || !details.album) {
    const saved = await getEntity(raw);
    if (saved?.album) return saved;
    return null;
  }
  const album = {
    ...details.album,
    trackCount: details.album.trackCount || details.tracks.length,
    duration: details.tracks.reduce((n, t) => n + (t.duration || 0), 0),
    tracks: details.tracks,
  };
  cache.set(raw, { at: Date.now(), data: album });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  saveEntity(album.id, 'album', { id: album.id, title: album.title, artist: album.artist, artistId: album.artistId || null, artwork: album.artwork, releaseDate: album.releaseDate, type: album.type, trackCount: album.trackCount, source: album.source }).catch(() => {});
  return album;
}
