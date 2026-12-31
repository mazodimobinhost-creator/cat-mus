import React, { useEffect, useMemo, useState } from 'react';
import { Play, Shuffle, Link2, Plus, RefreshCw, Radio, Sparkles, Heart, Clock, ListMusic, Settings as SettingsIcon, User } from 'lucide-react';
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

export default function Home() {
  const p = usePlayer();
  const { t, lang, serverless, history, likedList, playlists, openPlaylist, playList, navigate, openCollection, currentTrack, state, settings, setAccountOpen, setSettingsOpen, user } = p;
  const [moods, setMoods] = useState([]);
  const [mix, setMix] = useState([]);
  const [trends, setTrends] = useState(null);
  const [trendTab, setTrendTab] = useState('all');
  const [fresh, setFresh] = useState(null);
  const [plOpen, setPlOpen] = useState(false);
  const [trendErr, setTrendErr] = useState(false);
  const [freshErr, setFreshErr] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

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

  // "Made for you" mix: built from likes + history seeds, refreshed when they change.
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

  const trendTracks = useMemo(() => {
    const all = trends?.tracks || [];
    if (trendTab === 'all') return all;
    return all.filter((tr) => tr.trendSource === trendTab);
  }, [trends, trendTab]);

  const freshTracks = fresh?.tracks || [];
  const recentTracks = historyList.slice(0, 14);
  const heroSeed = currentTrack ? `${currentTrack.artist}|${currentTrack.title}` : 'cat-music';
  const mixPersonal = seeds.length > 0;
  const suggestionList = SUGGESTIONS[lang] || SUGGESTIONS.fa;

  const openSearch = (q) => {
    if (q) queueSearch(q);
    navigate('search');
  };

  return (
    <div className="page">
      <header className="page-hero home-hero" style={{ background: heroBg(heroSeed) }}>
        <div className="hero-tools">
          <button type="button" className="icon-btn hero-tool" onClick={() => setSettingsOpen(true)} title={t('nav.settings')} aria-label={t('nav.settings')}>
            <SettingsIcon size={19} />
          </button>
          <button type="button" className="icon-btn hero-tool hero-me" onClick={() => setAccountOpen(true)} title={t('top.profile')} aria-label={t('top.profile')}>
            {user ? <span className="profile-avatar">{(user.username || '?').slice(0, 1).toUpperCase()}</span> : <User size={18} />}
          </button>
        </div>
        {serverless ? (
          <>
            <span className="kicker">
              <Sparkles size={14} /> {t('sa.bannerTitle')}
            </span>
            <h1>{t('sa.homeTitle')}</h1>
            <p className="hero-sub">{t('sa.homeSub')}</p>
            <div className="hero-actions">
              <button type="button" className="btn btn-primary" onClick={() => openSearch('')}>
                <Play size={16} fill="currentColor" className="flip-rtl" /> {t('nav.search')}
              </button>
            </div>
            <div className="chips home-suggest">
              {suggestionList.map((s) => (
                <button key={s} type="button" className="chip" onClick={() => openSearch(s)}>
                  {s}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <span className="kicker">
              <Sparkles size={14} /> {t('home.kicker')}
            </span>
            <h1>{t('home.title')}</h1>
            <p className="hero-sub">{t('home.sub')}</p>
            <div className="hero-actions">
              {mix.length > 0 && (
                <button type="button" className="btn btn-primary" onClick={() => (state.radio ? p.stopRadio() : playList(mix, 0, { label: t('home.mix') }))}>
                  <Play size={16} fill="currentColor" className="flip-rtl" /> {t('home.playMix')}
                </button>
              )}
              <button type="button" className="btn btn-ghost" onClick={() => navigate('search')}>
                <Link2 size={16} /> {t('home.pasteLink')}
              </button>
            </div>
          </>
        )}
      </header>

      <div className="page-body">
        {/* Moods */}
        {!serverless && moods.length > 0 && (
          <section className="sec">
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

        {/* Made for you mix */}
        {!serverless && mix.length > 0 && (
          <section className="sec">
            <div className="sec-head">
              <h2>{t('home.mix')}</h2>
              <span className="sec-hint">{mixPersonal ? t('home.mixHintPersonal') : t('home.mixHintStarter')}</span>
            </div>
            <div className="mix-card" style={{ background: `linear-gradient(120deg, ${heroColor(heroSeed).top} 0%, #181818 78%)` }}>
              <div className="mix-arts">
                {mix.slice(0, 4).map((tr, i) => (
                  <span key={tr.id || i} style={{ backgroundImage: tr.artwork ? `url(${tr.artwork})` : undefined }} className={cls('mix-art', !tr.artwork && 'no-art')} />
                ))}
              </div>
              <div className="mix-text">
                <h3>{t('home.mix')}</h3>
                <p>{mixPersonal ? t('home.mixHintPersonal') : t('home.mixHintStarter')}</p>
                <span className="mix-count">{t('c.songs', { n: num(mix.length) })}</span>
              </div>
              <div className="mix-actions">
                <button type="button" className="btn btn-primary" onClick={() => playList(mix, 0, { label: t('home.mix') })}>
                  <Play size={16} fill="currentColor" className="flip-rtl" /> {t('home.mixPlay')}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => playList(mix, 0, { label: t('home.mix'), shuffle: true })}>
                  <Shuffle size={16} /> {t('home.shuffle')}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Trending */}
        {!serverless && (
          <section className="sec">
            <div className="sec-head">
              <h2>{t('home.trends')}</h2>
              {trends?.tracks?.length > 0 && (
                <>
                  <span className="sec-hint">{t('home.trendsHint', { n: num(trends.tracks.length) })}</span>
                  <button type="button" className="sec-more" onClick={() => openCollection({ kind: 'trend', title: t('home.trends'), subtitle: trends.updatedAt ? t('home.updatedAt', { at: formatRelative(trends.updatedAt) }) : '', tracks: trendTracks, label: t('home.trends') })}>
                    {t('c.showAll')}
                  </button>
                </>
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
          <section className="sec">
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

        {/* Recently played */}
        {recentTracks.length > 0 && (
          <section className="sec">
            <div className="sec-head">
              <h2>{t('home.recent')}</h2>
              <button type="button" className="sec-more" onClick={() => openCollection({ kind: 'recent', title: t('home.recent'), tracks: historyList, label: t('home.recent') })}>
                {t('c.showAll')}
              </button>
            </div>
            <div className="row-scroll">
              {recentTracks.map((tr, i) => (
                <TrackCard key={`${tr.id}-${i}`} track={tr} list={recentTracks} index={i} label={t('home.recent')} />
              ))}
            </div>
          </section>
        )}

        {/* Liked songs shortcut */}
        {likedList.length > 0 && (
          <section className="sec">
            <div className="sec-head">
              <h2>{t('home.liked')}</h2>
              <button type="button" className="sec-more" onClick={() => openCollection({ kind: 'liked', title: t('home.liked'), tracks: likedList, label: t('home.liked') })}>
                {t('c.showAll')}
              </button>
            </div>
            <button type="button" className="liked-tile" style={{ background: `linear-gradient(120deg, var(--accent) 0%, #0d3b22 130%)` }} onClick={() => openCollection({ kind: 'liked', title: t('home.liked'), tracks: likedList, label: t('home.liked') })}>
              <span className="liked-tile-art">
                <Heart size={34} fill="currentColor" />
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
        <section className="sec">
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
        {recentTracks.length === 0 && (
          <div className="radio-foot">
            <Clock size={14} /> {t('home.recentEmpty')}
          </div>
        )}
      </div>

      <PlaylistModal open={plOpen} onClose={() => setPlOpen(false)} onCreated={(pl) => pl && openPlaylist(pl.id)} />
    </div>
  );
}
