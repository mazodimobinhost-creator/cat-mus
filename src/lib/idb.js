// Small IndexedDB helper: offline audio cache + local (user-picked) audio files.
const DB_NAME = 'catmusic-db';
const DB_VER = 1;
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no indexedDB'));
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('localFiles')) db.createObjectStore('localFiles', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function run(store, mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const os = tx.objectStore(store);
        const req = fn(os);
        tx.oncomplete = () => resolve(req ? req.result : undefined);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      })
  );
}

// ---- Offline preview audio cache ----
export async function getCachedAudio(key) {
  try {
    return (await run('audio', 'readonly', (os) => os.get(key))) || null;
  } catch {
    return null;
  }
}
export async function putCachedAudio(entry) {
  try {
    await run('audio', 'readwrite', (os) => os.put(entry));
    return true;
  } catch {
    return false;
  }
}
export async function listCachedAudio() {
  try {
    return (await run('audio', 'readonly', (os) => os.getAll())) || [];
  } catch {
    return [];
  }
}
export async function delCachedAudio(key) {
  try {
    await run('audio', 'readwrite', (os) => os.delete(key));
  } catch {
    /* ignore */
  }
}
export async function clearCachedAudio() {
  try {
    await run('audio', 'readwrite', (os) => os.clear());
  } catch {
    /* ignore */
  }
}

// ---- Local audio files ----
export async function putLocalFile(entry) {
  try {
    await run('localFiles', 'readwrite', (os) => os.put(entry));
    return true;
  } catch {
    return false;
  }
}
export async function listLocalFiles() {
  try {
    return (await run('localFiles', 'readonly', (os) => os.getAll())) || [];
  } catch {
    return [];
  }
}
export async function delLocalFile(id) {
  try {
    await run('localFiles', 'readwrite', (os) => os.delete(id));
  } catch {
    /* ignore */
  }
}
