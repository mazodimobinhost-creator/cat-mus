import React, { useState } from 'react';
import { Play, Pause, Shuffle, Radio, Trash2, Pencil, Check, X, Heart, ListMusic, ArrowRight } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import TrackRow from '../components/TrackRow.jsx';
import { num, cls, heroBg } from '../lib/utils.js';

/** Opens a playlist, or a "collection" page (mood / trending / new / liked / recent). */
export default function PlaylistView() {
  const p = usePlayer();
  const { t, serverless, playlists, playlistId, navigate, playList, removeFromPlaylist, renamePlaylist, deletePlaylist, startRadio, stopRadio, state, currentTrack } = p;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);

  const playlist = playlists.find((pl) => pl.id === playlistId);
  if (!playlist) {
    return (
      <div className="page">
        <div className="page-body">
          <div className="state-box state-box--page">
            <ListMusic size={30} />
            <strong>{t('pl.notFound')}</strong>
            <button type="button" className="btn btn-primary btn-mini" onClick={() => navigate('library')}>
              {t('pl.backLib')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const tracks = playlist.tracks || [];
  const label = playlist.name;
  const isCurrentList = currentTrack && state.label === label;
  const startEdit = () => {
    setName(playlist.name);
    setEditing(true);
  };
  const saveName = (e) => {
    e?.preventDefault();
    renamePlaylist(playlist.id, name);
    setEditing(false);
  };
  const covers = tracks.slice(0, 4).filter((tr) => tr.artwork);
  const heroSeed = `${playlist.id}|${playlist.name}`;

  return (
    <div className="page">
      <header className="page-hero coll-hero" style={{ background: heroBg(heroSeed) }}>
        <div className="coll-cover pl-cover--big">
          {tracks.length >= 1 && covers.length > 0 ? (
            covers.length >= 4 ? (
              <span className="pl-collage">
                {[0, 1, 2, 3].map((i) => (tracks[i]?.artwork ? <img key={i} src={tracks[i].artwork} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <span key={i} className="pl-cover-empty" />))}
              </span>
            ) : (
              <img src={covers[0]} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
            )
          ) : (
            <span className="coll-cover-ph">
              <ListMusic size={48} />
            </span>
          )}
        </div>
        <div className="coll-info">
          <span className="kicker">{t('pl.kind')}</span>
          {editing ? (
            <form className="pl-rename" onSubmit={saveName}>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label={t('pl.renameTitle')} autoFocus />
              <button type="submit" className="icon-btn" aria-label={t('c.save')} title={t('c.save')}>
                <Check size={18} />
              </button>
              <button type="button" className="icon-btn" onClick={() => setEditing(false)} aria-label={t('c.cancel')} title={t('c.cancel')}>
                <X size={18} />
              </button>
            </form>
          ) : (
            <h1 className="coll-title" dir="auto">
              {playlist.name}
            </h1>
          )}
          <p className="coll-meta">{t('c.songs', { n: num(tracks.length) })}</p>
          <div className="hero-actions pl3-actions">
            <div className="pl3-rounds">
              <button type="button" className="pl3-round" disabled={!tracks.length} onClick={() => playList(tracks, 0, { label, shuffle: true })} title={t('home.shuffle')} aria-label={t('home.shuffle')}>
                <Shuffle size={18} />
              </button>
              {!serverless && tracks.length > 1 && (
                <button type="button" className={cls('pl3-round', state.radio && isCurrentList && 'is-on')} onClick={() => (state.radio && isCurrentList ? stopRadio() : startRadio(tracks, 0, label))} title={t('pb.radio')} aria-label={t('pb.radio')}>
                  <Radio size={18} />
                </button>
              )}
              <button type="button" className="pl3-round" onClick={startEdit} title={t('pl.rename')} aria-label={t('pl.rename')}>
                <Pencil size={17} />
              </button>
              {!confirmDel ? (
                <button type="button" className="pl3-round" onClick={() => setConfirmDel(true)} title={t('pl.delete')} aria-label={t('pl.delete')}>
                  <Trash2 size={17} />
                </button>
              ) : (
                <span className="pl-confirm">
                  <button type="button" className="btn btn-danger btn-mini" onClick={() => { deletePlaylist(playlist.id); navigate('library'); }}>
                    {t('pl.yesDelete')}
                  </button>
                  <button type="button" className="btn btn-ghost btn-mini" onClick={() => setConfirmDel(false)}>
                    {t('c.cancel')}
                  </button>
                </span>
              )}
            </div>
            <button type="button" className="play-btn play-btn--lg pl3-play" disabled={!tracks.length} onClick={() => (isCurrentList ? p.togglePlay() : playList(tracks, 0, { label }))} aria-label={isCurrentList && state.isPlaying ? t('c.pause') : t('c.play')}>
              {isCurrentList && state.isPlaying ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" className="flip-rtl" />}
            </button>
          </div>
        </div>
      </header>

      <div className="page-body">
        {tracks.length === 0 ? (
          <div className="state-box">
            <ListMusic size={26} />
            <strong>{t('pl.noSongs')}</strong>
            <span>{t('pl.emptyHint')}</span>
            <button type="button" className="btn btn-primary btn-mini" onClick={() => navigate('search')}>
              <ArrowRight size={14} className="flip-rtl" /> {t('pl.goSearch')}
            </button>
          </div>
        ) : (
          <div className="track-list">
            <div className="list-head">
              <span className="lh-index">#</span>
              <span>{t('search.tabSongs')}</span>
              <span className="lh-album">{t('card.radioTitle')}</span>
              <span className="lh-source" />
              <span className="lh-dur">⏱</span>
              <span />
            </div>
            {tracks.map((tr, i) => (
              <TrackRow key={`${tr.id}-${i}`} track={tr} index={i} list={tracks} listLabel={label} onRemove={(track) => removeFromPlaylist(playlist.id, track.id)} removeTitle={t('pl.removedFrom')} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
