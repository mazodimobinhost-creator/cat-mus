/* Cat Music player provider: audio preview engine + YouTube IFrame engine + SoundCloud Widget engine,
   Web Audio EQ/visualizer, offline cache, local files, sleep timer, stats, radio, accounts/sync. */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  getVideo,
  checkVideos,
  refreshPreview,
  proxyAudioUrl,
  getRadio,
  resolveLink,
  apiMe,
  apiMerge,
  apiSync,
  apiRegister,
  apiLogin,
  apiLogout,
  getArtistNew,
  scMatchTrack,
  getPlayback,
  previewForTrack,
  serverlessMode,
  deviceAccountsMode,
} from './api.js';
import { translate, setI18nLang } from './i18n.js';
import {
  getCachedAudio,
  putCachedAudio,
  listCachedAudio,
  delCachedAudio,
  clearCachedAudio as clearAllAudio,
  listLocalFiles,
  putLocalFile,
  delLocalFile,
} from './idb.js';
import { applyTheme } from './themes.js';
import { readTags, nameFromFile, isJunkTag, stripFileId } from './tags.js';
import { loadScApi } from './sc.js';
import { normKey, formatDateOnly, APP_VERSION, haptic, isCellular } from './utils.js';
import { localRegister, localLogin, localMe, localLogout, localSaveData } from './localAuth.js';

export const LS = {
  likes: 'catmusic.likes.v1',
  playlists: 'catmusic.playlists.v1',
  history: 'catmusic.history.v1',
  settings: 'catmusic.settings.v1',
  followed: 'catmusic.followed.v1',
  stats: 'catmusic.stats.v1',
  local: 'catmusic.local.v1',
};

export const EQ_PRESETS = {
  flat: { gains: [0, 0, 0] },
  bass: { gains: [9, 0, 2] },
  pop: { gains: [-1, 4, 3] },
  rock: { gains: [5, 1, 5] },
  vocal: { gains: [-3, 6, 0] },
  night: { gains: [2, -2, -2] },
};

export const SLEEP_OPTIONS = [15, 30, 45, 60];
export const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];
export const QUALITY_OPTIONS = [
  { id: 'high', labelKey: 'set.qualityHighTitle', hintKey: 'set.qualityHighHint' },
  { id: 'standard', labelKey: 'set.qualityStd', hintKey: 'set.qualityStdHint' },
];

const DEFAULT_SETTINGS = {
  theme: 'dark',
  accent: 'green',
  lang: 'fa',
  quality: 'high',
  speed: 1,
  crossfade: false,
  eq: 'flat',
  autoCache: true,
  wifiOnly: false,
  notifications: true,
  canvas: false,
  canvasExplicit: false,
  alarm: { enabled: false, time: '07:00', track: null, lastFired: '' },
};

function loadLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
function saveLS(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota / private mode: ignore */
  }
}

function loadSettings() {
  const raw = loadLS(LS.settings, null) || {};
  const s = { ...DEFAULT_SETTINGS, ...raw };
  s.alarm = { ...DEFAULT_SETTINGS.alarm, ...(raw.alarm || {}) };
  return s;
}


let uidSeq = 0;
const newUid = () => `e${Date.now().toString(36)}${(uidSeq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeEntries(tracks) {
  const out = [];
  const seen = new Set();
  for (const t of tracks || []) {
    if (!t || !t.id) continue;
    const key = `${t.id}|${t.videoId || ''}|${t.scUrl || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ uid: newUid(), track: t });
  }
  return out;
}

function trackOf(s) {
  const entry = s.entries.find((e) => e.uid === s.order[s.pos]);
  return entry ? entry.track : null;
}

function modeForTrack(track, requested) {
  if (!track) return 'audio';
  if (track.source === 'soundcloud') return 'soundcloud';
  if (track.source === 'local') return 'audio';
  if (requested === 'video') return 'video';
  if (track.videoOnly && track.videoId) return 'video';
  return 'audio';
}

const IDLE_VIDEO = { status: 'idle', videoId: null, candidates: [], index: 0, title: '', channel: '', error: null };
const IDLE_SC = { status: 'idle', url: '', title: '', error: null };

function playlistSnapshot(state, entries, ids, label, radio) {
  const byUid = new Map(entries.map((e) => [e.uid, e]));
  const ordered = ids.map((id) => byUid.get(id)).filter(Boolean);
  return { ...state, entries, order: ordered.map((e) => e.uid), pos: 0, label: label || '', radio: !!radio };
}

function audioCacheKey(track, quality) {
  return `${track.id}|${quality}`;
}

function pickPreview(track, quality) {
  if (!track || track.source === 'local' || track.source === 'soundcloud') return { url: '', raw: '', isDeezer: false };
  let raw = track.preview || '';
  let isDeezer = track.source === 'deezer';
  if (quality === 'standard' && track.previewStandard) {
    raw = track.previewStandard;
    isDeezer = true;
  }
  if (!raw) return { url: '', raw: '', isDeezer };
  return { url: proxyAudioUrl(raw), raw, isDeezer };
}

function reducer(state, a) {
  switch (a.type) {
    case 'LOAD': {
      const entries = makeEntries(a.tracks);
      if (!entries.length) return state;
      const startIndex = Math.min(Math.max(Number(a.startIndex) || 0, 0), entries.length - 1);
      const startUid = entries[startIndex].uid;
      const allUids = entries.map((e) => e.uid);
      const order = a.shuffleOnLoad && entries.length > 1 ? [startUid, ...shuffleArray(allUids.filter((u) => u !== startUid))] : allUids;
      const pos = order.indexOf(startUid);
      const tr = entries[startIndex].track;
      const mode = modeForTrack(tr, a.mode);
      return {
        ...state,
        entries,
        order,
        pos,
        label: a.label || '',
        radio: !!a.radio,
        mode,
        isPlaying: true,
        currentTime: 0,
        duration: 0,
        video: mode === 'video' ? { ...IDLE_VIDEO, status: 'loading', title: tr.title || '' } : IDLE_VIDEO,
        sc: mode === 'soundcloud' ? { ...IDLE_SC, status: 'loading', url: tr.scUrl || '', title: tr.title || '' } : IDLE_SC,
      };
    }
    case 'TOGGLE_PLAY':
      if (!state.order.length) return state;
      return { ...state, isPlaying: !state.isPlaying };
    case 'SET_PLAYING':
      return a.value === state.isPlaying ? state : { ...state, isPlaying: !!a.value };
    case 'REPLAY':
      return { ...state, isPlaying: true, currentTime: 0, replayNonce: (state.replayNonce || 0) + 1 };
    case 'NEXT': {
      if (!state.order.length) return state;
      let pos = state.pos;
      let order = state.order;
      let isPlaying = state.isPlaying;
      let stopped = false;
      if (state.repeat === 'one' && !a.user && order.length > 1) {
        // handled by caller (seek to 0)
        return state;
      }
      if (state.repeat === 'all' || state.radio) {
        pos = pos + 1;
        if (pos >= order.length) pos = 0;
      } else {
        pos = pos + 1;
        if (pos >= order.length) {
          pos = 0;
          isPlaying = false;
          stopped = true;
        }
      }
      const entry = state.entries.find((e) => e.uid === order[pos]);
      const tr = entry?.track;
      return {
        ...state,
        pos,
        order,
        isPlaying,
        stopped,
        currentTime: 0,
        duration: 0,
        video:
          state.mode === 'video' && !stopped
            ? { ...IDLE_VIDEO, status: 'loading', title: tr?.title || '' }
            : state.mode === 'video' && stopped
              ? state.video
              : state.video,
        sc: state.mode === 'soundcloud' && !stopped ? { ...IDLE_SC, status: 'loading', url: tr?.scUrl || '', title: tr?.title || '' } : state.sc,
      };
    }
    case 'PREV': {
      if (!state.order.length) return state;
      if (state.currentTime > 4) return { ...state, currentTime: 0, replayNonce: (state.replayNonce || 0) + 1 };
      let pos;
      if (state.repeat === 'all' || state.radio) {
        pos = (state.pos - 1 + state.order.length) % state.order.length;
      } else {
        pos = Math.max(0, state.pos - 1);
      }
      const entry = state.entries.find((e) => e.uid === state.order[pos]);
      const tr = entry?.track;
      return {
        ...state,
        pos,
        currentTime: 0,
        duration: 0,
        replayNonce: state.pos === pos ? (state.replayNonce || 0) + 1 : state.replayNonce,
        video: state.mode === 'video' ? { ...IDLE_VIDEO, status: 'loading', title: tr?.title || '' } : state.video,
        sc: state.mode === 'soundcloud' ? { ...IDLE_SC, status: 'loading', url: tr?.scUrl || '', title: tr?.title || '' } : state.sc,
      };
    }
    case 'JUMP': {
      const pos = a.pos;
      if (pos < 0 || pos >= state.order.length) return state;
      const entry = state.entries.find((e) => e.uid === state.order[pos]);
      const tr = entry?.track;
      return {
        ...state,
        pos,
        isPlaying: true,
        radio: a.radio !== undefined ? !!a.radio : state.radio,
        currentTime: 0,
        duration: 0,
        video: state.mode === 'video' ? { ...IDLE_VIDEO, status: 'loading', title: tr?.title || '' } : state.video,
        sc: state.mode === 'soundcloud' ? { ...IDLE_SC, status: 'loading', url: tr?.scUrl || '', title: tr?.title || '' } : state.sc,
      };
    }
    case 'TICK': {
      const duration = a.duration !== undefined && Number.isFinite(a.duration) ? a.duration : state.duration;
      if (Math.abs((a.time ?? 0) - state.currentTime) < 0.05 && duration === state.duration) return state;
      return { ...state, currentTime: a.time ?? state.currentTime, duration };
    }
    case 'DURATION':
      if (!Number.isFinite(a.duration) || a.duration <= 0 || Math.abs(a.duration - state.duration) < 0.2) return state;
      return { ...state, duration: a.duration };
    case 'SET_MODE': {
      if (a.mode === state.mode) return state;
      const tr = trackOf(state);
      return {
        ...state,
        mode: a.mode,
        currentTime: 0,
        duration: 0,
        video: a.mode === 'video' ? { ...IDLE_VIDEO, status: 'loading', title: tr?.title || '' } : IDLE_VIDEO,
        sc: a.mode === 'soundcloud' ? { ...IDLE_SC, status: 'loading', url: tr?.scUrl || '', title: tr?.title || '' } : IDLE_SC,
      };
    }
    case 'VIDEO_LOADING':
      return { ...state, video: { ...IDLE_VIDEO, status: 'loading', title: a.title || '' } };
    case 'VIDEO_READY': {
      const list = a.candidates || [];
      const idx = Math.min(Math.max(Number(a.index) || 0, 0), Math.max(list.length - 1, 0));
      const c = list[idx] || {};
      return {
        ...state,
        video: { status: 'on', videoId: a.videoId, candidates: list, index: idx, title: a.title || c.title || '', channel: a.channel || c.channel || '', error: null },
      };
    }
    case 'VIDEO_STATUS':
      return { ...state, video: { ...state.video, status: a.status } };
    case 'VIDEO_NEXT': {
      const idx = state.video.index + 1;
      const c = state.video.candidates[idx];
      if (!c) return { ...state, video: { ...state.video, error: 'error' } };
      return { ...state, video: { ...state.video, index: idx, status: 'loading', error: null } };
    }
    case 'VIDEO_FAIL':
      return {
        ...state,
        video: { ...state.video, status: state.video.status === 'on' ? 'on' : state.video.status, error: a.reason || 'error' },
        fallback: a.fallback ? { uid: state.order[state.pos], from: state.video.videoId } : null,
      };
    case 'VIDEO_IDLE':
      return { ...state, video: IDLE_VIDEO };
    case 'SC_LOADING':
      return { ...state, sc: { ...IDLE_SC, status: 'loading', url: a.url || '', title: a.title || '' } };
    case 'SC_READY':
      return { ...state, sc: { ...state.sc, status: 'on', error: null } };
    case 'SC_FAIL':
      return { ...state, sc: { ...state.sc, status: 'error', error: 'failed' }, isPlaying: false };
    case 'SC_IDLE':
      return { ...state, sc: IDLE_SC };
    case 'ADD_NEXT': {
      const entries = [...state.entries];
      const newOnes = [];
      const existing = new Set(entries.map((e) => e.track.id));
      for (const t of a.tracks) {
        if (!t || existing.has(t.id)) continue;
        existing.add(t.id);
        const e = { uid: newUid(), track: t };
        entries.push(e);
        newOnes.push(e);
      }
      if (!newOnes.length) return state;
      const order = [...state.order];
      order.splice(state.pos + 1, 0, ...newOnes.map((e) => e.uid));
      return { ...state, entries, order };
    }
    case 'ADD_LAST': {
      const entries = [...state.entries];
      const newOnes = [];
      const existing = new Set(entries.map((e) => e.track.id));
      for (const t of a.tracks) {
        if (!t || existing.has(t.id)) continue;
        existing.add(t.id);
        const e = { uid: newUid(), track: t };
        entries.push(e);
        newOnes.push(e);
      }
      if (!newOnes.length) return state;
      return { ...state, entries, order: [...state.order, ...newOnes.map((e) => e.uid)] };
    }
    case 'ADD_MANY': {
      const entries = [...state.entries];
      const existing = new Set(entries.map((e) => e.track.id));
      const added = [];
      for (const t of a.tracks) {
        if (!t || existing.has(t.id)) continue;
        existing.add(t.id);
        const e = { uid: newUid(), track: t };
        entries.push(e);
        added.push(e.uid);
      }
      if (!added.length) return state;
      return { ...state, entries, order: [...state.order, ...added] };
    }
    case 'REMOVE_AT': {
      const uid = state.order[a.pos];
      if (!uid) return state;
      const order = state.order.filter((u) => u !== uid);
      const entries = state.entries.filter((e) => e.uid !== uid);
      let pos = state.pos;
      let isPlaying = state.isPlaying;
      if (a.pos < state.pos) pos = state.pos - 1;
      else if (a.pos === state.pos) {
        if (!order.length) {
          pos = 0;
          isPlaying = false;
        } else {
          pos = Math.min(state.pos, order.length - 1);
          if (state.radio) isPlaying = true;
        }
      }
      return { ...state, entries, order, pos, isPlaying };
    }
    case 'SET_VOLUME':
      return { ...state, volume: Math.min(1, Math.max(0, a.value)) };
    case 'TOGGLE_MUTE':
      return { ...state, muted: !state.muted };
    case 'APPLY_PREFS':
      return {
        ...state,
        volume: typeof a.prefs.volume === 'number' ? Math.min(1, Math.max(0, a.prefs.volume)) : state.volume,
        shuffle: a.prefs.shuffle !== undefined ? !!a.prefs.shuffle : state.shuffle,
        repeat: a.prefs.repeat || state.repeat,
      };
    case 'TOGGLE_SHUFFLE': {
      if (state.shuffle) {
        const currentUid = state.order[state.pos];
        const order = state.entries.map((e) => e.uid);
        return { ...state, shuffle: false, order, pos: Math.max(0, order.indexOf(currentUid)) };
      }
      const currentUid = state.order[state.pos];
      const rest = state.order.filter((u) => u !== currentUid);
      const order = currentUid ? [currentUid, ...shuffleArray(rest)] : shuffleArray(rest);
      return { ...state, shuffle: true, order, pos: 0 };
    }
    case 'CYCLE_REPEAT':
      return { ...state, repeat: state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off' };
    case 'SET_RADIO':
      return { ...state, radio: !!a.value };
    case 'ATTACH_SC': {
      // Audio resolution finished for a catalog track:
      //  - full free stream (HLS/progressive) -> own audio engine (EQ, visualizer, queue, MediaSession)
      //  - DRM-only upload -> SoundCloud widget fallback (full length, SoundCloud's own player)
      //  - nothing -> 30-second preview
      let widget = false;
      const entries = state.entries.map((e) => {
        if (e.uid !== a.uid) return e;
        const t = e.track;
        if (a.audio && (a.audio.mode === 'hls' || a.audio.mode === 'progressive') && a.audio.playbackUrl) {
          return {
            ...e,
            track: {
              ...t,
              scDone: true,
              scFull: true,
              scId: t.scId || a.audio.scId,
              scStream: { kind: a.audio.mode, url: a.audio.playbackUrl, full: true, quality: a.audio.quality || '', license: a.audio.license || '' },
              scTitle: t.title,
              scArtist: t.artist,
              scArtwork: t.artwork || a.audio.artwork || '',
            },
          };
        }
        if (a.audio && a.audio.mode === 'widget' && a.audio.widgetUrl) {
          widget = true;
          return {
            ...e,
            track: { ...t, scDone: true, scFull: true, scId: t.scId || a.audio.scId, scUrl: a.audio.widgetUrl, scTitle: t.title, scArtist: t.artist, scArtwork: t.artwork || a.audio.artwork || '' },
          };
        }
        return { ...e, track: { ...t, scDone: true, scMiss: true } };
      });
      if (widget) {
        const tr = entries.find((e) => e.uid === a.uid)?.track;
        return {
          ...state,
          entries,
          mode: 'soundcloud',
          currentTime: 0,
          duration: 0,
          video: IDLE_VIDEO,
          sc: { ...IDLE_SC, status: 'loading', url: tr?.scUrl || '', title: tr?.title || '' },
        };
      }
      // Own-engine stream attached (or miss): re-run loadCurrent for the same entry.
      return { ...state, entries, replayNonce: (state.replayNonce || 0) + 1 };
    }
    default:
      return state;
  }
}

function initialPlayer() {
  return {
    entries: [],
    order: [],
    pos: 0,
    label: '',
    radio: false,
    mode: 'audio',
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 0.8,
    muted: false,
    shuffle: false,
    repeat: 'off',
    video: IDLE_VIDEO,
    sc: IDLE_SC,
    replayNonce: 0,
  };
}

const PlayerContext = createContext(null);

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}

