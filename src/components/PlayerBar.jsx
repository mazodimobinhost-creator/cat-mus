import React from 'react';
import { Play, Pause, SkipBack, SkipForward, Shuffle, Repeat, Repeat1, Heart, ListMusic, Volume2, VolumeX, Video, Radio, Cloud, Headphones, Youtube, Speaker } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { formatTime, num, cls, expandNowPlaying } from '../lib/utils.js';
import Range from './Range.jsx';
import CatPlaceholder from './CatPlaceholder.jsx';

function PlayButton({ size = 'md' }) {
  const { state, togglePlay, t } = usePlayer();
  const { isPlaying } = state;
  return (
    <button
      type="button"
      className={`play-btn play-btn--${size}`}
      onClick={togglePlay}
      aria-label={isPlaying ? t('pb.stop') : t('pb.play')}
      title={isPlaying ? t('pb.stopSpace') : t('pb.playSpace')}
    >
      {isPlaying ? <Pause size={size === 'lg' ? 26 : 18} fill="currentColor" /> : <Play size={size === 'lg' ? 26 : 18} fill="currentColor" className="flip-rtl" />}
    </button>
  );
}

function RepeatButton({ big = false }) {
  const { state, cycleRepeat, t } = usePlayer();
  const { repeat } = state;
  const Icon = repeat === 'one' ? Repeat1 : Repeat;
  const title = repeat === 'off' ? t('pb.repeatOff') : repeat === 'all' ? t('pb.repeatAll') : t('pb.repeatOne');
  return (
    <button type="button" className={cls('icon-btn ctrl-btn', big && 'ctrl-btn--big', repeat !== 'off' && 'is-active')} onClick={cycleRepeat} title={title} aria-label={title}>
      <Icon size={big ? 22 : 18} />
      {repeat !== 'off' && <span className="active-dot" />}
    </button>
  );
}

function ShuffleButton({ big = false }) {
  const { state, toggleShuffle, t } = usePlayer();
  const { shuffle } = state;
  const title = shuffle ? t('pb.shuffleOn') : t('pb.shuffleOff');
  return (
    <button type="button" className={cls('icon-btn ctrl-btn', big && 'ctrl-btn--big', shuffle && 'is-active')} onClick={toggleShuffle} title={title} aria-label={title}>
      <Shuffle size={big ? 22 : 18} />
      {shuffle && <span className="active-dot" />}
    </button>
  );
}

function VideoToggleButton() {
  const { state, setMode, currentTrack, t, serverless } = usePlayer();
  const { mode } = state;
  if (!currentTrack) return null;
  if (currentTrack.source === 'soundcloud' || currentTrack.source === 'local' || currentTrack.videoOnly) return null;
  const on = mode === 'video';
  return (
    <button
      type="button"
      className={cls('icon-btn ctrl-btn', on && 'is-active')}
      onClick={() => setMode(on ? 'audio' : 'video')}
      title={on ? t('pb.videoOn') : serverless ? t('sa.videoExternal') : t('pb.videoOff')}
      aria-label={on ? t('pb.videoOn') : t('pb.videoOff')}
    >
      {on ? <Headphones size={18} /> : <Video size={18} />}
    </button>
  );
}

function RadioButton() {
  const { state, queue, pos, startRadio, stopRadio, t } = usePlayer();
  if (queue.length < 1) return null;
  const on = state.radio;
  return (
    <button
      type="button"
      className={cls('icon-btn ctrl-btn', on && 'is-active')}
      onClick={() => (on ? stopRadio() : startRadio(queue.map((q) => q.track), pos, t('pb.radio')))}
      title={on ? t('pb.radioOn') : t('pb.radioOff')}
      aria-label={on ? t('pb.radioOn') : t('pb.radio')}
    >
      <Radio size={18} />
      {on && <span className="active-dot" />}
    </button>
  );
}

