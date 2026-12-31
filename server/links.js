// Paste-a-link resolver: YouTube, SoundCloud, Deezer, Spotify, Apple Music and generic music pages.
import { fetchJson, fromDeezer, fromItunes, fromYoutube, normKey, cleanText, ITUNES, DEEZER, searchAll } from './catalog.js';
import { findVideos, searchVideoList, videoOEmbed } from './youtube.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const ERR_NOT_PLAYABLE = 'این لینک قابل پخش نیست. لینک یوتیوب، ساندکلاد، دیزر، اسپاتیفای یا اپل موزیک را امتحان کن.';
const ERR_RESOLVE = 'پخش این لینک ممکن نشد. دوباره امتحان کن.';

function hash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&nbsp;/g, ' ')
    .trim();
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function metaContent(html, prop) {
  const p = escapeRe(prop);
  const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*?content=["']([^"']*)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*?(?:property|name)=["']${p}["']`, 'i');
  const m = html.match(re1) || html.match(re2);
  return m ? decodeEntities(m[1]) : '';
}

function titleTag(html) {
  const m = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  return m ? decodeEntities(m[1]) : '';
}

function isPersianText(s) {
  return /[\u0600-\u06FF]/.test(String(s || ''));
}

async function getHtml(url) {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(9000),
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html,application/xhtml+xml' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  return text.slice(0, 400000);
}

async function followRedirect(url) {
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': UA } });
    const finalUrl = res.url || url;
    try {
      await res.body?.cancel();
    } catch {
      /* ignore */
    }
    return finalUrl;
  } catch {
    return url;
  }
}

// ---------- YouTube ----------
function youtubeTrack(videoId, { title, channel, artwork } = {}) {
  return fromYoutube(
    { videoId, title: title || 'موزیک ویدیو یوتیوب', channel: channel || 'YouTube', length: 0 },
    { artwork: artwork || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, album: 'YouTube' }
  );
}

async function resolveYoutube(videoId) {
  if (!/^[\w-]{11}$/.test(videoId)) return { ok: false, error: ERR_NOT_PLAYABLE };
  const oe = await videoOEmbed(videoId);
  const track = youtubeTrack(videoId, { title: oe?.title, channel: oe?.author_name, artwork: oe?.thumbnail_url });
  return { ok: true, kind: 'youtube', mode: 'video', track, via: 'youtube' };
}

