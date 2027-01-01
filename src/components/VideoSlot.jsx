import React, { useEffect, useRef } from 'react';
import { Loader2, TriangleAlert, Headphones, RefreshCw } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';

/**
 * Placeholder that the real YouTube iframe / SoundCloud widget is glued onto (see PlayerProvider).
 * variant "full" sits in the now-playing view, "float" is the small player while browsing.
 */
export default function VideoSlot({ variant = 'full' }) {
  const p = usePlayer();
  const { registerSlot, state, currentTrack, t } = p;
  const { mode, video, sc } = state;
  const ref = useRef(null);
  useEffect(() => {
    registerSlot(ref.current);
    return () => registerSlot(null);
  }, [registerSlot, variant]);

  const on = (mode === 'video' && video.status === 'on') || (mode === 'soundcloud' && sc.status === 'on');
  const isLoading = (mode === 'video' && video.status === 'loading') || (mode === 'soundcloud' && sc.status === 'loading');
  const hasError = (mode === 'video' && !!video.error) || (mode === 'soundcloud' && sc.status === 'error');
  const waitText = mode === 'soundcloud' ? t('np.sc') + '…' : video.candidates?.length && video.index > 0 ? `${t('np.video')}…` : `${t('search.resolving')}`;

  return (
    <div ref={ref} className={`video-slot video-slot--${variant} ${on ? 'is-on' : ''} ${mode === 'soundcloud' ? 'is-sc' : ''}`}>
      {currentTrack?.artwork && <img className="video-slot-bg" src={currentTrack.artwork} alt="" draggable="false" />}
      {!on && !hasError && (
        <div className="video-slot-msg">
          <Loader2 size={24} className={isLoading ? 'spin' : ''} />
          <span>{waitText}</span>
        </div>
      )}
      {!on && hasError && (
        <div className="video-slot-msg video-slot-msg--err">
          <TriangleAlert size={24} />
          <span>{mode === 'soundcloud' ? t('t.scFail') : video.error && /timeout|unreachable|search_failed|yt-/.test(video.error) ? t('t.videoRelayDown') : t('t.videoNotEmbed')}</span>
          <div className="video-slot-actions">
            <button type="button" className="btn btn-ghost btn-mini" onClick={() => p.retryCurrent()}>
              <RefreshCw size={13} /> {t('c.retry')}
            </button>
            {mode === 'video' && currentTrack && !currentTrack.videoOnly && (
              <button type="button" className="btn btn-primary btn-mini" onClick={() => p.setMode('audio')}>
                <Headphones size={13} /> {t('np.toAudio')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
