import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search as SearchIcon, X, Link2, Loader2, RefreshCw, Play, Pause, Sparkles, Cloud, Mic2, Music as MusicIcon, ListMusic, Clock, TrendingUp, Wand2 } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { searchEntities, searchRemixes, scSearchTracks, isSingleBuild } from '../lib/api.js';
import { GENRE_CHIPS, SUGGESTIONS } from '../lib/i18n.js';
import TrackRow from '../components/TrackRow.jsx';
import TrackCard from '../components/TrackCard.jsx';
import { num, cls, heroBg, cleanText } from '../lib/utils.js';

// Small module-level handoff so other views can open Search with a query.
let pendingQuery = null;
export function queueSearch(q) {
  pendingQuery = String(q ?? '');
}

const LINK_HINT_KEYS = ['yt', 'sc', 'dz', 'sp', 'ap', 'page'];
const RECENT_LS = 'catmusic.searchRecent.v1';

function looksLikeLink(v) {
  const s = String(v || '').trim();
  if (!/^https?:\/\/[^\s]+\.[a-z]{2,}\//i.test(s)) return false;
  if (/\s/.test(s)) return false;
  return /(youtube\.com|youtu\.be|soundcloud\.com|deezer\.com|spotify\.com|music\.apple\.com|apple\.com)/i.test(s) || /^https?:\/\/[^\s]+\.[a-z]{2,}\/\S+/i.test(s);
}

const CATS = [
  { key: 'sr.catMusic', q: 'top hits', Icon: MusicIcon, c1: '#1DB954', c2: '#0b6b32' },
  { key: 'sr.catPodcasts', q: 'podcast', Icon: Mic2, c1: '#8e44ad', c2: '#3b1252' },
  { key: 'sr.catMadeForYou', q: 'love songs', Icon: Wand2, c1: '#e84393', c2: '#5c1138' },
  { key: 'sr.catCharts', q: 'top 100', Icon: TrendingUp, c1: '#f39c12', c2: '#7a4a00' },
  { key: 'sr.catNew', q: 'new releases', Icon: Sparkles, c1: '#2980b9', c2: '#0f3a5c' },
  { key: 'sr.catGenres', q: 'genres', Icon: ListMusic, c1: '#16a085', c2: '#0a463a' },
];

const TILES = [
  { key: 'sr.tilePop', q: 'pop hits', c1: '#ff5f6d', c2: '#ffc371' },
  { key: 'sr.tileHipHop', q: 'hip hop', c1: '#f7971e', c2: '#7b2ff7' },
  { key: 'sr.tileRock', q: 'rock classics', c1: '#e52d27', c2: '#3a1c71' },
  { key: 'sr.tileElectronic', q: 'electronic dance', c1: '#00c6ff', c2: '#0072ff' },
  { key: 'sr.tileLatin', q: 'latin hits', c1: '#f857a6', c2: '#ff5858' },
  { key: 'sr.tileRnb', q: 'rnb', c1: '#834d9b', c2: '#d04ed6' },
  { key: 'sr.tileJazz', q: 'jazz', c1: '#c79081', c2: '#dfa579' },
  { key: 'sr.tileKpop', q: 'kpop', c1: '#ff6a88', c2: '#ff99ac' },
];

function loadRecent() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_LS) || '[]');
    return Array.isArray(raw) ? raw.slice(0, 8) : [];
  } catch {
    return [];
  }
}

/** Search — Spotify-iOS mockup. Empty state: big rounded field, 2-column colorful category tiles,
 *  then "Browse all" grid. With a query: tabs All / Songs / Artists / Albums / Playlists returning
 *  separate entity types (artists/albums with persistent IDs; never artist profiles from raw text). */