// ---------- SoundCloud ----------
async function resolveSoundcloud(url) {
  let target = url;
  const host = new URL(target).hostname.replace(/^www\./, '');
  if (host === 'on.soundcloud.com' || host === 'snd.sc' || host === 'm.soundcloud.com') {
    target = await followRedirect(target);
  }
  let title = 'آهنگ ساندکلاد';
  let artist = 'SoundCloud';
  let artwork = '';
  try {
    const oe = await fetchJson(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(target)}`, {
      timeout: 8000,
      headers: { 'User-Agent': UA },
    });
    if (oe?.title) {
      const raw = String(oe.title);
      const idx = raw.lastIndexOf(' by ');
      if (idx > 0) {
        title = raw.slice(0, idx).trim();
        artist = raw.slice(idx + 4).trim();
      } else {
        title = raw.trim();
      }
      artwork = oe.thumbnail_url || '';
    }
  } catch {
    /* still playable through the widget */
  }
  const isSet = /\/sets\//.test(target);
  const track = {
    id: `sc-${hash(target)}`,
    title,
    artist,
    album: isSet ? 'پلی‌لیست ساندکلاد' : 'SoundCloud',
    artwork,
    preview: '',
    previewStandard: '',
    quality: 'standard',
    source: 'soundcloud',
    releaseDate: null,
    duration: 0,
    explicit: false,
    itunesId: null,
    deezerId: null,
    genre: '',
    videoOnly: false,
    videoId: null,
    scUrl: target,
  };
  return { ok: true, kind: 'soundcloud', mode: 'soundcloud', track, via: 'soundcloud' };
}

// ---------- Deezer ----------
function deezerArtwork(raw) {
  const a = raw?.album || {};
  return a.cover_xl || a.cover_big || a.cover_medium || a.cover || '';
}

async function resolveDeezer(u) {
  let target = u.href;
  if (/link\.deezer\.com/i.test(u.hostname)) target = await followRedirect(target);
  const m = new URL(target).pathname.match(/\/(track|album|playlist)\/(\d+)/);
  if (!m) return { ok: false, error: ERR_NOT_PLAYABLE };
  const [, type, id] = m;
  if (type === 'track') {
    const raw = await fetchJson(`${DEEZER}/track/${id}`, { timeout: 9000 });
    if (!raw || raw.error || !raw.id) return { ok: false, error: 'این آهنگ در دیزر پیدا نشد.' };
    raw.album = raw.album || {};
    raw.album.cover_xl = deezerArtwork(raw);
    const track = fromDeezer({ ...raw, type: 'track' });
    if (!track || !track.preview) return { ok: false, error: 'پیش‌نمایش این آهنگ در دیزر موجود نیست.' };
    return { ok: true, kind: 'track', mode: 'audio', track, via: 'deezer' };
  }
  const raw = await fetchJson(`${DEEZER}/${type}/${id}`, { timeout: 9000 });
  if (!raw || raw.error) return { ok: false, error: 'این لینک دیزر پیدا نشد.' };
  const list = raw.tracks?.data || [];
  const first = list.find((t) => t && t.preview);
  if (!first) return { ok: false, error: 'در این لینک آهنگ قابل پخشی پیدا نشد.' };
  first.album = { ...(first.album || {}), title: raw.title, cover_xl: raw.cover_xl || raw.cover_big || deezerArtwork(first) };
  const track = fromDeezer({ ...first, type: 'track' });
  if (!track || !track.preview) return { ok: false, error: 'پیش‌نمایش قابل پخشی پیدا نشد.' };
  return { ok: true, kind: 'track', mode: 'audio', track, via: 'deezer' };
}

// ---------- Apple Music ----------
function parseByPattern(raw) {
  let t = String(raw || '').trim();
  t = t.replace(/\s*[|•]\s*(Apple Music|Spotify|Deezer|SoundCloud|Tidal|YouTube.*)$/i, '').trim();
  t = t.replace(/^[‎\u200E\u200F]\s*/, '');
  const by = t.match(/^(.*?)\s+by\s+(.+)$/i);
  if (by) return { title: by[1].trim(), artist: by[2].trim() };
  const dash = t.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dash) return { title: dash[1].trim(), artist: dash[2].trim() };
  return { title: t, artist: '' };
}

async function resolveApple(u) {
  const parts = u.pathname.split('/').filter(Boolean);
  const country = /^[a-z]{2}$/i.test(parts[0] || '') ? parts[0].toLowerCase() : 'us';
  const songMatch = u.pathname.match(/\/song\/(?:[^/]+\/)?(\d+)/);
  const albumMatch = u.pathname.match(/\/album\/(?:[^/]+\/)?(\d+)/);
  let trackId = u.searchParams.get('i') || (songMatch ? songMatch[1] : null);
  let collectionId = !trackId && albumMatch ? albumMatch[1] : null;
  let track = null;
  try {
    if (trackId) {
      const data = await fetchJson(`${ITUNES}/lookup?id=${encodeURIComponent(trackId)}&country=${country}`, { timeout: 9000 });
      const raw = (data?.results || []).find((r) => r && r.kind === 'song');
      track = raw ? fromItunes(raw) : null;
    } else if (collectionId) {
      const data = await fetchJson(`${ITUNES}/lookup?id=${encodeURIComponent(collectionId)}&entity=song&limit=1&country=${country}`, { timeout: 9000 });
      const raw = (data?.results || []).find((r) => r && r.kind === 'song');
      track = raw ? fromItunes(raw) : null;
    }
  } catch (e) {
    console.warn('[links] apple lookup failed:', e.message);
  }
  let meta = null;
  if (!track) {
    // Fall back to page metadata (title / Open Graph tags).
    try {
      const html = await getHtml(u.href);
      const ogTitle = metaContent(html, 'og:title') || titleTag(html);
      meta = parseByPattern(ogTitle);
      meta.artwork = metaContent(html, 'og:image') || '';
    } catch {
      /* ignore */
    }
  }
  if (!track && meta?.title) {
    const artist = meta.artist || '';
    const searchTerm = `${artist} ${meta.title}`.replace(/^Apple Music\s*/i, '').trim() || meta.title;
    const cands = await searchAll(searchTerm, 6).catch(() => []);
    const best = cands.find((c) => cleanText(c.title) === cleanText(meta.title)) || cands[0];
    if (best) track = { ...best, artwork: best.artwork || meta.artwork };
    else {
      track = {
        id: `am-${hash(u.href)}`,
        title: meta.title,
        artist: artist || 'Apple Music',
        album: 'Apple Music',
        artwork: meta.artwork || '',
        preview: '',
        previewStandard: '',
        quality: 'standard',
        source: 'apple',
        releaseDate: null,
        duration: 0,
        explicit: false,
        itunesId: null,
        deezerId: null,
        genre: '',
        videoOnly: false,
        videoId: null,
      };
    }
  }
  if (!track) return { ok: false, error: 'اطلاعات این لینک اپل موزیک خوانده نشد.' };
  const video = await findVideos(track.artist, track.title);
  const hasVideo = !!(video && video.candidates && video.candidates.length);
  if (!hasVideo && !track.preview) {
    return { ok: false, error: 'برای این آهنگ نه موزیک ویدیو پیدا شد و نه پیش‌نمایشی موجود است.' };
  }
  return { ok: true, kind: 'track', mode: hasVideo ? 'video' : 'audio', track, candidates: video?.candidates || [], via: 'apple' };
}

// ---------- Spotify ----------
async function resolveSpotify(u) {
  const m = u.pathname.match(/\/(track|album|playlist|artist|episode)\/([A-Za-z0-9]+)/);
  if (!m) return { ok: false, error: ERR_NOT_PLAYABLE };
  const [, type, id] = m;
  if (type === 'artist') return { ok: false, error: 'لینک خواننده قابل پخش نیست؛ لینک یک آهنگ را بده.' };
  let pageTitle = '';
  let cover = '';
  try {
    const html = await getHtml(`https://open.spotify.com/embed/${type}/${id}`);
    pageTitle = titleTag(html).replace(/\s*\|\s*Spotify\s*$/i, '').trim();
    const img = html.match(/<link[^>]+as=["']image["'][^>]+href=["']([^"']+)["']/i) || html.match(/<link[^>]+href=["']([^"']+)["'][^>]+as=["']image["']/i);
    cover = img ? img[1] : '';
  } catch (e) {
    console.warn('[links] spotify embed failed:', e.message);
  }
  if (!pageTitle) {
    try {
      const oe = await fetchJson(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${type}/${id}`)}`, { timeout: 8000 });
      pageTitle = String(oe?.title || '').replace(/^Spotify Embed:\s*/i, '').trim();
      cover = cover || oe?.thumbnail_url || '';
    } catch {
      /* ignore */
    }
  }
  if (!pageTitle) return { ok: false, error: 'اطلاعات این لینک اسپاتیفای خوانده نشد.' };
  let title = pageTitle;
  let artist = '';
  const dash = pageTitle.lastIndexOf(' - ');
  if (dash > 0) {
    title = pageTitle.slice(0, dash).trim();
    artist = pageTitle.slice(dash + 3).trim();
  }
  // Find the same song in the free catalogs (artwork + preview + ids) ...
  let catalogTrack = null;
  if (artist) {
    const cands = await searchAll(`${artist} ${title}`, 8).catch(() => []);
    const wantT = cleanText(title);
    const wantA = cleanText(artist);
    let best = null;
    for (const c of cands) {
      const ct = cleanText(c.title);
      const ca = cleanText(c.artist);
      let score = 0;
      if (ct === wantT) score += 3;
      else if (ct.includes(wantT) || wantT.includes(ct)) score += 1.5;
      if (ca.includes(wantA) || wantA.includes(ca)) score += 2;
      if (!best || score > best.score) best = { c, score };
    }
    if (best && best.score >= 4) catalogTrack = best.c;
  }
  const finalTitle = title || pageTitle;
  const finalArtist = artist || 'Spotify';
  let track;
  if (catalogTrack) {
    track = { ...catalogTrack, title: finalTitle, artist: finalArtist, artwork: catalogTrack.artwork || cover, spotifyId: id, via: 'spotify' };
  } else {
    track = {
      id: `sp-${id}`,
      title: finalTitle,
      artist: finalArtist,
      album: 'Spotify',
      artwork: cover,
      preview: '',
      previewStandard: '',
      quality: 'standard',
      source: 'spotify',
      releaseDate: null,
      duration: 0,
      explicit: false,
      itunesId: null,
      deezerId: null,
      genre: '',
      videoOnly: false,
      videoId: null,
    };
  }
  // ... and look for the official video, which is the full-length stream.
  const video = await findVideos(finalArtist, finalTitle);
  const hasVideo = !!(video && video.candidates && video.candidates.length);
  if (!hasVideo && !track.preview) {
    return { ok: false, error: 'برای این آهنگ نه موزیک ویدیو پیدا شد و نه پیش‌نمایشی موجود است.' };
  }
  return { ok: true, kind: 'track', mode: hasVideo ? 'video' : 'audio', track, candidates: video?.candidates || [], via: 'spotify' };
}

// ---------- Generic page: read Open Graph metadata, then find the song on YouTube ----------
async function resolveGeneric(u) {
  let html = '';
  try {
    html = await getHtml(u.href);
  } catch {
    return { ok: false, error: ERR_NOT_PLAYABLE };
  }
  const ogTitle = metaContent(html, 'og:title') || metaContent(html, 'twitter:title') || titleTag(html);
  const ogDesc = metaContent(html, 'og:description') || metaContent(html, 'description');
  if (!ogTitle) return { ok: false, error: ERR_NOT_PLAYABLE };
  let meta = parseByPattern(ogTitle);
  // "Song by Artist" style handled in parseByPattern; some pages put "Artist – Song" reversed in og:description.
  if (!meta.artist && ogDesc) {
    const d = parseByPattern(ogDesc.split(/[.|•]/)[0]);
    if (d.artist) meta = { title: d.title || meta.title, artist: d.artist };
  }
  const artwork = metaContent(html, 'og:image') || '';
  let candidate = null;
  if (meta.artist) {
    const video = await findVideos(meta.artist, meta.title);
    candidate = video?.candidates?.[0] || null;
  }
  if (!candidate) {
    const list = await searchVideoList(`${meta.artist ? `${meta.artist} ` : ''}${meta.title}`, { limit: 1 }).catch(() => []);
    candidate = list[0] || null;
  }
  if (!candidate) return { ok: false, error: ERR_NOT_PLAYABLE };
  const track = youtubeTrack(candidate.videoId, {
    title: candidate.title || ogTitle,
    channel: candidate.channel || meta.artist || 'YouTube',
    artwork: `https://i.ytimg.com/vi/${candidate.videoId}/hqdefault.jpg`,
  });
  if (artwork) track.artwork = track.artwork || artwork;
  return { ok: true, kind: 'youtube', mode: 'video', track, via: 'page' };
}

export async function resolveLink(input) {
  const out = await resolveLinkInner(input);
  if (out && !out.ok && !out.code) {
    const msg = String(out.error || '');
    if (/معتبر نیست|طولانی/.test(msg)) out.code = 'invalid';
    else if (/پیدا نشد|خوانده نشد|موجود نیست/.test(msg)) out.code = 'not_found';
    else if (/قابل پخش نیست|قابل پخش/.test(msg)) out.code = 'not_playable';
    else out.code = 'failed';
  }
  return out;
}

async function resolveLinkInner(input) {
  let raw = String(input || '').trim();
  if (!raw) return { ok: false, error: 'اول یک لینک بچسبان.' };
  if (raw.length > 1000) return { ok: false, error: 'این لینک خیلی طولانی است.' };
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, error: 'این لینک معتبر نیست.' };
  }
  const host = u.hostname.replace(/^www\./i, '').toLowerCase();
  try {
    // YouTube
    if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com') {
      let id = '';
      if (host === 'youtu.be') id = u.pathname.split('/').filter(Boolean)[0] || '';
      else if (u.searchParams.get('v')) id = u.searchParams.get('v');
      else {
        const mm = u.pathname.match(/\/(?:shorts|embed|live|v)\/([\w-]{11})/);
        if (mm) id = mm[1];
      }
      return await resolveYoutube(id);
    }
    // SoundCloud
    if (host === 'soundcloud.com' || host.endsWith('.soundcloud.com') || host === 'snd.sc') {
      return await resolveSoundcloud(raw);
    }
    // Deezer
    if (host === 'deezer.com' || host.endsWith('.deezer.com') || host === 'deezer.page.link') {
      return await resolveDeezer(u);
    }
    // Apple Music / iTunes
    if (host === 'music.apple.com' || host === 'itunes.apple.com' || host.endsWith('.music.apple.com') || host.endsWith('.itunes.apple.com')) {
      return await resolveApple(u);
    }
    // Spotify
    if (host === 'open.spotify.com' || host === 'play.spotify.com' || host === 'spotify.com' || host.endsWith('.spotify.com') || host === 'spoti.fi') {
      return await resolveSpotify(u);
    }
    return await resolveGeneric(u);
  } catch (e) {
    console.warn('[links] resolve failed:', host, e.message);
    return { ok: false, error: ERR_RESOLVE };
  }
}
