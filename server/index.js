// Cat Music server: catalog proxy, remixes, trends, moods, mix/radio, lyrics, link resolver,
// optional accounts, audio proxy, video lookup, daily new-release scan and static client.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { searchAll, searchRemixes, freshDeezerPreview } from './catalog.js';
import { findVideos, checkVideos, searchVideoList } from './youtube.js';
import { startScheduler, getNewReleases } from './newReleases.js';
import { getTrends, buildTrends } from './trends.js';
import { getMoods, warmMoods } from './moods.js';
import { buildMix, getRadio, artistNew } from './mix.js';
import { getLyrics } from './lyrics.js';
import { resolveLink } from './links.js';
import { scSearch, scMatch, scHealth } from './soundcloud.js';
import { getArtist } from './artist.js';
import {
  registerUser,
  loginUser,
  logoutToken,
  userByToken,
  publicUser,
  mergeForUser,
  syncUser,
  tokenFromReq,
  setSessionCookie,
  clearSessionCookie,
  readyAuth,
  flushAuth,
} from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

// CORS for the single-file build / Android APK when they call this server from another origin.
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.status(204).end();
  }
  next();
});

const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

app.get('/api/health', (req, res) => {
  res.json({ ok: true, name: 'Cat Music', version: 3, time: new Date().toISOString() });
});

// ---------- Catalog ----------
app.get('/api/search', ah(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ query: '', tracks: [] });
  try {
    const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 60));
    const tracks = await searchAll(q, limit);
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ query: q, tracks });
  } catch (e) {
    console.error('[search] failed:', e.message);
    res.status(502).json({ error: 'search_failed', message: 'جستجو در حال حاضر در دسترس نیست.' });
  }
}));

// ---------- SoundCloud (full-length tracks through the official SoundCloud widget) ----------
app.get('/api/sc/search', ah(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ query: '', tracks: [] });
  try {
    const tracks = await scSearch(q, Math.min(40, Number(req.query.limit) || 24));
    res.set('Cache-Control', 'public, max-age=1800');
    res.json({ query: q, tracks });
  } catch (e) {
    console.warn('[soundcloud] search endpoint failed:', e.message);
    res.status(502).json({ error: 'soundcloud_failed', message: 'SoundCloud در دسترس نیست.', tracks: [] });
  }
}));

app.get('/api/sc/match', ah(async (req, res) => {
  const title = String(req.query.title || '').slice(0, 160);
  const artist = String(req.query.artist || '').slice(0, 160);
  const duration = Number(req.query.duration) || 0;
  if (!title) return res.json({ match: null });
  const out = await scMatch({ title, artist, duration });
  res.set('Cache-Control', 'public, max-age=3600');
  res.json({ match: out.match || null });
}));

app.get('/api/sc/health', ah(async (req, res) => {
  res.json(await scHealth());
}));

// ---------- Artist discography ----------
app.get('/api/artist', ah(async (req, res) => {
  const name = String(req.query.name || '').trim().slice(0, 100);
  if (!name) return res.status(400).json({ error: 'bad_request', tracks: [] });
  try {
    const data = await getArtist(name);
    res.set('Cache-Control', 'public, max-age=3600');
    res.json(data);
  } catch (e) {
    console.warn('[artist] failed:', e.message);
    res.status(502).json({ error: 'artist_failed', message: 'دریافت آهنگ‌های این خواننده ممکن نشد.', tracks: [] });
  }
}));

// Remix discovery tab.
app.get('/api/remixes', ah(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ query: '', tracks: [] });
  try {
    const tracks = await searchRemixes(q, searchVideoList);
    res.set('Cache-Control', 'public, max-age=600');
    res.json({ query: q, tracks });
  } catch (e) {
    console.error('[remixes] failed:', e.message);
    res.status(502).json({ error: 'remixes_failed', message: 'دریافت ریمیکس‌ها ممکن نشد.' });
  }
}));

// ---------- New releases (daily scan) ----------
app.get('/api/new-releases', ah(async (req, res) => {
  try {
    const data = await getNewReleases();
    res.json({ updatedAt: data.updatedAt, tracks: data.tracks || [], sources: data.sources || {} });
  } catch (e) {
    console.error('[new-releases] failed:', e.message);
    res.status(500).json({ error: 'new_releases_failed', tracks: [] });
  }
}));

// ---------- Trends ----------
app.get('/api/trends', ah(async (req, res) => {
  try {
    const data = await getTrends();
    res.json({ updatedAt: data.updatedAt, counts: data.counts || {}, tracks: data.tracks || [] });
  } catch (e) {
    console.error('[trends] failed:', e.message);
    res.json({ updatedAt: new Date(0).toISOString(), counts: {}, tracks: [] });
  }
}));

