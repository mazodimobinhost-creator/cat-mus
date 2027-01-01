import React, { useEffect, useMemo, useState } from 'react';
import { Play, Pause, Shuffle, Star, RefreshCw, User, Music2, ChevronLeft, ChevronRight } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { getArtistProfile } from '../lib/api.js';
import TrackRow from '../components/TrackRow.jsx';
import { num, cls, formatDateOnly } from '../lib/utils.js';

/** Artist Profile — entity page: avatar + name + followers, biography when available,
 *  popular tracks, albums, singles and collaborations (albums open the Album Details view). */
export default function Artist() {
  const p = usePlayer();
  const { artistName, t, playList, state, currentTrack, togglePlay, toggleFollow, isFollowed, serverless, openAlbum, localTracks } = p;
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ok | error
  const [reload, setReload] = useState(0);
  const [showAllTracks, setShowAllTracks] = useState(false);
  const [bioOpen, setBioOpen] = useState(false);

  // Local files by this artist (no server needed): artist pages built from the user's own files.
  const normName = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const localList = useMemo(() => localTracks.filter((tr) => tr && normName(tr.artist) === normName(artistName)), [localTracks, artistName]);
  const localProfile = useMemo(() => {
    if (!localList.length) return null;
    const albumMap = new Map();
    for (const tr of localList) {
      if (!tr.album || !tr.albumId) continue;
      if (!albumMap.has(tr.albumId)) albumMap.set(tr.albumId, { id: tr.albumId, title: tr.album, artist: tr.artist, artwork: tr.artwork || '', releaseDate: tr.releaseDate || null, type: 'album', source: 'local' });
    }
    return {
      id: `local:artist:${artistName}`,
      name: artistName,
      nameAlt: '',
      artwork: localList.find((tr) => tr.artwork)?.artwork || '',
      biography: null,
      popular: localList.slice(0, 10),
      tracks: localList,
      albums: [...albumMap.values()],
      singles: [],
      collaborations: [],
      local: true,
    };
  }, [localList, artistName]);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    setData(null);
    setShowAllTracks(false);
    setBioOpen(false);
    // Works with and without a server: getArtistProfile() uses the bundled catalog + iTunes
    // directly in the single-file build, and the merged server catalog when a server is set.
    getArtistProfile(artistName)
      .then((d) => {
        if (!alive) return;
        if (!d && localProfile) { setData(localProfile); setStatus('ok'); return; }
        const remoteTracks = Array.isArray(d?.tracks) ? d.tracks : [];
        const remoteAlbums = Array.isArray(d?.albums) ? d.albums : [];
        const tracksMerged = [...localList, ...remoteTracks].filter((tr, i, arr) => arr.findIndex((x) => x.id === tr.id) === i);
        const albumsMerged = [...(localProfile?.albums || []), ...remoteAlbums].filter((al, i, arr) => arr.findIndex((x) => x.id === al.id) === i);
        setData({
          id: d?.id || '',
          name: d?.name || artistName,
          nameAlt: d?.nameAlt || '',
          artwork: d?.artwork || localProfile?.artwork || '',
          biography: d?.biography || null,
          popular: Array.isArray(d?.popular) ? d.popular : [],
          tracks: tracksMerged,
          albums: albumsMerged,
          singles: Array.isArray(d?.singles) ? d.singles : [],
          collaborations: Array.isArray(d?.collaborations) ? d.collaborations : [],
        });
        setStatus('ok');
      })
      .catch(() => {
        if (!alive) return;
        if (localProfile) {
          setData(localProfile);
          setStatus('ok');
          return;
        }
        setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [artistName, reload, localProfile, localList, serverless]);

  const tracks = data?.tracks || [];
  // Local files by this artist come first in the list, then the catalog's popular tracks.
  const localIds = new Set(localList.map((tr) => tr.id));
  const remotePopular = (data?.popular?.length ? data.popular : tracks).filter((tr) => !localIds.has(tr.id));
  const popular = [...localList, ...remotePopular].slice(0, Math.max(10, localList.length));
  const albums = data?.albums || [];
  const singles = data?.singles || [];
  const collabs = data?.collaborations || [];
  const displayName = data?.name || artistName;
  const label = displayName;
  const isCurrentList = !!currentTrack && state.label === label;
  const followed = isFollowed(displayName);
  const artwork = data?.artwork || tracks.find((tr) => tr.artwork)?.artwork || '';
  const yearOf = (d) => (d ? String(d).slice(0, 4) : '');

  return (
    <div className="page artist-page ar3">
      <header className="page-hero artist-hero ar3-hero">
        <div className="ar3-top">
          <button type="button" className="icon-btn ar3-back" onClick={() => p.navigate('home')} aria-label={t('top.back')}>
            <ChevronLeft size={24} className="flip-rtl" />
          </button>
        </div>
        <div className="artist-head ar3-head">
          <div className={cls('artist-avatar ar3-avatar', artwork && 'has-art')}>
            {artwork ? <img src={artwork} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <User size={52} />}
          </div>
          <div className="artist-info ar3-info">
            <span className="kicker">
              <Music2 size={13} /> {t('artist.kicker')}
            </span>
            <h1 className="artist-name" dir="auto">{displayName}</h1>
            {data?.nameAlt && data.nameAlt !== displayName && (
              <p className="ar3-name-alt" dir="auto" data-testid="artist-name-alt">
                {data.nameAlt}
              </p>
            )}
            <p className="coll-meta">
              {status === 'ok' ? `${t('c.songs', { n: num(tracks.length) })}${albums.length ? ` · ${num(albums.length)} ${t('artist.albums')}` : ''}` : t('search.resolving')}
            </p>
            <div className="hero-actions ar3-actions">
              <button
                type="button"
                className="btn btn-primary btn-round-play"
                disabled={!tracks.length}
                onClick={() => (isCurrentList ? togglePlay() : playList(tracks, 0, { label }))}
              >
                {isCurrentList && state.isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="flip-rtl" />}
                {isCurrentList && state.isPlaying ? t('c.pause') : t('c.play')}
              </button>
              <button type="button" className="btn btn-ghost" disabled={!tracks.length} onClick={() => playList(tracks, 0, { label, shuffle: true })}>
                <Shuffle size={16} /> {t('home.shuffle')}
              </button>
              <button type="button" className={cls('btn btn-ghost', followed && 'is-on')} onClick={() => toggleFollow(displayName, artwork)}>
                <Star size={16} fill={followed ? 'currentColor' : 'none'} /> {followed ? t('np.following') : t('np.follow')}
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="page-body">
        {status === 'loading' && (
          <div className="sk-list" aria-busy="true" aria-label={t('search.resolving')}>
            {Array.from({ length: 10 }).map((_, i) => (
              <div className="sk-row" key={i}>
                <span className="sk sk-art" />
                <span className="sk-lines">
                  <span className="sk sk-line" style={{ width: `${54 + ((i * 13) % 32)}%` }} />
                  <span className="sk sk-line sk-line--sm" style={{ width: `${26 + ((i * 9) % 22)}%` }} />
                </span>
              </div>
            ))}
          </div>
        )}
        {status === 'error' && (
          <div className="state-box">
            <span>{t('artist.failed')}</span>
            <button type="button" className="btn btn-ghost btn-mini" onClick={() => setReload((r) => r + 1)}>
              <RefreshCw size={13} /> {t('search.retry')}
            </button>
          </div>
        )}
        {status === 'ok' && tracks.length === 0 && albums.length === 0 && (
          <div className="state-box">
            <strong>{t('artist.empty', { name: displayName })}</strong>
            <span>{t('artist.emptyHint')}</span>
          </div>
        )}

        {status === 'ok' && data?.biography?.text && (
          <section className="sec ar3-bio">
            <p className="ar3-bio-text">{bioOpen || data.biography.text.length < 260 ? data.biography.text : `${data.biography.text.slice(0, 260)}…`}</p>
            {data.biography.text.length >= 260 && (
              <button type="button" className="ar3-bio-more" onClick={() => setBioOpen((v) => !v)}>
                {bioOpen ? t('artist.less') : t('artist.more')}
              </button>
            )}
          </section>
        )}

        {status === 'ok' && popular.length > 0 && (
          <section className="sec">
            <div className="sec-head">
              <h2>{t('artist.popular')}</h2>
            </div>
            <div className="track-list">
              {(showAllTracks ? tracks : popular).map((tr, i) => (
                <TrackRow key={`${tr.id}-${i}`} track={tr} index={i} list={showAllTracks ? tracks : popular} listLabel={label} />
              ))}
            </div>
            {tracks.length > popular.length && (
              <div className="see-all-row">
                <button type="button" className="btn btn-ghost btn-mini see-all-btn" onClick={() => setShowAllTracks((v) => !v)}>
                  {showAllTracks ? t('artist.less') : `${t('search.seeAll', { n: num(tracks.length) })}`}
                </button>
              </div>
            )}
          </section>
        )}

        {status === 'ok' && albums.length > 0 && (
          <section className="sec">
            <div className="sec-head">
              <h2>{t('artist.albums')}</h2>
              <span className="sec-hint">{num(albums.length)}</span>
            </div>
            <div className="ar3-albums">
              {albums.map((al) => (
                <button key={al.id} type="button" className="ar3-album" onClick={() => openAlbum(al.id)} data-testid="artist-album">
                  <span className="ar3-album-art">{al.artwork ? <img src={al.artwork} alt="" loading="lazy" /> : <ChevronRight size={26} />}</span>
                  <span className="ar3-album-title" dir="auto">{al.title}</span>
                  <span className="ar3-album-sub">{[yearOf(al.releaseDate), al.type === 'single' ? t('album.single') : t('album.album')].filter(Boolean).join(' · ')}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {status === 'ok' && singles.length > 0 && (
          <section className="sec">
            <div className="sec-head">
              <h2>{t('artist.singles')}</h2>
              <span className="sec-hint">{num(singles.length)}</span>
            </div>
            <div className="ar3-albums">
              {singles.slice(0, 20).map((al) => (
                <button key={al.id} type="button" className="ar3-album" onClick={() => openAlbum(al.id)}>
                  <span className="ar3-album-art">{al.artwork ? <img src={al.artwork} alt="" loading="lazy" /> : <ChevronRight size={26} />}</span>
                  <span className="ar3-album-title" dir="auto">{al.title}</span>
                  <span className="ar3-album-sub">{yearOf(al.releaseDate) || t('album.single')}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {status === 'ok' && collabs.length > 0 && (
          <section className="sec">
            <div className="sec-head">
              <h2>{t('artist.collabs')}</h2>
            </div>
            <div className="track-list">
              {collabs.map((tr, i) => (
                <TrackRow key={`${tr.id}-c${i}`} track={tr} index={i} list={collabs} listLabel={label} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
