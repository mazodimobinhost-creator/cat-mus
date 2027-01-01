import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Video, Heart, MoreHorizontal, ListPlus, ListEnd, Plus, Trash2, Check, Radio, DownloadCloud, Cloud, Youtube, Music2, HardDrive, Sparkles } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { num, formatTime, yearOf, cls } from '../lib/utils.js';
import CatPlaceholder from './CatPlaceholder.jsx';

function Equalizer() {
  return (
    <span className="eq" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

export function SourceBadge({ track }) {
  const { t } = usePlayer();
  const src = track.source || 'itunes';
  if (src === 'youtube' || track.videoOnly) {
    return (
      <span className="src-badge src-youtube" title={t('row.source.ytTitle')}>
        <Youtube size={12} /> YouTube
      </span>
    );
  }
  if (src === 'soundcloud') {
    return (
      <span className="src-badge src-soundcloud" title={t('row.source.scTitle')}>
        <Cloud size={12} /> SoundCloud
      </span>
    );
  }
  if (src === 'local') {
    return (
      <span className="src-badge src-local" title={t('row.source.localTitle')}>
        <HardDrive size={12} /> {t('row.source.local')}
      </span>
    );
  }
  return (
    <>
      <span className={cls('src-badge', `src-${src}`)}>{src === 'deezer' ? 'Deezer' : src === 'spotify' ? 'Spotify' : src === 'apple' ? 'Apple' : 'iTunes'}</span>
      {track.quality === 'high' && track.preview && (
        <span className="badge-hq" title={t('card.hqTitle')}>
          HQ
        </span>
      )}
    </>
  );
}

export default function TrackRow({ track, index, list, listLabel, showAlbum = true, showSource = true, onRemove, removeTitle }) {
  const p = usePlayer();
  const { state, playList, toggleLike, isLiked, playNext, addToQueue, playlists, addToPlaylist, createPlaylist, toggleFollow, isFollowed, startRadio, cacheTracks, removeLocalTrack, notify, settings, t } = p;
  const { isPlaying, togglePlay, mode, label: ctxLabel } = state;
  const cur = p.currentTrack;
  const [menuOpen, setMenuOpen] = useState(false);
  const [newPl, setNewPl] = useState('');
  const menuRef = useRef(null);
  const isCurrent = cur?.id === track.id;
  const liked = isLiked(track.id);
  const followed = isFollowed(track.artist);
  const canVideo = track.source !== 'soundcloud' && track.source !== 'local' && (!!(track.videoOnly && track.videoId) || !/^sc-/.test(track.id));
  const showVideoIcon = !!(track.videoOnly && track.videoId) || (isCurrent && mode === 'video');
  const canCache = !track.videoOnly && track.source !== 'soundcloud' && track.source !== 'local' && !!(track.preview || track.previewStandard);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDoc = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [menuOpen]);

  const onPlay = () => {
    if (isCurrent && ctxLabel === listLabel) togglePlay();
    else playList(list, index, { label: listLabel });
  };
  const onVideo = () => playList(list, index, { label: listLabel, mode: 'video' });
  const submitNewPlaylist = (e) => {
    e.preventDefault();
    const pl = createPlaylist(newPl);
    if (!pl) return;
    addToPlaylist(pl.id, track);
    setNewPl('');
    setMenuOpen(false);
  };

  return (
    <div className={cls('track-row', isCurrent && 'is-current')} onDoubleClick={onPlay}>
      <button type="button" className="row-index" onClick={onPlay} aria-label={isCurrent && isPlaying ? t('row.pauseTrack', { title: track.title }) : t('row.playTrack', { title: track.title })}>
        {isCurrent && isPlaying ? <Equalizer /> : <span className="row-num">{num((index ?? 0) + 1)}</span>}
        <span className="row-hover-icon">{isCurrent && isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="flip-rtl" />}</span>
      </button>
      <button type="button" className="row-main" onClick={onPlay}>
        <span className="row-art">{track.artwork ? <img src={track.artwork} alt="" loading="lazy" draggable="false" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <CatPlaceholder size={44} />}</span>
        <span className="row-text">
          <span className="row-title" dir="auto">{track.title}</span>
          <span className="row-artist">
            {track.artist ? (
              <button
                type="button"
                className="row-artist-btn"
                dir="auto"
                title={t('artist.open', { name: track.artist })}
                onClick={(e) => {
                  e.stopPropagation();
                  p.openArtist(track.artist);
                }}
              >
                {track.artist}
              </button>
            ) : null}
            {track.artistAlt && track.artistAlt !== track.artist && (
              <span className="tr3-sub-alt" dir="auto" data-testid="row-artist-alt">
                {track.artistAlt}
              </span>
            )}
            {track.explicit && <span className="explicit" title={t('row.explicit')}>E</span>}
          </span>
        </span>
      </button>
      {showAlbum && <div className="row-album" title={track.album} dir="auto">{track.album || '—'}</div>}
      {showSource && (
        <div className="row-source">
          <SourceBadge track={track} />
          {track.releaseDate && <span className="row-year">{yearOf(track.releaseDate)}</span>}
        </div>
      )}
      <div className="row-duration">{track.videoOnly ? t('row.videoTag') : formatTime(track.duration || 0)}</div>
      <div className="row-actions">
        {showVideoIcon && (
          <button type="button" className={cls('icon-btn row-video', isCurrent && mode === 'video' && 'is-on')} onClick={onVideo} title={t('row.playVideo')} aria-label={t('card.playVideo', { title: track.title })}>
            <Video size={17} />
          </button>
        )}
        <button type="button" className={cls('icon-btn row-like', liked && 'is-liked')} onClick={() => toggleLike(track)} title={liked ? t('row.unlike') : t('row.like')} aria-label={liked ? t('row.unlike') : t('row.like')}>
          <Heart size={17} fill={liked ? 'currentColor' : 'none'} />
        </button>
        {onRemove ? (
          <button type="button" className="icon-btn row-remove" onClick={() => onRemove(track)} title={removeTitle || t('c.delete')} aria-label={removeTitle || t('c.delete')}>
            <Trash2 size={16} />
          </button>
        ) : null}
        <div className="row-menu-wrap" ref={menuRef}>
          <button type="button" className={cls('icon-btn row-more', menuOpen && 'is-open')} onClick={() => setMenuOpen((v) => !v)} title={t('c.more')} aria-label={t('c.more')} aria-expanded={menuOpen}>
            <MoreHorizontal size={18} />
          </button>
          {menuOpen && (
            <div className="row-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => { playNext(track); setMenuOpen(false); }}>
                <ListPlus size={16} /> {t('row.playNext')}
              </button>
              <button type="button" role="menuitem" onClick={() => { addToQueue(track); setMenuOpen(false); }}>
                <ListEnd size={16} /> {t('row.addQueue')}
              </button>
              {list?.length > 1 && (
                <button type="button" role="menuitem" onClick={() => { startRadio(list, index, `${t('pb.radio')}: ${track.title}`); setMenuOpen(false); }}>
                  <Radio size={16} /> {t('row.radioFrom')}
                </button>
              )}
              <button type="button" role="menuitem" onClick={() => { p.setRemixTrack(track); setMenuOpen(false); }}>
                <Sparkles size={16} /> {t('remix.menu')}
              </button>
              {track.artist && (
                <button type="button" role="menuitem" onClick={() => { p.openArtist(track.artist); setMenuOpen(false); }}>
                  <Music2 size={16} /> {t('artist.open', { name: track.artist })}
                </button>
              )}
              {canVideo && (
                <button type="button" role="menuitem" onClick={() => { onVideo(); setMenuOpen(false); }}>
                  <Video size={16} /> {t('row.playVideo')}
                </button>
              )}
              {canCache && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={async () => {
                    setMenuOpen(false);
                    if (p.serverless) {
                      notify(t('sa.cacheOff'), 'error');
                      return;
                    }
                    const res = await cacheTracks([track], settings.quality);
                    notify(res.done ? t('t.offlineCached') : t('t.offlineAlready'));
                  }}
                >
                  <DownloadCloud size={16} /> {t('row.saveOffline')}
                </button>
              )}
              {track.source === 'local' && (
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); removeLocalTrack(track); }}>
                  <Trash2 size={16} /> {t('row.removeLocal')}
                </button>
              )}
              <div className="menu-sep" />
              <button type="button" role="menuitem" onClick={() => { toggleFollow(track.artist, track.artwork); setMenuOpen(false); }}>
                {followed ? <Check size={16} /> : <Music2 size={16} />} {followed ? t('row.unfollowMenu') : t('row.followMenu')}
              </button>
              <div className="menu-sep" />
              <div className="menu-label">{t('row.addToPlaylist')}</div>
              <div className="menu-playlists">
                {playlists.length === 0 && <div className="menu-empty">{t('row.noPlaylists')}</div>}
                {playlists.map((pl) => {
                  const inPl = pl.tracks.some((tr) => tr.id === track.id);
                  return (
                    <button key={pl.id} type="button" role="menuitem" disabled={inPl} onClick={() => { addToPlaylist(pl.id, track); setMenuOpen(false); }}>
                      <span className="menu-pl-name">{pl.name}</span>
                      {inPl ? <Check size={14} /> : <Plus size={14} />}
                    </button>
                  );
                })}
              </div>
              <form className="menu-new" onSubmit={submitNewPlaylist}>
                <input value={newPl} onChange={(e) => setNewPl(e.target.value)} placeholder={t('row.newPlaylistPh')} maxLength={60} aria-label={t('row.newPlaylistAria')} />
                <button type="submit" className="btn btn-mini btn-primary" aria-label={t('row.createPlaylist')}>
                  <Plus size={14} />
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
