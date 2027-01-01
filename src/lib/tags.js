// Local audio tag reader (no dependency): ID3v1, ID3v2.2/2.3/2.4, MP4/M4A (ilst), OGG Vorbis/Opus, FLAC.
// Reads only the bytes it needs with File.slice so big files stay fast.
// Also has helpers that clean junk tags and timestamped (WhatsApp-style) file names.

const MAX_TAG = 2 * 1024 * 1024;

async function readSlice(file, start, end) {
  try {
    const blob = file.slice(start, end);
    if (blob.arrayBuffer) return new Uint8Array(await blob.arrayBuffer());
    return await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(new Uint8Array(r.result));
      r.onerror = () => reject(r.error);
      r.readAsArrayBuffer(blob);
    });
  } catch {
    return new Uint8Array(0);
  }
}

function ascii(bytes, start, len) {
  let s = '';
  for (let i = 0; i < len && start + i < bytes.length; i++) s += String.fromCharCode(bytes[start + i]);
  return s;
}

function syncsafe(bytes, at) {
  return ((bytes[at] & 0x7f) << 21) | ((bytes[at + 1] & 0x7f) << 14) | ((bytes[at + 2] & 0x7f) << 7) | (bytes[at + 3] & 0x7f);
}

function u32be(bytes, at) {
  return (((bytes[at] & 0xff) << 24) | ((bytes[at + 1] & 0xff) << 16) | ((bytes[at + 2] & 0xff) << 8) | (bytes[at + 3] & 0xff)) >>> 0;
}