// ---------- Moods ----------
app.get('/api/moods', ah(async (req, res) => {
  try {
    const data = await getMoods();
    res.json({ updatedAt: data.updatedAt, moods: data.moods || [] });
  } catch (e) {
    console.error('[moods] failed:', e.message);
    res.json({ updatedAt: new Date(0).toISOString(), moods: [] });
  }
}));

// ---------- Mix for you ----------
app.post('/api/mix', ah(async (req, res) => {
  try {
    const data = await buildMix({ seeds: req.body?.seeds, size: 24 });
    res.json(data);
  } catch (e) {
    console.error('[mix] failed:', e.message);
    res.json({ personalized: false, tracks: [] });
  }
}));

// ---------- Radio (endless similar tracks) ----------
app.post('/api/radio', ah(async (req, res) => {
  try {
    const { artist, title, deezerId, exclude, limit } = req.body || {};
    const data = await getRadio({ artist, title, deezerId, exclude: Array.isArray(exclude) ? exclude.slice(0, 80) : [], limit: Math.min(Number(limit) || 8, 12) });
    res.json(data);
  } catch (e) {
    console.error('[radio] failed:', e.message);
    res.json({ tracks: [] });
  }
}));

// ---------- Followed artist releases ----------
app.get('/api/artist-new', ah(async (req, res) => {
  try {
    const tracks = await artistNew(String(req.query.artist || ''));
    res.json({ tracks });
  } catch (e) {
    res.json({ tracks: [] });
  }
}));

// ---------- Lyrics (LRCLIB + Persian translation) ----------
app.get('/api/lyrics', ah(async (req, res) => {
  const artist = String(req.query.artist || '').slice(0, 160);
  const title = String(req.query.title || '').slice(0, 160);
  const duration = Number(req.query.duration) || 0;
  if (!artist || !title) return res.json({ found: false });
  try {
    const data = await getLyrics(artist, title, duration || undefined);
    if (!data) return res.json({ found: false });
    res.json({ found: true, ...data });
  } catch (e) {
    console.warn('[lyrics] failed:', e.message);
    res.json({ found: false });
  }
}));

// ---------- Paste a link ----------
app.post('/api/resolve-link', ah(async (req, res) => {
  const out = await resolveLink(req.body?.url);
  res.json(out);
}));

// ---------- Videos ----------
app.get('/api/video', ah(async (req, res) => {
  const artist = String(req.query.artist || '').slice(0, 160);
  const title = String(req.query.title || '').slice(0, 160);
  if (!artist || !title) return res.status(400).json({ error: 'bad_request', candidates: [] });
  const data = await findVideos(artist, title);
  res.json({ videoId: data?.videoId || null, candidates: data?.candidates || [] });
}));

app.post('/api/videos/check', ah(async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length) return res.json({ results: [] });
  try {
    const results = await checkVideos(items);
    res.json({ results });
  } catch (e) {
    res.json({ results: [] });
  }
}));

// Fresh Deezer preview URL for a stored track id.
app.get('/api/preview', ah(async (req, res) => {
  const { source, id } = req.query;
  try {
    if (source === 'deezer' && id) {
      const url = await freshDeezerPreview(String(id));
      return res.json({ preview: url });
    }
    res.status(400).json({ error: 'unsupported' });
  } catch (e) {
    res.status(502).json({ error: 'preview_failed' });
  }
}));

// ---------- Audio proxy (same-origin previews: enables Web Audio EQ/visualizer and offline caching) ----------
const AUDIO_HOSTS = ['audio-ssl.itunes.apple.com', 'cdnt-preview.dzcdn.net', 'cdns-preview.dzcdn.net'];
function audioHostAllowed(hostname) {
  const h = hostname.toLowerCase();
  return AUDIO_HOSTS.includes(h) || h.endsWith('.itunes.apple.com') || h.endsWith('.dzcdn.net') || h.endsWith('.deezer.com');
}

