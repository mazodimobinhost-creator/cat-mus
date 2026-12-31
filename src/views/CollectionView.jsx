import React from 'react';
import { Play, Pause, Shuffle, Radio, Heart, TrendingUp, Sparkles, Clock, ListMusic, ArrowRight } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import TrackRow from '../components/TrackRow.jsx';
import { num, cls, heroBg } from '../lib/utils.js';

/** Generic collection page: moods, trending, new releases, liked songs, recently played. */
export default function CollectionView() {
  const p = usePlayer();
  const { t, serverless, collection, navigate, playList, startRadio, stopRadio, state, currentTrack } = p;

  if (!collection || !collection.title) {
    return (
      <div className="page">
        <div className="page-body">
          <div className="state-box state-box--page">
            <ListMusic size={30} />
            <strong>{t('col.notFound')}</strong>
            <button type="button" className="btn btn-primary btn-mini" onClick={() => navigate('home')}>
              {t('col.backHome')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const tracks = collection.tracks || [];
  const label = collection.label || collection.title;
  const kind = collection.kind || 'collection';
  const isCurrentList = currentTrack && state.label === label;
  const kindKey = kind === 'mood' ? 'col.kindMood' : kind === 'trend' ? 'col.kindTrend' : kind === 'mix' ? 'col.kindMix' : kind === 'liked' ? 'home.liked' : kind === 'new' ? 'home.new' : kind === 'recent' ? 'home.recent' : 'search.title';
  const heroSeed = `${collection.title}|${collection.subtitle || ''}`;
  const bg = collection.colors?.length >= 2 ? `linear-gradient(180deg, ${collection.colors[0]} 0%, ${collection.colors[1]} 45%, var(--bg) 100%)` : heroBg(heroSeed);

  const CoverIcon = kind === 'liked' ? Heart : kind === 'trend' ? TrendingUp : kind === 'recent' ? Clock : Sparkles;
  const coverImgs = (collection.covers || []).slice(0, 4).filter(Boolean);

  return (
    <div className="page">
      <header className="page-hero coll-hero" style={{ background: bg }}>
        <div className={cls('coll-cover', kind === 'liked' && 'coll-cover--liked')}>
          {kind === 'liked' ? (
            <Heart size={54} fill="currentColor" />
          ) : coverImgs.length >= 4 ? (
            <span className="pl-collage">
              {coverImgs.map((src, i) => (
                <img key={i} src={src} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
              ))}
            </span>
          ) : coverImgs.length > 0 ? (
            <img src={coverImgs[0]} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
          ) : collection.cover ? (
            <img src={collection.cover} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
          ) : (
            <span className="coll-cover-ph">
              <CoverIcon size={48} />
            </span>
          )}
        </div>
        <div className="coll-info">
          <span className="kicker">{t(kindKey)}</span>
          <h1 className="coll-title" dir="auto">{collection.title}</h1>
          {collection.subtitle && <p className="coll-sub">{collection.subtitle}</p>}
          <p className="coll-meta">{t('c.songs', { n: num(tracks.length) })}</p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary" disabled={!tracks.length} onClick={() => (isCurrentList ? p.togglePlay() : playList(tracks, 0, { label }))}>
              {isCurrentList && state.isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="flip-rtl" />}
              {isCurrentList && state.isPlaying ? t('c.pause') : t('c.play')}
            </button>
            <button type="button" className="btn btn-ghost" disabled={!tracks.length} onClick={() => playList(tracks, 0, { label, shuffle: true })}>
              <Shuffle size={16} /> {t('home.shuffle')}
            </button>
            {!serverless && tracks.length > 1 && (
              <button type="button" className={cls('btn btn-ghost', state.radio && isCurrentList && 'is-on')} onClick={() => (state.radio && isCurrentList ? stopRadio() : startRadio(tracks, 0, label))}>
                <Radio size={16} /> {state.radio && isCurrentList ? t('pb.radioOn') : t('pb.radio')}
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="page-body">
        {tracks.length === 0 ? (
          <div className="state-box">
            <ListMusic size={26} />
            <strong>{t('col.empty')}</strong>
            <button type="button" className="btn btn-primary btn-mini" onClick={() => navigate('search')}>
              <ArrowRight size={14} className="flip-rtl" /> {t('nav.search')}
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
              <TrackRow key={`${tr.id}-${i}`} track={tr} index={i} list={tracks} listLabel={label} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
