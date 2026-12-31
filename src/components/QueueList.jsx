import React from 'react';
import { X, ListMusic, Video, Radio, Cloud } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { num, formatTime, cls } from '../lib/utils.js';
import CatPlaceholder from './CatPlaceholder.jsx';

function ModeIcon({ mode, source }) {
  if (mode === 'video') return <Video size={12} />;
  if (mode === 'soundcloud' || source === 'soundcloud') return <Cloud size={12} />;
  return null;
}

/** The "Next up" list: current track + what plays next, with jump / remove. */
export default function QueueList({ onClose, compact = false }) {
  const p = usePlayer();
  const { queue, pos, jumpTo, removeAt, state, stopRadio, t } = p;
  const { isPlaying, mode, radio } = state;
  if (!queue.length) {
    return (
      <div className="queue-empty">
        <ListMusic size={28} />
        <p>{t('q.empty')}</p>
        <span>{t('q.emptyHint')}</span>
      </div>
    );
  }
  const current = queue[pos];
  const upcoming = [...queue.slice(pos + 1), ...queue.slice(0, pos)];
  return (
    <div className={cls('queue', compact && 'queue--compact')}>
      <div className="queue-head">
        <div className="queue-head-title">
          <ListMusic size={18} />
          <span>{t('q.title')}</span>
        </div>
        {onClose && (
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('c.close')}>
            <X size={18} />
          </button>
        )}
      </div>

      {radio && (
        <div className="queue-radio">
          <Radio size={14} />
          <span>{t('q.radioNotice')}</span>
          <button type="button" className="btn btn-ghost btn-mini" onClick={stopRadio}>
            {t('q.off')}
          </button>
        </div>
      )}

      {current && (
        <>
          <div className="queue-label">{t('q.now')}</div>
          <div className="queue-item is-current">
            <button type="button" className="queue-item-main" onClick={() => jumpTo(current.index)}>
              <span className="queue-art">{current.track.artwork ? <img src={current.track.artwork} alt="" /> : <CatPlaceholder size={40} />}</span>
              <span className="queue-text">
                <span className="queue-title">{current.track.title}</span>
                <span className="queue-artist">
                  <ModeIcon mode={mode} source={current.track.source} /> {current.track.artist}
                </span>
              </span>
            </button>
            {isPlaying && (
              <span className="eq eq-sm" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            )}
          </div>
        </>
      )}

      <div className="queue-label queue-label-row">
        <span>{t('q.next')}</span>
        <span className="queue-count">{upcoming.length ? t('c.songs', { n: num(upcoming.length) }) : radio ? t('q.finding') : t('q.endList')}</span>
      </div>
      {upcoming.length === 0 && !radio && <div className="queue-none">{t('q.noMore')}</div>}
      <div className="queue-list">
        {upcoming.map((item) => (
          <div className="queue-item" key={`${item.uid}-${item.index}`}>
            <button type="button" className="queue-item-main" onClick={() => jumpTo(item.index)} title={t('q.playThis')}>
              <span className="queue-art">{item.track.artwork ? <img src={item.track.artwork} alt="" loading="lazy" /> : <CatPlaceholder size={40} />}</span>
              <span className="queue-text">
                <span className="queue-title">{item.track.title}</span>
                <span className="queue-artist">{item.track.artist}</span>
              </span>
              <span className="queue-dur">{item.track.videoOnly ? t('row.videoTag') : formatTime(item.track.duration || 0)}</span>
            </button>
            <button type="button" className="icon-btn queue-remove" onClick={() => removeAt(item.index)} title={t('c.delete')} aria-label={t('q.remove', { title: item.track.title })}>
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
