// Optional accounts: username + password (bcrypt), cookie session, JSON store, library merge on login.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { hasDb, loadUsersStore, saveUsersStore } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'users.json');
const SESSION_DAYS = 30;
const COOKIE = 'cat_token';

let store = null;

function load() {
  if (store) return store;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    store = { users: {}, sessions: raw.sessions || {} };
    for (const u of raw.users || []) store.users[u.id] = u;
  } catch {
    store = { users: {}, sessions: {} };
  }
  return store;
}
let pendingWrite = null;
function save() {
  const s = load();
  const now = Date.now();
  for (const [t, sess] of Object.entries(s.sessions)) {
    if (!sess || sess.exp < now) delete s.sessions[t];
  }
  if (hasDb()) {
    // Serverless host with a database: the whole store is one JSONB row in Postgres.
    const snapshot = { users: Object.values(s.users), sessions: s.sessions };
    pendingWrite = saveUsersStore(snapshot).catch((e) => console.warn('[db] users save failed:', e?.message || e));
    return;
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ users: Object.values(s.users), sessions: s.sessions }, null, 2));
    fs.renameSync(tmp, FILE);
  } catch (e) {
    // Read-only filesystem (for example Vercel without DATABASE_URL): keep the accounts in memory only.
    console.warn('[auth] file save failed, accounts are not persisted:', e?.message || e);
  }
}

let readyPromise = null;
/** Load the users store from Postgres once (no-op without DATABASE_URL). Call before auth handlers. */
export function readyAuth() {
  if (!readyPromise) {
    readyPromise = (async () => {
      if (!hasDb()) return;
      try {
        const row = await loadUsersStore();
        if (row && typeof row === 'object') {
          const s = load();
          s.users = {};
          for (const u of row.users || []) if (u && u.id) s.users[u.id] = u;
          s.sessions = row.sessions && typeof row.sessions === 'object' ? row.sessions : {};
        }
      } catch (e) {
        console.warn('[db] users load failed:', e?.message || e);
      }
    })();
  }
  return readyPromise;
}
/** Wait for the last pending database write. Call before sending the auth response. */
export async function flushAuth() {
  if (pendingWrite) {
    const p = pendingWrite;
    pendingWrite = null;
    await p;
  }
}

// ---------- data helpers ----------
function cleanTrack(t) {
  if (!t || typeof t !== 'object' || !t.id) return null;
  const out = {
    id: String(t.id),
    title: String(t.title || '').slice(0, 300),
    artist: String(t.artist || '').slice(0, 300),
    album: String(t.album || '').slice(0, 300),
    artwork: String(t.artwork || '').slice(0, 600),
    preview: String(t.preview || '').slice(0, 1200),
    previewStandard: String(t.previewStandard || '').slice(0, 1200),
    quality: t.quality === 'high' ? 'high' : 'standard',
    source: String(t.source || 'itunes').slice(0, 30),
    releaseDate: t.releaseDate || null,
    duration: Number(t.duration) || 0,
    explicit: !!t.explicit,
    itunesId: t.itunesId || null,
    deezerId: t.deezerId || null,
    genre: String(t.genre || '').slice(0, 80),
    videoOnly: !!t.videoOnly,
    videoId: t.videoId || null,
  };
  if (t.scUrl) out.scUrl = String(t.scUrl).slice(0, 800);
  if (t.localKey) out.localKey = String(t.localKey).slice(0, 80);
  return out;
}

