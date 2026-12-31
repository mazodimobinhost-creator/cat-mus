import React, { useRef, useState } from 'react';
import { Play, Trash2, Heart, Clock, Star, Upload, Music, ListMusic, HardDrive, X, Settings as SettingsIcon, User } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import TrackRow from '../components/TrackRow.jsx';
import { PlaylistCard } from '../components/TrackCard.jsx';
import { num, formatMinutes, cls, heroBg } from '../lib/utils.js';
import PlaylistModal from '../components/PlaylistModal.jsx';

export default function Library() {
  const p = usePlayer();
  const { t, likedList, playlists, localTracks, stats, followed, history, historyList, openPlaylist, openCollection, addLocalFiles, removeLocalTrack, clearHistory, toggleFollow, navigate, setSettingsOpen, setAccountOpen, user } = p;
  const [plOpen, setPlOpen] = useState(false);
  const fileRef = useRef(null);
  const [statsTab, setStatsTab] = useState('artists');

  const topArtists = Object.entries(stats?.artists || {})
    .map(([name, sec]) => ({ name, sec: Number(sec) || 0 }))
    .sort((a, b) => b.sec - a.sec)
    .slice(0, 8);
  const topSongs = Object.entries(stats?.tracks || {})
    .map(([name, sec]) => ({ name, sec: Number(sec) || 0 }))
    .sort((a, b) => b.sec - a.sec)
    .slice(0, 8);
  const followedList = Object.entries(followed || {}).map(([k, v]) => ({ key: k, name: v?.name || k, artwork: v?.artwork || '' }));

  const onFiles = async (e) => {
    const files = e.target.files;
    if (files && files.length) await addLocalFiles(files);
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="page">
      <header className="page-hero lib-hero" style={{ background: heroBg('library-cat') }}>
        <div className="hero-tools">
          <button type="button" className="icon-btn hero-tool" onClick={() => setSettingsOpen(true)} title={t('nav.settings')} aria-label={t('nav.settings')}>
            <SettingsIcon size={19} />
          </button>
          <button type="button" className="icon-btn hero-tool hero-me" onClick={() => setAccountOpen(true)} title={t('top.profile')} aria-label={t('top.profile')}>
            {user ? <span className="profile-avatar">{(user.username || '?').slice(0, 1).toUpperCase()}</span> : <User size={18} />}
          </button>
        </div>
        <span className="kicker">
          <ListMusic size={14} /> {t('nav.library')}
        </span>
        <h1>{t('lib.title')}</h1>
        <p className="hero-sub">{t('lib.sub')}</p>
      </header>

      <div className="page-body">
        {/* Liked songs tile */}
        <section className="sec">
          <button
            type="button"
            className="liked-tile"
            style={{ background: 'linear-gradient(120deg, var(--accent) 0%, #0d3b22 130%)' }}
            onClick={() => (likedList.length ? openCollection({ kind: 'liked', title: t('lib.liked'), tracks: likedList, label: t('lib.liked') }) : navigate('search'))}
          >
            <span className="liked-tile-art">
              <Heart size={34} fill="currentColor" />
            </span>
            <span className="liked-tile-text">
              <strong>{t('lib.liked')}</strong>
              <span>{likedList.length ? t('c.songs', { n: num(likedList.length) }) : t('lib.likedEmpty')}</span>
            </span>
            <span className="liked-tile-play">
              <Play size={22} fill="currentColor" className="flip-rtl" />
            </span>
          </button>
          {likedList.length === 0 && <p className="empty-inline">{t('lib.likedEmptyHint')}</p>}
        </section>

        {/* Playlists */}
        <section className="sec">
          <div className="sec-head">
            <h2>{t('lib.playlists')}</h2>
            <button type="button" className="sec-more" onClick={() => setPlOpen(true)}>
              + {t('home.newPlaylist')}
            </button>
          </div>
          {playlists.length === 0 ? (
            <p className="empty-inline">{t('lib.noPlaylists')}</p>
          ) : (
            <div className="cards-grid">
              {playlists.map((pl) => (
                <PlaylistCard key={pl.id} playlist={pl} onOpen={openPlaylist} />
              ))}
            </div>
          )}
        </section>

        {/* Local files */}
        <section className="sec">
          <div className="sec-head">
            <h2>{t('lib.local')}</h2>
            <button type="button" className="sec-more" onClick={() => fileRef.current?.click()}>
              + {t('lib.addFile')}
            </button>
          </div>
          <p className="empty-inline">{t('lib.localHint')}</p>
          <input ref={fileRef} type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.opus,.flac" multiple hidden onChange={onFiles} />
          {localTracks.length > 0 ? (
            <div className="track-list">
              <div className="list-head">
                <span className="lh-index">#</span>
                <span>{t('lib.local')}</span>
                <span className="lh-album">{t('row.source.local')}</span>
                <span className="lh-source" />
                <span className="lh-dur">⏱</span>
                <span />
              </div>
              {localTracks.map((tr, i) => (
                <TrackRow key={tr.id} track={tr} index={i} list={localTracks} listLabel={t('lib.local')} onRemove={removeLocalTrack} removeTitle={t('row.removeLocal')} />
              ))}
            </div>
          ) : (
            <div className="state-box">
              <HardDrive size={24} />
              <strong>{t('lib.localEmpty')}</strong>
              <span>{t('lib.localEmptyHint')}</span>
              <button type="button" className="btn btn-ghost btn-mini" onClick={() => fileRef.current?.click()}>
                <Upload size={14} /> {t('lib.addFile')}
              </button>
            </div>
          )}
        </section>

        {/* Stats */}
        <section className="sec">
          <div className="sec-head">
            <h2>{t('lib.stats')}</h2>
            <span className="sec-hint">{t('lib.statsHint')}</span>
          </div>
          <div className="stat-cards">
            <div className="stat-card">
              <Clock size={18} className="ico-accent" />
              <strong>{formatMinutes(stats?.totalSeconds || 0)}</strong>
              <span>{t('lib.totalTime')}</span>
            </div>
            <div className="stat-card">
              <Music size={18} className="ico-accent" />
              <strong>{num(Object.keys(stats?.tracks || {}).length)}</strong>
              <span>{t('lib.topSongs')}</span>
            </div>
            <div className="stat-card">
              <Star size={18} className="ico-accent" />
              <strong>{num(Object.keys(stats?.artists || {}).length)}</strong>
              <span>{t('lib.topArtists')}</span>
            </div>
          </div>
          {topArtists.length === 0 && topSongs.length === 0 ? (
            <p className="empty-inline">{t('lib.noStats')}</p>
          ) : (
            <div className="stats-panel">
              <div className="seg">
                <button type="button" className={cls('seg-btn', statsTab === 'artists' && 'is-active')} onClick={() => setStatsTab('artists')}>
                  {t('lib.topArtists')}
                </button>
                <button type="button" className={cls('seg-btn', statsTab === 'songs' && 'is-active')} onClick={() => setStatsTab('songs')}>
                  {t('lib.topSongs')}
                </button>
              </div>
              <ol className="stats-list">
                {(statsTab === 'artists' ? topArtists : topSongs).map((it, i) => (
                  <li key={it.name}>
                    <span className="stats-rank">{num(i + 1)}</span>
                    <span className="stats-name">{it.name}</span>
                    <span className="stats-val">{formatMinutes(it.sec)}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>

        {/* Followed artists */}
        <section className="sec">
          <div className="sec-head">
            <h2>{t('lib.followed')}</h2>
            <span className="sec-hint">{t('lib.followedHint')}</span>
          </div>
          {followedList.length === 0 ? (
            <p className="empty-inline">{t('lib.followedEmptyHint')}</p>
          ) : (
            <div className="follow-chips">
              {followedList.map((a) => (
                <span className="follow-chip" key={a.key}>
                  <span className="follow-avatar">{a.artwork ? <img src={a.artwork} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <Star size={14} />}</span>
                  <span className="follow-name">{a.name}</span>
                  <button type="button" className="icon-btn" onClick={() => toggleFollow(a.name)} title={t('row.unfollowMenu')} aria-label={t('row.unfollowMenu')}>
                    <X size={14} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>

        {/* History */}
        <section className="sec">
          <div className="sec-head">
            <h2>{t('lib.history')}</h2>
            {history.length > 0 && (
              <button type="button" className="sec-more" onClick={clearHistory}>
                <Trash2 size={13} /> {t('lib.clearHistory')}
              </button>
            )}
          </div>
          {history.length === 0 ? (
            <p className="empty-inline">{t('lib.historyEmpty')}</p>
          ) : (
            <div className="track-list">
              <div className="list-head">
                <span className="lh-index">#</span>
                <span>{t('lib.history')}</span>
                <span className="lh-album">{t('card.radioTitle')}</span>
                <span className="lh-source" />
                <span className="lh-dur">⏱</span>
                <span />
              </div>
              {historyList.slice(0, 40).map((tr, i) => (
                <TrackRow key={`${tr.id}-${i}`} track={tr} index={i} list={historyList} listLabel={t('lib.history')} />
              ))}
            </div>
          )}
        </section>
      </div>

      <PlaylistModal open={plOpen} onClose={() => setPlOpen(false)} onCreated={(pl) => pl && openPlaylist(pl.id)} />
    </div>
  );
}
