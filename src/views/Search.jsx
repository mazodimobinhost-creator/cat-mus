import React, { useEffect, useRef, useState } from 'react';
import { Search as SearchIcon, X, Link2, Loader2, RefreshCw, Play, Pause, Sparkles, Cloud } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { searchTracks, searchRemixes, scSearchTracks } from '../lib/api.js';
import { GENRE_CHIPS, SUGGESTIONS } from '../lib/i18n.js';
import TrackRow from '../components/TrackRow.jsx';
import TrackCard from '../components/TrackCard.jsx';
import { num, cls, heroBg } from '../lib/utils.js';

// Small module-level handoff so other views can open Search with a query.
let pendingQuery = null;
export function queueSearch(q) {
  pendingQuery = String(q ?? '');
}

const LINK_HINT_KEYS = ['yt', 'sc', 'dz', 'sp', 'ap', 'page'];

function looksLikeLink(v) {
  const s = String(v || '').trim();
  if (!/^https?:\/\/[^\s]+\.[a-z]{2,}\//i.test(s)) return false;
  if (/\s/.test(s)) return false;
  return /(youtube\.com|youtu\.be|soundcloud\.com|deezer\.com|spotify\.com|music\.apple\.com|apple\.com)/i.test(s) || /^https?:\/\/[^\s]+\.[a-z]{2,}\/\S+/i.test(s);
}

export default function Search() {
  const p = usePlayer();
  const { t, lang, serverless, state, currentTrack, playList, playLink, linkBusy, togglePlay, notify, history } = p;
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('songs');
  const [songs, setSongs] = useState([]);
  const [extra, setExtra] = useState([]); // more full-length SoundCloud tracks loaded with "load more"
  const [moreStatus, setMoreStatus] = useState('idle'); // idle | loading | ok | error | done
  const [showAll, setShowAll] = useState(false);
  const [remixes, setRemixes] = useState([]);
  const [status, setStatus] = useState('idle'); // idle | loading | ok | error
  const [remixStatus, setRemixStatus] = useState('idle');
  const [activeQ, setActiveQ] = useState('');
  const [linkState, setLinkState] = useState(null); // {status: 'busy'|'ok'|'error', title?, error?}
  const lastLinkRef = useRef('');
  const inputRef = useRef(null);
  const reqRef = useRef(0);

  // Query handed over from another view
  useEffect(() => {
    if (pendingQuery != null) {
      const q = pendingQuery;
      pendingQuery = null;
      setQuery(q);
      if (q) runTextSearch(q, 'songs');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isLink = looksLikeLink(query);

  // Link paste: resolve and play as soon as a complete supported URL is typed/pasted.
  useEffect(() => {
    if (!isLink) {
      if (lastLinkRef.current && !query) {
        lastLinkRef.current = '';
        setLinkState(null);
      }
      return;
    }
    const url = query.trim();
    if (url === lastLinkRef.current) return;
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

  // Debounced text search
  useEffect(() => {
    const q = query.trim();
    if (!q || isLink) return undefined;
    const timer = setTimeout(() => runTextSearch(q, tab), 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, tab, isLink]);

  async function runTextSearch(q, whichTab) {
    const req = ++reqRef.current;
    setActiveQ(q);
    if (whichTab === 'songs') {
      setStatus('loading');
      setExtra([]);
      setMoreStatus('idle');
      setShowAll(false);
      try {
        const d = await searchTracks(q, undefined, 60);
        if (req !== reqRef.current) return;
        setSongs(Array.isArray(d) ? d : d?.tracks || []);
        setStatus('ok');
      } catch {
        if (req !== reqRef.current) return;
        setSongs([]);
        setStatus('error');
      }
    } else {
      setRemixStatus('loading');
      try {
        const d = await searchRemixes(q);
        if (req !== reqRef.current) return;
        setRemixes(Array.isArray(d) ? d : d?.tracks || []);
        setRemixStatus('ok');
      } catch {
        if (req !== reqRef.current) return;
        setRemixes([]);
        setRemixStatus('error');
      }
    }
  }

  const allSongs = [...songs, ...extra];
  const visibleSongs = showAll ? allSongs : allSongs.slice(0, 30);
  const loadMoreSc = async () => {
    const q = (activeQ || query).trim();
    if (!q || moreStatus === 'loading') return;
    setMoreStatus('loading');
    try {
      const d = await scSearchTracks(q, 24);
      const have = new Set(allSongs.map((tr) => tr.id));
      const fresh = (d?.tracks || []).filter((tr) => tr && !have.has(tr.id));
      setExtra((prev) => {
        const seen = new Set([...songs, ...prev].map((tr) => tr.id));
        return [...prev, ...fresh.filter((tr) => !seen.has(tr.id))];
      });
      setShowAll(true);
      setMoreStatus(fresh.length ? 'ok' : 'done');
    } catch {
      setMoreStatus('error');
    }
  };

  const clear = () => {
    setQuery('');
    setSongs([]);
    setExtra([]);
    setMoreStatus('idle');
    setShowAll(false);
    setRemixes([]);
    setStatus('idle');
    setRemixStatus('idle');
    setActiveQ('');
    lastLinkRef.current = '';
    setLinkState(null);
    inputRef.current?.focus();
  };

  const pickQuery = (q) => {
    setQuery(q);
    setTab('songs');
  };

  const chips = GENRE_CHIPS[lang] || GENRE_CHIPS.fa;
  const suggestions = SUGGESTIONS[lang] || SUGGESTIONS.fa;
  const heroSeed = currentTrack ? `${currentTrack.artist}|${currentTrack.title}` : 'search';
  const linkPlaying = linkState?.status === 'ok' && state.isPlaying;

  return (
    <div className="page">
      <header className="page-hero" style={{ background: heroBg(heroSeed) }}>
        <h1 className="search-h1">{t('search.title')}</h1>
        <p className="hero-sub">{t('search.sub')}</p>

        <div className="search-box">
          <SearchIcon size={20} className="search-box-ico" />
          <input
            ref={inputRef}
            className="search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('search.placeholder')}
            aria-label={t('search.aria')}
            autoComplete="off"
            spellCheck="false"
            dir="auto"
          />
          {query && (
            <button type="button" className="icon-btn search-clear" onClick={clear} aria-label={t('search.clear')} title={t('search.clear')}>
              <X size={18} />
            </button>
          )}
        </div>
        {serverless && <p className="search-note">{t('sa.short')}</p>}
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
            <div className="tabs-row search-tabs" role="tablist" aria-label={t('search.title')}>
              <button type="button" role="tab" aria-selected={tab === 'songs'} className={cls('tab-pill', tab === 'songs' && 'is-active')} onClick={() => { setTab('songs'); if (query.trim()) runTextSearch(query.trim(), 'songs'); }}>
                {t('search.tabSongs')}
                {tab === 'songs' && status === 'ok' && <span className="tab-count">{num(songs.length)}</span>}
              </button>
              <button type="button" role="tab" aria-selected={tab === 'remixes'} className={cls('tab-pill', tab === 'remixes' && 'is-active')} onClick={() => { setTab('remixes'); if (query.trim()) runTextSearch(query.trim(), 'remixes'); }}>
                <Sparkles size={14} /> {t('search.tabRemixes')}
                {tab === 'remixes' && remixStatus === 'ok' && <span className="tab-count">{num(remixes.length)}</span>}
              </button>
            </div>

            {tab === 'songs' ? (
              <section className="sec">
                <div className="sec-head">
                  <h2>{t('search.results', { q: activeQ || query.trim() })}</h2>
                  {status === 'ok' && allSongs.length > 0 && (
                    <span className="sec-hint">
                      {t('search.songsCount', { n: num(allSongs.length) })}
                      <button type="button" className="sec-more" onClick={() => playList(allSongs, 0, { label: t('search.results', { q: activeQ || query.trim() }) })}>
                        <Play size={13} fill="currentColor" className="flip-rtl" /> {t('home.playAll')}
                      </button>
                    </span>
                  )}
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
                    <button type="button" className="btn btn-ghost btn-mini" onClick={() => runTextSearch(query.trim(), 'songs')}>
                      <RefreshCw size={13} /> {t('search.retry')}
                    </button>
                  </div>
                )}
                {status === 'ok' && songs.length === 0 && (
                  <div className="state-box">
                    <strong>{t('search.empty', { q: activeQ || query.trim() })}</strong>
                    <span>{t('search.emptyHint')}</span>
                  </div>
                )}
                {status === 'ok' && allSongs.length > 0 && (
                  <>
                    <div className="track-list">
                      <div className="list-head">
                        <span className="lh-index">#</span>
                        <span>{t('search.tabSongs')}</span>
                        <span className="lh-album">{t('card.radioTitle')}</span>
                        <span className="lh-source">iTunes · Deezer · SoundCloud</span>
                        <span className="lh-dur">⏱</span>
                        <span />
                      </div>
                      {visibleSongs.map((tr, i) => (
                        <TrackRow key={`${tr.id}-${i}`} track={tr} index={i} list={visibleSongs} listLabel={t('search.results', { q: activeQ || query.trim() })} />
                      ))}
                    </div>
                    <div className="see-all-row">
                      {!showAll && allSongs.length > 30 && (
                        <button type="button" className="btn btn-ghost btn-mini see-all-btn" onClick={() => setShowAll(true)}>
                          {t('search.seeAll', { n: num(allSongs.length) })}
                        </button>
                      )}
                      {serverless ? null : (
                        <button type="button" className="btn btn-ghost btn-mini see-all-btn" onClick={loadMoreSc} disabled={moreStatus === 'loading' || moreStatus === 'done'}>
                          {moreStatus === 'loading' ? <Loader2 size={14} className="spin" /> : <Cloud size={14} />}
                          {moreStatus === 'done' ? t('search.moreScDone') : t('search.moreSc')}
                        </button>
                      )}
                      {moreStatus === 'error' && <span className="see-all-err">{t('search.moreScFail')}</span>}
                    </div>
                  </>
                )}
              </section>
            ) : (
              <section className="sec">
                <div className="sec-head">
                  <h2>{t('search.remixesOf', { q: activeQ || query.trim() })}</h2>
                  {remixStatus === 'ok' && remixes.length > 0 && <span className="sec-hint">{t(serverless ? 'search.remixCountLocal' : 'search.remixCount', { n: num(remixes.length) })}</span>}
                </div>
                {remixStatus === 'loading' && (
                  <div className="sk-grid" aria-busy="true" aria-label={t('search.resolving')}>
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div className="sk-card" key={i}>
                        <span className="sk sk-cover" />
                        <span className="sk sk-line" style={{ width: `${60 + ((i * 7) % 26)}%` }} />
                        <span className="sk sk-line sk-line--sm" style={{ width: '38%' }} />
                      </div>
                    ))}
                  </div>
                )}
                {remixStatus === 'error' && (
                  <div className="state-box">
                    <span>{t('search.remixFailed')}</span>
                    <button type="button" className="btn btn-ghost btn-mini" onClick={() => runTextSearch(query.trim(), 'remixes')}>
                      <RefreshCw size={13} /> {t('search.retry')}
                    </button>
                  </div>
                )}
                {remixStatus === 'ok' && remixes.length === 0 && (
                  <div className="state-box">
                    <strong>{t('search.remixEmpty', { q: activeQ || query.trim() })}</strong>
                    <span>{t('search.remixEmptyHint')}</span>
                  </div>
                )}
                {remixStatus === 'ok' && remixes.length > 0 && (
                  <div className="cards-grid cards-grid--remix">
                    {remixes.map((tr, i) => (
                      <TrackCard key={`${tr.id}-${i}`} track={tr} list={remixes} index={i} label={t('search.remixesOf', { q: activeQ || query.trim() })} />
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        ) : (
          <>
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

            {history.length > 0 && (
              <section className="sec">
                <div className="sec-head">
                  <h2>{t('home.recent')}</h2>
                </div>
                <div className="chips">
                  {history.slice(0, 8).map((h, i) => (
                    <button key={`${h.track?.id}-${i}`} type="button" className="chip" onClick={() => pickQuery(`${h.track.title} ${h.track.artist}`)}>
                      {h.track.title}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
