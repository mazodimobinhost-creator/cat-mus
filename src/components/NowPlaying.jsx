import React, { useEffect, useRef, useState } from 'react';
import { Heart, Play, Pause, SkipBack, SkipForward, Shuffle, Repeat, Repeat1, Video, Volume2, VolumeX, ListMusic, Headphones, X, Radio, Star, Cloud, Mic2, ChevronDown, Sparkles } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { formatTime, cls, num, heroBg } from '../lib/utils.js';
import Range from './Range.jsx';
import VideoSlot from './VideoSlot.jsx';
import QueueList from './QueueList.jsx';
import LyricsPanel from './LyricsPanel.jsx';
import Visualizer from './Visualizer.jsx';
import CatPlaceholder from './CatPlaceholder.jsx';

export default function NowPlaying() {
  const p = usePlayer();
  const { state, currentTrack: track, queue, pos, togglePlay, next, prev, seek, setVolume, toggleMute, toggleShuffle, cycleRepeat, toggleLike, isLiked, setNowPlayingOpen, setMode, startRadio, stopRadio, toggleFollow, isFollowed, t, serverless, previewOnly, openArtist, setRemixTrack } = p;
  const { isPlaying, currentTime, duration, volume, muted, shuffle, repeat, mode, label, radio } = state;
  const [queueTab, setQueueTab] = useState(false);
  const [lyricsTab, setLyricsTab] = useState(false);
  const [dragDy, setDragDy] = useState(0);
  const dragRef = useRef({ y: 0, active: false, t: 0 });

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') setNowPlayingOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setNowPlayingOpen]);

  // On narrow screens the lyrics sit below the controls: bring them into view when opened.
  useEffect(() => {
    if (!lyricsTab || typeof window === 'undefined' || window.innerWidth > 820) return;
    const timer = setTimeout(() => {
      document.querySelector('.np-lyrics-col')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => clearTimeout(timer);
  }, [lyricsTab]);

  if (!track) return null;
  const liked = isLiked(track.id);
  const total = duration || track.duration || 0;
  const videoOn = mode === 'video';
  const scOn = mode === 'soundcloud' || track.source === 'soundcloud';
  const slotOn = videoOn || scOn;
  const upcoming = Math.max(0, queue.length - pos - 1);
  const canToggleMode = !track.videoOnly && !scOn && track.source !== 'local';
  const followed = isFollowed(track.artist);
  const hasArt = !!track.artwork;

  // Swipe down anywhere (except scrollable lyrics / queue / sliders) closes the player.
  const onTouchStart = (e) => {
    if (e.target.closest && e.target.closest('.np-lyrics-col, .np-queue, .queue-panel, .range, input, textarea, select')) {
      dragRef.current.active = false;
      return;
    }
    dragRef.current = { y: e.touches[0].clientY, active: true, t: Date.now() };
  };
  const onTouchMove = (e) => {
    if (!dragRef.current.active) return;
    const dy = e.touches[0].clientY - dragRef.current.y;
    if (dy > 0) setDragDy(Math.min(dy, 320));
  };
  const onTouchEnd = (e) => {
    if (!dragRef.current.active) {
      setDragDy(0);
      return;
    }
    const dy = e.changedTouches[0].clientY - dragRef.current.y;
    const quick = Date.now() - dragRef.current.t < 260 && dy > 40;
    dragRef.current.active = false;
    setDragDy(0);
    if (dy > 90 || quick) setNowPlayingOpen(false);
  };

  return (
    <div
      className={cls('np', dragDy > 0 && 'is-dragging')}
      role="dialog"
      aria-modal="true"
      aria-label={t('np.title')}
      style={{ background: heroBg(`${track.artist}|${track.title}`), transform: dragDy ? `translateY(${dragDy}px)` : undefined }}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      {hasArt && <div className="np-bg" style={{ backgroundImage: `url(${track.artwork})` }} />}

      <header className="np-head">
        <button type="button" className="icon-btn np-close" onClick={() => setNowPlayingOpen(false)} aria-label={t('np.close')}>
          <ChevronDown size={26} />
        </button>
        <div className="np-head-label">
          <span>{slotOn ? (videoOn ? t('np.video') : t('np.sc')) : label || t('np.now')}</span>
          {label && slotOn && <span className="np-head-sub">{label}</span>}
        </div>
        <button type="button" className={cls('icon-btn', liked && 'is-liked')} onClick={() => toggleLike(track)} aria-label={liked ? t('np.unlike') : t('np.like')}>
          <Heart size={20} fill={liked ? 'currentColor' : 'none'} />
        </button>
      </header>

      <div className="np-body">
        <div className={cls('np-main', lyricsTab && !serverless && 'has-lyrics')}>
          <div className="np-col">
          <div className={cls('np-artwrap', slotOn && 'is-video', !slotOn && hasArt && 'has-art', !slotOn && !hasArt && 'no-art')}>
            {slotOn ? (
              <VideoSlot variant="full" />
            ) : hasArt ? (
              <img key={track.id} className="np-art" src={track.artwork} alt={`${track.title} — ${track.artist}`} draggable="false" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
            ) : (
              <div className="np-art np-art--ph">
                <CatPlaceholder size={190} />
              </div>
            )}
          </div>

          <div className="np-meta">
            <div className="np-meta-text">
              <h2 className="np-title" title={track.title} dir="auto">
                {track.title}
              </h2>
              <button
                type="button"
                className="np-artist np-artist-btn"
                title={t('artist.open', { name: track.artist })}
                dir="auto"
                onClick={() => {
                  setNowPlayingOpen(false);
                  openArtist(track.artist);
                }}
              >
                {track.artist}
              </button>
              {track.album && (
                <p className="np-album" title={track.album} dir="auto">
                  {track.album}
                </p>
              )}
              {previewOnly && (
                <span className="badge-preview badge-preview--np" title={t('pb.preview30Hint')}>
                  {t('pb.preview30')}
                </span>
              )}
            </div>
            <div className="np-meta-actions">
              <button type="button" className={cls('btn btn-ghost np-follow', followed && 'is-on')} onClick={() => toggleFollow(track.artist, track.artwork)} title={followed ? t('card.unfollow', { artist: track.artist }) : t('card.follow', { artist: track.artist })}>
                <Star size={16} fill={followed ? 'currentColor' : 'none'} />
                <span>{followed ? t('np.following') : t('np.follow')}</span>
              </button>
              {canToggleMode && (
                <button type="button" className={cls('btn btn-ghost btn-video', videoOn && 'is-on')} onClick={() => setMode(videoOn ? 'audio' : 'video')} title={videoOn ? t('pb.videoOn') : serverless ? t('sa.videoExternal') : t('pb.videoOff')}>
                  {videoOn ? <Headphones size={16} /> : <Video size={16} />}
                  <span>{videoOn ? t('np.toAudio') : t('np.toVideo')}</span>
                </button>
              )}
              {scOn && (
                <span className="np-sc-chip">
                  <Cloud size={15} /> {t('np.scChip')}
                </span>
              )}
            </div>
          </div>

          {videoOn && state.video.status === 'on' && state.video.title && (
            <div className="np-video-note">
              <Video size={14} />
              <span dir="auto">
                {state.video.title}
                {state.video.channel ? ` — ${state.video.channel}` : ''}
              </span>
            </div>
          )}

          <div className="np-viz" aria-hidden="true">
            <Visualizer height={52} />
          </div>

          <div className="np-progress">
            <Range className="range--seek" value={currentTime} max={total || 100} step={0.5} onChange={seek} ariaLabel={t('pb.seek')} disabled={!total} />
            <div className="np-times">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(total)}</span>
            </div>
          </div>

          <div className="np-controls">
            <ShuffleButtonLite on={shuffle} onClick={toggleShuffle} label={shuffle ? t('pb.shuffleOn') : t('pb.shuffleOff')} />
            <button type="button" className="icon-btn np-ctrl" onClick={prev} aria-label={t('pb.prev')} title={t('pb.prev')}>
              <SkipBack size={30} className="flip-rtl" fill="currentColor" />
            </button>
            <button type="button" className="play-btn play-btn--lg" onClick={togglePlay} aria-label={isPlaying ? t('pb.stop') : t('pb.play')}>
              {isPlaying ? <Pause size={28} fill="currentColor" /> : <Play size={28} fill="currentColor" className="flip-rtl" />}
            </button>
            <button type="button" className="icon-btn np-ctrl" onClick={next} aria-label={t('pb.next')} title={t('pb.next')}>
              <SkipForward size={30} className="flip-rtl" fill="currentColor" />
            </button>
            <button
              type="button"
              className={cls('icon-btn np-ctrl', repeat !== 'off' && 'is-active')}
              onClick={cycleRepeat}
              aria-label={repeat === 'off' ? t('pb.repeatOff') : repeat === 'all' ? t('pb.repeatAll') : t('pb.repeatOne')}
              title={repeat === 'off' ? t('pb.repeatOff') : repeat === 'all' ? t('pb.repeatAll') : t('pb.repeatOne')}
            >
              {repeat === 'one' ? <Repeat1 size={22} /> : <Repeat size={22} />}
              {repeat !== 'off' && <span className="active-dot" />}
            </button>
          </div>

          <div className="np-extra">
            <div className="np-volume">
              <button type="button" className="icon-btn" onClick={toggleMute} aria-label={muted ? t('pb.unmute') : t('pb.mute')}>
                {muted || volume === 0 ? <VolumeX size={19} /> : <Volume2 size={19} />}
              </button>
              <Range className="range--vol" value={muted ? 0 : volume * 100} max={100} step={1} onChange={(v) => setVolume(v / 100)} ariaLabel={t('pb.volume')} />
            </div>
            <div className="np-extra-btns">
              {!serverless && (
                <button type="button" className={cls('btn btn-ghost np-radio-btn', radio && 'is-on')} onClick={() => (radio ? stopRadio() : startRadio(queue.map((q) => q.track), pos, t('pb.radio')))} title={radio ? t('pb.radioOn') : t('pb.radioOff')}>
                  <Radio size={16} />
                  <span>{radio ? t('pb.radioOn') : t('pb.radio')}</span>
                </button>
              )}
              <button type="button" className="btn btn-ghost np-remix-btn" onClick={() => setRemixTrack(track)} title={t('remix.title')}>
                <Sparkles size={16} />
                <span>{t('remix.menu')}</span>
              </button>
              <button type="button" className={cls('btn btn-ghost np-queue-btn', queueTab && 'is-on')} onClick={() => setQueueTab((v) => !v)}>
                <ListMusic size={17} />
                <span>
                  {t('np.queue')}
                  {upcoming > 0 ? ` (${num(upcoming)})` : ''}
                </span>
              </button>
              {!serverless && (
                <button type="button" className={cls('btn btn-ghost np-lyrics-btn', lyricsTab && 'is-on')} onClick={() => setLyricsTab((v) => !v)} title={t('np.lyrics')}>
                  <Mic2 size={16} />
                  <span>{t('np.lyrics')}</span>
                </button>
              )}
            </div>
          </div>

          </div>
          {!serverless && lyricsTab && (
            <aside className="np-lyrics-col">
              <LyricsPanel track={track} currentTime={currentTime} onSeek={seek} />
            </aside>
          )}
        </div>

        <aside className={cls('np-queue', queueTab && 'is-open')}>
          <button type="button" className="icon-btn np-queue-close" onClick={() => setQueueTab(false)} aria-label={t('c.close')}>
            <X size={20} />
          </button>
          {queueTab && <QueueList compact />}
        </aside>
      </div>
    </div>
  );
}

function ShuffleButtonLite({ on, onClick, label }) {
  return (
    <button type="button" className={cls('icon-btn np-ctrl', on && 'is-active')} onClick={onClick} aria-label={label} title={label}>
      <Shuffle size={22} />
      {on && <span className="active-dot" />}
    </button>
  );
}