function decodeText(enc, bytes) {
  try {
    if (!bytes.length) return '';
    if (enc === 0) {
      // ISO-8859-1 (also covers ASCII); Windows-1256-ish Persian tags are usually UTF-16/UTF-8 instead.
      return new TextDecoder('windows-1252').decode(bytes);
    }
    if (enc === 1) {
      if (bytes.length >= 2) {
        const b0 = bytes[0];
        const b1 = bytes[1];
        if (b0 === 0xff && b1 === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
        if (b0 === 0xfe && b1 === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
      }
      return new TextDecoder('utf-16le').decode(bytes);
    }
    if (enc === 2) return new TextDecoder('utf-16be').decode(bytes);
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    try {
      let s = '';
      for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
      return s;
    } catch {
      return '';
    }
  }
}

function cleanStr(s) {
  return String(s || '')
    .replace(/\u0000/g, '')
    .replace(/\uFEFF/g, '')
    .replace(/[\u0001-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Split an ID3 text frame value that holds several values (v2.4 separates with NUL). */
function firstValue(bytes) {
  const cut = bytes.indexOf(0);
  return cut > 0 ? bytes.subarray(0, cut) : bytes;
}

function parseId3v2(bytes) {
  const out = {};
  if (ascii(bytes, 0, 3) !== 'ID3' || bytes.length < 10) return out;
  const ver = bytes[3];
  const flags = bytes[5];
  const size = syncsafe(bytes, 6);
  let pos = 10;
  if (flags & 0x40) {
    // extended header
    if (ver === 4) pos += syncsafe(bytes, 10);
    else pos += 4 + u32be(bytes, 10);
  }
  const end = Math.min(bytes.length, 10 + size);
  const idLen = ver === 2 ? 3 : 4;
  const headLen = ver === 2 ? 6 : 10;
  while (pos + headLen <= end) {
    const id = ascii(bytes, pos, idLen);
    if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
    let fsize;
    if (ver === 2) fsize = (bytes[pos + 3] << 16) | (bytes[pos + 4] << 8) | bytes[pos + 5];
    else if (ver === 4) fsize = syncsafe(bytes, pos + 4);
    else fsize = u32be(bytes, pos + 4);
    const dataStart = pos + headLen;
    const dataEnd = Math.min(end, dataStart + fsize);
    if (fsize <= 0 || dataStart >= end) break;
    const body = bytes.subarray(dataStart, dataEnd);
    const enc = body[0];
    if (id === 'TIT2' || id === 'TT2') out.title = decodeText(enc, firstValue(body.subarray(1)));
    else if (id === 'TPE1' || id === 'TP1') out.artist = decodeText(enc, firstValue(body.subarray(1)));
    else if (id === 'TPE2' || id === 'TP2') out.albumArtist = decodeText(enc, firstValue(body.subarray(1)));
    else if (id === 'TALB' || id === 'TAL') out.album = decodeText(enc, firstValue(body.subarray(1)));
    else if (id === 'TYER' || id === 'TDRC' || id === 'TYE') out.year = decodeText(enc, firstValue(body.subarray(1)));
    else if (id === 'APIC' || id === 'PIC') {
      // encoding(1) + mime (v2.3+) or image format (v2.2) + picture type(1) + description + picture data
      let p = 1;
      let mime = 'image/jpeg';
      if (id === 'PIC') {
        const fmt = ascii(body, 1, 3).toUpperCase();
        mime = fmt === 'PNG' ? 'image/png' : 'image/jpeg';
        p = 4;
      } else {
        let mEnd = p;
        while (mEnd < body.length && body[mEnd] !== 0) mEnd++;
        mime = ascii(body, p, mEnd - p).toLowerCase() || 'image/jpeg';
        p = mEnd + 1;
      }
      p += 1; // picture type
      if (enc === 1 || enc === 2) {
        while (p + 1 < body.length && !(body[p] === 0 && body[p + 1] === 0)) p += 2;
        p += 2;
      } else {
        while (p < body.length && body[p] !== 0) p++;
        p += 1;
      }
      if (p < body.length && !out.picture) {
        const type = mime.includes('png') ? 'image/png' : 'image/jpeg';
        out.pictureBytes = body.subarray(p);
        out.pictureMime = type;
      }
    }
    pos = dataStart + fsize;
  }
  return out;
}

function parseId3v1(bytes) {
  const out = {};
  if (bytes.length < 128) return out;
  const at = bytes.length - 128;
  if (ascii(bytes, at, 3) !== 'TAG') return out;
  out.title = decodeText(0, bytes.subarray(at + 3, at + 33)).replace(/\u0000.*$/, '').trim();
  out.artist = decodeText(0, bytes.subarray(at + 33, at + 63)).replace(/\u0000.*$/, '').trim();
  out.album = decodeText(0, bytes.subarray(at + 63, at + 93)).replace(/\u0000.*$/, '').trim();
  out.year = ascii(bytes, at + 93, 4).trim();
  return out;
}

// ---------- MP4 / M4A ----------
async function parseMp4(file) {
  const out = {};
  const total = file.size;
  async function boxes(start, end, depth, parentPath) {
    let pos = start;
    let guard = 0;
    while (pos + 8 <= end && guard++ < 200) {
      const head = await readSlice(file, pos, pos + 8);
      if (head.length < 8) break;
      let size = u32be(head, 0);
      const type = ascii(head, 4, 4);
      if (size === 0) size = end - pos;
      if (size === 1) {
        const ext = await readSlice(file, pos + 8, pos + 16);
        if (ext.length < 8) break;
        size = u32be(ext, 0) * 4294967296 + u32be(ext, 4);
      }
      if (size < 8) break;
      const boxEnd = Math.min(end, pos + size);
      if (type === 'moov' || type === 'udta' || type === 'trak' || type === 'mdia') {
        if (depth < 5) await boxes(pos + 8, boxEnd, depth + 1, parentPath);
      } else if (type === 'meta') {
        // meta is a full box: 4 bytes version/flags before children
        if (depth < 6) await boxes(pos + 12, boxEnd, depth + 1, 'meta');
      } else if (type === 'ilst' && depth < 6) {
        await parseIlst(pos + 8, boxEnd);
      }
      pos = pos + (size < 8 ? 8 : size);
      if (pos >= total) break;
    }
  }
  async function parseIlst(start, end) {
    let pos = start;
    let guard = 0;
    while (pos + 8 <= end && guard++ < 60) {
      const head = await readSlice(file, pos, pos + 8);
      if (head.length < 8) break;
      const size = u32be(head, 0);
      const name = ascii(head, 4, 4);
      if (size < 8) break;
      const boxEnd = Math.min(end, pos + size);
      if (boxEnd > pos + 16) {
        const data = await readSlice(file, pos + 8, boxEnd);
        // first child is 'data': size(4) 'data'(4) type(4) locale(4) value
        if (ascii(data, 4, 4) === 'data') {
          const dtype = u32be(data, 8);
          const val = data.subarray(16);
          if (name === '\u00a9nam') out.title = decodeText(0, val);
          else if (name === '\u00a9ART') out.artist = decodeText(0, val);
          else if (name === 'aART') out.albumArtist = decodeText(0, val);
          else if (name === '\u00a9alb') out.album = decodeText(0, val);
          else if (name === '\u00a9day') out.year = decodeText(0, val);
          else if (name === 'covr' && !out.pictureBytes) {
            out.pictureBytes = val;
            out.pictureMime = dtype === 14 ? 'image/png' : 'image/jpeg';
          }
        }
      }
      pos = boxEnd;
    }
  }
  await boxes(0, total, 0, '');
  return out;
}

// ---------- OGG (Vorbis / Opus) and FLAC ----------
function commentsToFields(str) {
  const out = {};
  const list = str.split(/\u0001|\u0000|\r?\n/);
  for (const line of list) {
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).toUpperCase();
    const v = line.slice(eq + 1).trim();
    if (!v) continue;
    if (k === 'TITLE') out.title = v;
    else if (k === 'ARTIST') out.artist = v;
    else if (k === 'ALBUMARTIST' || k === 'ALBUM ARTIST') out.albumArtist = out.albumArtist || v;
    else if (k === 'ALBUM') out.album = v;
    else if (k === 'DATE' || k === 'YEAR') out.year = v;
  }
  return out;
}

function parseOgg(bytes) {
  // Vorbis comment header lives in the second packet; search for the comment signature.
  let i = bytes.indexOf(0x03);
  // find "vorbis" or "OpusTags"
  const vi = ascii(bytes, 0, bytes.length).indexOf('OpusTags');
  if (vi >= 0) {
    let p = vi + 8;
    if (p + 4 <= bytes.length) {
      const len = bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24);
      p += 4;
      if (len > 0 && p + len <= bytes.length) return commentsToFields(decodeText(3, bytes.subarray(p, p + len)));
    }
    return {};
  }
  const sig = 'vorbis';
  for (i = 0; i + 6 < bytes.length; i++) {
    if (ascii(bytes, i, 6) === sig) {
      let p = i + 6;
      if (p + 4 > bytes.length) break;
      const len = bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24);
      p += 4;
      if (len > 0 && len < 65536 && p + len <= bytes.length) return commentsToFields(decodeText(3, bytes.subarray(p, p + len)));
      break;
    }
  }
  return {};
}

function parseFlac(bytes) {
  if (ascii(bytes, 0, 4) !== 'fLaC') return {};
  let pos = 4;
  let guard = 0;
  while (pos + 4 <= bytes.length && guard++ < 16) {
    const h = bytes[pos];
    const last = (h & 0x80) !== 0;
    const type = h & 0x7f;
    const len = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
    const start = pos + 4;
    if (type === 4 && start + len <= bytes.length) {
      const body = bytes.subarray(start, start + len);
      // 4 bytes vendor length, then vendor string, then comment count
      if (body.length > 8) {
        const vlen = body[0] | (body[1] << 8) | (body[2] << 16) | (body[3] << 24);
        const countAt = 4 + vlen;
        const count = (body[countAt] | (body[countAt + 1] << 8) | (body[countAt + 2] << 16) | (body[countAt + 3] << 24)) >>> 0;
        let p = countAt + 4;
        const out = {};
        for (let c = 0; c < count && p + 4 <= body.length; c++) {
          const clen = (body[p] | (body[p + 1] << 8) | (body[p + 2] << 16) | (body[p + 3] << 24)) >>> 0;
          p += 4;
          if (p + clen > body.length) break;
          Object.assign(out, commentsToFields(decodeText(3, body.subarray(p, p + clen))));
          p += clen;
        }
        return out;
      }
    }
    if (last) break;
    pos = start + len;
  }
  return {};
}

// ---------- junk filters ----------
const JUNK_RE = [
  /^unknown(\s+(artist|album|title))?$/i,
  /^various artists$/i,
  /^va$/i,
  /^track\s*\d+$/i,
  /^\d{1,3}$/,
  /^\d{6,}$/, // pure timestamp / ID
  /^\d{6,}[\s_.-]+\S+/, // "1757337196 HesamTiem" (phone / WhatsApp file-id prefix)
  /^\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}$/, // phone number
  /^(www\.|https?:\/\/)/i,
  /\.(mp3|m4a|wav|ogg|opus|flac|aac)$/i,
  /^(audio|file|track|recording|untitled)(\s*\d*)$/i,
  /^(amr|vid|voice)[-_]?\d+/i,
];
export function isJunkTag(value) {
  const v = cleanStr(value);
  if (!v) return true;
  if (v.length > 90) return true;
  if (/^[_\-.\s]+$/.test(v)) return true;
  return JUNK_RE.some((re) => re.test(v));
}

/** Strip a leading numeric id (WhatsApp sends 13-digit timestamps in file names). */
export function stripFileId(name) {
  return cleanStr(name)
    .replace(/^(\d{9,})[\s_.\-]+/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s*[\(\[](?:1\d{9,}|[a-f0-9]{16,})[\)\]]\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Name from a file name, for use when the tags are missing or junk. */
export function nameFromFile(fileName, fallbackArtist) {
  const base = stripFileId(String(fileName || '').replace(/\.[^.]+$/, ''));
  if (!base) return { title: '', artist: '' };
  const parts = base.split(/\s+[-–—]\s+/).map((x) => x.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return { artist: parts[0], title: parts.slice(1).join(' - ') };
  }
  return { title: base, artist: fallbackArtist || '' };
}

function pictureToDataUrl(bytes, mime) {
  try {
    if (!bytes || !bytes.length || bytes.length > 180 * 1024) return '';
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(bytes.length, i + chunk)));
    }
    const b64 = typeof btoa === 'function' ? btoa(bin) : '';
    return b64 ? `data:${mime || 'image/jpeg'};base64,${b64}` : '';
  } catch {
    return '';
  }
}

