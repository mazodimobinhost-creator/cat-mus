// Deezer provider: songs, artists, albums as separate entities with stable IDs. Also gives popularity order.
import { fetchJson, fromDeezer, DEEZER } from '../catalog.js';

export function artistEntity(raw) {
  if (!raw || !raw.id) return null;
  return {
    id: `dz:artist:${raw.id}`,
    kind: 'artist',
    name: raw.name || '',
    artwork: raw.picture_xl || raw.picture_big || raw.picture_medium || '',
    fans: raw.nb_fan || 0,
    source: 'deezer',
  };
}

export function albumEntity(raw) {
  if (!raw || !raw.id) return null;
  const type = raw.record_type === 'single' || raw.record_type === 'ep' ? 'single' : 'album';
  return {
    id: `dz:album:${raw.id}`,
    kind: 'album',
    title: raw.title || '',
    artist: raw.artist?.name || '',
    artistId: raw.artist?.id ? `dz:artist:${raw.artist.id}` : null,
    artwork: raw.cover_xl || raw.cover_big || raw.cover_medium || '',
    releaseDate: raw.release_date || null,
    trackCount: raw.nb_tracks || 0,
    type,
    source: 'deezer',
  };
}

export async function searchSongs(q, limit = 25) {
  const data = await fetchJson(`${DEEZER}/search?q=${encodeURIComponent(q)}&limit=${Math.min(50, limit)}`);
  return (data?.data || []).map(fromDeezer).filter((t) => t && t.preview);
}

export async function searchArtists(q, limit = 8) {
  const data = await fetchJson(`${DEEZER}/search/artist?q=${encodeURIComponent(q)}&limit=${Math.min(25, limit)}`).catch(() => null);
  return (data?.data || []).map(artistEntity).filter(Boolean);
}

export async function searchAlbums(q, limit = 8) {
  const data = await fetchJson(`${DEEZER}/search/album?q=${encodeURIComponent(q)}&limit=${Math.min(25, limit)}`).catch(() => null);
  return (data?.data || []).map(albumEntity).filter(Boolean);
}

export async function artistInfo(artistId) {
  const raw = await fetchJson(`${DEEZER}/artist/${encodeURIComponent(artistId)}`).catch(() => null);
  return artistEntity(raw);
}

export async function artistTop(artistId, limit = 100) {
  const data = await fetchJson(`${DEEZER}/artist/${encodeURIComponent(artistId)}/top?limit=${Math.min(100, limit)}`).catch(() => null);
  return (data?.data || []).map(fromDeezer).filter((t) => t && t.preview);
}

export async function artistAlbums(artistId) {
  const data = await fetchJson(`${DEEZER}/artist/${encodeURIComponent(artistId)}/albums?limit=100`).catch(() => null);
  return (data?.data || []).map(albumEntity).filter(Boolean);
}

export async function albumDetails(albumId) {
  const data = await fetchJson(`${DEEZER}/album/${encodeURIComponent(albumId)}`).catch(() => null);
  if (!data || !data.id) return null;
  const tracks = (data.tracks?.data || []).map(fromDeezer).filter((t) => t && t.preview);
  return { album: albumEntity(data), tracks };
}