export function normalizeData(input) {
  const d = input && typeof input === 'object' ? input : {};
  const liked = {};
  let n = 0;
  if (d.liked && typeof d.liked === 'object') {
    for (const [k, v] of Object.entries(d.liked)) {
      if (n >= 2000) break;
      const t = cleanTrack(v);
      if (t) {
        liked[t.id] = t;
        n += 1;
      }
    }
  }
  const playlists = [];
  if (Array.isArray(d.playlists)) {
    for (const p of d.playlists.slice(0, 100)) {
      if (!p || typeof p !== 'object') continue;
      const name = String(p.name || '').slice(0, 60).trim();
      if (!name) continue;
      const tracks = [];
      const seen = new Set();
      for (const tr of Array.isArray(p.tracks) ? p.tracks.slice(0, 500) : []) {
        const t = cleanTrack(tr);
        if (t && !seen.has(t.id)) {
          seen.add(t.id);
          tracks.push(t);
        }
      }
      playlists.push({
        id: String(p.id || `pl-${crypto.randomUUID().slice(0, 8)}`).slice(0, 60),
        name,
        tracks,
        createdAt: Number(p.createdAt) || Date.now(),
      });
    }
  }
  const history = [];
  const seenH = new Set();
  if (Array.isArray(d.history)) {
    for (const h of d.history.slice(0, 80)) {
      if (!h || !h.track) continue;
      const t = cleanTrack(h.track);
      if (!t || seenH.has(t.id)) continue;
      seenH.add(t.id);
      history.push({ track: t, at: Number(h.at) || Date.now() });
    }
    history.sort((a, b) => b.at - a.at);
  }
  const settings = {};
  if (d.settings && typeof d.settings === 'object') {
    const s = d.settings;
    const pick = ['theme', 'accent', 'quality', 'speed', 'crossfade', 'eq', 'autoCache'];
    for (const k of pick) if (s[k] !== undefined) settings[k] = s[k];
    if (s.alarm && typeof s.alarm === 'object') {
      settings.alarm = { enabled: !!s.alarm.enabled, time: String(s.alarm.time || '07:00').slice(0, 5), track: cleanTrack(s.alarm.track), lastFired: String(s.alarm.lastFired || '') };
    }
    for (const k of ['volume', 'shuffle', 'repeat']) if (s[k] !== undefined) settings[k] = s[k];
    if (s.followed && typeof s.followed === 'object') {
      const followed = {};
      let c = 0;
      for (const [k, v] of Object.entries(s.followed)) {
        if (c >= 200) break;
        const name = String(v?.name || k || '').slice(0, 100).trim();
        if (!name) continue;
        followed[k] = { name, artwork: String(v?.artwork || '').slice(0, 600), at: Number(v?.at) || Date.now() };
        c += 1;
      }
      settings.followed = followed;
    }
  }
  return { liked, playlists, history: history.slice(0, 60), settings };
}

const nameKey = (n) => String(n || '').trim().toLowerCase();

/** Union likes, merge playlists by name, keep the newest history entry, server settings win over defaults. */
export function mergeLibrary(serverData, localData) {
  const s = normalizeData(serverData);
  const l = normalizeData(localData);
  const liked = { ...s.liked, ...l.liked };

  const playlists = s.playlists.map((p) => ({ ...p, tracks: [...p.tracks] }));
  const byName = new Map(playlists.map((p) => [nameKey(p.name), p]));
  for (const lp of l.playlists) {
    const key = nameKey(lp.name);
    const existing = byName.get(key);
    if (existing) {
      const ids = new Set(existing.tracks.map((t) => t.id));
      for (const t of lp.tracks) {
        if (!ids.has(t.id)) {
          ids.add(t.id);
          existing.tracks.push(t);
        }
      }
    } else {
      const copy = { ...lp, tracks: [...lp.tracks] };
      playlists.push(copy);
      byName.set(key, copy);
    }
  }

  const hist = new Map();
  for (const h of [...s.history, ...l.history]) {
    const cur = hist.get(h.track.id);
    if (!cur || h.at > cur.at) hist.set(h.track.id, h);
  }
  const history = [...hist.values()].sort((a, b) => b.at - a.at).slice(0, 50);

  const followed = { ...(l.settings.followed || {}), ...(s.settings.followed || {}) };
  const settings = { ...l.settings, ...s.settings, followed };
  if (!Object.keys(s.settings).length) settings.followed = followed; // fresh account keeps local prefs
  return { liked, playlists, history, settings };
}

