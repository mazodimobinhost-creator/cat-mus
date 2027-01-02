// Artist catalog: independent artist entities with stable IDs, full discography, popular tracks,
// albums, singles and collaborations. Built from the merged catalog: bundled seed catalog (both
// scripts) + iTunes + Deezer + SoundCloud, for the typed name and its known alternate-script name.
import { normKey, dedupeTracks } from './catalog.js';
import { sameArtist } from './artist.js';
import * as itunes from './providers/itunes.js';
import * as deezer from './providers/deezer.js';
import { scSearch, scArtist, scUser, scSearchUsers } from './providers/soundcloud.js';
import { getEntity, saveEntity } from './catalogStore.js';
import { findSeedArtist, seedArtistProfile, aliasNames, normText, isPersian } from './seedCatalog.js';

const cache = new Map();
const TTL = 6 * 60 * 60 * 1000;
const ID_RE = /^(it|dz):artist:(\d+)$/;

/** Best provider artist for one of the candidate names; every word of the name must be present. */
function bestByName(list, candidates) {
  let best = null;
  for (const a of list || []) {
    const n = normText(a.name);
    if (!n) continue;
    const nt = n.split(' ').filter(Boolean);
    let sc = -1;
    for (const c of candidates) {
      const target = normText(c);
      const tt = target.split(' ').filter(Boolean);
      if (!tt.length) continue;
      if (!tt.every((t) => nt.some((w) => w === t || (t.length >= 4 && w.startsWith(t))))) continue;
      let s = 0;
      if (n === target) s += 6;
      else if (n.startsWith(target) || target.startsWith(n)) s += 3;
      else if (n.includes(target) || target.includes(n)) s += 2;
      else s += 1;
      if (s > sc) sc = s;
    }
    if (sc < 0) continue;
    sc += Math.min(2, Math.log10(Math.max(10, a.fans || 1)) / 3);
    if (!best || sc > best.sc) best = { sc, a };
  }
  return best?.a || null;
}