/**
 * Read tags from an audio File. Returns { title, artist, albumArtist, album, year, picture }
 * with raw values (callers apply the junk rules).
 */
export async function readTags(file) {
  const empty = { title: '', artist: '', albumArtist: '', album: '', year: '', picture: '' };
  if (!file || typeof file.slice !== 'function') return empty;
  try {
    const head = await readSlice(file, 0, Math.min(MAX_TAG, Math.max(16, Math.min(file.size, 65536))));
    if (!head.length) return empty;
    let tags = {};
    if (ascii(head, 0, 4) === 'fLaC') {
      tags = parseFlac(await readSlice(file, 0, Math.min(MAX_TAG, Math.max(head.length, 256 * 1024))));
    } else if (ascii(head, 0, 4) === 'OggS') {
      tags = parseOgg(await readSlice(file, 0, Math.min(MAX_TAG, Math.max(head.length, 256 * 1024))));
    } else if (ascii(head, 0, 3) === 'ID3') {
      const size = syncsafe(head, 6) + 10;
      const full = size > head.length ? await readSlice(file, 0, Math.min(MAX_TAG, size)) : head;
      tags = parseId3v2(full);
    } else if (ascii(head, 4, 4) === 'ftyp' || ascii(head, 4, 4) === 'moov') {
      tags = await parseMp4(file);
    }
    const out = {
      title: cleanStr(tags.title),
      artist: cleanStr(tags.artist),
      albumArtist: cleanStr(tags.albumArtist),
      album: cleanStr(tags.album),
      year: cleanStr(tags.year).slice(0, 10),
      picture: tags.pictureBytes ? pictureToDataUrl(tags.pictureBytes, tags.pictureMime) : '',
    };
    // ID3v1 fallback for missing fields (some MP3s only carry v1 tags).
    if ((!out.title || !out.artist) && file.size > 128) {
      const tail = await readSlice(file, file.size - 128, file.size);
      const v1 = parseId3v1(tail);
      if (!out.title && v1.title) out.title = cleanStr(v1.title);
      if (!out.artist && v1.artist) out.artist = cleanStr(v1.artist);
      if (!out.album && v1.album) out.album = cleanStr(v1.album);
      if (!out.year && v1.year) out.year = cleanStr(v1.year);
    }
    return out;
  } catch {
    return empty;
  }
}
