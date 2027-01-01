import React from 'react';
import { Play, Pause, Video, Music, Star, Cloud, Radio } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { num, isFreshRelease, yearOf, cls } from '../lib/utils.js';
import CatPlaceholder from './CatPlaceholder.jsx';

/** Square artwork card used in the rows of album-art cards on the home screen. */
export default function TrackCard({ track, list, index, label, badge, radio, square }) {
  const p = usePlayer();
  const { state, playList, toggleFollow, isFollowed, t } = p;
  const { currentTrack: cur, isPlaying, togglePlay, mode, label: ctxLabel } = state;
  const currentTrack = cur || p.currentTrack;
  if (!track) return null;
  const isCurrent = currentTrack?.id === track.id;
  const fresh = badge === 'new' || (!badge && isFreshRelease(track.releaseDate, 21));
  const followed = track.followedArtist || isFollowed(track.artist);
  const showVideo = (track.videoOnly && track.videoId) || (isCurrent && mode === 'video');

  const onPlay = () => {
    if (isCurrent && ctxLabel === label) togglePlay();
    else playList(list, index, { label });
  };
  const onVideo = (e) => {
    e.stopPropagation();
    playList(list, index, { label, mode: 'video' });
  };
  const onFollow = (e) => {
    e.stopPropagation();
    toggleFollow(track.artist, track.artwork);
  };

  return (
    <article className={cls('card', square && 'card--square', isCurrent && 'is-current')}>
      <div
        className="card-art"
        onClick={onPlay}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onPlay()}
        aria-label={t('card.playTrack', { title: track.title, artist: track.artist })}
      >
        {track.artwork ? <img src={track.artwork} alt="" loading="lazy" draggable="false" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <span className="art-fallback"><CatPlaceholder size={110} /></span>}
        {fresh && <span className="badge-new">{t('card.new')}</span>}
        {followed && (
          <span className="badge-follow" title={t('card.followedTitle')}>
            <Star size={11} fill="currentColor" /> {t('card.followed')}
          </span>
        )}
        {track.source === 'soundcloud' && (
          <span className="badge-sc" title={t('card.scTitle')}>
            <Cloud size={12} />
          </span>
        )}
        {radio && (
          <span className="badge-sc" title={t('card.radioTitle')}>
            <Radio size={12} />
          </span>
        )}
        {track.artist && (
          <button
            type="button"
            className={cls('card-follow', followed && 'is-on')}
            onClick={onFollow}
            title={followed ? t('card.unfollow', { artist: track.artist }) : t('card.follow', { artist: track.artist })}
            aria-label={followed ? t('card.unfollow', { artist: track.artist }) : t('card.follow', { artist: track.artist })}
          >
            <Star size={14} fill={followed ? 'currentColor' : 'none'} />
          </button>
        )}
        {showVideo && (
          <button type="button" className={cls('card-video-btn', mode === 'video' && isCurrent && 'active')} onClick={onVideo} title={t('row.playVideo')} aria-label={t('card.playVideo', { title: track.title })}>
            <Video size={15} />
          </button>
        )}
        <button type="button" className="card-play" onClick={(e) => { e.stopPropagation(); onPlay(); }} aria-label={isCurrent && isPlaying ? t('c.pause') : t('c.play')}>
          {isCurrent && isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="flip-rtl" />}
        </button>
      </div>
      <div className="card-title" title={track.title}>{track.title}</div>
      <div className="card-sub" title={track.artist}>
        {track.artist ? (
          <button
            type="button"
            className="card-artist-btn"
            dir="auto"
            onClick={(e) => {
              e.stopPropagation();
              p.openArtist(track.artist);
            }}
          >
            {track.artist}
          </button>
        ) : null}
        {track.quality === 'high' && track.preview && <span className="badge-hq badge-hq--sm" title={t('card.hqTitle')}>HQ</span>}
      </div>
    </article>
  );
}

/** Wide tile used for playlists on the home screen and library. */
export function PlaylistCard({ playlist, onOpen }) {
  const { t } = usePlayer();
  const tracks = playlist.tracks || [];
  const covers = tracks.slice(0, 4).filter((tr) => tr.artwork);
  return (
    <button type="button" className="playlist-card" onClick={() => onOpen(playlist.id)}>
      <div className="playlist-cover">
        {tracks.length >= 4 && covers.length >= 4 ? (
          tracks.slice(0, 4).map((tr, i) => (tr.artwork ? <img key={i} src={tr.artwork} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} /> : <span key={i} className="pl-cover-empty"><CatPlaceholder size={56} /></span>))
        ) : covers.length > 0 ? (
          <>
            <img src={covers[0]} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
            <span className="pl-cover-fallback">
              <Music size={22} />
            </span>
          </>
        ) : (
          <span className="pl-cover-empty">
            <CatPlaceholder size={72} />
          </span>
        )}
      </div>
      <div className="playlist-info">
        <div className="playlist-name">{playlist.name}</div>
        <div className="playlist-count">{tracks.length ? t('c.songs', { n: num(tracks.length) }) : t('home.playlistEmpty')}</div>
      </div>
    </button>
  );
}

/** Square card for a mood playlist. */
export function MoodCard({ mood, onOpen, index }) {
  const { t } = usePlayer();
  const c = mood.colors || ['#1DB954', '#0a5c2a'];
  const title = t(`mood.${mood.key}.title`) !== `mood.${mood.key}.title` ? t(`mood.${mood.key}.title`) : mood.title;
  const sub = t(`mood.${mood.key}.sub`) !== `mood.${mood.key}.sub` ? t(`mood.${mood.key}.sub`) : mood.subtitle;
  return (
    <button
      type="button"
      className="card mood-card"
      style={{ background: `linear-gradient(160deg, ${c[0]} 0%, ${c[1]} 100%)` }}
      onClick={() => onOpen({ kind: 'mood', title, subtitle: sub, cover: mood.cover, covers: mood.covers, tracks: mood.tracks, colors: c, label: title })}
      aria-label={t('home.moodOpen', { name: title })}
    >
      <span className="mood-art">{mood.cover ? <img src={mood.cover} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <CatPlaceholder size={72} />}</span>
      <span className="mood-text">
        <span className="mood-title">{title}</span>
        <span className="mood-sub">{sub}</span>
      </span>
      <span className="mood-count">{t('c.songs', { n: num((mood.tracks || []).length) })}</span>
    </button>
  );
}
