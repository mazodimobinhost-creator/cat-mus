// Bundled starter catalog: artist/album/track lookup by name or alias in either script.
// Shared by the browser app and the server (no fs, no JSON import attributes).
import seed from './seedCatalog.js';

export function normText(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // Arabic diacritics + tatweel
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[’'`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenMatch(query, text) {
  const q = normText(query);
  const t = normText(text);
  if (!q || !t) return false;
  const qw = q.split(' ').filter(Boolean);
  const tw = t.split(' ').filter(Boolean);
  return qw.every((w) => tw.some((x) => x === w || (w.length >= 2 && x.startsWith(w))));
}

export function isPersian(s) {
  return /[\u0600-\u06FF]/.test(String(s || ''));
}

const ARTISTS = seed.artists || [];

export function allSeedArtists() {
  return ARTISTS;
}

export function findSeedArtist(idOrName) {
  const raw = String(idOrName || '').trim();
  if (!raw) return null;
  const byId = ARTISTS.find((a) => a.id === raw);
  if (byId) return byId;
  const q = normText(raw);
  if (!q) return null;
  // Exact name / alias match first, then token match (so "Mohsen Yeganeh" and "محسن یگانه" both work).
  let exact = ARTISTS.find((a) => a.aliases.some((x) => normText(x) === q));
  if (exact) return exact;
  exact = ARTISTS.find((a) =>
    a.albums.some((al) => normText(al.title) === q || (al.titleFa && normText(al.titleFa) === q))
  );
  if (exact) return exact;
  let best = null;
  for (const a of ARTISTS) {
    for (const name of a.aliases) {
      if (tokenMatch(raw, name)) {
        if (!best || name.length < best.len) best = { a, len: name.length };
      } else if (normText(raw).length >= 3 && normText(name).includes(normText(raw))) {
        if (!best || name.length < best.len) best = { a, len: name.length };
      }
    }
  }
  return best?.a || null;
}

/** Alternate names (other script) for a query, so provider searches also run on the Latin/Persian form. */
export function aliasNames(q) {
  const raw = String(q || '').trim();
  const out = [];
  const add = (v) => {
    const s = String(v || '').trim();
    if (s && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
  };
  add(raw);
  const a = findSeedArtist(raw);
  if (a) {
    add(a.name);
    if (a.nameFa) add(a.nameFa);
  }
  return out;
}

function clientTrack(t, album, artist) {
  const fa = t.titleFa || '';
  const afa = t.artistFa || '';
  const alFa = album?.titleFa || '';
  return {
    id: t.id,
    title: fa || t.title,
    titleAlt: fa && normText(fa) !== normText(t.title) ? t.title : '',
    artist: afa || t.artist || (artist ? artist.nameFa || artist.name : ''),
    artistAlt: afa && normText(afa) !== normText(t.artist) ? t.artist : '',
    playTitle: t.title,
    playArtist: t.artist,
    album: alFa || album?.title || '',
    albumId: t.albumId || null,
    artwork: '',
    preview: '',
    previewStandard: '',
    quality: 'high',
    source: 'seed',
    releaseDate: album?.releaseDate || null,
    duration: t.duration || 0,
    explicit: false,
    itunesId: null,
    deezerId: null,
    genre: artist?.genre || '',
    videoOnly: false,
    videoId: null,
    seed: true,
  };
}

export function seedAlbumTracks(album, artist) {
  return (album.tracks || []).map((t) => clientTrack(t, album, artist));
}

export function seedArtistProfile(artist) {
  if (!artist) return null;
  const albums = [];
  const singles = [];
  let tracks = [];
  for (const al of artist.albums || []) {
    const trs = seedAlbumTracks(al, artist);
    tracks = tracks.concat(trs);
    const entry = {
      id: al.id,
      kind: 'album',
      title: al.titleFa || al.title,
      titleAlt: al.titleFa && normText(al.titleFa) !== normText(al.title) ? al.title : '',
      artist: artist.nameFa || artist.name,
      artistAlt: artist.nameFa ? artist.name : '',
      artistId: artist.id,
      artwork: '',
      releaseDate: al.releaseDate || null,
      trackCount: trs.length,
      type: al.type === 'single' ? 'single' : 'album',
      source: 'seed',
      seed: true,
    };
    if (entry.type === 'single') singles.push(entry);
    else albums.push(entry);
  }
  return {
    id: artist.id,
    kind: 'artist',
    name: artist.nameFa || artist.name,
    nameAlt: artist.nameFa ? artist.name : '',
    nameFa: artist.nameFa || '',
    nameEn: artist.name,
    artwork: artist.artwork || '',
    genre: artist.genre || '',
    biography: null,
    source: 'seed',
    ids: {},
    popular: tracks.slice(0, 10),
    tracks,
    albums,
    singles,
    collaborations: [],
    seed: true,
  };
}

export function seedSearch(q, { limit = 40 } = {}) {
  const raw = String(q || '').trim();
  if (!raw) return { artists: [], albums: [], tracks: [] };
  const qn = normText(raw);
  const artists = [];
  const albums = [];
  const tracks = [];
  const seenT = new Set();
  const seenAl = new Set();
  const rank = (name) => (normText(name) === qn ? 0 : 1);
  for (const a of ARTISTS) {
    const names = [a.name, a.nameFa, ...(a.aliases || [])].filter(Boolean);
    const hit = names.some((n) => tokenMatch(raw, n) || normText(n).includes(qn));
    const artistHit = hit;
    if (hit) {
      artists.push({
        id: a.id,
        kind: 'artist',
        name: a.nameFa || a.name,
        nameAlt: a.nameFa ? a.name : '',
        nameFa: a.nameFa || '',
        artwork: a.artwork || '',
        genre: a.genre || '',
        source: 'seed',
        seed: true,
        rank: Math.min(...names.map(rank)),
      });
    }
    for (const al of a.albums || []) {
      const alNames = [al.title, al.titleFa].filter(Boolean);
      const alHit = alNames.some((n) => tokenMatch(raw, n) || normText(n).includes(qn));
      if (!alHit && !artistHit && !hit) {
        // Not this artist or album: a single track title inside the album can still match.
        const trsOnly = seedAlbumTracks(al, a).filter((tr) => tokenMatch(raw, tr.title) || tokenMatch(raw, tr.titleAlt || ''));
        for (const tr of trsOnly) {
          if (seenT.has(tr.id)) continue;
          seenT.add(tr.id);
          tracks.push(tr);
        }
        continue;
      }
      const trs = seedAlbumTracks(al, a);
      if (!seenAl.has(al.id) && (alHit || artistHit)) {
        seenAl.add(al.id);
        albums.push({
          id: al.id,
          kind: 'album',
          title: al.titleFa || al.title,
          titleAlt: al.titleFa && normText(al.titleFa) !== normText(al.title) ? al.title : '',
          artist: a.nameFa || a.name,
          artistAlt: a.nameFa ? a.name : '',
          artistId: a.id,
          artwork: '',
          releaseDate: al.releaseDate || null,
          trackCount: trs.length,
          type: al.type === 'single' ? 'single' : 'album',
          source: 'seed',
          seed: true,
          rank: alHit ? 0 : 1,
        });
      }
      for (const tr of trs) {
        if (seenT.has(tr.id)) continue;
        const tHit = alHit || artistHit || hit || tokenMatch(raw, tr.title) || tokenMatch(raw, tr.titleAlt || '');
        if (!tHit) continue;
        seenT.add(tr.id);
        tracks.push(tr);
      }
    }
  }
  artists.sort((x, y) => x.rank - y.rank);
  albums.sort((x, y) => x.rank - y.rank);
  return {
    artists: artists.slice(0, 12),
    albums: albums.slice(0, 16),
    tracks: tracks.slice(0, limit),
  };
}

export function findSeedAlbum(id) {
  const raw = String(id || '').trim();
  if (!raw) return null;
  for (const a of ARTISTS) {
    for (const al of a.albums || []) {
      if (al.id !== raw) continue;
      const trs = seedAlbumTracks(al, a);
      return {
        id: al.id,
        kind: 'album',
        title: al.titleFa || al.title,
        titleAlt: al.titleFa && normText(al.titleFa) !== normText(al.title) ? al.title : '',
        artist: a.nameFa || a.name,
        artistAlt: a.nameFa ? a.name : '',
        artistId: a.id,
        artwork: al.artwork || '',
        releaseDate: al.releaseDate || null,
        trackCount: trs.length,
        type: al.type === 'single' ? 'single' : 'album',
        duration: trs.reduce((n, t) => n + (t.duration || 0), 0),
        tracks: trs,
        source: 'seed',
        seed: true,
      };
    }
  }
  return null;
}
