// Device-only accounts for the single-file build and the Android APK (no server configured).
// Accounts are stored on this device with a salted password hash (PBKDF2-SHA256 when the browser
// offers WebCrypto). They do NOT sync to other devices; with a server address set in Settings the
// normal server accounts are used instead.
const USERS = 'catmusic.localUsers.v1';
const SESSION = 'catmusic.localSession.v1';
const NAME_RE = /^[A-Za-z0-9_.\u0600-\u06FF]{3,24}$/;
const ITER = 120000;

function fail(code, message) {
  const e = new Error(message || code);
  e.code = code;
  return e;
}

function readUsers() {
  try {
    const r = JSON.parse(localStorage.getItem(USERS) || '{}');
    return r && typeof r === 'object' ? r : {};
  } catch {
    return {};
  }
}
function writeUsers(u) {
  try {
    localStorage.setItem(USERS, JSON.stringify(u));
    return true;
  } catch {
    return false;
  }
}

function toHex(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s;
}
function fromHex(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

// Simple fallback hash for browsers without crypto.subtle (for example insecure file:// pages).
function weakHash(str) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

async function hashPassword(password, saltHex) {
  const subtle = typeof crypto !== 'undefined' && crypto.subtle ? crypto.subtle : null;
  if (!subtle) {
    const salt = saltHex || toHex(crypto.getRandomValues(new Uint8Array(8)));
    return { salt, hash: weakHash(`${salt}:${password}:${weakHash(password)}`), algo: 'weak' };
  }
  const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, key, 256);
  return { salt: toHex(salt), hash: toHex(new Uint8Array(bits)), algo: 'pbkdf2' };
}

function sameString(a, b) {
  const x = String(a || '');
  const y = String(b || '');
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}

function checkInput(username, password) {
  const name = String(username || '').trim();
  if (!NAME_RE.test(name)) throw fail('bad_username');
  if (String(password || '').length < 6) throw fail('bad_password');
  return name;
}

export function localActive() {
  try {
    return !!localStorage.getItem(SESSION);
  } catch {
    return false;
  }
}

/** Current device account (or null). Never throws. */
export function localMe() {
  try {
    const key = localStorage.getItem(SESSION);
    if (!key) return null;
    const u = readUsers()[key];
    if (!u) return null;
    return { user: { id: u.id, username: u.name || key, local: true }, data: u.data || null };
  } catch {
    return null;
  }
}

export async function localRegister(username, password, data) {
  const name = checkInput(username, password);
  const users = readUsers();
  const key = name.toLowerCase();
  if (users[key]) throw fail('username_taken');
  const { salt, hash, algo } = await hashPassword(password);
  const acc = {
    id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    salt,
    hash,
    algo,
    createdAt: new Date().toISOString(),
    data: data || null,
  };
  users[key] = acc;
  if (!writeUsers(users)) throw fail('storage');
  try {
    localStorage.setItem(SESSION, key);
  } catch {
    /* session stays in memory via user state */
  }
  return { user: { id: acc.id, username: acc.name, local: true }, data: acc.data };
}

export async function localLogin(username, password, data) {
  const name = String(username || '').trim();
  const users = readUsers();
  const key = name.toLowerCase();
  const acc = users[key];
  if (!acc) throw fail('bad_credentials');
  const { hash } = await hashPassword(password, acc.salt);
  if (!sameString(hash, acc.hash)) throw fail('bad_credentials');
  try {
    localStorage.setItem(SESSION, key);
  } catch {
    /* ignore */
  }
  // First login on a new device: keep this device's data. Returning user: use the stored data if present.
  const useData = acc.data || data || null;
  if (!acc.data && data) {
    acc.data = data;
    writeUsers(users);
  }
  return { user: { id: acc.id, username: acc.name, local: true }, data: useData };
}

/** Save the current library/settings into the signed-in device account. Returns true on success. */
export function localSaveData(data) {
  try {
    const key = localStorage.getItem(SESSION);
    if (!key) return false;
    const users = readUsers();
    if (!users[key]) return false;
    users[key].data = data || null;
    users[key].updatedAt = new Date().toISOString();
    return writeUsers(users);
  } catch {
    return false;
  }
}

export function localLogout() {
  try {
    localStorage.removeItem(SESSION);
  } catch {
    /* ignore */
  }
}