app.get('/api/audio', ah(async (req, res) => {
  const raw = String(req.query.url || '');
  let u;
  try {
    u = new URL(raw);
  } catch {
    return res.status(400).json({ error: 'bad_url' });
  }
  if (u.protocol !== 'https:' || !audioHostAllowed(u.hostname)) return res.status(403).json({ error: 'forbidden' });
  const headers = { 'User-Agent': 'Mozilla/5.0 (compatible; CatMusic/1.0)', Accept: '*/*' };
  if (req.headers.range) headers.Range = req.headers.range;
  let up;
  try {
    up = await fetch(u.href, { headers, signal: AbortSignal.timeout(15000), redirect: 'follow' });
  } catch {
    return res.status(502).json({ error: 'upstream_failed' });
  }
  if (!up.ok && up.status !== 206) {
    try {
      await up.body?.cancel();
    } catch {
      /* ignore */
    }
    return res.status(up.status === 404 ? 404 : 502).json({ error: 'upstream_error', status: up.status });
  }
  res.status(up.status === 206 ? 206 : 200);
  const pass = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag'];
  for (const h of pass) {
    const v = up.headers.get(h);
    if (v) res.setHeader(h, v);
  }
  if (!up.headers.get('content-type')) res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (!up.body) return res.end();
  const nodeStream = Readable.fromWeb(up.body);
  nodeStream.on('error', () => {
    try {
      res.destroy();
    } catch {
      /* ignore */
    }
  });
  res.on('close', () => {
    try {
      nodeStream.destroy();
    } catch {
      /* ignore */
    }
  });
  nodeStream.pipe(res);
}));

// ---------- Optional accounts ----------
function authUser(req) {
  return userByToken(tokenFromReq(req));
}

app.post('/api/auth/register', ah(async (req, res) => {
  await readyAuth();
  const { username, password, data } = req.body || {};
  const out = registerUser(username, password, data);
  if (out.error) return res.status(400).json({ error: out.error, code: out.code || null });
  await flushAuth();
  setSessionCookie(res, out.token);
  res.json({ user: out.user, data: out.data });
}));

app.post('/api/auth/login', ah(async (req, res) => {
  await readyAuth();
  const { username, password, data } = req.body || {};
  const out = loginUser(username, password, data);
  if (out.error) return res.status(401).json({ error: out.error, code: out.code || null });
  await flushAuth();
  setSessionCookie(res, out.token);
  res.json({ user: out.user, data: out.data });
}));

app.post('/api/auth/logout', ah(async (req, res) => {
  await readyAuth();
  logoutToken(tokenFromReq(req));
  await flushAuth();
  clearSessionCookie(res);
  res.json({ ok: true });
}));

app.get('/api/auth/me', ah(async (req, res) => {
  await readyAuth();
  const user = authUser(req);
  // Not signed in is a normal state for a no-login app: answer 200 with user:null (no console 401 noise).
  if (!user) return res.json({ user: null });
  res.json({ user: publicUser(user), data: user.data });
}));

// On app start with a session: merge this device's local data into the account and return the union.
app.post('/api/auth/merge', ah(async (req, res) => {
  await readyAuth();
  const user = authUser(req);
  if (!user) return res.status(401).json({ error: 'not_signed_in' });
  const out = mergeForUser(user, req.body?.data);
  if (out.error) return res.status(400).json({ error: out.error });
  await flushAuth();
  res.json({ user: out.user, data: out.data });
}));

// Save the whole library/settings while signed in (replace with the current merged state).
app.put('/api/auth/sync', ah(async (req, res) => {
  await readyAuth();
  const user = authUser(req);
  if (!user) return res.status(401).json({ error: 'not_signed_in' });
  const out = syncUser(user, req.body?.data);
  if (out.error) return res.status(400).json({ error: out.error });
  await flushAuth();
  res.json(out);
}));

// ---------- Static client ----------
if (fs.existsSync(path.join(DIST, 'index.html'))) {
  app.use(
    express.static(DIST, {
      setHeaders(res, filePath) {
        if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
      },
    })
  );
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(DIST, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res.type('text/plain').send('Cat Music API is running. Build the client first: npm run build, then restart.');
  });
}

app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));

// JSON error handler for API routes (never crash the server on a bad request).
app.use((err, req, res, next) => {
  console.error('[server] error:', err?.message || err);
  if (res.headersSent) return next(err);
  if (req.path.startsWith('/api/')) return res.status(500).json({ error: 'server_error' });
  res.status(500).type('text/plain').send('Server error');
});

// Export the Express app for serverless hosts (Vercel: api/index.js re-exports it).
export default app;

// Local / self-hosted server. On Vercel the platform runs the app as a function instead of listening.
if (!process.env.VERCEL) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cat Music is running on http://localhost:${PORT}`);
    startScheduler();
    // Warm the extra catalogs in the background.
    getTrends().catch((e) => console.warn('[trends] warm failed:', e.message));
    warmMoods();
    void buildTrends;
  });
}
