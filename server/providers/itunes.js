// iTunes provider: songs, artists, albums as separate entities with stable IDs.
import { fetchJson, fromItunes, upgradeArtwork, cleanText, ITUNES } from '../catalog.js';

export function artistEntity(raw) {
  if (!raw || !raw.artistId) return null;
  return {
    id: `it:artist:${raw.artistId}`,
    kind: 'artist',
    name: raw.artistName || '',
    artwork: upgradeArtwork(raw.artworkUrl100 || raw.artworkUrl60 || '') || '',
    genre: raw.primaryGenreName || '',
    source: 'itunes',
  };
}

function albumType(trackCount) {
  return trackCount > 0 && trackCount <= 3 ? 'single' : 'album';
}

export function albumEntity(raw) {
  if (!raw || !raw.collectionId) return null;
  return {
    id: `it:album:${raw.collectionId}`,
    kind: 'album',
    title: raw.collectionName || '',
    artist: raw.artistName || '',
    artwork: upgradeArtwork(raw.artworkUrl100 || raw.artworkUrl60 || '') || '',
    releaseDate: raw.releaseDate || null,
    trackCount: raw.trackCount || 0,
    type: albumType(raw.trackCount || 0),
    source: 'itunes',
  };
}

export async function searchSongs(q, limit = 25) {
  const url = `${ITUNES}/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=${Math.min(50, limit)}&country=us`;
  const data = await fetchJson(url);
  return (data?.results || []).map(fromItunes).filter((t) => t && t.preview);
}

export async function searchArtists(q, limit = 8) {
  const url = `${ITUNES}/search?term=${encodeURIComponent(q)}&media=music&entity=musicArtist&limit=${Math.min(25, limit)}&country=us`;
  const data = await fetchJson(url);
  return (data?.results || []).map(artistEntity).filter(Boolean);
}

export async function searchAlbums(q, limit = 8) {
  const url = `${ITUNES}/search?term=${encodeURIComponent(q)}&media=music&entity=album&limit=${Math.min(25, limit)}&country=us`;
  const data = await fetchJson(url);
  return (data?.results || []).map(albumEntity).filter(Boolean);
}

export async function artistInfo(artistId) {
  const data = await fetchJson(`${ITUNES}/lookup?id=${encodeURIComponent(artistId)}&country=us`).catch(() => null);
  const raw = (data?.results || [])[0];
  return raw ? artistEntity(raw) : null;
}

export async function artistTracks(artistId, limit = 200) {
  const data = await fetchJson(`${ITUNES}/lookup?id=${encodeURIComponent(artistId)}&entity=song&limit=${limit}&country=us`).catch(() => null);
  return (data?.results || []).map(fromItunes).filter((t) => t && t.preview);
}

export async function artistAlbums(artistId) {
  const data = await fetchJson(`${ITUNES}/lookup?id=${encodeURIComponent(artistId)}&entity=album&limit=200&country=us`).catch(() => null);
  return (data?.results || []).map(albumEntity).filter(Boolean);
}

export async function albumDetails(collectionId) {
  const data = await fetchJson(`${ITUNES}/lookup?id=${encodeURIComponent(collectionId)}&entity=song&limit=200&country=us`).catch(() => null);
  const results = data?.results || [];
  const first = results.find((r) => r.collectionId);
  if (!first) return null;
  const tracks = results.map(fromItunes).filter((t) => t && t.preview);
  return { album: albumEntity(first), tracks };
}

export { cleanText };