let ytApiPromise = null;
function loadYouTubeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === 'function') {
        try {
          prev();
        } catch {
          /* ignore */
        }
      }
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    tag.onerror = () => reject(new Error('YouTube API failed to load'));
    document.head.appendChild(tag);
    setTimeout(() => {
      if (window.YT && window.YT.Player) resolve(window.YT);
    }, 10000);
  });
  return ytApiPromise;
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function PlayerProvider({ children }) {
  const [settings, setSettings] = useState(loadSettings);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  // ---- library state ----
  const [liked, setLiked] = useState(() => loadLS(LS.likes, {}));
  const [playlists, setPlaylists] = useState(() => loadLS(LS.playlists, []));
  const [history, setHistory] = useState(() => loadLS(LS.history, []));
  const [followed, setFollowed] = useState(() => loadLS(LS.followed, {}));
  const [stats, setStats] = useState(() => loadLS(LS.stats, { totalSeconds: 0, tracks: {}, artists: {} }));
  const [localTracks, setLocalTracks] = useState(() => loadLS(LS.local, []));
  const [localBytes, setLocalBytes] = useState(0);
  const [offline, setOffline] = useState({ count: 0, bytes: 0 });

  const likedRef = useRef(liked);
  likedRef.current = liked;
  const playlistsRef = useRef(playlists);
  playlistsRef.current = playlists;
  const historyRef = useRef(history);
  historyRef.current = history;
  const followedRef = useRef(followed);
  followedRef.current = followed;
  const statsRef = useRef(stats);
  const localTracksRef = useRef(localTracks);
  localTracksRef.current = localTracks;

  useEffect(() => saveLS(LS.likes, liked), [liked]);
  useEffect(() => saveLS(LS.playlists, playlists), [playlists]);
  useEffect(() => saveLS(LS.history, history), [history]);
  useEffect(() => saveLS(LS.followed, followed), [followed]);
  useEffect(() => saveLS(LS.settings, settings), [settings]);
  // Tracks flagged `unsaved` (IndexedDB refused the file) play only for this session; keep them out of storage.
  useEffect(() => saveLS(LS.local, localTracks.filter((x) => x && !x.unsaved)), [localTracks]);

  const [state, dispatch] = useReducer(reducer, undefined, initialPlayer);
  const stateRef = useRef(state);
  stateRef.current = state;

  // ---- toasts ----
  const [toasts, setToasts] = useState([]);
  const notify = useCallback((message, kind = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((t) => [...t.slice(-2), { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);
  const dismissToast = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const t = useCallback((key, vars) => translate(settingsRef.current.lang, key, vars), []);
  const lang = settings.lang === 'en' ? 'en' : 'fa';
  const serverless = serverlessMode();

  // ---- view ----
  const [view, setView] = useState('home');
  const [playlistId, setPlaylistId] = useState(null);
  const [collection, setCollection] = useState(null);
  const [artistName, setArtistName] = useState('');
  const [albumId, setAlbumId] = useState('');
  const [remixTrack, setRemixTrack] = useState(null);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const navigate = useCallback((v) => {
    setView(v);
    if (v !== 'collection') setCollection(null);
  }, []);
  const openArtist = useCallback((name) => {
    const n = String(name || '').trim();
    if (!n) return;
    setArtistName(n);
    setCollection(null);
    setView('artist');
  }, []);
  const openAlbum = useCallback((id) => {
    const v = String(id || '').trim();
    if (!v) return;
    setAlbumId(v);
    setCollection(null);
    setView('album');
  }, []);
  const openPlaylist = useCallback((id) => {
    setPlaylistId(id);
    setView('playlist');
  }, []);
  const openCollection = useCallback((col) => {
    setCollection(col);
    setView('collection');
  }, []);

  // ---- theme + language direction ----
  useEffect(() => {
    applyTheme(settings.theme || 'dark', settings.accent || 'green');
  }, [settings.theme, settings.accent]);
  useEffect(() => {
    setI18nLang(lang);
  }, [lang]);

  // ---- refs for engines ----
  const audioRef = useRef(null);
  const ytHostRef = useRef(null);
  const scHostRef = useRef(null);
  const slotRef = useRef(null);
  const playerRef = useRef(null);
  const ytReadyRef = useRef(false);
  const ytLoadingRef = useRef(null);
  const videoReqRef = useRef(0);
  const lastVidRef = useRef(null);
  const audioSeqRef = useRef(0);
  const srcKindRef = useRef('catalog');
  const retriedRef = useRef(new Set());
  const objUrlRef = useRef(null);
  const localUrlsRef = useRef(new Map());
  const fadeRef = useRef(1);
  const fadeTimerRef = useRef(null);
  const sleepFactorRef = useRef(1);
  const scSeqRef = useRef(0);
  const scIframeRef = useRef(null);
  const scWidgetRef = useRef(null);
  const scReadyRef = useRef(false);
  const scUrlRef = useRef('');
  const registerSlot = useCallback((el) => {
    slotRef.current = el;
  }, []);
  const scPauseCmdRef = useRef(0);
  const scResumeRef = useRef(null);
  const hlsRef = useRef(null);
  const seekRef = useRef(() => {});
  const audioCtxRef = useRef(null);
  const eqNodesRef = useRef(null);
  const analyserRef = useRef(null);
  const applyVolumeRef = useRef(() => {});
  const loadCurrentRef = useRef(() => {});
  const applyEqRef = useRef(() => {});
  const endedRef = useRef(() => {});
  const errorRef = useRef(() => {});
  const onTimeRef = useRef(() => {});
  const lastPauseCmdRef = useRef(0);
  const resumeTimerRef = useRef(null);
  const [ytLoaded, setYtLoaded] = useState(false);
  const [scLoaded, setScLoaded] = useState(false);

  // ======================================================
  // Audio graph + volume
  // ======================================================
  const applyEq = useCallback(() => {
    const eq = settingsRef.current.eq;
    const gains = (EQ_PRESETS[eq] || EQ_PRESETS.flat).gains;
    const nodes = eqNodesRef.current;
    if (!nodes) return;
    try {
      nodes.low.gain.value = gains[0];
      nodes.mid.gain.value = gains[1];
      nodes.high.gain.value = gains[2];
    } catch {
      /* ignore */
    }
  }, []);
  applyEqRef.current = applyEq;

  const applyVolume = useCallback(() => {
    const s = stateRef.current;
    const audio = audioRef.current;
    const factor = clamp(fadeRef.current, 0, 1) * clamp(sleepFactorRef.current, 0, 1);
    if (audio) {
      try {
        audio.volume = clamp(s.volume * factor, 0, 1);
        audio.muted = s.muted;
      } catch {
        /* ignore */
      }
    }
    if (s.mode === 'video' && playerRef.current && ytReadyRef.current) {
      try {
        const v = s.muted ? 0 : Math.round(s.volume * 100);
        playerRef.current.setVolume(v);
      } catch {
        /* ignore */
      }
    }
    if (s.mode === 'soundcloud' && scWidgetRef.current && scReadyRef.current) {
      try {
        scWidgetRef.current.setVolume(s.muted ? 0 : Math.round(s.volume * 100));
      } catch {
        /* ignore */
      }
    }
  }, []);
  applyVolumeRef.current = applyVolume;

  // ======================================================
  // Audio graph (EQ + visualizer): OPTIONAL, never on the default playback path
  // ======================================================
  // Sound always comes from the plain <audio> element first. The Web Audio graph is attached only
  // when the user picked a non-flat EQ, and only when the AudioContext is already running (created
  // or resumed inside a real user gesture). If anything fails, the element keeps playing directly.
  const graphStateRef = useRef('none'); // none | on | blocked | failed
  const [eqGraph, setEqGraph] = useState('none');
  const setGraphState = useCallback((v) => {
    graphStateRef.current = v;
    setEqGraph(v);
  }, []);

  const eqWantsGraph = useCallback(() => {
    const eq = settingsRef.current.eq;
    return !!eq && eq !== 'flat';
  }, []);

  const connectEqNodes = useCallback(
    (ctx, audio) => {
      if (eqNodesRef.current) return true;
      let src = null;
      try {
        const low = ctx.createBiquadFilter();
        low.type = 'lowshelf';
        low.frequency.value = 110;
        const mid = ctx.createBiquadFilter();
        mid.type = 'peaking';
        mid.frequency.value = 1100;
        mid.Q.value = 0.9;
        const high = ctx.createBiquadFilter();
        high.type = 'highshelf';
        high.frequency.value = 7000;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.82;
        src = ctx.createMediaElementSource(audio);
        src.connect(low);
        low.connect(mid);
        mid.connect(high);
        high.connect(analyser);
        analyser.connect(ctx.destination);
        eqNodesRef.current = { low, mid, high };
        analyserRef.current = analyser;
        applyEqRef.current();
        setGraphState('on');
        return true;
      } catch (e) {
        // The element may now be routed into the context: connect it straight to the output so sound stays.
        try {
          if (src) src.connect(ctx.destination);
        } catch {
          /* ignore */
        }
        console.warn('[audio] equalizer graph failed, using direct playback:', e?.message || e);
        setGraphState('failed');
        return false;
      }
    },
    [setGraphState]
  );

  const tryAttachGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (graphStateRef.current === 'on' || graphStateRef.current === 'failed') return;
    if (!eqWantsGraph()) return;
    const kind = srcKindRef.current;
    // Cross-origin previews without CORS (no-server build) cannot go through Web Audio; blobs and local files can.
    const webAudioSafe = kind === 'local' || kind === 'cache' || !serverlessMode();
    if (!webAudioSafe) {
      setGraphState('failed');
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      setGraphState('failed');
      return;
    }
    try {
      let ctx = audioCtxRef.current;
      if (!ctx) {
        ctx = new AC();
        audioCtxRef.current = ctx;
      }
      const go = () => {
        const c = audioCtxRef.current;
        if (!c) return;
        if (c.state === 'running') {
          connectEqNodes(c, audio);
        } else if (graphStateRef.current !== 'blocked') {
          // Autoplay rule: the context is still suspended. Keep direct playback and retry on the next tap.
          setGraphState('blocked');
        }
      };
      if (ctx.state === 'running') {
        go();
      } else {
        try {
          const pr = ctx.resume();
          if (pr && pr.then) pr.then(go).catch(() => setGraphState('blocked'));
          else go();
        } catch {
          setGraphState('blocked');
        }
      }
    } catch (e) {
      try {
        if (audioCtxRef.current && audioCtxRef.current.close) audioCtxRef.current.close();
      } catch {
        /* ignore */
      }
      audioCtxRef.current = null;
      console.warn('[audio] equalizer unavailable, using direct playback:', e?.message || e);
      setGraphState('failed');
    }
  }, [connectEqNodes, eqGraph, eqWantsGraph, setGraphState]);

  const getAnalyser = useCallback(() => analyserRef.current, []);

  // ======================================================
  // Offline cache
  // ======================================================
  const refreshOfflineInfo = useCallback(async () => {
    const items = await listCachedAudio();
    setOffline({ count: items.length, bytes: items.reduce((sum, x) => sum + (x?.size || x?.blob?.size || 0), 0) });
  }, []);

  const cacheTracks = useCallback(
    async (tracks, quality) => {
      let done = 0;
      let failed = 0;
      for (const t of tracks) {
        if (!t || t.videoOnly || t.source === 'soundcloud' || t.source === 'local') continue;
        const pick = pickPreview(t, quality);
        if (!pick.url) continue;
        const key = audioCacheKey(t, quality);
        try {
          const existing = await getCachedAudio(key);
          if (existing?.blob) {
            done += 0;
            continue;
          }
          const res = await fetch(pick.url);
          if (!res.ok) throw new Error('fetch');
          const blob = await res.blob();
          if (!blob || blob.size < 1000) throw new Error('empty');
          await putCachedAudio({ key, blob, size: blob.size, id: t.id, title: t.title, artist: t.artist, at: Date.now() });
          done += 1;
        } catch {
          failed += 1;
        }
      }
      await refreshOfflineInfo();
      return { done, failed };
    },
    [refreshOfflineInfo]
  );

  const clearOfflineCache = useCallback(async () => {
    await clearAllAudio();
    await refreshOfflineInfo();
  }, [refreshOfflineInfo]);

  useEffect(() => {
    (async () => {
      const items = await listCachedAudio();
      // prune to at most 80 entries
      if (items.length > 80) {
        const sorted = [...items].sort((a, b) => (a.at || 0) - (b.at || 0));
        for (const it of sorted.slice(0, items.length - 80)) await delCachedAudio(it.key);
      }
      refreshOfflineInfo();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const autoCache = useCallback(
    async (track, quality, url) => {
      if (settingsRef.current.wifiOnly && isCellular()) return;
      const key = audioCacheKey(track, quality);
      try {
        const existing = await getCachedAudio(key);
        if (existing?.blob) return;
        const res = await fetch(url);
        if (!res.ok) return;
        const blob = await res.blob();
        if (!blob || blob.size < 1000 || blob.size > 8 * 1024 * 1024) return;
        await putCachedAudio({ key, blob, size: blob.size, id: track.id, title: track.title, artist: track.artist, at: Date.now() });
        const items = await listCachedAudio();
        if (items.length > 80) {
          const sorted = [...items].sort((a, b) => (a.at || 0) - (b.at || 0));
          for (const it of sorted.slice(0, items.length - 80)) await delCachedAudio(it.key);
        }
        setOffline({ count: Math.min(items.length, 80), bytes: items.reduce((s, x) => s + (x?.size || 0), 0) });
      } catch {
        /* offline cache is best effort */
      }
    },
    []
  );

  // ======================================================
  // Fades (crossfade + sleep fade)
  // ======================================================
  const clearFade = useCallback(() => {
    if (fadeTimerRef.current) {
      clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  }, []);

  const startFadeIn = useCallback(() => {
    clearFade();
    fadeRef.current = 0.03;
    applyVolumeRef.current();
    fadeTimerRef.current = setInterval(() => {
      fadeRef.current = Math.min(1, fadeRef.current + 0.045);
      applyVolumeRef.current();
      if (fadeRef.current >= 1) clearFade();
    }, 70);
  }, [clearFade]);

  const [sleepAt, setSleepAt] = useState(null);
  const sleepAtRef = useRef(null);
  sleepAtRef.current = sleepAt;

  useEffect(() => {
    if (!sleepAt) {
      sleepFactorRef.current = 1;
      applyVolumeRef.current();
      return undefined;
    }
    const id = setInterval(() => {
      const remain = sleepAtRef.current ? sleepAtRef.current - Date.now() : 0;
      if (!sleepAtRef.current) return;
      if (remain <= 15000) {
        sleepFactorRef.current = Math.max(0, remain / 15000);
        applyVolumeRef.current();
      }
      if (remain <= 0) {
        sleepFactorRef.current = 1;
        setSleepAt(null);
        dispatch({ type: 'SET_PLAYING', value: false });
        applyVolumeRef.current();
        notify(t('t.sleepOver'));
      }
    }, 500);
    return () => clearInterval(id);
  }, [sleepAt, notify, t]);

  // ======================================================
  // Audio element events
  // ======================================================
  onTimeRef.current = () => {
    const audio = audioRef.current;
    const s = stateRef.current;
    if (!audio || s.mode !== 'audio') return;
    dispatch({ type: 'TICK', time: audio.currentTime || 0 });
    const st = settingsRef.current;
    if (st.crossfade && s.isPlaying && s.repeat !== 'one' && Number.isFinite(audio.duration) && audio.duration > 8) {
      const rem = audio.duration - audio.currentTime;
      if (rem <= 2.5 && rem > 0.03) {
        fadeRef.current = clamp(rem / 2.5, 0.06, 1);
        applyVolumeRef.current();
      }
    }
  };

  errorRef.current = async () => {
    const audio = audioRef.current;
    const tr = trackOf(stateRef.current);
    const s = stateRef.current;
    if (!audio || !tr || s.mode !== 'audio' || !audio.getAttribute('src')) return;
    const kind = srcKindRef.current;
    const retryKey = `${tr.id}|${kind}`;
    if (tr.source === 'local') {
      notify(t('t.localFail'));
      dispatch({ type: 'SET_PLAYING', value: false });
      return;
    }
    if (kind === 'cache') {
      await delCachedAudio(audioCacheKey(tr, settingsRef.current.quality));
      if (!retriedRef.current.has(retryKey)) {
        retriedRef.current.add(retryKey);
        loadCurrentRef.current();
      }
      return;
    }
    if (kind === 'deezer' && tr.deezerId && !retriedRef.current.has(retryKey)) {
      retriedRef.current.add(retryKey);
      try {
        const fresh = await refreshPreview(tr);
        if (fresh?.preview && stateRef.current.mode === 'audio') {
          audio.src = proxyAudioUrl(fresh.preview);
          try {
            audio.load();
            await audio.play();
          } catch {
            /* ignore */
          }
          return;
        }
      } catch {
        /* ignore */
      }
    }
    if (kind === 'catalog' && tr.previewStandard && tr.source !== 'deezer' && !retriedRef.current.has(`${tr.id}|standard`)) {
      retriedRef.current.add(`${tr.id}|standard`);
      srcKindRef.current = 'standard';
      audio.src = proxyAudioUrl(tr.previewStandard);
      try {
        audio.load();
        await audio.play();
        return;
      } catch {
        /* ignore */
      }
    }
    notify(t('t.playFail'));
    dispatch({ type: 'SET_PLAYING', value: false });
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;
    const onTime = () => onTimeRef.current();
    const onEnded = () => endedRef.current();
    const onError = () => errorRef.current();
    const onDur = () => {
      if (stateRef.current.mode === 'audio' && Number.isFinite(audio.duration) && audio.duration > 0) dispatch({ type: 'DURATION', duration: audio.duration });
    };
    const onPlaying = () => {
      const s = stateRef.current;
      if (s.mode === 'audio' && !s.isPlaying) dispatch({ type: 'SET_PLAYING', value: true });
    };
    const onMeta = () => {
      if (stateRef.current.mode === 'audio') {
        try {
          audio.playbackRate = Number(settingsRef.current.speed) || 1;
        } catch {
          /* ignore */
        }
      }
      onDur();
    };
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    audio.addEventListener('durationchange', onDur);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('playing', onPlaying);
    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('durationchange', onDur);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('playing', onPlaying);
    };
  }, []);

  // ======================================================
  // Hosts (one floating video host + one SoundCloud host, both moved into the on-screen slot)
  // ======================================================
  useEffect(() => {
    let raf = 0;
    const applyHost = (host, visible, slot) => {
      if (!host) return;
      if (!visible) {
        host.style.display = 'none';
        return;
      }
      host.style.display = 'block';
      host.style.opacity = '1';
      if (!slot) {
        host.style.transform = '';
        host.style.width = '2px';
        host.style.height = '2px';
        return;
      }
      const r = slot.getBoundingClientRect();
      host.style.transform = `translate(${Math.round(r.left)}px, ${Math.round(r.top)}px)`;
      host.style.width = `${Math.round(r.width)}px`;
      host.style.height = `${Math.round(r.height)}px`;
    };
    const tick = () => {
      const s = stateRef.current;
      const slot = slotRef.current;
      const showYt = s.mode === 'video' && s.video.status === 'on' && !!slot;
      const showSc = s.mode === 'soundcloud' && s.sc.status === 'on' && !!slot;
      applyHost(ytHostRef.current, showYt, slot);
      applyHost(scHostRef.current, showSc, slot);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ======================================================
  // YouTube engine
  // ======================================================
  const stopYt = useCallback(() => {
    videoReqRef.current += 1;
    lastVidRef.current = null;
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    const player = playerRef.current;
    if (player) {
      try {
        player.stopVideo?.();
      } catch {
        /* not ready */
      }
    }
  }, []);

  const failVideo = useCallback(
    (reason) => {
      const s = stateRef.current;
      if (s.mode !== 'video') return;
      const tr = trackOf(s);
      if (s.video.index < s.video.candidates.length - 1) {
        dispatch({ type: 'VIDEO_NEXT' });
        return;
      }
      if (tr && !tr.videoOnly && tr.source !== 'soundcloud' && (tr.preview || tr.previewStandard)) {
        notify(t('t.videoNotEmbed'));
        dispatch({ type: 'SET_MODE', mode: 'audio' });
        return;
      }
      dispatch({ type: 'VIDEO_FAIL', reason: reason || 'error', fallback: false });
      notify(t('t.videoFail'));
      dispatch({ type: 'SET_PLAYING', value: false });
    },
    [notify]
  );

  const attachVideo = useCallback(
    ({ videoId, title, channel, candidates, index }) => {
      dispatch({ type: 'VIDEO_READY', videoId, title, channel, candidates, index: index || 0 });
    },
    []
  );

  const onPlayerState = useCallback(
    (ev) => {
      const YT = window.YT;
      const s = stateRef.current;
      const st = ev?.data;
      if (!YT || s.mode !== 'video') return;
      if (st === YT.PlayerState.PLAYING) {
        dispatch({ type: 'VIDEO_STATUS', status: 'on' });
        if (resumeTimerRef.current) {
          clearTimeout(resumeTimerRef.current);
          resumeTimerRef.current = null;
        }
        const dur = ev.target?.getDuration?.() || 0;
        if (dur > 0) dispatch({ type: 'TICK', time: ev.target.getCurrentTime?.() || 0, duration: dur });
        applyVolumeRef.current();
        try {
          const sp = Number(settingsRef.current.speed) || 1;
          const allowed = [0.25, 0.5, 1, 1.5, 2].reduce((best, x) => (Math.abs(x - sp) < Math.abs(best - sp) ? x : best), 1);
          ev.target.setPlaybackRate?.(allowed);
        } catch {
          /* ignore */
        }
        // resolve the real title (e.g. for custom names)
        try {
          const data = ev.target.getVideoData?.();
          if (data && data.video_id && (!data.title || data.title === 'YouTube')) {
            const c = s.video.candidates.find((x) => x.videoId === data.video_id);
            if (c) dispatch({ type: 'VIDEO_READY', videoId: data.video_id, title: c.title, channel: c.channel, candidates: s.video.candidates, index: s.video.index });
          }
        } catch {
          /* ignore */
        }
      } else if (st === YT.PlayerState.PAUSED) {
        if (stateRef.current.isPlaying) {
          if (Date.now() - lastPauseCmdRef.current < 1200) {
            /* our own pause command — ignore */
          } else if (!resumeTimerRef.current) {
            resumeTimerRef.current = setTimeout(() => {
              resumeTimerRef.current = null;
              const cur = stateRef.current;
              if (cur.mode === 'video' && cur.isPlaying && playerRef.current && ytReadyRef.current) {
                try {
                  playerRef.current.playVideo();
                } catch {
                  /* ignore */
                }
              }
            }, 350);
          }
        }
      } else if (st === YT.PlayerState.ENDED) {
        if (stateRef.current.mode === 'video') endedRef.current();
      } else if (st === YT.PlayerState.BUFFERING) {
        if (resumeTimerRef.current) {
          clearTimeout(resumeTimerRef.current);
          resumeTimerRef.current = null;
        }
        const cur = stateRef.current;
        if (cur.mode === 'video' && cur.isPlaying && playerRef.current && ytReadyRef.current) {
          try {
            if (playerRef.current.getPlayerState?.() !== YT.PlayerState.PLAYING) playerRef.current.playVideo();
          } catch {
            /* ignore */
          }
        }
      }
    },
    []
  );
  const onPlayerStateRef = useRef(onPlayerState);
  onPlayerStateRef.current = onPlayerState;

  useEffect(() => {
    const host = ytHostRef.current;
    if (!host) return;
    host.innerHTML = '';
    const mount = document.createElement('div');
    host.appendChild(mount);
    let cancelled = false;
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        try {
          const player = new YT.Player(mount, {
            width: '100%',
            height: '100%',
            playerVars: { autoplay: 1, controls: 0, rel: 0, playsinline: 1, modestbranding: 1, iv_load_policy: 3, disablekb: 1, fs: 0, enablejsapi: 1, origin: window.location.origin },
            events: {
              onReady: () => {
                ytReadyRef.current = true;
                playerRef.current = player;
                setYtLoaded(true);
                applyVolumeRef.current();
              },
              onStateChange: (ev) => onPlayerStateRef.current(ev),
              onError: (ev) => {
                const cur = stateRef.current;
                if (cur.mode !== 'video' || cur.video.status === 'idle') return;
                failVideo(`yt-${ev?.data || 'error'}`);
              },
            },
          });
          playerRef.current = player;
          ytLoadingRef.current = (payload) => {
            try {
              applyVolumeRef.current();
              if (payload.videoId) player.loadVideoById(payload.videoId);
              else player.cueVideoById(payload.videoId);
            } catch {
              /* not ready */
            }
          };
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        /* handled per track: video stays loading until timeout below */
      });
    return () => {
      cancelled = true;
    };
  }, [failVideo]);

  // timeout protection for video loading
  useEffect(() => {
    if (state.mode !== 'video' || state.video.status !== 'loading') return undefined;
    const id = setTimeout(() => {
      const s = stateRef.current;
      if (s.mode === 'video' && s.video.status === 'loading') failVideo('timeout');
    }, 15000);
    return () => clearTimeout(id);
  }, [state.mode, state.video.status, state.video.videoId, failVideo]);

  // load a video when the current videoId changes
  useEffect(() => {
    if (state.mode !== 'video' || state.video.status !== 'on' || !state.video.videoId) return;
    if (!ytReadyRef.current || !playerRef.current || !ytLoadingRef.current) return;
    if (lastVidRef.current === state.video.videoId) return;
    lastVidRef.current = state.video.videoId;
    ytLoadingRef.current({ videoId: state.video.videoId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.mode, state.video.status, state.video.videoId, ytLoaded]);

  // ======================================================
  // SoundCloud engine
  // ======================================================
  const stopSc = useCallback(() => {
    scSeqRef.current += 1;
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        /* ignore */
      }
      hlsRef.current = null;
    }
    if (scResumeRef.current) {
      clearTimeout(scResumeRef.current);
      scResumeRef.current = null;
    }
    try {
      scWidgetRef.current?.pause?.();
    } catch {
      /* ignore */
    }
    scWidgetRef.current = null;
    scReadyRef.current = false;
    scUrlRef.current = '';
    if (scIframeRef.current) {
      try {
        scIframeRef.current.src = 'about:blank';
        scIframeRef.current.remove();
      } catch {
        /* ignore */
      }
      scIframeRef.current = null;
    }
    if (scHostRef.current) scHostRef.current.innerHTML = '';
  }, []);

  const teardownHls = useCallback(() => {
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        /* ignore */
      }
      hlsRef.current = null;
    }
  }, []);

  // Attach hls.js (MSE) to the app's own <audio> element so EQ / visualizer / queue / MediaSession all apply.
  const attachHls = useCallback(async (url) => {
    try {
      const mod = await import('hls.js');
      const Hls = mod?.default || mod;
      if (!Hls || !Hls.isSupported()) return false;
      const hls = new Hls({ enableWorker: true, lowLatencyMode: false, maxBufferLength: 30, backBufferLength: 30 });
      hlsRef.current = hls;
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (!data || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          try {
            hls.recoverMediaError();
          } catch {
            /* ignore */
          }
        }
      });
      hls.loadSource(url);
      hls.attachMedia(audioRef.current);
      return true;
    } catch (e) {
      console.warn('[hls] attach failed:', e?.message || e);
      return false;
    }
  }, []);

  const failSc = useCallback(() => {
    const s = stateRef.current;
    if (s.mode !== 'soundcloud') return;
    const tr = trackOf(s);
    stopSc();
    if (tr && tr.source !== 'soundcloud' && (tr.preview || tr.previewStandard)) {
      notify(t('t.scToAudio'));
      dispatch({ type: 'SET_MODE', mode: 'audio' });
      return;
    }
    dispatch({ type: 'SC_FAIL' });
    notify(t('t.scFail'));
  }, [notify, stopSc, t]);

  useEffect(() => {
    if (state.mode !== 'soundcloud' || state.sc.status === 'idle' || !state.sc.url) return undefined;
    // Already attached to this exact URL (READY already dispatched)? Do not rebuild.
    if (scWidgetRef.current && scUrlRef.current === state.sc.url && state.sc.status === 'on') return undefined;
    let cancelled = false;
    const seq = ++scSeqRef.current;
    const url = state.sc.url;
    scUrlRef.current = url;
    (async () => {
      try {
        const SC = await loadScApi();
        if (cancelled || seq !== scSeqRef.current) return;
        const host = scHostRef.current;
        if (!host) return;
        host.innerHTML = '';
        const iframe = document.createElement('iframe');
        iframe.setAttribute('frameborder', 'no');
        iframe.setAttribute('allow', 'autoplay; encrypted-media');
        iframe.setAttribute('scrolling', 'no');
        iframe.title = state.sc.title || 'SoundCloud';
        iframe.src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&color=%23ff8a3d&auto_play=true&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false&visual=true`;
        iframe.style.cssText = 'width:100%;height:100%;border:0;display:block;';
        host.appendChild(iframe);
        scIframeRef.current = iframe;
        dispatch({ type: 'SC_READY' });
        const widget = SC.Widget(iframe);
        scWidgetRef.current = widget;
        scReadyRef.current = false;
        const E = SC.Widget.Events;
        widget.bind(E.READY, () => {
          if (seq !== scSeqRef.current) return;
          scReadyRef.current = true;
          setScLoaded(true);
          applyVolumeRef.current();
          const cur = stateRef.current;
          if (cur.mode === 'soundcloud' && cur.isPlaying) {
            try {
              widget.play();
            } catch {
              /* ignore */
            }
          }
          try {
            widget.getDuration((ms) => {
              if (seq === scSeqRef.current && ms > 0) dispatch({ type: 'DURATION', duration: ms / 1000 });
            });
          } catch {
            /* ignore */
          }
        });
        widget.bind(E.PLAY, () => {
          if (seq !== scSeqRef.current) return;
          const cur = stateRef.current;
          if (cur.mode === 'soundcloud' && !cur.isPlaying) dispatch({ type: 'SET_PLAYING', value: true });
        });
        widget.bind(E.PAUSE, () => {
          if (seq !== scSeqRef.current) return;
          const cur = stateRef.current;
          if (cur.mode === 'soundcloud' && cur.isPlaying && Date.now() - scPauseCmdRef.current > 800 && !scResumeRef.current) {
            scResumeRef.current = setTimeout(() => {
              scResumeRef.current = null;
              const now = stateRef.current;
              if (now.mode === 'soundcloud' && now.isPlaying && scWidgetRef.current) {
                try {
                  scWidgetRef.current.play();
                } catch {
                  /* ignore */
                }
              }
            }, 400);
          }
        });
        widget.bind(E.PLAY_PROGRESS, (p) => {
          if (seq !== scSeqRef.current) return;
          const cur = stateRef.current;
          if (cur.mode !== 'soundcloud' || !p) return;
          const durMs = p.currentPositionDuration || p.relativePositionDuration || 0;
          dispatch({ type: 'TICK', time: (p.currentPosition || 0) / 1000, duration: durMs > 0 ? durMs / 1000 : undefined });
        });
        widget.bind(E.FINISH, () => {
          if (seq === scSeqRef.current && stateRef.current.mode === 'soundcloud') endedRef.current();
        });
        widget.bind(E.ERROR, () => {
          if (seq === scSeqRef.current) failSc();
        });
      } catch {
        if (!cancelled && seq === scSeqRef.current) failSc();
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.mode, state.sc.status, state.sc.url]);

  // ======================================================
  // Load current track (audio | video | soundcloud)
  // ======================================================
  const loadCurrent = useCallback(() => {
    const s = stateRef.current;
    const tr = trackOf(s);
    const audio = audioRef.current;
    if (!audio) return;
    if (!tr) {
      audio.pause();
      return;
    }
    const st = settingsRef.current;
    if (s.mode === 'video') {
      audio.pause();
      stopSc();
      if (tr.source === 'soundcloud') {
        dispatch({ type: 'SET_MODE', mode: 'soundcloud' });
        return;
      }
      lastVidRef.current = null;
      if (tr.videoOnly && tr.videoId) {
        dispatch({ type: 'VIDEO_READY', videoId: tr.videoId, title: tr.title, channel: tr.artist, candidates: [{ videoId: tr.videoId, title: tr.title, channel: tr.artist }], index: 0 });
        return;
      }
      startVideoSearchRef.current(tr);
      return;
    }
    if (s.mode === 'soundcloud') {
      audio.pause();
      if (!tr.scUrl) {
        dispatch({ type: 'SET_MODE', mode: 'audio' });
        return;
      }
      dispatch({ type: 'SC_LOADING', url: tr.scUrl, title: tr.title });
      return;
    }
    // audio mode
    videoReqRef.current += 1;
    lastVidRef.current = null;
    stopYt();
    stopSc();
    if (tr.scUrl) {
      // Already matched to a full SoundCloud track earlier: go back to it.
      dispatch({ type: 'SET_MODE', mode: 'soundcloud' });
      return;
    }
    if (tr.videoOnly && tr.videoId) {
      dispatch({ type: 'SET_MODE', mode: 'video' });
      return;
    }
    const seq = ++audioSeqRef.current;
    clearFade();
    if (!st.crossfade) {
      fadeRef.current = 1;
      applyVolumeRef.current();
    }
    const entryUid = s.order[s.pos];
    (async () => {
      let src = '';
      let kind = 'catalog';
      let shouldAutoCache = false;
      if (tr.scStream && tr.scStream.url) {
        // Full-length free stream (relayed SoundCloud HLS/progressive) in the app's own engine.
        src = tr.scStream.url;
        kind = 'hls';
      } else if (tr.source === 'local') {
        src = localUrlsRef.current.get(tr.localKey) || tr.preview || '';
        kind = 'local';
        if (!src) {
          notify(t('t.localMissing'), 'error');
          dispatch({ type: 'SET_PLAYING', value: false });
          return;
        }
      } else {
        // Full-length SoundCloud track first (title + artist + duration match). Falls back to the
        // 30-second catalog preview when there is no match or no server.
        if (!tr.scDone && !tr.videoOnly && tr.source !== 'local' && tr.source !== 'soundcloud' && !serverlessMode()) {
          let pb = null;
          let asked = false;
          try {
            pb = await getPlayback(tr);
            asked = true;
          } catch (e) {
            if (!e?.serverNeeded) console.warn('[playback] resolve failed:', tr.artist, '-', tr.title, e?.message || e);
          }
          if (seq !== audioSeqRef.current || stateRef.current.order[stateRef.current.pos] !== entryUid) return;
          if (pb && (pb.mode === 'hls' || pb.mode === 'progressive') && pb.playbackUrl) {
            dispatch({ type: 'ATTACH_SC', uid: entryUid, audio: pb });
            return;
          }
          if (pb && pb.mode === 'widget' && pb.widgetUrl) {
            dispatch({ type: 'ATTACH_SC', uid: entryUid, audio: pb });
            return;
          }
          if (asked) dispatch({ type: 'ATTACH_SC', uid: entryUid, audio: null });
        }
        let liveTr = tr;
        if (!tr.preview && !tr.previewStandard) {
          // Seed catalog / provider tracks with no stored preview: resolve a preview by the Latin name.
          const pu = await previewForTrack(tr);
          if (seq !== audioSeqRef.current || stateRef.current.order[stateRef.current.pos] !== entryUid) return;
          if (pu) liveTr = { ...tr, preview: pu };
        }
        const pick = pickPreview(liveTr, st.quality);
        if (!pick.url) {
          notify(t('t.noAudio'));
          dispatch({ type: 'SET_PLAYING', value: false });
          return;
        }
        const key = audioCacheKey(tr, st.quality);
        const cached = await getCachedAudio(key);
        if (seq !== audioSeqRef.current || stateRef.current.order[stateRef.current.pos] !== entryUid) return;
        if (cached?.blob) {
          if (objUrlRef.current) {
            try {
              URL.revokeObjectURL(objUrlRef.current);
            } catch {
              /* ignore */
            }
          }
          src = URL.createObjectURL(cached.blob);
          objUrlRef.current = src;
          kind = 'cache';
        } else {
          src = pick.url;
          kind = pick.isDeezer ? 'deezer' : 'catalog';
          shouldAutoCache = st.autoCache !== false && !!pick.raw && !serverlessMode();
        }
        if (shouldAutoCache) {
          autoCache(tr, st.quality, pick.url);
        }
      }
      if (seq !== audioSeqRef.current) return;
      srcKindRef.current = kind;
      retriedRef.current.delete(`${tr.id}|${kind}`);
      const cur = stateRef.current;
      if (kind === 'hls') {
        // hls.js path: feed the relayed SoundCloud HLS into the same <audio> element (own engine).
        try {
          if (audio.getAttribute('src')) {
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
          }
        } catch {
          /* ignore */
        }
        try {
          audio.crossOrigin = 'anonymous';
        } catch {
          /* ignore */
        }
        teardownHls();
        const ok = await attachHls(src);
        if (seq !== audioSeqRef.current) return;
        if (!ok) {
          const pick = pickPreview(tr, st.quality);
          if (pick.url) {
            audio.src = pick.url;
            if (cur.isPlaying) audio.play().catch(() => {});
          }
          return;
        }
        try {
          audio.playbackRate = Number(st.speed) || 1;
          audio.volume = st.muted ? 0 : 1;
        } catch {
          /* ignore */
        }
        if (cur.isPlaying) {
          fadeRef.current = 1;
          applyVolumeRef.current();
          const p = audio.play();
          tryAttachGraph();
          if (p && p.catch) {
            p.catch((err) => {
              if (err && err.name === 'NotAllowedError') dispatch({ type: 'SET_PLAYING', value: false });
            });
          }
        }
        return;
      }
      teardownHls();
      const isSameSrc = audio.src === src || audio.currentSrc === src;
      if (!isSameSrc) {
        // Direct cross-origin previews (single-file build) have no CORS headers, so no crossOrigin attribute there.
        try {
          if (serverlessMode()) audio.removeAttribute('crossorigin');
          else audio.crossOrigin = 'anonymous';
        } catch {
          /* ignore */
        }
        audio.src = src;
        try {
          audio.load();
        } catch {
          /* ignore */
        }
      }
      try {
        audio.playbackRate = Number(st.speed) || 1;
      } catch {
        /* ignore */
      }
      if (cur.isPlaying) {
        if (st.crossfade) startFadeIn();
        else {
          fadeRef.current = 1;
          applyVolumeRef.current();
        }
        const p = audio.play();
        tryAttachGraph();
        if (p && p.catch) {
          p.catch((err) => {
            if (err && err.name === 'NotAllowedError') {
              dispatch({ type: 'SET_PLAYING', value: false });
            } else if (err && err.name !== 'AbortError') {
              // "load() interrupted by play()" is harmless; real media errors hit the error event
            }
          });
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  loadCurrentRef.current = loadCurrent;

  const startVideoSearch = useCallback(
    async (track, attempt = 0) => {
      const req = ++videoReqRef.current;
      dispatch({ type: 'VIDEO_LOADING', title: track.title });
      if (track.videoOnly && track.videoId && attempt === 0) {
        dispatch({ type: 'VIDEO_READY', videoId: track.videoId, title: track.title, channel: track.artist, candidates: [{ videoId: track.videoId, title: track.title, channel: track.artist }], index: 0 });
        return;
      }
      try {
        const data = await getVideo(track);
        if (req !== videoReqRef.current) return;
        if (data && data.candidates && data.candidates.length) {
          const top = data.candidates[0];
          lastVidRef.current = null;
          dispatch({ type: 'VIDEO_READY', videoId: top.videoId, title: top.title || track.title, channel: top.channel || track.artist, candidates: data.candidates, index: 0 });
          return;
        }
        fallbackFromVideo(track, 'no_video');
      } catch (e) {
        if (req !== videoReqRef.current) return;
        if (e?.serverNeeded) {
          // No-server build: open the YouTube search page externally instead.
          try {
            window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${track.artist || ''} ${track.title || ''}`.trim())}`, '_blank', 'noopener');
          } catch {
            /* ignore */
          }
          notify(t('sa.videoExternal'));
          dispatch({ type: 'SET_MODE', mode: 'audio' });
          return;
        }
        if (attempt < 1) {
          setTimeout(() => {
            if (req === videoReqRef.current && stateRef.current.mode === 'video') startVideoSearchRef.current(track, attempt + 1);
          }, 900);
          return;
        }
        notify(t('t.videoRelayDown'), 'error');
        if (track.videoOnly) {
          dispatch({ type: 'VIDEO_FAIL', reason: 'search_failed', fallback: false });
          dispatch({ type: 'SET_PLAYING', value: false });
          return;
        }
        fallbackFromVideo(track, 'search_failed');
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const startVideoSearchRef = useRef(startVideoSearch);
  startVideoSearchRef.current = startVideoSearch;

  const fallbackFromVideo = useCallback(
    (track, reason) => {
      const s = stateRef.current;
      if (s.mode !== 'video') return;
      if (!track || track.source === 'soundcloud' || track.videoOnly) {
        dispatch({ type: 'VIDEO_IDLE' });
        dispatch({ type: 'SET_MODE', mode: 'audio' });
        notify(t('t.videoFailPlain'));
        dispatch({ type: 'SET_PLAYING', value: false });
        return;
      }
      if (track.preview || track.previewStandard) {
        notify(t('t.videoNone'));
        dispatch({ type: 'SET_MODE', mode: 'audio' });
      } else {
        dispatch({ type: 'SET_MODE', mode: 'audio' });
        notify(t('t.notFoundPlay'));
        dispatch({ type: 'SET_PLAYING', value: false });
      }
    },
    [notify]
  );

  // run loadCurrent when the current track / mode / replay changes
  const currentUid = state.order[state.pos] || null;
  useEffect(() => {
    const s = stateRef.current;
    const tr = trackOf(s);
    if (!tr) return;
    if (s.mode === 'audio') loadCurrent();
    else if (s.mode === 'video') {
      if (tr.source === 'soundcloud') {
        dispatch({ type: 'SET_MODE', mode: 'soundcloud' });
        return;
      }
      if (tr.videoOnly && tr.videoId) {
        dispatch({ type: 'VIDEO_READY', videoId: tr.videoId, title: tr.title, channel: tr.artist, candidates: [{ videoId: tr.videoId, title: tr.title, channel: tr.artist }], index: 0 });
        return;
      }
      startVideoSearch(tr);
    } else if (s.mode === 'soundcloud') {
      if (!tr.scUrl) {
        dispatch({ type: 'SET_MODE', mode: 'audio' });
        return;
      }
      dispatch({ type: 'SC_LOADING', url: tr.scUrl, title: tr.title });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUid, state.mode, state.replayNonce]);

  // ======================================================
  // Play / pause effect
  // ======================================================
  useEffect(() => {
    const s = stateRef.current;
    const tr = trackOf(s);
    if (!tr) return;
    if (s.mode === 'audio') {
      const audio = audioRef.current;
      if (!audio) return;
      if (s.isPlaying) {
        if (audio.getAttribute('src')) {
          const p = audio.play();
          tryAttachGraph();
          if (p && p.catch) {
            p.catch((err) => {
              if (err && err.name === 'NotAllowedError') dispatch({ type: 'SET_PLAYING', value: false });
            });
          }
        }
      } else {
        audio.pause();
        // stay paused in the background on mobile
        try {
          if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
        } catch {
          /* ignore */
        }
      }
    } else if (s.mode === 'video') {
      if (s.video.status === 'on' && ytReadyRef.current && playerRef.current) {
        try {
          if (s.isPlaying) {
            if (resumeTimerRef.current) {
              clearTimeout(resumeTimerRef.current);
              resumeTimerRef.current = null;
            }
            applyVolumeRef.current();
            playerRef.current.playVideo();
          } else {
            lastPauseCmdRef.current = Date.now();
            if (resumeTimerRef.current) {
              clearTimeout(resumeTimerRef.current);
              resumeTimerRef.current = null;
            }
            playerRef.current.pauseVideo();
          }
        } catch {
          /* ignore */
        }
      }
    } else if (s.mode === 'soundcloud') {
      if (s.sc.status === 'on' && scReadyRef.current && scWidgetRef.current) {
        try {
          if (s.isPlaying) {
            if (scResumeRef.current) {
              clearTimeout(scResumeRef.current);
              scResumeRef.current = null;
            }
            applyVolumeRef.current();
            scWidgetRef.current.play();
          } else {
            scPauseCmdRef.current = Date.now();
            if (scResumeRef.current) {
              clearTimeout(scResumeRef.current);
              scResumeRef.current = null;
            }
            scWidgetRef.current.pause();
          }
        } catch {
          /* ignore */
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.isPlaying, state.video.status, state.video.videoId, state.sc.status, ytLoaded, scLoaded, currentUid, state.replayNonce]);

  // volume effect
  useEffect(() => {
    applyVolume();
  }, [state.volume, state.muted, state.mode, state.video.status, state.sc.status, applyVolume]);

  // EQ + speed effects
  useEffect(() => {
    applyEq();
    if (settings.eq && settings.eq !== 'flat') tryAttachGraph();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.eq, applyEq]);

  // First real touch / click / key wakes the AudioContext so the EQ graph can attach (autoplay rules).
  useEffect(() => {
    const onGesture = () => {
      const ctx = audioCtxRef.current;
      if (graphStateRef.current === 'on') {
        if (ctx && ctx.state === 'suspended' && stateRef.current.isPlaying) {
          try {
            ctx.resume().catch(() => {});
          } catch {
            /* ignore */
          }
        }
        return;
      }
      if (eqWantsGraph()) tryAttachGraph();
    };
    document.addEventListener('pointerdown', onGesture, true);
    document.addEventListener('keydown', onGesture, true);
    document.addEventListener('touchstart', onGesture, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', onGesture, true);
      document.removeEventListener('keydown', onGesture, true);
      document.removeEventListener('touchstart', onGesture, true);
    };
  }, [eqWantsGraph, tryAttachGraph]);

  useEffect(() => {
    const s = stateRef.current;
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.playbackRate = Number(settings.speed) || 1;
      } catch {
        /* ignore */
      }
    }
    if (s.mode === 'video' && playerRef.current && ytReadyRef.current) {
      try {
        const sp = Number(settings.speed) || 1;
        const allowed = [0.5, 1, 1.5, 2].reduce((best, x) => (Math.abs(x - sp) < Math.abs(best - sp) ? x : best), 1);
        playerRef.current.setPlaybackRate(allowed);
      } catch {
        /* ignore */
      }
    }
  }, [settings.speed, currentUid, state.mode, state.video.status]);

  // crossfade turned off during a fade: restore full volume
  useEffect(() => {
    if (!settings.crossfade) {
      clearFade();
      fadeRef.current = 1;
      applyVolumeRef.current();
    }
  }, [settings.crossfade, clearFade]);

  // ======================================================
  // Next / prev / seek / progress
  // ======================================================
  const next = useCallback(() => {
    dispatch({ type: 'NEXT', user: true });
  }, []);

  const prev = useCallback(() => {
    dispatch({ type: 'PREV' });
  }, []);

  const seek = useCallback(
    (time) => {
      const s = stateRef.current;
      const t = Math.max(0, Number(time) || 0);
      if (s.mode === 'audio') {
        const audio = audioRef.current;
        if (audio && Number.isFinite(audio.duration)) {
          try {
            audio.currentTime = t;
            dispatch({ type: 'TICK', time: t });
          } catch {
            /* ignore */
          }
        }
      } else if (s.mode === 'video') {
        try {
          playerRef.current?.seekTo(t, true);
        } catch {
          /* ignore */
        }
      } else if (s.mode === 'soundcloud') {
        try {
          scWidgetRef.current?.seekTo(Math.round(t * 1000));
        } catch {
          /* ignore */
        }
      }
    },
    []
  );

  const nextRef = useRef(next);
  nextRef.current = next;

  endedRef.current = () => {
    const s = stateRef.current;
    const tr = trackOf(s);
    if (s.repeat === 'one' && tr) {
      if (s.mode === 'audio') {
        const audio = audioRef.current;
        try {
          audio.currentTime = 0;
          applyVolumeRef.current();
          const p = audio.play();
          if (p && p.catch) p.catch(() => {});
        } catch {
          /* ignore */
        }
      } else if (s.mode === 'video') {
        try {
          playerRef.current?.seekTo(0, true);
          playerRef.current?.playVideo();
        } catch {
          /* ignore */
        }
      } else if (s.mode === 'soundcloud') {
        try {
          scWidgetRef.current?.seekTo(0);
          scWidgetRef.current?.play();
        } catch {
          /* ignore */
        }
      }
      return;
    }
    if (s.radio && s.pos >= s.order.length - 1) {
      ensureRadioNextRef.current().then((added) => {
        const cur = stateRef.current;
        if (cur.pos < cur.order.length - 1) {
          dispatch({ type: 'NEXT', user: true });
        } else if (added === 0) {
          dispatch({ type: 'NEXT', user: true });
        }
      });
      return;
    }
    dispatch({ type: 'NEXT', user: true });
  };

  useEffect(() => {
    if (state.mode !== 'video' || state.video.status !== 'on') return undefined;
    const id = setInterval(() => {
      const s = stateRef.current;
      try {
        const p = playerRef.current;
        if (!p || !ytReadyRef.current) return;
        const t = p.getCurrentTime?.() || 0;
        const dur = p.getDuration?.() || 0;
        if (s.mode === 'video' && s.video.status === 'on') dispatch({ type: 'TICK', time: t, duration: dur > 0 && Number.isFinite(dur) ? dur : undefined });
      } catch {
        /* ignore */
      }
    }, 500);
    return () => clearInterval(id);
  }, [state.mode, state.video.status]);

  // ======================================================
  // Radio mode
  // ======================================================
  const radioFetchRef = useRef(false);
  const ensureRadioNext = useCallback(async () => {
    const s = stateRef.current;
    const tr = trackOf(s);
    if (!tr || !s.radio || radioFetchRef.current) return 0;
    radioFetchRef.current = true;
    try {
      const ids = new Set(s.entries.map((e) => e.track.id));
      const keys = new Set(s.entries.map((e) => normKey(e.track.title, e.track.artist)));
      const exclude = s.entries.slice(-70).map((e) => ({ id: e.track.id, title: e.track.title, artist: e.track.artist }));
      const data = await getRadio({ artist: tr.artist, title: tr.title, deezerId: tr.deezerId, exclude, limit: 8 });
      const fresh = (data.tracks || []).filter((t) => t && !ids.has(t.id) && !keys.has(normKey(t.title, t.artist)) && (t.preview || t.previewStandard) && !t.videoOnly);
      if (fresh.length && stateRef.current.radio) {
        const add = fresh.slice(0, 6);
        dispatch({ type: 'ADD_MANY', tracks: add });
        if (!stateRef.current.radioNotified || Date.now() - stateRef.current.radioNotified > 60000) {
          /* lightweight notice: only occasionally */
        }
        return add.length;
      }
      return 0;
    } catch {
      return 0;
    } finally {
      radioFetchRef.current = false;
    }
  }, []);
  const ensureRadioNextRef = useRef(ensureRadioNext);
  ensureRadioNextRef.current = ensureRadioNext;

  useEffect(() => {
    if (!state.radio || !currentUid) return;
    if (state.order.length - state.pos - 1 <= 2) ensureRadioNext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.radio, state.pos, state.order.length, currentUid]);

  // ======================================================
  // History + stats
  // ======================================================
  useEffect(() => {
    const tr = trackOf(state);
    if (!tr || !state.isPlaying) return;
    setHistory((prev) => {
      const now = Date.now();
      const rest = prev.filter((x) => x.track.id !== tr.id);
      return [{ track: tr, at: now }, ...rest].slice(0, 50);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUid, state.isPlaying]);

  useEffect(() => {
    if (!state.isPlaying || !currentUid) return undefined;
    let tickCount = 0;
    const id = setInterval(() => {
      const tr = trackOf(stateRef.current);
      if (!tr) return;
      const st = statsRef.current;
      const nextStats = {
        totalSeconds: (st.totalSeconds || 0) + 1,
        tracks: { ...st.tracks },
        artists: { ...st.artists },
      };
      const tPrev = nextStats.tracks[tr.id] || { title: tr.title, artist: tr.artist, artwork: tr.artwork || '', seconds: 0 };
      nextStats.tracks[tr.id] = { ...tPrev, title: tr.title, artist: tr.artist, artwork: tr.artwork || tPrev.artwork || '', seconds: (tPrev.seconds || 0) + 1 };
      const aPrev = nextStats.artists[tr.artist] || { name: tr.artist, artwork: tr.artwork || '', seconds: 0 };
      nextStats.artists[tr.artist] = { ...aPrev, name: tr.artist, artwork: aPrev.artwork || tr.artwork || '', seconds: (aPrev.seconds || 0) + 1 };
      if (Object.keys(nextStats.tracks).length > 400) {
        const trimmed = Object.entries(nextStats.tracks)
          .sort((a, b) => b[1].seconds - a[1].seconds)
          .slice(0, 250);
        nextStats.tracks = Object.fromEntries(trimmed);
      }
      if (Object.keys(nextStats.artists).length > 200) {
        const trimmed = Object.entries(nextStats.artists)
          .sort((a, b) => b[1].seconds - a[1].seconds)
          .slice(0, 120);
        nextStats.artists = Object.fromEntries(trimmed);
      }
      statsRef.current = nextStats;
      tickCount += 1;
      if (tickCount % 5 === 0) setStats(nextStats);
    }, 1000);
    return () => {
      clearInterval(id);
      try {
        saveLS(LS.stats, statsRef.current);
        setStats(statsRef.current);
      } catch {
        /* ignore */
      }
    };
  }, [currentUid, state.isPlaying]);

  // ======================================================
  // Media Session
  // ======================================================
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    try {
      const tr = trackOf(state);
      if (!tr) return;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: tr.title || '',
        artist: tr.artist || '',
        album: tr.album || 'Cat Music',
        artwork: tr.artwork ? [{ src: tr.artwork, sizes: '512x512', type: 'image/jpeg' }] : [],
      });
      navigator.mediaSession.playbackState = state.isPlaying ? 'playing' : 'paused';
    } catch {
      /* ignore */
    }
  }, [currentUid, state.isPlaying]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const set = (action, handler) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        /* unsupported action */
      }
    };
    const s = stateRef.current;
    if (s.mode === 'video') set('seekto', null);
    else
      set('seekto', (d) => {
        if (d && typeof d.seekTime === 'number') seek(d.seekTime);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.mode, currentUid]);

  // ======================================================
  // Keyboard
  // ======================================================
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      const tag = t && t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (k === ' ' || k === 'Spacebar') {
        e.preventDefault();
        dispatch({ type: 'TOGGLE_PLAY' });
      } else if (k === 'ArrowRight' || k === 'ArrowLeft') {
        const s = stateRef.current;
        if (!s.order.length) return;
        if (s.mode === 'video') return;
        e.preventDefault();
        const delta = k === 'ArrowRight' ? 5 : -5;
        if (s.mode === 'audio') {
          const audio = audioRef.current;
          if (audio && Number.isFinite(audio.duration)) audio.currentTime = Math.min(audio.duration, Math.max(0, audio.currentTime + delta));
        } else {
          try {
            const w = scWidgetRef.current;
            if (w) {
              w.getPosition((ms) => {
                const dur = stateRef.current.duration || 0;
                w.seekTo(Math.max(0, Math.min(dur * 1000, ms + delta * 1000)), true);
              });
            }
          } catch {
            /* ignore */
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ======================================================
  // Alarm (while the app is open)
  // ======================================================
  const playListRef = useRef(null);
  useEffect(() => {
    const check = () => {
      const st = settingsRef.current;
      const al = st.alarm;
      if (!al || !al.enabled || !al.time || !al.track) return;
      const now = new Date();
      const today = formatDateOnly(now);
      if (al.lastFired === today) return;
      const [hh, mm] = String(al.time).split(':').map((x) => Number(x) || 0);
      const nowMin = now.getHours() * 60 + now.getMinutes();
      const target = hh * 60 + mm;
      if (nowMin >= target && nowMin - target < 120) {
        setSettings((prev) => ({ ...prev, alarm: { ...prev.alarm, lastFired: today } }));
        try {
          playListRef.current?.([al.track], 0, { label: t('set.alarm'), mode: 'audio' });
          notify(t('t.alarmFired', { title: al.track.title }));
        } catch {
          /* ignore */
        }
      }
    };
    const id = setInterval(check, 15000);
    check();
    return () => clearInterval(id);
  }, [notify]);

  // ======================================================
  // Local files (IndexedDB)
  // ======================================================
  const addLocalFiles = useCallback(
    async (fileList) => {
      const files = Array.from(fileList || []).filter((f) => /^audio\//.test(f.type) || /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(f.name));
      if (!files.length) {
        notify(t('t.localNone'), 'error');
        return 0;
      }
      const added = [];
      for (const file of files) {
        if (file.size > 150 * 1024 * 1024) continue;
        const id = `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        // Read the real tags first (ID3v1/v2, MP4, OGG/Opus, FLAC). Junk values are ignored.
        const tags = await readTags(file);
        const localLabel = t('row.source.local');
        const junk = (v) => !v || isJunkTag(v);
        const tagTitle = junk(tags.title) ? '' : tags.title;
        const tagArtist = junk(tags.artist) ? (junk(tags.albumArtist) ? '' : tags.albumArtist) : tags.artist;
        const fromName = nameFromFile(file.name, '');
        const nameArtist = junk(fromName.artist) ? '' : fromName.artist;
        const nameTitle = junk(fromName.title) ? '' : fromName.title;
        // The file's own artist stays when the tag is junk: filename "Artist - Title" next, then the local label.
        const artist = tagArtist || nameArtist || localLabel;
        const title = tagTitle || nameTitle || stripFileId(file.name.replace(/\.[^.]+$/, '')) || file.name;
        const tagAlbum = junk(tags.album) ? '' : tags.album;
        const album = tagAlbum || localLabel;
        // Duration from the audio file itself (fast metadata read, 3 s cap).
        const duration = await new Promise((resolve) => {
          let done = false;
          const finish = (v) => {
            if (done) return;
            done = true;
            resolve(Math.max(0, Math.round(Number(v) || 0)));
          };
          try {
            const au = new Audio();
            const u = URL.createObjectURL(file);
            au.preload = 'metadata';
            au.onloadedmetadata = () => {
              try {
                URL.revokeObjectURL(u);
              } catch {
                /* ignore */
              }
              finish(au.duration);
            };
            au.onerror = () => finish(0);
            setTimeout(() => finish(0), 3000);
            au.src = u;
          } catch {
            finish(0);
          }
        });
        const saved = await putLocalFile({ id, name: file.name, type: file.type || 'audio/mpeg', blob: file, at: Date.now() });
        if (!saved) notify(t('t.localSaveFail'), 'error');
        const lk = `lk-${id}`;
        const track = {
          id,
          localKey: lk,
          title: title || file.name,
          artist,
          album,
          albumId: album !== localLabel ? `local:album:${encodeURIComponent(album)}|${encodeURIComponent(artist)}` : null,
          artwork: tags.picture || '',
          preview: '',
          previewStandard: '',
          quality: 'high',
          source: 'local',
          releaseDate: tags.year || null,
          duration,
          explicit: false,
          itunesId: null,
          deezerId: null,
          genre: '',
          videoOnly: false,
          videoId: null,
          unsaved: !saved,
        };
        localUrlsRef.current.set(lk, URL.createObjectURL(file));
        added.push(track);
      }
      if (added.length) {
        try {
          setLocalBytes((b) => b + files.reduce((sum, f) => sum + (f?.size || 0), 0));
        } catch {
          /* ignore */
        }
        setLocalTracks((prev) => [...added, ...prev]);
        notify(added.length === 1 ? t('t.localAddedOne', { title: added[0].title }) : t('t.localAddedMany', { n: added.length }));
      }
      return added.length;
    },
    [notify]
  );

  const removeLocalTrack = useCallback(async (track) => {
    const lk = track.localKey || `lk-${track.id}`;
    const url = localUrlsRef.current.get(lk);
    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
      localUrlsRef.current.delete(lk);
    }
    await delLocalFile(track.id);
    try {
      const stored = await listLocalFiles();
      setLocalBytes(stored.reduce((sum, f) => sum + (f?.blob?.size || 0), 0));
    } catch {
      /* ignore */
    }
    setLocalTracks((prev) => prev.filter((t) => t.id !== track.id));
    setLiked((prev) => {
      if (!prev[track.id]) return prev;
      const copy = { ...prev };
      delete copy[track.id];
      return copy;
    });
    notify(t('t.localRemoved'));
  }, [notify]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const stored = await listLocalFiles();
      if (!alive) return;
      for (const f of stored) {
        if (f?.blob && f?.id) {
          try {
            localUrlsRef.current.set(`lk-${f.id}`, URL.createObjectURL(f.blob));
          } catch {
            /* ignore */
          }
        }
      }
      try {
        setLocalBytes(stored.reduce((sum, f) => sum + (f?.blob?.size || 0), 0));
      } catch {
        /* ignore */
      }
      // Drop saved local tracks whose file is gone (browser storage cleared or blocked).
      setLocalTracks((prev) => {
        const kept = prev.filter((tr) => localUrlsRef.current.has(tr.localKey || `lk-${tr.id}`));
        return kept.length === prev.length ? prev : kept;
      });
    })();
    return () => {
      alive = false;
    };
  }, []);

  // ======================================================
  // Library actions
  // ======================================================
  const toggleLike = useCallback(
    (track) => {
      if (!track || !track.id) return;
      setLiked((prev) => {
        const copy = { ...prev };
        if (copy[track.id]) {
          delete copy[track.id];
          notify(t('t.unliked'));
        } else {
          copy[track.id] = track;
          notify(t('t.liked'));
        }
        return copy;
      });
    },
    [notify]
  );

  const isLiked = useCallback((id) => !!liked[id], [liked]);

  const addToPlaylist = useCallback(
    (playlistId_, track) => {
      setPlaylists((prev) => {
        let found = false;
        const nextP = prev.map((p) => {
          if (p.id !== playlistId_) return p;
          found = true;
          if (p.tracks.some((t) => t.id === track.id)) return p;
          return { ...p, tracks: [...p.tracks, track] };
        });
        if (found) notify(t('t.plAdded'));
        else notify(t('t.plAlready'));
        return nextP;
      });
    },
    [notify]
  );

  const createPlaylist = useCallback(
    (name) => {
      const clean = String(name || '').trim();
      if (!clean) return null;
      const pl = { id: `pl-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: clean, tracks: [], createdAt: Date.now() };
      setPlaylists((prev) => [pl, ...prev]);
      return pl;
    },
    []
  );

  const deletePlaylist = useCallback(
    (id) => {
      setPlaylists((prev) => prev.filter((p) => p.id !== id));
      notify(t('t.plDeleted'));
    },
    [notify]
  );

  const removeFromPlaylist = useCallback((playlistId_, trackId) => {
    setPlaylists((prev) => prev.map((p) => (p.id === playlistId_ ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) } : p)));
  }, []);

  const renamePlaylist = useCallback((id, name) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    setPlaylists((prev) => prev.map((p) => (p.id === id ? { ...p, name: clean } : p)));
    notify(t('t.plRenamed'));
  }, [notify]);

  const clearHistory = useCallback(() => {
    setHistory([]);
    notify(t('t.histCleared'));
  }, [notify]);

  // ======================================================
  // Followed artists
  // ======================================================
  const isFollowed = useCallback((name) => !!followed[String(name || '').trim().toLowerCase()], [followed]);
  const toggleFollow = useCallback(
    (name, artwork) => {
      const clean = String(name || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      setFollowed((prev) => {
        const copy = { ...prev };
        if (copy[key]) {
          delete copy[key];
          notify(t('t.unfollowed', { name: clean }));
        } else {
          copy[key] = { name: clean, artwork: artwork || '', at: Date.now() };
          notify(t('t.followed', { name: clean }));
        }
        return copy;
      });
    },
    [notify]
  );

  const [followedReleases, setFollowedReleases] = useState([]);
  const followedKey = Object.keys(followed)
    .map((k) => followed[k]?.name || k)
    .join('|');
  useEffect(() => {
    const names = Object.keys(followed)
      .map((k) => followed[k]?.name)
      .filter(Boolean)
      .slice(0, 8);
    if (!names.length) {
      setFollowedReleases([]);
      return undefined;
    }
    let alive = true;
    (async () => {
      const lists = await Promise.all(names.map((n) => getArtistNew(n).then((r) => r?.tracks || []).catch(() => [])));
      if (!alive) return;
      const seen = new Set();
      const out = [];
      for (const t of lists.flat()) {
        if (!t || !t.id || seen.has(t.id)) continue;
        seen.add(t.id);
        out.push({ ...t, followedArtist: true });
      }
      out.sort((a, b) => Date.parse(b.releaseDate || 0) - Date.parse(a.releaseDate || 0));
      setFollowedReleases(out.slice(0, 12));
    })();
    return () => {
      alive = false;
    };
  }, [followedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ======================================================
  // Settings / playback actions
  // ======================================================
  const updateSettings = useCallback((patch) => {
    setSettings((prev) => {
      const p = typeof patch === 'function' ? patch(prev) : patch;
      const nextS = { ...prev, ...p };
      if (p.alarm) {
        const alarm = { ...prev.alarm, ...p.alarm };
        if (alarm.enabled && p.alarm.enabled && p.alarm.time && p.alarm.time !== prev.alarm.time) {
          const now = new Date();
          const [hh, mm] = String(alarm.time).split(':').map((x) => Number(x) || 0);
          if (hh * 60 + mm <= now.getHours() * 60 + now.getMinutes()) alarm.lastFired = formatDateOnly(now);
        }
        nextS.alarm = alarm;
      }
      return nextS;
    });
  }, []);

  const setAlarm = useCallback(
    (patch) => {
      updateSettings((prev) => {
        const alarm = { ...prev.alarm, ...patch };
        if (patch.enabled && patch.time) {
          const now = new Date();
          const [hh, mm] = String(alarm.time).split(':').map((x) => Number(x) || 0);
          const target = hh * 60 + mm;
          const nowMin = now.getHours() * 60 + now.getMinutes();
          if (target <= nowMin || target - nowMin > 120) alarm.lastFired = formatDateOnly(now);
        }
        return { ...prev, alarm };
      });
      if (patch.enabled) notify(t('t.alarmOn'));
    },
    [updateSettings, notify]
  );

  const setSleepTimer = useCallback(
    (minutes) => {
      if (!minutes) {
        setSleepAt(null);
        sleepFactorRef.current = 1;
        applyVolumeRef.current();
        notify(t('t.sleepOff'));
        return;
      }
      const at = Date.now() + Number(minutes) * 60000;
      sleepFactorRef.current = 1;
      setSleepAt(at);
      notify(t('t.sleepSet', { n: minutes }));
    },
    [notify]
  );

  const playList = useCallback((tracks, index = 0, opts = {}) => {
    const clean = (tracks || []).filter((t) => t && t.id);
    if (!clean.length) return;
    const wantIndex = Math.min(Math.max(Number(index) || 0, 0), clean.length - 1);
    const tr = clean[wantIndex];
    const mode = modeForTrack(tr, opts.mode || 'audio');
    const label = opts.label || '';
    const s = stateRef.current;
    const idempotent = !!(opts.shuffle === false || !s.shuffle || clean.length <= 1);
    if (idempotent && s.label === label && s.mode === mode) {
      const cur = trackOf(s);
      if (cur && cur.id === tr.id && s.order.length === clean.length) {
        const sameOrder = clean.every((t, i) => {
          const e = s.entries.find((x) => x.uid === s.order[i]);
          return e && e.track.id === t.id;
        });
        if (sameOrder) {
          if (!s.isPlaying) dispatch({ type: 'SET_PLAYING', value: true });
          return;
        }
      }
    }
    dispatch({
      type: 'LOAD',
      tracks: clean,
      label,
      mode,
      radio: !!opts.radio,
      startIndex: wantIndex,
      shuffleOnLoad: !!s.shuffle && opts.shuffle !== false && clean.length > 1,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const playListFinal = playList;

  const playTrack = useCallback(
    (track, list, opts = {}) => {
      const arr = list && list.length ? list : [track];
      const idx = Math.max(0, arr.findIndex((t) => t.id === track.id));
      playList(arr, idx, opts);
    },
    [playList]
  );

  const playNext = useCallback(
    (tracks) => {
      const list = Array.isArray(tracks) ? tracks : [tracks];
      if (!stateRef.current.order.length) {
        playListFinal(list, 0, { label: t('c.play') });
        return;
      }
      dispatch({ type: 'ADD_NEXT', tracks: list });
      notify(list.length > 1 ? t('t.addedNextMany', { n: list.length }) : t('t.addedNextOne'));
    },
    [notify, playListFinal]
  );

  const addToQueue = useCallback(
    (tracks) => {
      const list = Array.isArray(tracks) ? tracks : [tracks];
      if (!stateRef.current.order.length) {
        playListFinal(list, 0, { label: t('c.play') });
        return;
      }
      dispatch({ type: 'ADD_LAST', tracks: list });
      notify(list.length > 1 ? t('t.addedQueueMany', { n: list.length }) : t('t.addedQueueOne'));
    },
    [notify, playListFinal]
  );

  const removeQueueItem = useCallback((pos) => {
    const s = stateRef.current;
    const uid = s.order[pos];
    if (!uid) return;
    if (pos === s.pos) {
      const next = s.entries.find((e) => e.uid === s.order[s.pos + 1]) || (s.repeat === 'all' || s.radio ? s.entries.find((e) => e.uid === s.order[0]) : null);
      if (!next) {
        dispatch({ type: 'SET_PLAYING', value: false });
        dispatch({ type: 'REMOVE_AT', pos });
        return;
      }
    }
    dispatch({ type: 'REMOVE_AT', pos });
  }, []);

  const clearQueue = useCallback(() => {
    const s = stateRef.current;
    if (!s.order.length) return;
    const tr = trackOf(s);
    if (tr) playListFinal([tr], 0, { label: s.label, mode: s.mode, shuffle: false });
  }, [playListFinal]);

  const shuffleQueue = useCallback(() => {
    const s = stateRef.current;
    if (!s.order.length) return;
    dispatch({ type: 'TOGGLE_SHUFFLE' });
    dispatch({ type: 'TOGGLE_SHUFFLE' });
  }, []);

  const setVolume = useCallback((v) => dispatch({ type: 'SET_VOLUME', value: v }), []);
  const toggleMute = useCallback(() => dispatch({ type: 'TOGGLE_MUTE' }), []);
  const toggleShuffle = useCallback(() => dispatch({ type: 'TOGGLE_SHUFFLE' }), []);
  const cycleRepeat = useCallback(() => dispatch({ type: 'CYCLE_REPEAT' }), []);
  const replay = useCallback(() => dispatch({ type: 'REPLAY' }), []);

  const startRadio = useCallback(
    (tracks, index = 0, label = t('pb.radio')) => {
      // play the seed, then let ensureRadioNext extend the queue as it nears the end
      playListFinal(tracks, index, { label, shuffle: false, radio: true });
      dispatch({ type: 'SET_RADIO', value: true });
    },
    [playListFinal]
  );

  const stopRadio = useCallback(() => {
    dispatch({ type: 'SET_RADIO', value: false });
    notify(t('t.radioOff'));
  }, [notify, t]);

  const setMode = useCallback((mode) => {
    dispatch({ type: 'SET_MODE', mode });
  }, []);

  const retryCurrent = useCallback(() => {
    const s = stateRef.current;
    const tr = trackOf(s);
    if (!tr) return;
    if (s.mode === 'soundcloud') {
      stopSc();
      dispatch({ type: 'SC_LOADING', url: tr.scUrl || '', title: tr.title || '' });
    } else if (s.mode === 'video') {
      lastVidRef.current = null;
      dispatch({ type: 'SET_PLAYING', value: true });
      startVideoSearchRef.current({ ...tr, videoOnly: false });
    } else {
      retriedRef.current.clear();
      loadCurrentRef.current();
    }
  }, [stopSc]);

  // ======================================================
  // Paste a link
  // ======================================================
  const [linkBusy, setLinkBusy] = useState(false);
  const playLink = useCallback(
    async (url) => {
      const raw = String(url || '').trim();
      if (!raw) {
        notify(t('t.linkEmpty'), 'error');
        return { ok: false };
      }
      if (serverlessMode()) {
        notify(t('t.needServer'), 'error');
        return { ok: false };
      }
      setLinkBusy(true);
      try {
        const res = await resolveLink(raw);
        if (!res || !res.ok || !res.track) {
          const code = res?.code;
          const msg = code === 'invalid' ? t('search.errInvalid') : code === 'not_playable' || code === 'not_found' ? t('search.errNotPlayable') : t('search.errGeneric');
          notify(msg, 'error');
          return { ok: false, error: msg };
        }
        const track = res.track;
        const mode = modeForTrack(track, res.mode === 'video' ? 'video' : res.mode === 'soundcloud' ? 'soundcloud' : 'audio');
        playListFinal([track], 0, { label: t('c.link'), mode, shuffle: false });
        notify(t('t.linkPlayed', { title: track.artist ? `${track.title} — ${track.artist}` : track.title }));
        return { ok: true, track };
      } catch (e) {
        notify(e?.serverNeeded ? t('t.needServer') : t('t.linkFail'), 'error');
        return { ok: false };
      } finally {
        setLinkBusy(false);
      }
    },
    [notify, playListFinal, t]
  );

  // ======================================================
  // Accounts (optional) + sync
  // ======================================================
  const [user, setUser] = useState(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [syncState, setSyncState] = useState({ status: 'idle', at: 0 });
  const applyingRef = useRef(false);

  const buildPayload = useCallback(() => {
    const s = stateRef.current;
    return {
      liked: likedRef.current,
      playlists: playlistsRef.current,
      history: historyRef.current.slice(0, 50),
      settings: {
        ...settingsRef.current,
        followed: followedRef.current,
        volume: s.volume,
        shuffle: s.shuffle,
        repeat: s.repeat,
      },
    };
  }, []);

  const applyAccountData = useCallback((d) => {
    if (!d || typeof d !== 'object') return;
    applyingRef.current = true;
    try {
      if (d.liked && typeof d.liked === 'object') setLiked(d.liked);
      if (Array.isArray(d.playlists)) setPlaylists(d.playlists);
      if (Array.isArray(d.history)) setHistory(d.history);
      const st = d.settings && typeof d.settings === 'object' ? d.settings : null;
      if (st) {
        const { volume, shuffle, repeat, followed, ...rest } = st;
        setSettings((prev) => ({
          ...prev,
          ...rest,
          alarm: { ...prev.alarm, ...(rest.alarm || {}) },
          speed: Number(rest.speed) || 1,
          quality: rest.quality === 'standard' ? 'standard' : 'high',
          eq: EQ_PRESETS[rest.eq] ? rest.eq : 'flat',
          theme: rest.theme || prev.theme,
          accent: rest.accent || prev.accent,
        }));
        if (followed && typeof followed === 'object') setFollowed(followed);
        if (typeof volume === 'number' || shuffle !== undefined || repeat) {
          dispatch({ type: 'APPLY_PREFS', prefs: { volume, shuffle, repeat } });
        }
      }
    } finally {
      setTimeout(() => {
        applyingRef.current = false;
      }, 60);
    }
  }, []);

  // session restore on app start (cookie) → merge this device's data into the account
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (deviceAccountsMode()) {
          const me = localMe();
          if (!alive || !me?.user) return;
          setUser(me.user);
          if (me.data) applyAccountData(me.data);
          setSyncState({ status: 'synced', at: Date.now(), local: true });
          return;
        }
        const me = await apiMe();
        if (!alive || !me?.user) return;
        const merged = await apiMerge(buildPayload());
        if (!alive || !merged?.user) return;
        setUser(merged.user);
        applyAccountData(merged.data);
        setSyncState({ status: 'synced', at: Date.now() });
      } catch {
        /* not signed in, or the server is not reachable right now */
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const authSubmit = useCallback(
    async (mode, username, password) => {
      setAuthBusy(true);
      try {
        if (deviceAccountsMode()) {
          // No server configured (single-file build / Android APK): device-only account.
          const fn = mode === 'register' ? localRegister : localLogin;
          const res = await fn(username, password, buildPayload());
          if (!res?.user) return { ok: false, error: t('t.errAuthNet') };
          setUser(res.user);
          if (res.data) applyAccountData(res.data);
          setSyncState({ status: 'synced', at: Date.now(), local: true });
          notify(mode === 'register' ? t('t.accRegisteredLocal') : t('t.accLoggedInLocal'));
          return { ok: true };
        }
        const fn = mode === 'register' ? apiRegister : apiLogin;
        const res = await fn(username, password, buildPayload());
        if (!res?.user) return { ok: false, error: t('t.errAuthNet') };
        setUser(res.user);
        applyAccountData(res.data);
        setSyncState({ status: 'synced', at: Date.now() });
        notify(mode === 'register' ? t('t.accRegistered') : t('t.accLoggedIn'));
        return { ok: true };
      } catch (e) {
        const code = e?.code;
        const key =
          code === 'bad_credentials'
            ? 't.errAuthBad'
            : code === 'username_taken'
              ? 't.errAuthTaken'
              : code === 'bad_username'
                ? 't.errAuthUser'
                : code === 'bad_password'
                  ? 't.errAuthPass'
                  : code === 'storage'
                    ? 't.errAuthStorage'
                    : e?.serverNeeded
                      ? 't.needServer'
                      : 't.errAuthOffline';
        return { ok: false, error: t(key), code };
      } finally {
        setAuthBusy(false);
      }
    },
    [applyAccountData, buildPayload, notify, t]
  );

  const logout = useCallback(async () => {
    try {
      if (deviceAccountsMode()) localLogout();
      else await apiLogout();
    } catch {
      /* ignore */
    }
    setUser(null);
    setSyncState({ status: 'idle', at: 0 });
    notify(t('t.accLoggedOut'));
  }, [notify, t]);

  const syncNow = useCallback(async () => {
    if (!user) return;
    try {
      setSyncState((s) => ({ ...s, status: 'syncing' }));
      if (deviceAccountsMode()) {
        const ok = localSaveData(buildPayload());
        setSyncState({ status: ok ? 'synced' : 'error', at: Date.now(), local: true });
        notify(ok ? t('t.accLocalSaved') : t('t.accSyncFail'), ok ? 'info' : 'error');
        return;
      }
      await apiSync(buildPayload());
      setSyncState({ status: 'synced', at: Date.now() });
      notify(t('t.accSynced'));
    } catch {
      setSyncState({ status: 'error', at: Date.now() });
      notify(t('t.accSyncFail'), 'error');
    }
  }, [user, buildPayload, notify, t]);

  // debounced save to the account whenever library/settings change
  useEffect(() => {
    if (!user || applyingRef.current) return undefined;
    const t = setTimeout(async () => {
      try {
        setSyncState((s) => ({ ...s, status: 'syncing' }));
        if (deviceAccountsMode()) {
          const ok = localSaveData(buildPayload());
          setSyncState({ status: ok ? 'synced' : 'error', at: Date.now(), local: true });
          return;
        }
        await apiSync(buildPayload());
        setSyncState({ status: 'synced', at: Date.now() });
      } catch {
        setSyncState({ status: 'error', at: Date.now() });
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [user, liked, playlists, history, settings, followed, state.volume, state.shuffle, state.repeat, buildPayload]);

  // flush pending sync when the page is hidden
  useEffect(() => {
    if (!user) return undefined;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        if (deviceAccountsMode()) localSaveData(buildPayload());
        else apiSync(buildPayload()).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [user, buildPayload]);

  // ======================================================
  // Exposed value
  // ======================================================
  const currentTrack = trackOf(state);
  const isLikedCurrent = currentTrack ? !!liked[currentTrack.id] : false;
  const entryByUid = useMemo(() => new Map(state.entries.map((e) => [e.uid, e])), [state.entries]);
  const queue = useMemo(
    () =>
      state.order
        .map((uid, i) => {
          const e = entryByUid.get(uid);
          return e ? { uid, index: i, track: e.track } : null;
        })
        .filter(Boolean),
    [state.order, entryByUid]
  );
  const likedList = useMemo(() => Object.values(liked).filter(Boolean), [liked]);
  const historyList = useMemo(() => history.map((h) => h.track).filter(Boolean), [history]);
  const hasQueue = state.order.length > 0;
  // True while the 30-second catalog preview is playing (so the UI can say so instead of looking cut off).
  const previewOnly = !!(
    currentTrack &&
    state.mode === 'audio' &&
    currentTrack.source !== 'local' &&
    currentTrack.source !== 'soundcloud' &&
    !currentTrack.scStream &&
    !currentTrack.videoOnly &&
    state.duration > 0 &&
    state.duration <= 31.5
  );
  const jumpTo = useCallback((pos) => {
    dispatch({ type: 'JUMP', pos });
  }, []);

  // ---- MediaSession (web lock screen) + Android bridge (window.__catNow / window.__catMediaAction) ----
  const metaTitle = currentTrack ? currentTrack.scTitle || currentTrack.title || '' : '';
  const metaArtist = currentTrack ? currentTrack.scArtist || currentTrack.artist || '' : '';
  const metaArt = currentTrack ? currentTrack.scArtwork || currentTrack.artwork || '' : '';
  const metaArtUsable = metaArt && !metaArt.startsWith('blob:') ? metaArt : '';
  useEffect(() => {
    try {
      if ('mediaSession' in navigator && currentTrack) {
        try {
          navigator.mediaSession.metadata = new window.MediaMetadata({
            title: metaTitle,
            artist: metaArtist,
            album: currentTrack.album || '',
            artwork: metaArtUsable ? [{ src: metaArtUsable, sizes: '512x512', type: metaArtUsable.startsWith('data:image/png') ? 'image/png' : 'image/jpeg' }] : [],
          });
        } catch {
          /* ignore */
        }
        navigator.mediaSession.playbackState = state.isPlaying ? 'playing' : 'paused';
        const set = (action, fn) => {
          try {
            navigator.mediaSession.setActionHandler(action, fn);
          } catch {
            /* ignore */
          }
        };
        set('play', () => dispatch({ type: 'SET_PLAYING', value: true }));
        set('pause', () => dispatch({ type: 'SET_PLAYING', value: false }));
        set('previoustrack', () => dispatch({ type: 'PREV' }));
        set('nexttrack', () => dispatch({ type: 'NEXT', user: true }));
        set('seekto', (d) => {
          if (d && typeof d.seekTime === 'number') seekRef.current(d.seekTime);
        });
      }
    } catch {
      /* ignore */
    }
  }, [currentTrack, state.isPlaying, metaTitle, metaArtist, metaArtUsable]);

  useEffect(() => {
    window.__catNow = () => {
      const s = stateRef.current;
      const tr = trackOf(s) || {};
      return JSON.stringify({
        p: !!s.isPlaying,
        t: tr.scTitle || tr.title || '',
        a: tr.scArtist || tr.artist || '',
        al: tr.album || '',
        art: (tr.scArtwork || tr.artwork || '').startsWith('blob:') ? '' : tr.scArtwork || tr.artwork || '',
        d: Math.round(s.duration || 0),
        pos: Math.round(s.currentTime || 0),
        mode: s.mode || 'audio',
      });
    };
    window.__catMediaAction = (act) => {
      try {
        if (act === 'toggle') dispatch({ type: 'SET_PLAYING', value: !stateRef.current.isPlaying });
        else if (act === 'play') dispatch({ type: 'SET_PLAYING', value: true });
        else if (act === 'pause') dispatch({ type: 'SET_PLAYING', value: false });
        else if (act === 'next') dispatch({ type: 'NEXT', user: true });
        else if (act === 'prev') dispatch({ type: 'PREV' });
        else if (act === 'stop') {
          dispatch({ type: 'SET_PLAYING', value: false });
          try {
            const s2 = stateRef.current;
            const tr = trackOf(s2);
            if (tr) seekRef.current(0);
          } catch {
            /* ignore */
          }
        }
      } catch {
        /* ignore */
      }
      return true;
    };
    return () => {
      try {
        delete window.__catNow;
        delete window.__catMediaAction;
      } catch {
        /* ignore */
      }
    };
  }, []);

  const value = useMemo(
    () => ({
      state,
      t,
      lang,
      serverless,
      localAccounts: deviceAccountsMode(),
      currentTrack,
      currentUid,
      currentIndex: state.pos,
      queue,
      pos: state.pos,
      hasQueue,
      jumpTo,
      removeAt: removeQueueItem,
      nowPlayingOpen,
      setNowPlayingOpen,
      queueOpen,
      setQueueOpen,
      likedList,
      historyList,
      getAnalyser,
      eqGraph,
      previewOnly,
      appVersion: APP_VERSION,
      liked,
      playlists,
      history,
      localTracks,
      localBytes,
      followed,
      followedReleases,
      stats,
      offline,
      user,
      authBusy,
      syncState,
      settings,
      lang,
      serverless,
      settingsOpen,
      setSettingsOpen,
      accountOpen,
      setAccountOpen,
      toasts,
      notify,
      dismissToast,
      dismissToast,
      view,
      playlistId,
      collection,
      artistName,
      remixTrack,
      setRemixTrack,
      navigate,
      openPlaylist,
      openCollection,
      openArtist,
      openAlbum,
      albumId,
      playList: playListFinal,
      playTrack,
      playNext,
      addToQueue,
      removeQueueItem,
      clearQueue,
      shuffleQueue,
      toggleLike,
      isLiked,
      isLikedCurrent,
      addToPlaylist,
      createPlaylist,
      deletePlaylist,
      renamePlaylist,
      removeFromPlaylist,
      clearHistory,
      addLocalFiles,
      removeLocalTrack,
      toggleFollow,
      isFollowed,
      playLink,
      linkBusy,
      registerSlot,
      retryCurrent,
      togglePlay: () => {
        haptic(6);
        dispatch({ type: 'TOGGLE_PLAY' });
      },
      play: () => dispatch({ type: 'SET_PLAYING', value: true }),
      pause: () => dispatch({ type: 'SET_PLAYING', value: false }),
      next,
      prev,
      seek,
      replay,
      setMode,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      startRadio,
      stopRadio,
      updateSettings,
      setAlarm,
      setSleepTimer,
      sleepAt,
      cacheTracks,
      clearOfflineCache,
      authSubmit,
      logout,
      syncNow,
      refreshOfflineInfo,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      state,
      currentTrack,
      currentUid,
      queue,
      hasQueue,
      jumpTo,
      nowPlayingOpen,
      queueOpen,
      likedList,
      historyList,
      liked,
      playlists,
      history,
      localTracks,
      localBytes,
      followed,
      followedReleases,
      stats,
      offline,
      user,
      authBusy,
      syncState,
      settings,
      settingsOpen,
      accountOpen,
      toasts,
      view,
      playlistId,
      collection,
      artistName,
      openArtist,
      remixTrack,
      sleepAt,
      linkBusy,
      isLikedCurrent,
      eqGraph,
      previewOnly,
      removeQueueItem,
      clearQueue,
      shuffleQueue,
      removeFromPlaylist,
      clearHistory,
      renamePlaylist,
      next,
      prev,
      seek,
      replay,
      setMode,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      startRadio,
      stopRadio,
      updateSettings,
      setAlarm,
      setSleepTimer,
      cacheTracks,
      clearOfflineCache,
      authSubmit,
      logout,
      syncNow,
      refreshOfflineInfo,
      registerSlot,
      retryCurrent,
      playLink,
      addLocalFiles,
      removeLocalTrack,
      toggleFollow,
      isFollowed,
      addToPlaylist,
      createPlaylist,
      deletePlaylist,
      toggleLike,
      isLiked,
      getAnalyser,
      playTrack,
      playNext,
      addToQueue,
      notify,
      dismissToast,
      navigate,
      openPlaylist,
      openCollection,
      openArtist,
      openAlbum,
    ]
  );

  // keep the refs used by the alarm/radio after the callbacks exist
  playListRef.current = playListFinal;
  seekRef.current = seek;

  // Keep play/pause state in sync with what the audio engine is really doing (fixes the big button
  // showing "play" while the track is already playing, e.g. after auto-resolve to a full stream).
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;
    const onPlay = () => {
      const s = stateRef.current;
      if (s.mode === 'audio' && !s.isPlaying) dispatch({ type: 'SET_PLAYING', value: true });
    };
    audio.addEventListener('play', onPlay);
    return () => audio.removeEventListener('play', onPlay);
  }, []);

  return (
    <PlayerContext.Provider value={value}>
      {children}
      <audio ref={audioRef} preload="metadata" />
      <div ref={ytHostRef} className="yt-host" aria-hidden="true" />
      <div ref={scHostRef} className="yt-host sc-host" aria-hidden="true" />
    </PlayerContext.Provider>
  );
}
