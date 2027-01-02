// Categorized search across every provider (iTunes, Deezer, SoundCloud) + the bundled seed catalog.
// Queries run in parallel in the typed script and in the known alternate-script name, results are
// merged and de-duplicated by artist / album id, and only real matches are kept (no filler rows).
import * as itunes from './providers/itunes.js';
import * as deezer from './providers/deezer.js';
import { scSearch, scSearchUsers } from './providers/soundcloud.js';
import { searchAll, normKey } from './catalog.js';
import { seedSearch, aliasNames, normText, tokenMatch } from './seedCatalog.js';
import { saveEntity } from './catalogStore.js';

const cache = new Map();
const TTL = 5 * 60 * 1000;

function nameTokens(name) {
  return normText(name).split(' ').filter(Boolean);
}

/** True when `text` contains all words of at least one candidate name (typed or alias). */
function matchesAny(text, candidates) {
  const hay = normText(text);
  if (!hay) return false;
  return candidates.some((c) => {
    const words = nameTokens(c);
    return words.length > 0 && words.every((w) => hay.includes(w));
  });
}

function isExact(text, candidates) {
  const t = normText(text);
  return candidates.some((c) => normText(c) === t);
}

function sourceId(a) {
  const num = String(a.id || '').split(':').pop();
  return a.source === 'deezer' ? { deezer: num } : a.source === 'itunes' ? { itunes: num } : {};
}