async function biography(name) {
  try {
    const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(String(name || '').replace(/\s+/g, '_'))}?redirect=true`, {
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
  const fa = isPersian(src);
  const pairs = fa ? [['fa', 'en']] : [['en', 'fa']];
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
        if (isPersian(ll) !== fa) return String(ll).trim();
      }
    } catch {
      /* try the next direction */
    }
  }
  return '';
}

async function providerIdsFor(names) {
  const dzList = await Promise.all(names.map((n) => deezer.searchArtists(n, 6).catch(() => [])));
  const itList = await Promise.all(names.map((n) => itunes.searchArtists(n, 6).catch(() => [])));
  const dz = bestByName(dzList.flat(), names);
  const it = bestByName(itList.flat(), names);
  const ids = {};
  if (dz) ids.deezer = String(dz.id).replace(/^dz:artist:/, '');
  if (it) ids.itunes = String(it.id).replace(/^it:artist:/, '');
  return { dz, it, ids };
}

/** Locate the artist entity by stable ID, seed id, or name/alias. Never invents an artist from arbitrary text. */
export async function findArtist(q) {
  const query = String(q || '').trim().slice(0, 120);
  if (!query) return null;
  const seedA = findSeedArtist(query);
  const names = aliasNames(query);
  const idMatch = query.match(ID_RE);
  if (idMatch) {
    const [, src, id] = idMatch;
    const saved = await getEntity(query);
    const info = src === 'dz' ? await deezer.artistInfo(id) : await itunes.artistInfo(id);
    if (!info && !saved) return null;
    const name = info?.name || saved?.name || query;
    const seedByName = findSeedArtist(name);
    const ids = src === 'dz' ? { deezer: id } : { itunes: id };
    if (seedByName) {
      if (src === 'dz' && !ids.itunes) ids.itunes = seedByName.ids?.itunes;
      if (src === 'itunes' && !ids.deezer) ids.deezer = seedByName.ids?.deezer;
      return { id: seedByName.id, seedId: seedByName.id, name: seedByName.name, nameFa: seedByName.nameFa || '', artwork: info?.artwork || '', genre: info?.genre || seedByName.genre || '', source: 'seed', ids };
    }
    return { ...info, id: info?.id || query, name, nameFa: '', ids };
  }
  const scId = query.match(/^sc:artist:(\d+)$/);
  if (scId) {
    const prof = await scUser(scId[1], 100).catch(() => null);
    if (!prof || !prof.user) return null;
    return { id: query, seedId: null, name: prof.user.username || query, nameFa: '', aliases: [prof.user.username, prof.user.fullName].filter(Boolean), artwork: prof.user.avatarUrl || '', genre: '', source: 'soundcloud', ids: {}, scUser: prof.user, scTracks: prof.tracks };
  }
  const { dz, it, ids } = await providerIdsFor(names);
  if (!seedA && !dz && !it) {
    // Unknown artist (not in the seed catalog or iTunes/Deezer): build the artist from SoundCloud.
    const sc = await scArtist(query, { aliases: names }).catch(() => null);
    if (!sc || !sc.tracks?.length) return null;
    return {
      id: sc.user?.id ? `sc:artist:${sc.user.id}` : query,
      seedId: null,
      name: sc.user?.username || query,
      nameFa: '',
      aliases: names,
      artwork: sc.user?.avatarUrl || sc.tracks.find((t) => t.artwork)?.artwork || '',
      genre: '',
      source: 'soundcloud',
      ids: {},
      scUser: sc.user || null,
      scTracks: sc.tracks,
    };
  }
  return {
    id: seedA?.id || dz?.id || it?.id,
    seedId: seedA?.id || null,
    name: seedA?.name || dz?.name || it?.name || query,
    nameFa: seedA?.nameFa || '',
    aliases: names,
    artwork: dz?.artwork || it?.artwork || seedA?.artwork || '',
    genre: seedA?.genre || it?.genre || '',
    source: seedA ? 'seed' : dz ? 'deezer' : 'itunes',
    ids,
  };
}

async function discographyFor(artist) {
  const ids = artist.ids || {};
  let { dz, it, ids: fullIds } = { dz: null, it: null, ids };
  if (!ids.deezer || !ids.itunes) {
    const probeNames = [artist.name];
    if (artist.nameFa) probeNames.push(artist.nameFa);
    const res = await providerIdsFor(probeNames).catch(() => ({ dz: null, it: null, ids: {} }));
    fullIds = { ...res.ids, ...ids };
    // The artist name may be Persian (from the seed catalog); also try the Wikipedia English name.
    if ((!fullIds.deezer || !fullIds.itunes) && artist.nameFa) {
      const en = await altName(artist.nameFa).catch(() => '');
      if (en) {
        const res2 = await providerIdsFor([en]).catch(() => ({ ids: {} }));
        fullIds = { ...res2.ids, ...fullIds };
      }
    }
  }
  return fullIds;
}

/** Full artist profile: entity, biography, popular tracks, albums, singles, collaborations (cached). */
export async function getArtistProfile(q) {
  const rawQ = String(q || '').trim().slice(0, 120);
  const key = rawQ.toLowerCase();
  if (!key) return null;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  // Cached profile stored on disk / Postgres: second open is instant even after a server restart.
  const storedKey = `profile:${key}`;
  const seedA = findSeedArtist(rawQ);
  if (!seedA) {
    const saved = await getEntity(storedKey).catch(() => null);
    if (saved && saved.id) {
      cache.set(key, { at: Date.now(), data: saved });
      return saved;
    }
  }

  const artist = await findArtist(rawQ);
  if (!artist) return null;
  const names = [...new Set([rawQ, artist.name, artist.nameFa, ...(artist.aliases || [])].filter(Boolean))];
  const latin = artist.name || names.find((n) => !isPersian(n)) || rawQ;
  const faName = artist.nameFa || names.find((n) => isPersian(n)) || '';
  const ids = await discographyFor(artist);

  // SoundCloud: the artist's own user uploads + track search in both scripts (wide results,
  // because many unknown Iranian rappers and remixes only exist on SoundCloud).
  const scTerms = [...new Set([latin, rawQ, faName, artist.name, ...(artist.aliases || [])].filter(Boolean))];
  const scOwn = artist.scTracks ? Promise.resolve({ user: artist.scUser || null, tracks: artist.scTracks }) : scArtist(rawQ, { aliases: names }).catch(() => null);
  const [dzTop, itTracks, scProfile, scSearchLists, dzAlbums, itAlbums, bio, wikiAlt] = await Promise.all([
    ids.deezer ? deezer.artistTop(ids.deezer, 100) : Promise.resolve([]),
    ids.itunes ? itunes.artistTracks(ids.itunes, 200) : Promise.resolve([]),
    scOwn,
    Promise.all(scTerms.slice(0, 2).map((n) => scSearch(n, 30).catch(() => []))),
    ids.deezer ? deezer.artistAlbums(ids.deezer) : Promise.resolve([]),
    ids.itunes ? itunes.artistAlbums(ids.itunes) : Promise.resolve([]),
    getEntity(`${artist.id}:bio`).catch(() => null).then((saved) => saved?.text ? saved : biography(latin)),
    faName ? Promise.resolve('') : altName(latin),
  ]);
  const scOwnTracks = Array.isArray(scProfile?.tracks) ? scProfile.tracks : [];
  const scTracks = [...scOwnTracks, ...(scSearchLists.flat() || [])];
  if (scProfile?.user && !artist.artwork) artist.artwork = scProfile.user.avatarUrl || '';

  const isKnown = (t) => {
    if (!t || !t.artist) return false;
    return names.some((n) => sameArtist(t.artist, n)) || sameArtist(t.artist, latin);
  };
  // SoundCloud tracks: the artist's own uploads, or uploads whose title / uploader has the artist name.
  const SC_NOISE = /\b(type beat|instrumental|karaoke|reaction|mashup|compilation|best of|podcast|slowed|sped up|nightcore|8d|bass boosted)\b|کاور|میکس ?خفن|گلچین/i;
  const nameIn = (hay, nn) => {
    if (!hay || !nn) return false;
    const h = normText(hay);
    const n = normText(nn);
    return h === n || ` ${h} `.includes(` ${n} `) || (n.length >= 4 && h.includes(n));
  };
  const ownIds = new Set(scOwnTracks.map((t) => t.id));
  const scKnown = (t) => {
    if (!t || !t.title) return false;
    if (ownIds.has(t.id)) return true;
    if (SC_NOISE.test(t.title)) return false;
    return names.some((n) => sameArtist(t.uploader || '', n) || sameArtist(t.artist || '', n) || nameIn(t.title, n));
  };

  // ---- seed catalog tracks/albums first (they carry both scripts and work without any relay) ----
  const sp = seedA ? seedArtistProfile(seedA) : null;
  const mergedTracks = [];
  const seenTrackIds = new Set();
  const seenTrackKeys = new Set();
  const addTrack = (t) => {
    if (!t || !t.title || seenTrackIds.has(t.id)) return;
    const k = normKey(t.playTitle || t.title, t.playArtist || t.artist);
    if (seenTrackKeys.has(k)) return;
    seenTrackIds.add(t.id);
    seenTrackKeys.add(k);
    mergedTracks.push(t);
  };
  for (const t of sp?.tracks || []) addTrack(t);
  for (const t of dedupeTracks([...scTracks])) {
    if (scKnown(t)) addTrack(t);
  }
  for (const t of dedupeTracks([...dzTop, ...itTracks])) {
    if (isKnown(t)) addTrack(t);
  }

  // ---- albums: seed discography first, then provider albums (dedupe by normalized title) ----
  const seenAlbumKeys = new Set();
  const albumsAll = [];
  const addAlbum = (al) => {
    if (!al || !al.title) return;
    const k = normKey(al.title);
    if (seenAlbumKeys.has(k)) return;
    seenAlbumKeys.add(k);
    albumsAll.push(al);
  };
  for (const al of [...(sp?.albums || []), ...(sp?.singles || [])]) addAlbum(al);
  for (const al of [...dzAlbums, ...itAlbums]) {
    if (!al) continue;
    if (al.artist && !isKnown(al)) continue;
    addAlbum(al);
  }
  albumsAll.sort((a, b) => String(b.releaseDate || '').localeCompare(String(a.releaseDate || '')));
  const singles = albumsAll.filter((al) => al.type === 'single');
  const albums = albumsAll.filter((al) => al.type !== 'single');

  const providerName = latin;
  const displayName = faName || (seedA && seedA.nameFa) || providerName || rawQ;
  const displayAlt = faName || seedA?.nameFa ? providerName : wikiAlt && wikiAlt.toLowerCase() !== displayName.toLowerCase() ? wikiAlt : '';
  const finalAlt = displayAlt && displayAlt.toLowerCase() !== displayName.toLowerCase() ? displayAlt : '';

  const collaborations = mergedTracks.filter((t) => /(feat\.?|ft\.?|featuring|&|,| with | x | vs\.?)/i.test(t.artist || '') && isKnown(t) && !String(t.id).startsWith('seed:')).slice(0, 20);
  const popular = [...(sp?.popular || []), ...mergedTracks.filter((t) => !String(t.id).startsWith('seed:'))].slice(0, 10);

  const data = {
    id: artist.id,
    kind: 'artist',
    name: displayName,
    nameAlt: finalAlt,
    nameFa: faName || seedA?.nameFa || '',
    nameEn: providerName,
    artwork: artist.artwork || scProfile?.user?.avatarUrl || mergedTracks.find((t) => t.artwork)?.artwork || sp?.artwork || '',
    genre: artist.genre || sp?.genre || '',
    biography: bio || null,
    source: artist.source || 'catalog',
    ids,
    popular,
    tracks: mergedTracks.slice(0, 220),
    albums: albums.slice(0, 60),
    singles: singles.slice(0, 60),
    collaborations,
  };
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  saveEntity(artist.id, 'artist', { id: data.id, name: data.name, nameAlt: data.nameAlt, artwork: data.artwork, genre: data.genre, biography: data.biography, source: data.source, ids: data.ids }).catch(() => {});
  saveEntity(storedKey, 'profile', data).catch(() => {});
  if (bio) saveEntity(`${artist.id}:bio`, 'bio', bio).catch(() => {});
  return data;
}