export default function Search() {
  const p = usePlayer();
  const { t, lang, serverless, state, currentTrack, playList, playLink, linkBusy, togglePlay, playlists, openPlaylist, openArtist, openAlbum, navigate, openCollection } = p;
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('all');
  const [data, setData] = useState({ tracks: [], artists: [], albums: [], playlists: [] });
  const [status, setStatus] = useState('idle'); // idle | loading | ok | error
  const [activeQ, setActiveQ] = useState('');
  const [extra, setExtra] = useState([]);
  const [moreStatus, setMoreStatus] = useState('idle');
  const [remixOpen, setRemixOpen] = useState(false);
  const [remixes, setRemixes] = useState([]);
  const [remixStatus, setRemixStatus] = useState('idle');
  const [linkState, setLinkState] = useState(null);
  const [recent, setRecent] = useState(loadRecent);
  const lastLinkRef = useRef('');
  const inputRef = useRef(null);
  const reqRef = useRef(0);

  const isLink = looksLikeLink(query);

  // Query handed over from another view (Home tiles, history, etc.)
  useEffect(() => {
    if (pendingQuery != null) {
      const q = pendingQuery;
      pendingQuery = null;
      setQuery(q);
      setTab('all');
      if (q) runTextSearch(q);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Link paste: resolve and play as soon as a complete supported URL is typed/pasted.
  useEffect(() => {
    if (!isLink) {
      if (lastLinkRef.current && !query) {
        lastLinkRef.current = '';
        setLinkState(null);
      }
      return undefined;
    }
    const url = query.trim();
    if (url === lastLinkRef.current) return undefined;
    lastLinkRef.current = url;
    let alive = true;
    setLinkState({ status: 'busy' });
    playLink(url).then((res) => {
      if (!alive) return;
      if (res?.ok) setLinkState({ status: 'ok', title: res.track?.title || '', artist: res.track?.artist || '' });
      else setLinkState({ status: 'error', error: res?.error || t('search.errGeneric') });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, isLink]);

  // Debounced entity search
  useEffect(() => {
    const q = query.trim();
    if (!q || isLink) {
      if (!q) {
        setData({ tracks: [], artists: [], albums: [], playlists: [] });
        setStatus('idle');
        setActiveQ('');
      }
      return undefined;
    }
    const timer = setTimeout(() => runTextSearch(q), 420);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, isLink]);

  async function runTextSearch(q) {
    const req = ++reqRef.current;
    setActiveQ(q);
    setStatus('loading');
    setExtra([]);
    setMoreStatus('idle');
    setRemixOpen(false);
    setRemixes([]);
    setRemixStatus('idle');
    try {
      const d = await searchEntities(q);
      if (req !== reqRef.current) return;
      setData({
        tracks: Array.isArray(d?.tracks) ? d.tracks : [],
        artists: Array.isArray(d?.artists) ? d.artists : [],
        albums: Array.isArray(d?.albums) ? d.albums : [],
        playlists: Array.isArray(d?.playlists) ? d.playlists : [],
      });
      setStatus('ok');
      const qq = q.trim();
      if (qq && !isSingleBuild()) {
        setRecent((prev) => {
          const next = [qq, ...prev.filter((x) => cleanText(x) !== cleanText(qq))].slice(0, 8);
          try {
            localStorage.setItem(RECENT_LS, JSON.stringify(next));
          } catch {
            /* ignore */
          }
          return next;
        });
      }
    } catch {
      if (req !== reqRef.current) return;
      setData({ tracks: [], artists: [], albums: [], playlists: [] });
      setStatus('error');
    }
  }

  const localPlaylists = useMemo(() => {
    const q = cleanText(activeQ || query);
    if (!q) return [];
    return (playlists || []).filter((pl) => cleanText(pl.name).includes(q));
  }, [playlists, activeQ, query]);

  const songs = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const tr of [...(data.tracks || []), ...extra]) {
      if (!tr || seen.has(tr.id)) continue;
      seen.add(tr.id);
      out.push(tr);
    }
    return out;
  }, [data.tracks, extra]);

  const runRemixes = async () => {
    const q = (activeQ || query).trim();
    if (!q) return;
    setRemixOpen(true);
    if (remixStatus === 'loading' || (remixStatus === 'ok' && remixes.length)) return;
    setRemixStatus('loading');
    try {
      const d = await searchRemixes(q);
      setRemixes(Array.isArray(d) ? d : d?.tracks || []);
      setRemixStatus('ok');
    } catch {
      setRemixes([]);
      setRemixStatus('error');
    }
  };

  const loadMoreSc = async () => {
    const q = (activeQ || query).trim();
    if (!q || moreStatus === 'loading') return;
    setMoreStatus('loading');
    try {
      const d = await scSearchTracks(q, 24);
      const have = new Set(songs.map((tr) => tr.id));
      const fresh = (d?.tracks || []).filter((tr) => tr && !have.has(tr.id));
      setExtra((prev) => [...prev, ...fresh.filter((tr) => !new Set([...songs, ...prev].map((x) => x.id)).has(tr.id))]);
      setMoreStatus(fresh.length ? 'ok' : 'done');
    } catch {
      setMoreStatus('error');
    }
  };

  const clear = () => {
    setQuery('');
    setData({ tracks: [], artists: [], albums: [], playlists: [] });
    setExtra([]);
    setMoreStatus('idle');
    setRemixes([]);
    setRemixStatus('idle');
    setRemixOpen(false);
    setStatus('idle');
    setActiveQ('');
    lastLinkRef.current = '';
    setLinkState(null);
    inputRef.current?.focus();
  };

  const pickQuery = (q) => {
    setTab('all');
    setQuery(q);
  };

  const chips = GENRE_CHIPS[lang] || GENRE_CHIPS.fa;
  const suggestions = SUGGESTIONS[lang] || SUGGESTIONS.fa;
  const heroSeed = currentTrack ? `${currentTrack.artist}|${currentTrack.title}` : 'search';
  const linkPlaying = linkState?.status === 'ok' && state.isPlaying;
  const q = activeQ || query.trim();
  const counts = { all: songs.length + data.artists.length + data.albums.length + localPlaylists.length, songs: songs.length, artists: data.artists.length, albums: data.albums.length, playlists: localPlaylists.length };

  const TABS = [
    { id: 'all', label: t('sr.all') },
    { id: 'songs', label: t('sr.songs') },
    { id: 'artists', label: t('sr.artists') },
    { id: 'albums', label: t('sr.albums') },
    { id: 'playlists', label: t('sr.playlists') },
  ];

  const renderSongs = (list, label) => (
    <div className="track-list sr-tracks">
      {list.map((tr, i) => (
        <TrackRow key={`${tr.id}-${i}`} track={tr} index={i} list={list} listLabel={label} />
      ))}
    </div>
  );

  const renderArtists = (list) => (
    <div className="sr-cards">
      {list.map((a) => (
        <button key={a.id} type="button" className="sr-artist" onClick={() => openArtist(a.id || a.name)}>
          <span className="sr-artist-art">{a.artwork ? <img src={a.artwork} alt="" loading="lazy" /> : <Mic2 size={30} />}</span>
          <span className="sr-artist-name" dir="auto">{a.name}</span>
          <span className="sr-card-sub">{t('lib.subArtist')}</span>
        </button>
      ))}
    </div>
  );

  const renderAlbums = (list) => (
    <div className="sr-cards">
      {list.map((al) => (
        <button key={al.id} type="button" className="sr-album" onClick={() => openAlbum(al.id)}>
          <span className="sr-album-art">{al.artwork ? <img src={al.artwork} alt="" loading="lazy" /> : <ListMusic size={30} />}</span>
          <span className="sr-album-title" dir="auto">{al.title}</span>
          <span className="sr-card-sub" dir="auto">{al.artist}{al.type === 'single' ? ` · ${t('album.single')}` : ''}</span>
        </button>
      ))}
    </div>
  );

  const renderPlaylists = () => (
    <div className="sr-rows">
      {localPlaylists.map((pl) => (
        <button key={pl.id} type="button" className="sr-row" onClick={() => openPlaylist(pl.id)}>
          <span className="sr-row-art">{pl.tracks?.[0]?.artwork ? <img src={pl.tracks[0].artwork} alt="" /> : <ListMusic size={24} />}</span>
          <span className="sr-row-text">
            <strong dir="auto">{pl.name}</strong>
            <span>{t('c.songs', { n: num((pl.tracks || []).length) })} · {t('lib.subPlaylist')}</span>
          </span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="page sr3">
      <header className="page-hero sr3-head" style={{ background: heroBg(heroSeed) }}>
        <h1 className="sr3-h1">{t('search.title')}</h1>
        <div className="sr3-box">
          <SearchIcon size={20} className="sr3-box-ico" />
          <input
            ref={inputRef}
            className="sr3-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('sr.placeholder')}
            aria-label={t('search.aria')}
            autoComplete="off"
            spellCheck="false"
            dir="auto"
          />
          {query && (
            <button type="button" className="icon-btn sr3-clear" onClick={clear} aria-label={t('search.clear')} title={t('search.clear')}>
              <X size={18} />
            </button>
          )}
        </div>
      </header>

      <div className="page-body">
        {isLink ? (
          <div className="link-status">
            {linkState?.status === 'busy' && (
              <div className="link-card">
                <Loader2 size={20} className="spin" />
                <div>
                  <strong>{t('search.resolving')}</strong>
                  <span dir="ltr" className="link-url">{query}</span>
                </div>
              </div>
            )}
            {linkState?.status === 'ok' && (
              <div className="link-card is-ok">
                <Link2 size={20} className="ico-accent" />
                <div className="link-card-text">
                  <strong>{linkState.title}</strong>
                  <span>{linkState.artist}</span>
                  <small>{t('search.playedOk')}</small>
                </div>
                <div className="link-card-actions">
                  <button type="button" className="btn btn-primary btn-mini" onClick={togglePlay}>
                    {state.isPlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" className="flip-rtl" />}
                    {linkPlaying ? t('search.stop') : t('search.continue')}
                  </button>
                  <button type="button" className="btn btn-ghost btn-mini" onClick={clear}>
                    {t('nav.search')}
                  </button>
                </div>
              </div>
            )}
            {linkState?.status === 'error' && (
              <div className="link-card is-err" role="alert">
                <X size={20} />
                <div>
                  <strong>{t('search.errGeneric')}</strong>
                  <span>{linkState.error}</span>
                </div>
                <button type="button" className="btn btn-ghost btn-mini" onClick={() => { lastLinkRef.current = ''; setQuery(query + ' '); setTimeout(() => setQuery(query.trim()), 30); }}>
                  <RefreshCw size={13} /> {t('c.retry')}
                </button>
              </div>
            )}
          </div>
        ) : query.trim() ? (
          <>
            <div className="tabs-row sr3-tabs" role="tablist" aria-label={t('search.title')}>
              {TABS.map((tb) => (
                <button key={tb.id} type="button" role="tab" aria-selected={tab === tb.id} className={cls('tab-pill', tab === tb.id && 'is-active')} onClick={() => setTab(tb.id)} data-testid={`sr-tab-${tb.id}`}>
                  {tb.label}
                  {status === 'ok' && tb.id !== 'all' && <span className="tab-count">{num(counts[tb.id])}</span>}
                </button>
              ))}
            </div>

            {status === 'loading' && (
              <div className="sk-list" aria-busy="true" aria-label={t('search.resolving')}>
                {Array.from({ length: 7 }).map((_, i) => (
                  <div className="sk-row" key={i}>
                    <span className="sk sk-art" />
                    <span className="sk-lines">
                      <span className="sk sk-line" style={{ width: `${54 + ((i * 13) % 32)}%` }} />
                      <span className="sk sk-line sk-line--sm" style={{ width: `${26 + ((i * 9) % 22)}%` }} />
                    </span>
                  </div>
                ))}
              </div>
            )}

            {status === 'error' && (
              <div className="state-box">
                <span>{t('search.failed')}</span>
                <button type="button" className="btn btn-ghost btn-mini" onClick={() => runTextSearch(query.trim())}>
                  <RefreshCw size={13} /> {t('search.retry')}
                </button>
              </div>
            )}

            {status === 'ok' && tab === 'all' && (
              <div className="sr-all">
                {songs.length > 0 && (
                  <section className="sec">
                    <div className="sec-head">
                      <h2>{t('sr.songs')}</h2>
                      <button type="button" className="sec-more" onClick={() => setTab('songs')}>{t('c.showAll')}</button>
                    </div>
                    {renderSongs(songs.slice(0, 6), t('search.results', { q }))}
                  </section>
                )}
                {data.artists.length > 0 && (
                  <section className="sec">
                    <div className="sec-head">
                      <h2>{t('sr.artists')}</h2>
                      <button type="button" className="sec-more" onClick={() => setTab('artists')}>{t('c.showAll')}</button>
                    </div>
                    {renderArtists(data.artists.slice(0, 6))}
                  </section>
                )}
                {data.albums.length > 0 && (
                  <section className="sec">
                    <div className="sec-head">
                      <h2>{t('sr.albums')}</h2>
                      <button type="button" className="sec-more" onClick={() => setTab('albums')}>{t('c.showAll')}</button>
                    </div>
                    {renderAlbums(data.albums.slice(0, 6))}
                  </section>
                )}
                <section className="sec">
                  <div className="sec-head">
                    <h2>{t('sr.playlists')}</h2>
                    {localPlaylists.length > 0 && <button type="button" className="sec-more" onClick={() => setTab('playlists')}>{t('c.showAll')}</button>}
                  </div>
                  {localPlaylists.length ? renderPlaylists() : <p className="empty-inline">{t('sr.noPlaylists')}</p>}
                </section>
                {songs.length === 0 && data.artists.length === 0 && data.albums.length === 0 && localPlaylists.length === 0 && (
                  <div className="state-box">
                    <strong>{t('search.empty', { q })}</strong>
                    <span>{t('search.emptyHint')}</span>
                  </div>
                )}
              </div>
            )}

            {status === 'ok' && tab === 'songs' && (
              <section className="sec">
                <div className="sec-head">
                  <h2>{t('search.results', { q })}</h2>
                  {songs.length > 0 && (
                    <span className="sec-hint">
                      {t('search.songsCount', { n: num(songs.length) })}
                      <button type="button" className="sec-more" onClick={() => playList(songs, 0, { label: t('search.results', { q }) })}>
                        <Play size={13} fill="currentColor" className="flip-rtl" /> {t('home.playAll')}
                      </button>
                    </span>
                  )}
                </div>
                {songs.length === 0 ? (
                  <div className="state-box">
                    <strong>{t('search.empty', { q })}</strong>
                    <span>{t('search.emptyHint')}</span>
                  </div>
                ) : (
                  renderSongs(songs.slice(0, 60), t('search.results', { q }))
                )}
                <div className="see-all-row">
                  {!serverless && (
                    <button type="button" className="btn btn-ghost btn-mini see-all-btn" onClick={loadMoreSc} disabled={moreStatus === 'loading' || moreStatus === 'done'}>
                      {moreStatus === 'loading' ? <Loader2 size={14} className="spin" /> : <Cloud size={14} />}
                      {moreStatus === 'done' ? t('search.moreScDone') : t('search.moreSc')}
                    </button>
                  )}
                  <button type="button" className={cls('btn btn-ghost btn-mini see-all-btn', remixOpen && 'is-on')} onClick={() => (remixOpen ? setRemixOpen(false) : runRemixes())}>
                    <Sparkles size={14} /> {t('search.tabRemixes')}
                  </button>
                  {moreStatus === 'error' && <span className="see-all-err">{t('search.moreScFail')}</span>}
                </div>
                {remixOpen && (
                  <>
                    {remixStatus === 'loading' && (
                      <div className="sk-grid" aria-busy="true">
                        {Array.from({ length: 8 }).map((_, i) => (
                          <div className="sk-card" key={i}>
                            <span className="sk sk-cover" />
                            <span className="sk sk-line" style={{ width: `${60 + ((i * 7) % 26)}%` }} />
                          </div>
                        ))}
                      </div>
                    )}
                    {remixStatus === 'error' && <p className="empty-inline">{t('search.remixFailed')}</p>}
                    {remixStatus === 'ok' && remixes.length === 0 && <p className="empty-inline">{t('search.remixEmpty', { q })}</p>}
                    {remixStatus === 'ok' && remixes.length > 0 && (
                      <div className="cards-grid cards-grid--remix">
                        {remixes.map((tr, i) => (
                          <TrackCard key={`${tr.id}-${i}`} track={tr} list={remixes} index={i} label={t('search.remixesOf', { q })} />
                        ))}
                      </div>
                    )}
                  </>
                )}
              </section>
            )}

            {status === 'ok' && tab === 'artists' && (
              <section className="sec">
                <div className="sec-head">
                  <h2>{t('sr.artists')}</h2>
                  <span className="sec-hint">{num(data.artists.length)}</span>
                </div>
                {data.artists.length ? renderArtists(data.artists) : <div className="state-box"><strong>{t('sr.noArtists')}</strong></div>}
              </section>
            )}

            {status === 'ok' && tab === 'albums' && (
              <section className="sec">
                <div className="sec-head">
                  <h2>{t('sr.albums')}</h2>
                  <span className="sec-hint">{num(data.albums.length)}</span>
                </div>
                {data.albums.length ? renderAlbums(data.albums) : <div className="state-box"><strong>{t('sr.noAlbums')}</strong></div>}
              </section>
            )}

            {status === 'ok' && tab === 'playlists' && (
              <section className="sec">
                <div className="sec-head">
                  <h2>{t('sr.playlists')}</h2>
                  <span className="sec-hint">{num(localPlaylists.length)}</span>
                </div>
                {localPlaylists.length ? renderPlaylists() : <div className="state-box"><strong>{t('sr.noPlaylists')}</strong><span>{t('search.emptyHint')}</span></div>}
              </section>
            )}
          </>
        ) : (
          <>
            <section className="sec sr3-cats">
              <div className="sr3-tiles">
                {CATS.map((c) => {
                  const Icon = c.Icon;
                  return (
                    <button key={c.key} type="button" className="sr3-tile sr3-tile--cat" style={{ background: `linear-gradient(135deg, ${c.c1}, ${c.c2})` }} onClick={() => pickQuery(c.q)}>
                      <span className="sr3-tile-name">{t(c.key)}</span>
                      <span className="sr3-tile-ico"><Icon size={26} /></span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="sec">
              <div className="sec-head">
                <h2>{t('sr.browse')}</h2>
              </div>
              <div className="sr3-tiles sr3-tiles--browse">
                {TILES.map((b) => (
                  <button key={b.key} type="button" className="sr3-tile" style={{ background: `linear-gradient(135deg, ${b.c1}, ${b.c2})` }} onClick={() => pickQuery(b.q)}>
                    <span className="sr3-tile-name">{t(b.key)}</span>
                    <span className="sr3-tile-art" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </section>

            {recent.length > 0 && (
              <section className="sec">
                <div className="sec-head">
                  <h2>{t('sr.recent')}</h2>
                  <button type="button" className="sec-more" onClick={() => { setRecent([]); try { localStorage.removeItem(RECENT_LS); } catch { /* ignore */ } }}>{t('sr.clearHistory')}</button>
                </div>
                <div className="chips">
                  {recent.map((r) => (
                    <button key={r} type="button" className="chip" onClick={() => pickQuery(r)}>{r}</button>
                  ))}
                </div>
              </section>
            )}

            <section className="sec">
              <div className="sec-head">
                <h2>{t('search.suggest')}</h2>
              </div>
              <div className="chips">
                {suggestions.map((s) => (
                  <button key={s} type="button" className="chip" onClick={() => pickQuery(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </section>

            {chips.map((g) => (
              <section className="sec" key={g.group}>
                <div className="sec-head">
                  <h2>{t(`search.${g.group}`)}</h2>
                </div>
                <div className="chips">
                  {g.items.map((it) => (
                    <button key={it.label} type="button" className="chip" onClick={() => pickQuery(it.q)}>
                      {it.label}
                    </button>
                  ))}
                </div>
              </section>
            ))}

            <section className="sec">
              <div className="sec-head">
                <h2>{t('home.pasteLink')}</h2>
              </div>
              <p className="empty-inline">{serverless ? t('sa.needsServerBody') : t('search.linkHint')}</p>
              <div className="link-grid">
                {LINK_HINT_KEYS.map((k) => (
                  <div className="link-hint" key={k}>
                    <strong>{t(`search.labels.${k}`)}</strong>
                    <span>{t(`search.descs.${k}`)}</span>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