export async function searchEntities(q, { limit = 40 } = {}) {
  const query = String(q || '').trim().slice(0, 120);
  if (!query) return { query: '', tracks: [], artists: [], albums: [], playlists: [] };
  const key = `${query.toLowerCase()}|${limit}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  // Typed text + known alternate-script names (e.g. "محسن یگانه" -> "Mohsen Yeganeh").
  const names = aliasNames(query);
  const primary = names[0];

  const jobs = [];
  for (const n of names) {
    jobs.push(
      searchAll(n, Math.min(80, Math.max(limit, 30))).catch(() => []),
      deezer.searchArtists(n, 10).catch(() => []),
      itunes.searchArtists(n, 10).catch(() => []),
      deezer.searchAlbums(n, 10).catch(() => []),
      itunes.searchAlbums(n, 10).catch(() => []),
      scSearch(n, 20).catch(() => []),
      scSearchUsers(n, 8).catch(() => [])
    );
  }
  const settled = await Promise.allSettled(jobs);
  const trackLists = [];
  const dzArtists = [];
  const itArtists = [];
  const dzAlbums = [];
  const itAlbums = [];
  const scTracks = [];
  const scUsers = [];
  settled.forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    const k = i % 7;
    if (k === 0) trackLists.push(r.value || []);
    else if (k === 1) dzArtists.push(...(r.value || []));
    else if (k === 2) itArtists.push(...(r.value || []));
    else if (k === 3) dzAlbums.push(...(r.value || []));
    else if (k === 4) itAlbums.push(...(r.value || []));
    else if (k === 5) scTracks.push(...(r.value || []));
    else scUsers.push(...(r.value || []));
  });

  // Seed catalog: works in both scripts, even if every provider is slow or blocked.
  const seed = seedSearch(primary, { limit });
  for (const n of names.slice(1)) {
    const s2 = seedSearch(n, { limit });
    seed.artists.push(...s2.artists);
    seed.albums.push(...s2.albums);
    seed.tracks.push(...s2.tracks);
  }

  // ---- artists: only real matches (name contains every word of the typed or alias name) ----
  const artistsMap = new Map();
  for (const a of seed.artists) {
    if (!a || artistsMap.has(a.id)) continue;
    artistsMap.set(a.id, { ...a, ids: {}, rank: isExact(a.name, names) || isExact(a.nameAlt, names) ? 0 : 1 });
  }
  const seedByName = new Map();
  for (const a of artistsMap.values()) {
    seedByName.set(normText(a.name), a);
    if (a.nameAlt) seedByName.set(normText(a.nameAlt), a);
  }
  // Only artists whose name really is the searched name (typed or alias): no unrelated look-alikes.
  const artistNameOk = (name) => isExact(name, names);
  for (const a of [...dzArtists, ...itArtists]) {
    if (!a || !a.name) continue;
    if (!artistNameOk(a.name)) continue;
    const nk = normText(a.name);
    const seedHit = seedByName.get(nk);
    const target = seedHit || artistsMap.get(nk) || null;
    const ids = sourceId(a);
    if (target) {
      target.ids = { ...(target.ids || {}), ...ids };
      if (!target.artwork && a.artwork) target.artwork = a.artwork;
      if (a.fans && !target.fans) target.fans = a.fans;
      if (a.source === 'deezer' && !String(target.id).startsWith('dz:')) target.providerId = a.id;
    } else {
      artistsMap.set(nk, {
        id: a.source === 'deezer' ? a.id : nk,
        kind: 'artist',
        name: a.name,
        nameAlt: '',
        artwork: a.artwork || '',
        genre: a.genre || '',
        source: a.source,
        ids,
        fans: a.fans || 0,
        rank: isExact(a.name, names) ? 0 : 1,
      });
    }
  }
  // SoundCloud users whose name really is the query (whole-word match, not a substring look-alike).
  const scUserHit = (text) => {
    const tw = normText(text).split(' ').filter(Boolean);
    if (!tw.length) return false;
    return names.some((n) => {
      const qw = normText(n).split(' ').filter(Boolean);
      return qw.length > 0 && qw.every((w) => tw.includes(w));
    });
  };
  for (const u of scUsers) {
    if (!u || !u.username) continue;
    if (!scUserHit(u.username) && !(u.fullName && scUserHit(u.fullName))) continue;
    if ((u.followers || 0) < 30 && !isExact(u.username, names)) continue;
    const nk = normText(u.username);
    let target = null;
    for (const x of artistsMap.values()) {
      if (normText(x.name) === nk || normText(x.nameAlt || '') === nk) { target = x; break; }
    }
    if (target) {
      if (!target.artwork && u.avatarUrl) target.artwork = u.avatarUrl;
      if (u.followers && !target.fans) target.fans = u.followers;
    } else {
      artistsMap.set(nk, {
        id: `sc:artist:${u.id}`,
        kind: 'artist',
        name: u.username,
        nameAlt: '',
        artwork: u.avatarUrl || '',
        genre: '',
        source: 'soundcloud',
        ids: {},
        fans: u.followers || 0,
        rank: isExact(u.username, names) ? 0 : 1,
      });
    }
  }
  // No artist entity at all, but SoundCloud has matching tracks: still give the artist a page.
  if (artistsMap.size === 0 && scTracks.length > 0) {
    const namesHit = (t) => matchesAny(t.title || '', names) || matchesAny(t.uploader || t.artist || '', names);
    if (scTracks.some(namesHit) || names.some((n) => tokenMatch(n, scTracks[0]?.title || ''))) {
      const label = query;
      artistsMap.set(normText(label), {
        id: label,
        kind: 'artist',
        name: label,
        nameAlt: '',
        artwork: scTracks.find((t) => t.artwork)?.artwork || '',
        genre: '',
        source: 'soundcloud',
        ids: {},
        fans: 0,
        rank: 1,
      });
    }
  }
  const artists = [...artistsMap.values()]
    .sort((a, b) => a.rank - b.rank || (b.fans || 0) - (a.fans || 0))
    .slice(0, 14);

  // ---- albums: merge by title+artist, seed first, exact matches first ----
  const albumsMap = new Map();
  for (const al of seed.albums) {
    if (!al) continue;
    const k = normKey(al.title);
    if (!albumsMap.has(k)) albumsMap.set(k, { ...al, rank: isExact(al.title, names) || isExact(al.titleAlt, names) ? 0 : 1 });
  }
  for (const al of [...dzAlbums, ...itAlbums]) {
    if (!al || !al.title) continue;
    // Only albums by this artist, or albums whose title really is the search phrase.
    const byArtist = seed.artists.length > 0 || artists.some((x) => tokenMatch(x.name, al.artist || '') || (x.nameAlt && tokenMatch(x.nameAlt, al.artist || '')) || tokenMatch(al.artist || '', x.name) || (x.nameAlt && tokenMatch(al.artist || '', x.nameAlt)));
    const titleOk = names.some((c) => tokenMatch(c, al.title));
    if (!byArtist && !titleOk) continue;
    const k = normKey(al.title);
    const prev = albumsMap.get(k);
    if (!prev) {
      albumsMap.set(k, { ...al, rank: isExact(al.title, names) ? 0 : 1 });
    } else if (al.source === 'deezer' && prev.source !== 'deezer' && !prev.seed) {
      albumsMap.set(k, al);
    } else if (al.source === 'deezer' && prev.seed && !prev.providerId) {
      prev.providerId = al.id;
      if (!prev.artwork && al.artwork) prev.artwork = al.artwork;
    }
  }
  const albums = [...albumsMap.values()].sort((a, b) => a.rank - b.rank).slice(0, 18);

  // ---- tracks: seed + all providers, strict match, dedupe by id and title+artist ----
  const seenIds = new Set();
  const seenKeys = new Set();
  const artistNames = new Set(artists.flatMap((a) => [a.name, a.nameAlt].filter(Boolean)));
  const tracks = [];
  const pushTrack = (t, rank) => {
    if (!t || !t.title) return;
    if (seenIds.has(t.id)) return;
    const k = normKey(t.title, t.artist);
    if (seenKeys.has(k)) return;
    seenIds.add(t.id);
    seenKeys.add(k);
    tracks.push({ ...t, albumId: t.albumId || albumIdOf(t), _rank: rank });
  };
  for (const t of seed.tracks) {
    const byArtist = [...artistNames].some((n) => tokenMatch(n, t.artist || '') || tokenMatch(t.artist || '', n));
    const byTitle = names.some((c) => tokenMatch(c, t.title) || tokenMatch(c, t.titleAlt || ''));
    if (!byArtist && !byTitle) continue;
    pushTrack(t, byArtist || isExact(t.title, names) ? 0 : 1);
  }
  for (const t of [...trackLists.flat(), ...scTracks]) {
    if (!t || !t.title) continue;
    const byArtist = [...artistNames].some((n) => tokenMatch(n, t.artist || '') || tokenMatch(t.artist || '', n));
    const byTitle = names.some((c) => tokenMatch(c, t.title));
    // Only tracks by a matched artist, or tracks whose title really matches the query (no filler rows).
    if (!byArtist && !byTitle) continue;
    pushTrack(t, byArtist || isExact(t.title, names) ? 0 : 1);
  }
  tracks.sort((a, b) => a._rank - b._rank);
  const finalTracks = tracks.slice(0, 60).map(({ _rank, ...t }) => t);

  // Add cached results as the app searches (persisted in Postgres / data/catalog-store.json).
  for (const a of artists.slice(0, 6)) {
    saveEntity(a.id, 'artist', { id: a.id, name: a.name, nameAlt: a.nameAlt || '', artwork: a.artwork || '', genre: a.genre || '', biography: null, source: a.source || 'catalog', ids: a.ids || {}, seed: !!a.seed }).catch(() => {});
  }
  for (const al of albums.slice(0, 6)) {
    saveEntity(al.id, 'album', { id: al.id, title: al.title, artist: al.artist, artistId: al.artistId || null, artwork: al.artwork || '', releaseDate: al.releaseDate || null, type: al.type || 'album', trackCount: al.trackCount || 0, source: al.source || 'catalog', seed: !!al.seed }).catch(() => {});
  }

  const data = { query, aliases: names, tracks: finalTracks, artists, albums, playlists: [] };
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return data;
}

function albumIdOf(t) {
  if (t.source === 'deezer' && t.deezerId) return `dz:album:${t.deezerId}`;
  if (t.source === 'itunes' && t.itunesId) return `it:album:${t.itunesId}`;
  return null;
}
