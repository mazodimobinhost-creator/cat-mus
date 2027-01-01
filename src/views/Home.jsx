import React, { useEffect, useMemo, useState } from 'react';
import { Play, Shuffle, Link2, Plus, RefreshCw, Radio, Heart, Clock, Settings as SettingsIcon, User, Search as SearchIcon } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { getMoods, getMix, getTrends, getNewReleases } from '../lib/api.js';
import TrackCard, { PlaylistCard, MoodCard } from '../components/TrackCard.jsx';
import PlaylistModal from '../components/PlaylistModal.jsx';
import { num, cls, heroBg, heroColor, formatRelative } from '../lib/utils.js';
import { queueSearch } from './Search.jsx';
import { SUGGESTIONS } from '../lib/i18n.js';

const TREND_TABS = [
  { id: 'all', key: 'home.trendAll' },
  { id: 'iran', key: 'home.trendIran' },
  { id: 'youtube', key: 'home.trendYt' },
  { id: 'deezer', key: 'home.trendDeezer' },
  { id: 'itunes', key: 'home.trendItunes' },
];

// Browse-all tiles (2-col grid on mobile) — each opens a genre search.
const BROWSE_TILES = [
  { key: 'sr.tilePop', q: 'pop hits', c1: '#ff5f6d', c2: '#ffc371' },
  { key: 'sr.tileHipHop', q: 'hip hop', c1: '#f7971e', c2: '#7b2ff7' },
  { key: 'sr.tileRock', q: 'rock classics', c1: '#e52d27', c2: '#3a1c71' },
  { key: 'sr.tileElectronic', q: 'electronic dance', c1: '#00c6ff', c2: '#0072ff' },
  { key: 'sr.tileLatin', q: 'latin hits', c1: '#f857a6', c2: '#ff5858' },
  { key: 'sr.tileRnb', q: 'rnb', c1: '#834d9b', c2: '#d04ed6' },
  { key: 'sr.tileJazz', q: 'jazz', c1: '#c79081', c2: '#dfa579' },
  { key: 'sr.tileKpop', q: 'kpop', c1: '#ff6a88', c2: '#ff99ac' },
];

function isPodcast(tr) {
  if (!tr) return false;
  const hay = `${tr.title || ''} ${tr.album || ''} ${tr.genre || ''}`.toLowerCase();
  return (tr.duration || 0) > 1200 || /podcast|episode|پادکست/.test(hay);
}

function greetingKey() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'home.greetMorning';
  if (h >= 12 && h < 18) return 'home.greetAfternoon';
  return 'home.greetEvening';
}

/** Home — Spotify-iOS mockup: greeting + avatar top right, filter chips (All / Music / Podcasts),
 *  big rounded "Discover Weekly" gradient card with play, "Recently played" square covers,
 *  "Browse all" tiles, then the existing rows (trending, new releases, moods, playlists). */
