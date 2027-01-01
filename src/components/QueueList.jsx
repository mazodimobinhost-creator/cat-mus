import React, { useState } from 'react';
import { X, ListMusic, Video, Radio, Cloud, MoreHorizontal, Play, Trash2 } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { num, formatTime, cls } from '../lib/utils.js';
import CatPlaceholder from './CatPlaceholder.jsx';

function ModeIcon({ mode, source }) {
  if (mode === 'video') return <Video size={12} />;
  if (mode === 'soundcloud' || source === 'soundcloud') return <Cloud size={12} />;
  return null;
}

/** Queue — Spotify-iOS mockup: "Queue" title, "Now Playing" in green, rows with 44px covers,
 *  grey "artist - album" line, three-dot menus, "Clear Queue" pill at the bottom. */
export default function QueueList({ onClose, compact = false }) {
  const p = usePlayer();
  const { queue, pos, jumpTo, removeAt, state, stopRadio, clearQueue, t } = p;
  const { isPlaying, mode, radio } = state;
  const [menuFor, setMenuFor] = useState(null);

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
  const subLine = (tr) => [tr.scArtist || tr.artist, tr.scTitle ? '' : tr.album && tr.album !== 'SoundCloud' ? tr.album : ''].filter(Boolean).join(' - ');

  return (
    <div className={cls('queue q3', compact && 'queue--compact')}>
      <div className="queue-head">
        <div className="queue-head-title">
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
          <div className="queue-label queue-label--now">{t('q.now')}</div>
          <div className="queue-item is-current">
            <button type="button" className="queue-item-main" onClick={() => jumpTo(current.index)}>
              <span className="queue-art">{current.track.artwork ? <img src={current.track.artwork} alt="" /> : <CatPlaceholder size={44} />}</span>
              <span className="queue-text">
                <span className="queue-title" dir="auto">{current.track.scTitle || current.track.title}</span>
                <span className="queue-artist" dir="auto">
                  <ModeIcon mode={mode} source={current.track.source} /> {subLine(current.track)}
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
              <span className="queue-art">{item.track.artwork ? <img src={item.track.artwork} alt="" loading="lazy" /> : <CatPlaceholder size={44} />}</span>
              <span className="queue-text">
                <span className="queue-title" dir="auto">{item.track.scTitle || item.track.title}</span>
                <span className="queue-artist" dir="auto">{subLine(item.track)}</span>
              </span>
              <span className="queue-dur">{item.track.videoOnly ? t('row.videoTag') : formatTime(item.track.duration || 0)}</span>
            </button>
            <div className="q3-menu-wrap">
              <button type="button" className="icon-btn q3-more" onClick={() => setMenuFor(menuFor === item.uid ? null : item.uid)} aria-label={t('q.menu')} title={t('q.menu')} aria-expanded={menuFor === item.uid}>
                <MoreHorizontal size={18} />
              </button>
              {menuFor === item.uid && (
                <div className="q3-menu" role="menu">
                  <button type="button" role="menuitem" onClick={() => { jumpTo(item.index); setMenuFor(null); }}>
                    <Play size={14} /> {t('q.play')}
                  </button>
                  <button type="button" role="menuitem" onClick={() => { removeAt(item.index); setMenuFor(null); }}>
                    <Trash2 size={14} /> {t('q.removeOne')}
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="q3-foot">
        <button type="button" className="q3-clear" onClick={clearQueue}>
          {t('q.clear')}
        </button>
      </div>
    </div>
  );
}