export default function PlayerBar() {
  const p = usePlayer();
  const { state, currentTrack: track, setVolume, toggleMute, seek, next, prev, toggleLike, isLiked, setNowPlayingOpen, queueOpen, setQueueOpen, queue, pos, t, previewOnly } = p;
  const { isPlaying, currentTime, duration, volume, muted, mode } = state;
  if (!track) return null;

  const liked = isLiked(track.id);
  const total = duration || track.duration || 0;
  const pct = total > 0 ? Math.min(100, (currentTime / total) * 100) : 0;
  const upcoming = Math.max(0, queue.length - pos - 1);
  const isVideoOnly = track.source === 'youtube' || !!track.videoOnly;
  const isSc = track.source === 'soundcloud' || mode === 'soundcloud';

  return (
    <>
      {/* ---------- Desktop / tablet full player bar ---------- */}
      <footer className="playerbar" aria-label={t('pb.player')}>
        <div className="pb-left">
          <button type="button" className="pb-art" onClick={(e) => expandNowPlaying(e.currentTarget.querySelector('img'), () => setNowPlayingOpen(true))} title={t('pb.showNp')} aria-label={t('pb.openNp')}>
            {track.artwork ? <img src={track.artwork} alt="" /> : <CatPlaceholder size={56} />}
            {mode === 'video' && (
              <span className="pb-art-video">
                <Video size={12} />
              </span>
            )}
            {isSc && (
              <span className="pb-art-video pb-art-sc">
                <Cloud size={12} />
              </span>
            )}
          </button>
          <div className="pb-meta">
            <div className="pb-title" title={track.title} dir="auto">
              {track.title}
            </div>
            <div className="pb-artist" title={track.artist}>
              <span dir="auto">{track.artist}</span>
              {track.quality === 'high' && track.preview && !isVideoOnly && (
                <span className="badge-hq badge-hq--sm" title={t('card.hqTitle')}>
                  HQ
                </span>
              )}
              {isVideoOnly && mode === 'video' && (
                <span className="pb-src" title={t('pb.ytTitle')}>
                  <Youtube size={12} />
                </span>
              )}
            </div>
            {previewOnly && (
              <span className="badge-preview" title={t('pb.preview30Hint')}>
                {t('pb.preview30')}
              </span>
            )}
          </div>
          <button type="button" className={cls('icon-btn pb-like', liked && 'is-liked')} onClick={() => toggleLike(track)} title={liked ? t('row.unlike') : t('row.like')} aria-label={liked ? t('row.unlike') : t('row.like')}>
            <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
          </button>
        </div>

        <div className="pb-center">
          <div className="pb-controls">
            <ShuffleButton />
            <button type="button" className="icon-btn ctrl-btn" onClick={prev} title={t('pb.prev')} aria-label={t('pb.prev')}>
              <SkipBack size={19} className="flip-rtl" fill="currentColor" />
            </button>
            <PlayButton />
            <button type="button" className="icon-btn ctrl-btn" onClick={next} title={t('pb.next')} aria-label={t('pb.next')}>
              <SkipForward size={19} className="flip-rtl" fill="currentColor" />
            </button>
            <RepeatButton />
          </div>
          <div className="pb-progress">
            <span className="pb-time">{formatTime(currentTime)}</span>
            <Range className="range--seek" value={currentTime} max={total} step={0.5} onChange={seek} ariaLabel={t('pb.seek')} disabled={!total} />
            <span className="pb-time">{formatTime(total)}</span>
          </div>
        </div>

        <div className="pb-right">
          <RadioButton />
          <VideoToggleButton />
          <button type="button" className={cls('icon-btn ctrl-btn', queueOpen && 'is-active')} onClick={() => setQueueOpen((v) => !v)} title={t('pb.queue')} aria-label={t('pb.queue')}>
            <ListMusic size={18} />
            {upcoming > 0 && <span className="queue-badge">{num(upcoming)}</span>}
          </button>
          <span className="icon-btn ctrl-btn pb-device" title={t('pb.deviceTitle')} aria-hidden="true">
            <Speaker size={17} />
          </span>
          <div className="pb-volume">
            <button type="button" className="icon-btn" onClick={toggleMute} title={muted ? t('pb.unmute') : t('pb.mute')} aria-label={muted ? t('pb.unmute') : t('pb.mute')}>
              {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <Range className="range--vol" value={muted ? 0 : volume * 100} max={100} step={1} onChange={(v) => setVolume(v / 100)} ariaLabel={t('pb.volume')} />
          </div>
        </div>
      </footer>

      {/* ---------- Mobile mini player ---------- */}
      <div className={cls('miniplayer', isPlaying && 'is-playing')} aria-label={t('pb.mini')}>
        <div className="mini-progress" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </div>
        <button type="button" className="mini-info" onClick={(e) => expandNowPlaying(e.currentTarget.querySelector('.mini-art img'), () => setNowPlayingOpen(true))} aria-label={t('pb.openNp')}>
          <span className="mini-art">{track.artwork ? <img src={track.artwork} alt="" /> : <CatPlaceholder size={40} />}</span>
          <span className="mini-text">
            <span className="mini-title">{track.title}</span>
            <span className="mini-artist">
              {mode === 'video' && <Video size={11} />} {isSc && <Cloud size={11} />} {track.artist}
              {previewOnly && <span className="mini-prev">{t('pb.preview30')}</span>}
            </span>
          </span>
        </button>
        <button type="button" className={cls('icon-btn mini-btn', liked && 'is-liked')} onClick={() => toggleLike(track)} aria-label={liked ? t('row.unlike') : t('row.like')}>
          <Heart size={20} fill={liked ? 'currentColor' : 'none'} />
        </button>
        <button type="button" className="icon-btn mini-btn mini-play" onClick={p.togglePlay} aria-label={isPlaying ? t('pb.stop') : t('pb.play')}>
          {isPlaying ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" className="flip-rtl" />}
        </button>
        <button type="button" className="icon-btn mini-btn" onClick={next} aria-label={t('pb.next')} title={t('pb.next')}>
          <SkipForward size={22} fill="currentColor" className="flip-rtl" />
        </button>
      </div>
    </>
  );
}