export default function Home() {
  const p = usePlayer();
  const { t, lang, serverless, history, likedList, playlists, openPlaylist, playList, navigate, openCollection, currentTrack, state, setAccountOpen, setSettingsOpen, user } = p;
  const [moods, setMoods] = useState([]);
  const [mix, setMix] = useState([]);
  const [trends, setTrends] = useState(null);
  const [trendTab, setTrendTab] = useState('all');
  const [fresh, setFresh] = useState(null);
  const [plOpen, setPlOpen] = useState(false);
  const [trendErr, setTrendErr] = useState(false);
  const [freshErr, setFreshErr] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [filter, setFilter] = useState('all');

  const historyList = useMemo(() => history.map((h) => h.track).filter(Boolean), [history]);

  useEffect(() => {
    if (serverless) return undefined;
    let alive = true;
    getMoods()
      .then((d) => alive && setMoods(Array.isArray(d) ? d : d?.moods || []))
      .catch(() => {});
    setTrendErr(false);
    getTrends()
      .then((d) => {
        if (!alive) return;
        setTrends(d || null);
        if (!d?.tracks?.length) setTrendErr(true);
      })
      .catch(() => {
        if (!alive) return;
        setTrendErr(true);
      });
    setFreshErr(false);
    getNewReleases()
      .then((d) => {
        if (!alive) return;
        const tracks = d?.tracks || d?.items || [];
        setFresh({ tracks, updatedAt: d?.updatedAt || '' });
        if (!tracks.length) setFreshErr(true);
      })
      .catch(() => {
        if (!alive) return;
        setFreshErr(true);
      });
    return () => {
      alive = false;
    };
  }, [serverless, reloadKey]);

  const seeds = useMemo(() => {
    const picked = [];
    const seen = new Set();
    for (const tr of [...historyList.slice(0, 6), ...likedList.slice(0, 6)]) {
      const key = `${tr.title}|${tr.artist}`;
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push(`${tr.title} ${tr.artist}`.trim());
      if (picked.length >= 8) break;
    }
    return picked;
  }, [historyList, likedList]);
  const seedKey = seeds.join('|');

  useEffect(() => {
    if (serverless) return undefined;
    let alive = true;
    getMix(seeds)
      .then((d) => {
        if (alive) setMix(d?.tracks || []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedKey, serverless]);

  const applyFilter = (list) => {
    if (!list) return [];
    if (filter === 'music') return list.filter((tr) => !isPodcast(tr));
    if (filter === 'podcasts') return list.filter(isPodcast);
    return list;
  };

  const trendTracks = useMemo(() => {
    const all = trends?.tracks || [];
    const base = trendTab === 'all' ? all : all.filter((tr) => tr.trendSource === trendTab);
    return applyFilter(base);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trends, trendTab, filter]);

  const freshTracks = applyFilter(fresh?.tracks || []);
  const recentTracks = applyFilter(historyList.slice(0, 16));
  const heroSeed = currentTrack ? `${currentTrack.artist}|${currentTrack.title}` : 'cat-music';
  const suggestionList = SUGGESTIONS[lang] || SUGGESTIONS.fa;
  const discoverTracks = (mix.length ? mix : trends?.tracks || fresh?.tracks || []).slice(0, 40);
  const mixPersonal = seeds.length > 0;
  const initial = user ? (user.username || '?').slice(0, 1).toUpperCase() : '';
  const greet = greetingKey();

  const openSearch = (q) => {
    if (q) queueSearch(q);
    navigate('search');
  };

  return (
    <div className="page hm3">
      <header className="hm3-head">
        <div className="hm3-greet">
          <span className="hm3-hi">{t(greet)}</span>
          <h1 className="hm3-title">{t('home.title')}</h1>
        </div>
        <div className="hm3-tools">
          <button type="button" className="icon-btn hero-tool" onClick={() => setSettingsOpen(true)} title={t('nav.settings')} aria-label={t('nav.settings')}>
            <SettingsIcon size={19} />
          </button>
          <button type="button" className="hm3-avatar" onClick={() => setAccountOpen(true)} title={t('top.profile')} aria-label={t('top.profile')}>
            {initial ? <span>{initial}</span> : <User size={19} />}
          </button>
        </div>
      </header>

      <div className="hm3-searchrow">
        <button type="button" className="hm3-searchbtn" onClick={() => openSearch('')}>
          <SearchIcon size={18} />
          <span>{t('sr.placeholder')}</span>
        </button>
      </div>

      <div className="hm3-chips" role="tablist" aria-label={t('home.chipAll')}>
        {[
          { id: 'all', key: 'home.chipAll' },
          { id: 'music', key: 'home.chipMusic' },
          { id: 'podcasts', key: 'home.chipPodcasts' },
        ].map((c) => (
          <button key={c.id} type="button" role="tab" aria-selected={filter === c.id} className={cls('hm3-chip', filter === c.id && 'is-active')} onClick={() => setFilter(c.id)}>
            {t(c.key)}
          </button>
        ))}
      </div>

      <div className="page-body">
        {/* Discover Weekly gradient card */}
        <section className="sec hm3-sec">
          <div className="hm3-discover" style={{ background: `linear-gradient(135deg, ${heroColor(heroSeed).top} 0%, #1DB954 55%, #0b3d24 120%)` }}>
            <div className="hm3-discover-text">
              <span className="hm3-discover-kicker">Made for you</span>
              <h2>{t('home.discover')}</h2>
              <p>{mixPersonal ? t('home.mixHintPersonal') : t('home.discoverSub')}</p>
              <div className="hm3-discover-arts">
                {discoverTracks.slice(0, 4).map((tr, i) => (
                  <span key={tr.id || i} className="hm3-discover-art" style={{ backgroundImage: tr.artwork ? `url(${tr.artwork})` : undefined }} />
                ))}
              </div>
            </div>
            <button
              type="button"
              className="play-btn play-btn--lg hm3-discover-play"
              disabled={!discoverTracks.length}
              onClick={() => playList(discoverTracks, 0, { label: t('home.discover') })}
              aria-label={t('home.discoverPlay')}
            >
              <Play size={26} fill="currentColor" className="flip-rtl" />
            </button>
          </div>
        </section>

        {/* Serverless hint chips */}
        {serverless && (
          <section className="sec hm3-sec">
            <div className="sec-head">
              <h2>{t('sa.bannerTitle')}</h2>
            </div>
            <p className="hero-sub">{t('sa.homeSub')}</p>
            <div className="chips home-suggest">
              {suggestionList.map((s) => (
                <button key={s} type="button" className="chip" onClick={() => openSearch(s)}>
                  {s}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Recently played — horizontal row of square covers */}
        <section className="sec hm3-sec">
          <div className="sec-head">
            <h2>{t('home.recent')}</h2>
            {historyList.length > 0 && (
              <button type="button" className="sec-more" onClick={() => openCollection({ kind: 'recent', title: t('home.recent'), tracks: historyList, label: t('home.recent') })}>
                {t('c.showAll')}
              </button>
            )}
          </div>
          {recentTracks.length > 0 ? (
            <div className="row-scroll hm3-squares">
              {recentTracks.map((tr, i) => (
                <TrackCard key={`${tr.id}-${i}`} track={tr} list={recentTracks} index={i} label={t('home.recent')} square />
              ))}
            </div>
          ) : (
            <div className="hm3-empty">
              <Clock size={15} /> {t('home.recentEmpty')}
            </div>
          )}
        </section>

        {/* Browse all tiles */}
        <section className="sec hm3-sec">
          <div className="sec-head">
            <h2>{t('home.browseAllTiles')}</h2>
            <span className="sec-hint">{t('home.browseHint')}</span>
          </div>
          <div className="hm3-tiles">
            {BROWSE_TILES.map((b) => (
              <button key={b.key} type="button" className="hm3-tile" style={{ background: `linear-gradient(135deg, ${b.c1}, ${b.c2})` }} onClick={() => openSearch(b.q)}>
                <span className="hm3-tile-name">{t(b.key)}</span>
                <span className="hm3-tile-art" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        {/* Moods */}
        {!serverless && moods.length > 0 && (
          <section className="sec hm3-sec">
            <div className="sec-head">
              <h2>{t('home.moods')}</h2>
              <span className="sec-hint">{t('home.moodsHint')}</span>
            </div>
            <div className="row-scroll mood-row">
              {moods.map((m, i) => (
                <MoodCard key={m.key || i} mood={m} index={i} onOpen={openCollection} />
              ))}
            </div>
          </section>
        )}

        {/* Trending */}
        {!serverless && (
          <section className="sec hm3-sec">
            <div className="sec-head">
              <h2>{t('home.trends')}</h2>
              {trends?.tracks?.length > 0 && (
                <button type="button" className="sec-more" onClick={() => openCollection({ kind: 'trend', title: t('home.trends'), subtitle: trends.updatedAt ? t('home.updatedAt', { at: formatRelative(trends.updatedAt) }) : '', tracks: trendTracks, label: t('home.trends') })}>
                  {t('c.showAll')}
                </button>
              )}
            </div>
            {trendErr && !trends ? (
              <div className="inline-err">
                <span>{t('home.trendsFailed')}</span>
                <button type="button" className="btn btn-ghost btn-mini" onClick={() => setReloadKey((k) => k + 1)}>
                  <RefreshCw size={13} /> {t('c.retry')}
                </button>
              </div>
            ) : trends ? (
              <>
                <div className="tabs-row" role="tablist" aria-label={t('home.trends')}>
                  {TREND_TABS.map((tb) => (
                    <button key={tb.id} type="button" role="tab" aria-selected={trendTab === tb.id} className={cls('chip', trendTab === tb.id && 'is-active')} onClick={() => setTrendTab(tb.id)}>
                      {t(tb.key)}
                    </button>
                  ))}
                </div>
                {trendTracks.length > 0 ? (
                  <div className="row-scroll">
                    {trendTracks.slice(0, 20).map((tr, i) => (
                      <TrackCard key={tr.id || i} track={tr} list={trendTracks} index={i} label={t('home.trends')} />
                    ))}
                  </div>
                ) : (
                  <p className="empty-inline">{t('home.trendsEmpty')}</p>
                )}
              </>
            ) : (
              <p className="empty-inline">{t('home.trendsUpdating')}</p>
            )}
          </section>
        )}

        {/* New releases */}
        {!serverless && (
          <section className="sec hm3-sec">
            <div className="sec-head">
              <h2>{t('home.new')}</h2>
              {freshTracks.length > 0 && (
                <>
                  {fresh?.updatedAt && <span className="sec-hint">{t('home.updatedAt', { at: formatRelative(fresh.updatedAt) })}</span>}
                  <button type="button" className="sec-more" onClick={() => openCollection({ kind: 'new', title: t('home.new'), subtitle: fresh?.updatedAt ? t('home.updatedAt', { at: formatRelative(fresh.updatedAt) }) : '', tracks: freshTracks, label: t('home.new') })}>
                    {t('c.showAll')}
                  </button>
                </>
              )}
            </div>
            {freshErr ? (
              <div className="inline-err">
                <span>{t('home.newFailed')}</span>
                <button type="button" className="btn btn-ghost btn-mini" onClick={() => setReloadKey((k) => k + 1)}>
                  <RefreshCw size={13} /> {t('c.retry')}
                </button>
              </div>
            ) : freshTracks.length > 0 ? (
              <div className="row-scroll">
                {freshTracks.slice(0, 20).map((tr, i) => (
                  <TrackCard key={tr.id || i} track={tr} list={freshTracks} index={i} label={t('home.new')} badge="new" />
                ))}
              </div>
            ) : (
              <p className="empty-inline">{t('search.resolving')}</p>
            )}
          </section>
        )}

        {/* Liked songs */}
        {likedList.length > 0 && (
          <section className="sec hm3-sec">
            <div className="sec-head">
              <h2>{t('home.liked')}</h2>
              <button type="button" className="sec-more" onClick={() => openCollection({ kind: 'liked', title: t('home.liked'), tracks: likedList, label: t('home.liked') })}>
                {t('c.showAll')}
              </button>
            </div>
            <button type="button" className="liked-tile hm3-liked" style={{ background: `linear-gradient(120deg, #1DB954 0%, #0d3b22 130%)` }} onClick={() => openCollection({ kind: 'liked', title: t('home.liked'), tracks: likedList, label: t('home.liked') })}>
              <span className="liked-tile-art">
                <Heart size={32} fill="currentColor" />
              </span>
              <span className="liked-tile-text">
                <strong>{t('home.liked')}</strong>
                <span>{t('c.songs', { n: num(likedList.length) })}</span>
              </span>
              <span className="liked-tile-play">
                <Play size={22} fill="currentColor" className="flip-rtl" />
              </span>
            </button>
          </section>
        )}

        {/* Playlists */}
        <section className="sec hm3-sec">
          <div className="sec-head">
            <h2>{t('home.playlists')}</h2>
            {playlists.length > 0 && (
              <button type="button" className="sec-more" onClick={() => navigate('library')}>
                {t('c.showAll')}
              </button>
            )}
          </div>
          {playlists.length === 0 ? (
            <p className="empty-inline">{t('home.noPlaylists')}</p>
          ) : (
            <div className="cards-grid">
              {playlists.map((pl) => (
                <PlaylistCard key={pl.id} playlist={pl} onOpen={openPlaylist} />
              ))}
            </div>
          )}
          <button type="button" className="new-pl-tile" onClick={() => setPlOpen(true)}>
            <span className="new-pl-icon">
              <Plus size={22} />
            </span>
            <span className="new-pl-text">
              <strong>{t('home.newPlaylist')}</strong>
              <span>{t('home.newPlaylistHint')}</span>
            </span>
          </button>
        </section>

        {state.radio && (
          <div className="radio-foot">
            <Radio size={14} /> {t('q.radioNotice')}
          </div>
        )}
      </div>

      <PlaylistModal open={plOpen} onClose={() => setPlOpen(false)} onCreated={(pl) => pl && openPlaylist(pl.id)} />
    </div>
  );
}
