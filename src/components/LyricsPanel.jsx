import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic2, Loader2 } from 'lucide-react';
import { getLyrics } from '../lib/api.js';
import { usePlayer } from '../lib/store.jsx';
import { cls } from '../lib/utils.js';

/** Synced lyrics (LRCLIB) with Persian translation for foreign songs. Hidden when no lyrics exist. */
export default function LyricsPanel({ track, currentTime = 0, onSeek, compact = false }) {
  const { t, lang } = usePlayer();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('idle');
  const listRef = useRef(null);
  const key = track ? `${track.artist || ''}|${track.title || ''}` : '';

  useEffect(() => {
    if (!track || !track.artist || !track.title) {
      setData(null);
      setStatus('none');
      return undefined;
    }
    let alive = true;
    setStatus('loading');
    setData(null);
    getLyrics({ artist: track.artist, title: track.title, duration: track.duration || 0 })
      .then((d) => {
        if (!alive) return;
        if (d?.found && Array.isArray(d.lines) && d.lines.length) {
          setData(d);
          setStatus('ok');
        } else {
          setData(null);
          setStatus('none');
        }
      })
      .catch(() => {
        if (!alive) return;
        setData(null);
        setStatus('none');
      });
    return () => {
      alive = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const lines = data?.lines || [];
  const synced = !!data?.synced;
  const activeIdx = useMemo(() => {
    if (!synced || !lines.length) return -1;
    let idx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (Number(lines[i].time) <= currentTime + 0.3) idx = i;
      else break;
    }
    return idx;
  }, [lines, currentTime, synced]);

  useEffect(() => {
    if (compact || activeIdx < 0) return;
    const box = listRef.current;
    if (!box) return;
    const el = box.querySelector(`[data-i="${activeIdx}"]`);
    if (!el) return;
    const top = el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2;
    try {
      box.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    } catch {
      box.scrollTop = Math.max(0, top);
    }
  }, [activeIdx, compact]);

  if (status === 'none' || status === 'idle') return null;
  if (status === 'loading') {
    return (
      <div className={cls('lyrics lyrics--wait', compact && 'lyrics--compact')}>
        <Loader2 size={16} className="spin" />
        <span>{t('ly.loading')}</span>
      </div>
    );
  }
  return (
    <section className={cls('lyrics', compact && 'lyrics--compact')} aria-label={t('ly.title')}>
      <div className="lyrics-head">
        <Mic2 size={15} className="ico-accent" />
        <span className="lyrics-title">{t('ly.title')}</span>
        {synced && <span className="lyrics-badge">{t('ly.synced')}</span>}
        {data?.translation && <span className="lyrics-badge lyrics-badge--tr">{lang === 'fa' ? t('ly.translated') : t('ly.translatedFa')}</span>}
        <span className="lyrics-src">{data?.source || 'LRCLIB'}</span>
      </div>
      <div className="lyrics-list" ref={listRef}>
        {lines.map((l, i) => (
          <button
            type="button"
            key={i}
            data-i={i}
            className={cls('lyric-line', i === activeIdx && 'is-active', synced && i < activeIdx && 'is-past')}
            onClick={() => synced && onSeek && l.time != null && onSeek(Number(l.time))}
            title={synced ? t('ly.jump') : undefined}
          >
            <span className="lyric-text" dir="auto">
              {l.text}
            </span>
            {l.tr && (
              <span className="lyric-tr" dir="rtl">
                {l.tr}
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
