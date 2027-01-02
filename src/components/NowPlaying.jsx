import React, { useEffect, useRef, useState } from 'react';
import { Heart, Play, Pause, SkipBack, SkipForward, Shuffle, Repeat, Repeat1, Video, Volume2, VolumeX, ListMusic, Headphones, X, Radio, Cloud, Mic2, ChevronDown, Sparkles, MoreHorizontal } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { formatTime, cls, num } from '../lib/utils.js';
import Range from './Range.jsx';
import VideoSlot from './VideoSlot.jsx';
import QueueList from './QueueList.jsx';
import LyricsPanel from './LyricsPanel.jsx';
import Visualizer from './Visualizer.jsx';
import CatPlaceholder from './CatPlaceholder.jsx';
import Canvas from './Canvas.jsx';

/** Full-screen player — clean Spotify-iOS layout (v1.0.6):
 *  dark toned background with a strong scrim, sharp framed cover (visualizer sits behind the cover),
 *  one title/artist row with one heart, seek bar with elapsed and total, centered transport row,
 *  and a plain icon+label action row (Queue, Remixes, Music video). Lyrics, Radio, Mute and
 *  Video/Audio live in the single overflow menu at the top. No volume slider, no fake devices row. */
export default function NowPlaying() {
  const p = usePlayer();
  const { state, currentTrack: track, queue, pos, togglePlay, next, prev, seek, toggleMute, toggleShuffle, cycleRepeat, toggleLike, isLiked, setNowPlayingOpen, setMode, startRadio, stopRadio, t, serverless, previewOnly, openArtist, setRemixTrack, settings } = p;
  const { isPlaying, currentTime, duration, volume, muted, shuffle, repeat, mode, radio } = state;
  const [queueTab, setQueueTab] = useState(false);
  const [lyricsTab, setLyricsTab] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragDy, setDragDy] = useState(0);
  const dragRef = useRef({ y: 0, active: false, t: 0 });

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (menuOpen) setMenuOpen(false);
      else setNowPlayingOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setNowPlayingOpen, menuOpen]);

  if (!track) return null;
  const liked = isLiked(track.id);
  const total = duration || track.duration || 0;
  const videoOn = mode === 'video';
  const widgetOn = mode === 'soundcloud';
  const slotOn = videoOn || widgetOn || track.source === 'soundcloud';
  const upcoming = Math.max(0, queue.length - pos - 1);
  const canToggleMode = !track.videoOnly && !slotOn && track.source !== 'local';
  const hasArt = !!(track.scArtwork || track.artwork);
  const art = track.scArtwork || track.artwork || '';
  const shownTitle = track.scTitle || track.title || '';
  const shownArtist = track.scArtist || track.artist || '';
  // The track's own context: its album (or "Now Playing"), never the search query label.
  const contextMain = track.album && track.album !== 'SoundCloud' ? track.album : t('np.now');
  const contextSub = track.scStream ? t('np.sc') : t('np.now');
  // Canvas loop is opt-in (Settings -> Canvas). Off by default so the cover stays sharp and readable.
  const canvasOn = settings?.canvas === true && settings?.canvasExplicit === true && !slotOn;

  const onTouchStart = (e) => {
    if (e.target.closest && e.target.closest('.np-lyrics-col, .np-queue, .queue-panel, .range, input, textarea, select, .npv-menu, .npv-more-wrap')) {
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

  const menuItem = (key, Icon, label, onClick, on = false) => (
    <button
      key={key}
      type="button"
      className={cls('npv-menu-item', on && 'is-on')}
      onClick={() => {
        setMenuOpen(false);
        onClick();
      }}
    >
      <Icon size={16} />
      <span>{label}</span>
    </button>
  );

  return (
    <div
      className={cls('np np3', dragDy > 0 && 'is-dragging', canvasOn && 'has-canvas')}
      role="dialog"
      aria-modal="true"
      aria-label={t('np.title')}
      style={{ transform: dragDy ? `translateY(${dragDy}px)` : undefined }}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      {canvasOn && <Canvas track={track} playing={isPlaying} enabled={canvasOn} />}
      {hasArt && !canvasOn && <div className="np-bg" style={{ backgroundImage: `url(${art})` }} />}

      <header className="np-head">
        <button type="button" className="icon-btn np-close" onClick={() => setNowPlayingOpen(false)} aria-label={t('np.close')}>
          <ChevronDown size={26} />
        </button>
        <div className="np-head-label" data-testid="np-context">
          <span>{slotOn ? (videoOn ? t('np.video') : t('np.sc')) : t('np.now')}</span>
          {(slotOn ? track.album : contextMain) && <span className="np-head-sub">{slotOn ? track.album || contextSub : contextMain}</span>}
        </div>
        <div className="npv-more-wrap">
          <button
            type="button"
            className={cls('icon-btn npv-more', menuOpen && 'is-on')}
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={t('np.more')}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            data-testid="np-more"
          >
            <MoreHorizontal size={22} />
          </button>
          {menuOpen && (
            <>
              <button type="button" className="npv-menu-scrim" aria-label={t('c.close')} onClick={() => setMenuOpen(false)} />
              <div className="npv-menu" role="menu">
                {!serverless && menuItem('lyrics', Mic2, t('np.fullLyrics'), () => setLyricsTab((v) => !v), lyricsTab)}
                {!serverless && menuItem('radio', Radio, radio ? t('pb.radioOn') : t('pb.radio'), () => (radio ? stopRadio() : startRadio(queue.map((q) => q.track), pos, t('pb.radio'))), radio)}
                {canToggleMode && menuItem('video', videoOn ? Headphones : Video, videoOn ? t('np.toAudio') : t('np.toVideo'), () => setMode(videoOn ? 'audio' : 'video'), videoOn)}
                {menuItem('mute', muted || volume === 0 ? VolumeX : Volume2, muted || volume === 0 ? t('pb.unmute') : t('pb.mute'), toggleMute, muted || volume === 0)}
              </div>
            </>
          )}
        </div>
      </header>

      <div className="np-body">
        <div className={cls('np-main', lyricsTab && !serverless && 'has-lyrics')}>
          <div className="np-col">
            <div className={cls('np-artwrap', slotOn && 'is-video', !slotOn && hasArt && 'has-art', !slotOn && !hasArt && 'no-art')}>
              {slotOn ? (
                <VideoSlot variant="full" />
              ) : hasArt ? (
                <>
                  <img key={shownTitle} className="np-art" src={art} alt={`${shownTitle} — ${shownArtist}`} draggable="false" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                  <div className="npv-viz" aria-hidden="true">
                    <Visualizer height={52} />
                  </div>
                </>
              ) : (
                <div className="np-art np-art--ph">
                  <CatPlaceholder size={190} />
                </div>
              )}
            </div>

            <div className="np-meta npv-meta">
              <div className="npv-titlerow">
                <div className="np-meta-text">
                  <h2 className="np-title" title={shownTitle} dir="auto">
                    {shownTitle}
                  </h2>
                  {track.titleAlt && track.titleAlt !== shownTitle && (
                    <span className="np-title-alt" dir="auto" data-testid="np-title-alt">
                      {track.titleAlt}
                    </span>
                  )}
                  <button
                    type="button"
                    className="np-artist np-artist-btn"
                    title={t('artist.open', { name: shownArtist })}
                    dir="auto"
                    onClick={() => {
                      setNowPlayingOpen(false);
                      openArtist(track.scArtist || track.artist);
                    }}
                  >
                    {shownArtist}
                  </button>
                  {track.artistAlt && track.artistAlt !== shownArtist && (
                    <span className="np-artist np-artist-alt" dir="auto" data-testid="np-artist-alt">
                      {track.artistAlt}
                    </span>
                  )}
                </div>
                <button type="button" className={cls('npv-heart', liked && 'is-liked')} onClick={() => toggleLike(track)} aria-label={liked ? t('np.unlike') : t('np.like')}>
                  <Heart size={24} fill={liked ? 'currentColor' : 'none'} />
                </button>
              </div>
              {(previewOnly || track.scStream || slotOn) && (
                <div className="npv-badges">
                  {previewOnly && (
                    <span className="badge-preview badge-preview--np" title={t('pb.preview30Hint')}>
                      {t('pb.preview30')}
                    </span>
                  )}
                  {track.scStream && (
                    <span className="npv-chip npv-chip--full" title={`${track.scStream.quality || ''} · ${track.scStream.license || ''}`}>
                      <Cloud size={13} /> {t('pb.fullTrack') || 'Full track'}
                    </span>
                  )}
                  {slotOn && (
                    <span className="npv-chip">
                      <Cloud size={13} /> {t('np.scChip')}
                    </span>
                  )}
                </div>
              )}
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

            <div className="np-progress npv-progress" dir="ltr">
              <Range className="range--seek" value={currentTime} max={total || 100} step={0.5} onChange={seek} ariaLabel={t('pb.seek')} disabled={!total} />
              <div className="np-times npv-times" dir="ltr">
                <span data-testid="np-elapsed">{formatTime(currentTime)}</span>
                <span data-testid="np-total">{formatTime(total)}</span>
              </div>
            </div>

            <div className="np-controls npv-controls">
              <button type="button" className={cls('icon-btn np-ctrl npv-shuffle', shuffle && 'is-active')} onClick={toggleShuffle} aria-label={shuffle ? t('pb.shuffleOn') : t('pb.shuffleOff')} title={shuffle ? t('pb.shuffleOn') : t('pb.shuffleOff')}>
                <Shuffle size={22} />
              </button>
              <button type="button" className="icon-btn np-ctrl npv-skip" onClick={prev} aria-label={t('pb.prev')} title={t('pb.prev')}>
                <SkipBack size={32} className="flip-rtl" fill="currentColor" />
              </button>
              <button type="button" className="play-btn play-btn--lg npv-play" onClick={togglePlay} aria-label={isPlaying ? t('pb.stop') : t('pb.play')} data-testid="np-play">
                {isPlaying ? <Pause size={28} fill="currentColor" /> : <Play size={28} fill="currentColor" className="flip-rtl npv-play-icon" />}
              </button>
              <button type="button" className="icon-btn np-ctrl npv-skip" onClick={next} aria-label={t('pb.next')} title={t('pb.next')}>
                <SkipForward size={32} className="flip-rtl" fill="currentColor" />
              </button>
              <button
                type="button"
                className={cls('icon-btn np-ctrl npv-repeat', repeat !== 'off' && 'is-active')}
                onClick={cycleRepeat}
                aria-label={repeat === 'off' ? t('pb.repeatOff') : repeat === 'all' ? t('pb.repeatAll') : t('pb.repeatOne')}
                title={repeat === 'off' ? t('pb.repeatOff') : repeat === 'all' ? t('pb.repeatAll') : t('pb.repeatOne')}
              >
                {repeat === 'one' ? <Repeat1 size={22} /> : <Repeat size={22} />}
              </button>
            </div>

            <div className="npv-actions">
              <button type="button" className={cls('npv-action', queueTab && 'is-on')} onClick={() => setQueueTab((v) => !v)} data-testid="np-queue-btn">
                <ListMusic size={18} />
                <span>
                  {t('np.queue')}
                  {upcoming > 0 ? ` (${num(upcoming)})` : ''}
                </span>
              </button>
              <button type="button" className="npv-action" onClick={() => setRemixTrack(track)} title={t('remix.title')} data-testid="np-remix-btn">
                <Sparkles size={18} />
                <span>{t('remix.menu')}</span>
              </button>
              {canToggleMode && (
                <button type="button" className={cls('npv-action', videoOn && 'is-on')} onClick={() => setMode(videoOn ? 'audio' : 'video')} title={videoOn ? t('pb.videoOn') : serverless ? t('sa.videoExternal') : t('pb.videoOff')} data-testid="np-video-btn">
                  {videoOn ? <Headphones size={18} /> : <Video size={18} />}
                  <span>{videoOn ? t('np.toAudio') : t('np.toVideo')}</span>
                </button>
              )}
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
