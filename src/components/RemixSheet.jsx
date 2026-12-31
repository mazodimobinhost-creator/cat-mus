import React, { useEffect, useState } from 'react';
import { X, Sparkles, RefreshCw } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { searchRemixes } from '../lib/api.js';
import TrackRow from './TrackRow.jsx';
import { num } from '../lib/utils.js';

/** "ریمیکس‌ها" sheet: remix versions of one track, played in place. */
export default function RemixSheet() {
  const p = usePlayer();
  const { remixTrack, setRemixTrack, t } = p;
  const [tracks, setTracks] = useState([]);
  const [status, setStatus] = useState('idle'); // idle | loading | ok | error
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!remixTrack) return undefined;
    const onKey = (e) => e.key === 'Escape' && setRemixTrack(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [remixTrack, setRemixTrack]);

  useEffect(() => {
    if (!remixTrack) return undefined;
    let alive = true;
    setStatus('loading');
    setTracks([]);
    const q = `${remixTrack.title || ''} ${remixTrack.artist || ''}`.trim();
    searchRemixes(q)
      .then((d) => {
        if (!alive) return;
        setTracks(Array.isArray(d) ? d : d?.tracks || []);
        setStatus('ok');
      })
      .catch(() => {
        if (!alive) return;
        setTracks([]);
        setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [remixTrack, reload]);

  if (!remixTrack) return null;
  const label = t('remix.label', { title: remixTrack.title || '' });

  return (
    <div className="modal-backdrop remix-backdrop" onPointerDown={(e) => e.target === e.currentTarget && setRemixTrack(null)}>
      <div className="modal remix-sheet" role="dialog" aria-modal="true" aria-label={t('remix.title')}>
        <div className="modal-head remix-head">
          <div className="remix-head-text">
            <h3>
              <Sparkles size={17} className="ico-accent" /> {t('remix.title')}
            </h3>
            <p className="remix-sub" dir="auto">
              {remixTrack.title} — {remixTrack.artist}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={() => setRemixTrack(null)} aria-label={t('c.close')}>
            <X size={18} />
          </button>
        </div>

        <div className="remix-body">
          {status === 'loading' && (
            <div className="sk-list" aria-busy="true" aria-label={t('search.resolving')}>
              {Array.from({ length: 6 }).map((_, i) => (
                <div className="sk-row" key={i}>
                  <span className="sk sk-art" />
                  <span className="sk-lines">
                    <span className="sk sk-line" style={{ width: `${52 + ((i * 11) % 34)}%` }} />
                    <span className="sk sk-line sk-line--sm" style={{ width: `${24 + ((i * 7) % 20)}%` }} />
                  </span>
                </div>
              ))}
            </div>
          )}
          {status === 'error' && (
            <div className="state-box">
              <span>{t('search.remixFailed')}</span>
              <button type="button" className="btn btn-ghost btn-mini" onClick={() => setReload((r) => r + 1)}>
                <RefreshCw size={13} /> {t('search.retry')}
              </button>
            </div>
          )}
          {status === 'ok' && tracks.length === 0 && (
            <div className="state-box">
              <strong>{t('search.remixEmpty', { q: remixTrack.title })}</strong>
              <span>{t('search.remixEmptyHint')}</span>
            </div>
          )}
          {status === 'ok' && tracks.length > 0 && (
            <>
              <p className="remix-count">{t('c.songs', { n: num(tracks.length) })}</p>
              <div className="track-list remix-list">
                {tracks.map((tr, i) => (
                  <TrackRow key={`${tr.id}-${i}`} track={tr} index={i} list={tracks} listLabel={label} />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
