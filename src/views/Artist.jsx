import React, { useEffect, useState } from 'react';
import { Play, Pause, Shuffle, Star, RefreshCw, User, Music2 } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { getArtist } from '../lib/api.js';
import TrackRow from '../components/TrackRow.jsx';
import { num, cls } from '../lib/utils.js';

/** Artist page: full list of tracks by one exact artist, most popular first. */
export default function Artist() {
  const p = usePlayer();
  const { artistName, t, playList, state, currentTrack, togglePlay, toggleFollow, isFollowed, serverless } = p;
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ok | error
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    setData(null);
    getArtist(artistName)
      .then((d) => {
        if (!alive) return;
        setData({ name: d?.name || artistName, artwork: d?.artwork || '', tracks: Array.isArray(d?.tracks) ? d.tracks : [] });
        setStatus('ok');
      })
      .catch(() => {
        if (!alive) return;
        setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [artistName, reload]);

  const tracks = data?.tracks || [];
  const label = artistName;
  const isCurrentList = !!currentTrack && state.label === label;
  const followed = isFollowed(artistName);
  const artwork = data?.artwork || tracks.find((tr) => tr.artwork)?.artwork || '';

  return (
    <div className="page artist-page">
      <header className="page-hero artist-hero">
        <div className="artist-head">
          <div className={cls('artist-avatar', artwork && 'has-art')}>
            {artwork ? <img src={artwork} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <User size={46} />}
          </div>
          <div className="artist-info">
            <span className="kicker">
              <Music2 size={13} /> {t('artist.kicker')}
            </span>
            <h1 className="artist-name" dir="auto">{data?.name || artistName}</h1>
            <p className="coll-meta">
              {status === 'ok' ? t('c.songs', { n: num(tracks.length) }) : t('search.resolving')}
            </p>
            <div className="hero-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!tracks.length}
                onClick={() => (isCurrentList ? togglePlay() : playList(tracks, 0, { label }))}
              >
                {isCurrentList && state.isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="flip-rtl" />}
                {isCurrentList && state.isPlaying ? t('c.pause') : t('c.play')}
              </button>
              <button type="button" className="btn btn-ghost" disabled={!tracks.length} onClick={() => playList(tracks, 0, { label, shuffle: true })}>
                <Shuffle size={16} /> {t('home.shuffle')}
              </button>
              <button type="button" className={cls('btn btn-ghost', followed && 'is-on')} onClick={() => toggleFollow(artistName, artwork)}>
                <Star size={16} fill={followed ? 'currentColor' : 'none'} /> {followed ? t('np.following') : t('np.follow')}
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="page-body">
        {status === 'loading' && (
          <div className="sk-list" aria-busy="true" aria-label={t('search.resolving')}>
            {Array.from({ length: 10 }).map((_, i) => (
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
            <span>{t('artist.failed')}</span>
            <button type="button" className="btn btn-ghost btn-mini" onClick={() => setReload((r) => r + 1)}>
              <RefreshCw size={13} /> {t('search.retry')}
            </button>
          </div>
        )}
        {status === 'ok' && tracks.length === 0 && (
          <div className="state-box">
            <strong>{t('artist.empty', { name: artistName })}</strong>
            <span>{serverless ? t('sa.artistHint') : t('artist.emptyHint')}</span>
          </div>
        )}
        {status === 'ok' && tracks.length > 0 && (
          <div className="track-list">
            <div className="list-head">
              <span className="lh-index">#</span>
              <span>{t('search.tabSongs')}</span>
              <span className="lh-album">{t('card.radioTitle')}</span>
              <span className="lh-source">iTunes · Deezer</span>
              <span className="lh-dur">⏱</span>
              <span />
            </div>
            {tracks.map((tr, i) => (
              <TrackRow key={`${tr.id}-${i}`} track={tr} index={i} list={tracks} listLabel={label} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
