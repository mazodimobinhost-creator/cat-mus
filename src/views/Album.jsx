import React, { useEffect, useState } from 'react';
import { Play, Pause, Shuffle, Plus, Download, RefreshCw, Disc3, ChevronLeft } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { getAlbum } from '../lib/api.js';
import TrackRow from '../components/TrackRow.jsx';
import { num, cls, heroBg } from '../lib/utils.js';

/** Album Details — entity page: large cover, title, artist, type + release date, action row
 *  (+ queue / download / shuffle / green play) and the track listing with durations. */
export default function Album() {
  const p = usePlayer();
  const { albumId, t, playList, state, currentTrack, togglePlay, openArtist, addToQueue, cacheTracks, notify, navigate, localTracks } = p;
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [reload, setReload] = useState(0);

  const isLocalAlbum = String(albumId || '').startsWith('local:album:');

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    setData(null);
    if (isLocalAlbum) {
      // Album built from the user's local files: works with no server at all.
      try {
        const [, albumPart, artistPart] = String(albumId).split('|');
        const albumName = decodeURIComponent(String(albumPart || '').replace(/^local:album:/, ''));
        const artistName = decodeURIComponent(String(artistPart || ''));
        const tracks = (localTracks || []).filter(
          (tr) => tr && tr.source === 'local' && String(tr.album || '') === albumName && (!artistName || String(tr.artist || '') === artistName)
        );
        if (!tracks.length) {
          setStatus('error');
          return () => {
            alive = false;
          };
        }
        setData({
          id: albumId,
          kind: 'album',
          title: albumName,
          artist: artistName || tracks[0].artist || '',
          artwork: tracks.find((tr) => tr.artwork)?.artwork || '',
          releaseDate: tracks.find((tr) => tr.releaseDate)?.releaseDate || null,
          trackCount: tracks.length,
          type: tracks.length <= 3 ? 'single' : 'album',
          tracks,
          local: true,
        });
        setStatus('ok');
      } catch {
        setStatus('error');
      }
      return () => {
        alive = false;
      };
    }
    getAlbum(albumId)
      .then((d) => {
        if (!alive) return;
        if (!d || !d.tracks) {
          setStatus('error');
          return;
        }
        setData(d);
        setStatus('ok');
      })
      .catch(() => {
        if (!alive) return;
        setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [albumId, reload, isLocalAlbum, localTracks]);

  const tracks = data?.tracks || [];
  const label = data?.title || t('album.album');
  const isCurrentList = !!currentTrack && state.label === label;
  const year = data?.releaseDate ? String(data.releaseDate).slice(0, 4) : '';
  const typeLabel = data?.type === 'single' ? t('album.single') : t('album.album');
  const art = data?.artwork || tracks.find((tr) => tr.artwork)?.artwork || '';

  const addAllToQueue = () => {
    if (!tracks.length) return;
    tracks.forEach((tr) => addToQueue(tr));
    notify(t('t.addedQueue', { title: label }));
  };
  const downloadAll = () => {
    if (!tracks.length) return;
    if (typeof cacheTracks === 'function') cacheTracks(tracks);
  };

  return (
    <div className="page al3">
      <header className="page-hero al3-hero" style={{ background: heroBg(`${data?.artist || ''}|${label}`) }}>
        <div className="ar3-top">
          <button type="button" className="icon-btn ar3-back" onClick={() => (window.history.length > 1 ? null : navigate('home'))} aria-label={t('top.back')}>
            <ChevronLeft size={24} className="flip-rtl" />
          </button>
        </div>
        <div className="al3-head">
          <div className="al3-cover">{art ? <img src={art} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <Disc3 size={64} />}</div>
          <div className="al3-info">
            <span className="kicker">{typeLabel}{year ? ` · ${year}` : ''}</span>
            <h1 className="al3-title" dir="auto">{label}</h1>
            <button type="button" className="al3-artist" onClick={() => data?.artist && openArtist(data.artist)} dir="auto">
              {data?.artist || '—'}
            </button>
            <p className="coll-meta">
              {status === 'ok' ? `${t('c.songs', { n: num(tracks.length) })}${data?.releaseDate ? ` · ${t('album.released')} ${data.releaseDate}` : ''}` : t('search.resolving')}
            </p>
          </div>
        </div>
      </header>

      <div className="page-body">
        {status === 'ok' && (
          <div className="al3-actions">
            <button type="button" className="icon-btn al3-act" onClick={addAllToQueue} title={t('album.download')} aria-label={t('album.download')} data-testid="album-add">
              <Plus size={22} />
            </button>
            <button type="button" className="icon-btn al3-act" onClick={downloadAll} title={t('album.download')} aria-label={t('album.download')}>
              <Download size={21} />
            </button>
            <button type="button" className="icon-btn al3-act" disabled={!tracks.length} onClick={() => playList(tracks, 0, { label, shuffle: true })} title={t('album.shuffle')} aria-label={t('album.shuffle')}>
              <Shuffle size={21} />
            </button>
            <button
              type="button"
              className="play-btn play-btn--lg al3-play"
              disabled={!tracks.length}
              onClick={() => (isCurrentList ? togglePlay() : playList(tracks, 0, { label }))}
              aria-label={isCurrentList && state.isPlaying ? t('c.pause') : t('album.play')}
              data-testid="album-play"
            >
              {isCurrentList && state.isPlaying ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" className="flip-rtl" />}
            </button>
          </div>
        )}

        {status === 'loading' && (
          <div className="sk-list" aria-busy="true">
            {Array.from({ length: 8 }).map((_, i) => (
              <div className="sk-row" key={i}>
                <span className="sk sk-art" />
                <span className="sk-lines">
                  <span className="sk sk-line" style={{ width: `${50 + ((i * 11) % 34)}%` }} />
                  <span className="sk sk-line sk-line--sm" style={{ width: `${24 + ((i * 7) % 20)}%` }} />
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
        {status === 'ok' && (
          <div className="track-list">
            {tracks.map((tr, i) => (
              <TrackRow key={`${tr.id}-${i}`} track={tr} index={i} list={tracks} listLabel={label} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