// ---------- sessions ----------
function makeSession(userId) {
  const s = load();
  const token = crypto.randomBytes(24).toString('hex');
  s.sessions[token] = { userId, exp: Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000 };
  return token;
}

export function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function tokenFromReq(req) {
  const cookies = parseCookies(req);
  if (cookies[COOKIE]) return cookies[COOKIE];
  const auth = req.headers.authorization || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m ? m[1] : null;
}

export function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; Path=/; Max-Age=${SESSION_DAYS * 24 * 60 * 60}; SameSite=Lax`);
}
export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`);
}

export function userByToken(token) {
  if (!token) return null;
  const s = load();
  const sess = s.sessions[token];
  if (!sess || sess.exp < Date.now()) return null;
  const user = s.users[sess.userId];
  return user || null;
}

export function publicUser(user) {
  return { id: user.id, username: user.username, createdAt: user.createdAt };
}

function validate(username, password) {
  const name = String(username || '').trim();
  const pass = String(password || '');
  if (!/^[A-Za-z0-9_.\u0600-\u06FF]{3,24}$/.test(name)) return 'bad_username';
  if (pass.length < 6 || pass.length > 100) return 'bad_password';
  return null;
}

export function registerUser(username, password, localData) {
  const s = load();
  const name = String(username || '').trim();
  const bad = validate(name, password);
  if (bad) return { error: bad === 'bad_username' ? 'نام کاربری باید ۳ تا ۲۴ نویسه باشد (حروف انگلیسی یا فارسی، عدد، نقطه و زیرخط).' : 'رمز عبور باید حداقل ۶ نویسه باشد.', code: bad };
  const lower = name.toLowerCase();
  if (Object.values(s.users).some((u) => u.username.toLowerCase() === lower)) {
    return { error: 'این نام کاربری قبلاً گرفته شده است. یکی دیگر انتخاب کن یا وارد شو.', code: 'username_taken' };
  }
  const now = Date.now();
  const user = {
    id: `u-${crypto.randomUUID()}`,
    username: name,
    passwordHash: bcrypt.hashSync(String(password), 10),
    createdAt: now,
    updatedAt: now,
    data: normalizeData(localData),
  };
  s.users[user.id] = user;
  const token = makeSession(user.id);
  save();
  return { user: publicUser(user), data: user.data, token };
}

export function loginUser(username, password, localData) {
  const s = load();
  const name = String(username || '').trim();
  const lower = name.toLowerCase();
  const user = Object.values(s.users).find((u) => u.username.toLowerCase() === lower);
  if (!user || !bcrypt.compareSync(String(password || ''), user.passwordHash)) {
    return { error: 'نام کاربری یا رمز عبور درست نیست.', code: 'bad_credentials' };
  }
  user.data = mergeLibrary(user.data, localData);
  user.updatedAt = Date.now();
  const token = makeSession(user.id);
  save();
  return { user: publicUser(user), data: user.data, token };
}

export function mergeForUser(user, localData) {
  const s = load();
  const u = s.users[user.id];
  if (!u) return { error: 'حساب پیدا نشد.' };
  u.data = mergeLibrary(u.data, localData);
  u.updatedAt = Date.now();
  save();
  return { user: publicUser(u), data: u.data };
}

export function syncUser(user, data) {
  const s = load();
  const u = s.users[user.id];
  if (!u) return { error: 'حساب پیدا نشد.' };
  u.data = normalizeData(data);
  u.updatedAt = Date.now();
  save();
  return { ok: true, updatedAt: u.updatedAt };
}

export function logoutToken(token) {
  if (!token) return;
  const s = load();
  if (s.sessions[token]) {
    delete s.sessions[token];
    save();
  }
}
