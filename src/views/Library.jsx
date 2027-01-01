import React, { useMemo, useRef, useState } from 'react';
import { Play, Trash2, Heart, Clock, Star, Upload, Music, ListMusic, HardDrive, X, Search as SearchIcon, Plus, Mic2 } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import TrackRow from '../components/TrackRow.jsx';
import { num, formatMinutes, cls } from '../lib/utils.js';
import PlaylistModal from '../components/PlaylistModal.jsx';

/** Your Library — Spotify-iOS mockup: big title with search and + icons, filter chips
 *  (Playlists / Artists / Albums / Podcasts), list rows with 56px covers, bold title and grey
 *  subtitle (song count / type). Local files, stats and history stay at the bottom. */
export default function Library() {
  const p = usePlayer();
  const { t, likedList, playlists, localTracks, stats, followed, history, historyList, openPlaylist, openCollection, openArtist, openAlbum, addLocalFiles, removeLocalTrack, clearHistory, toggleFollow, navigate, setAccountOpen, setSettingsOpen, user } = p;
  const [plOpen, setPlOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [statsTab, setStatsTab] = useState('artists');
  const fileRef = useRef(null);

  const topArtists = Object.entries(stats?.artists || {})
    .map(([name, sec]) => ({ name, sec: Number(sec) || 0 }))
    .sort((a, b) => b.sec - a.sec)
    .slice(0, 8);
  const topSongs = Object.entries(stats?.tracks || {})
    .map(([name, sec]) => ({ name, sec: Number(sec) || 0 }))
    .sort((a, b) => b.sec - a.sec)
    .slice(0, 8);
  const followedList = Object.entries(followed || {}).map(([k, v]) => ({ key: k, name: v?.name || k, artwork: v?.artwork || '' }));

  // Albums in the library: derived from liked songs, local files and history (opened via their album entity / search).
  const albumsList = useMemo(() => {
    const map = new Map();
    for (const tr of [...likedList, ...historyList, ...localTracks]) {
      if (!tr || !tr.album || tr.album === 'SoundCloud' || tr.album === 'YouTube') continue;
      const k = `${tr.album}|${tr.artist}`;
      if (!map.has(k)) map.set(k, { key: k, title: tr.album, artist: tr.artist, artwork: tr.artwork || '', albumId: tr.albumId || null, count: 0 });
      map.get(k).count += 1;
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 30);
  }, [likedList, historyList, localTracks]);

  const podcastsList = useMemo(() => [...historyList, ...likedList].filter((tr) => tr && ((tr.duration || 0) > 1200 || /podcast|episode|پادکست/i.test(`${tr.title} ${tr.album || ''}`))).slice(0, 20), [historyList, likedList]);

  const onFiles = async (e) => {
    const files = e.target.files;
    if (files && files.length) await addLocalFiles(files);
    if (fileRef.current) fileRef.current.value = '';
  };

  const openAlbumRow = (row) => {
    if (row.albumId) openAlbum(row.albumId);
    else navigate('search');
  };

  const FILTERS = [
    { id: 'all', key: 'lib.filterAll' },
    { id: 'playlists', key: 'lib.filterPlaylists' },
    { id: 'artists', key: 'lib.filterArtists' },
    { id: 'albums', key: 'lib.filterAlbums' },
    { id: 'podcasts', key: 'lib.filterPodcasts' },
  ];
  const show = (id) => filter === 'all' || filter === id;

  return (
    <div className="page lib3">
      <header className="lib3-head">
        <div className="lib3-toprow">
          <h1>{t('lib.title')}</h1>
          <div className="lib3-actions">
            <button type="button" className="icon-btn" onClick={() => navigate('search')} aria-label={t('nav.search')} title={t('nav.search')}>
              <SearchIcon size={22} />
            </button>
            <button type="button" className="icon-btn" onClick={() => setPlOpen(true)} aria-label={t('home.newPlaylist')} title={t('home.newPlaylist')}>
              <Plus size={24} />
            </button>
          </div>
        </div>
        <div className="lib3-chips" role="tablist" aria-label={t('lib.title')}>
          {FILTERS.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={cls('hm3-chip', filter === f.id && 'is-active')} onClick={() => setFilter(f.id)} data-testid={`lib-chip-${f.id}`}>
              {t(f.key)}
            </button>
          ))}
        </div>
      </header>

      <div className="page-body">
        <div className="lib3-list">
          {/* Liked songs */}
          {show('playlists') && (
            <button
              type="button"
              className="lib3-row"
              onClick={() => (likedList.length ? openCollection({ kind: 'liked', title: t('lib.liked'), tracks: likedList, label: t('lib.liked') }) : navigate('search'))}
            >
              <span className="lib3-cover lib3-cover--liked">
                <Heart size={24} fill="currentColor" />
              </span>
              <span className="lib3-text">
                <strong>{t('lib.liked')}</strong>
                <span>{likedList.length ? t('c.songs', { n: num(likedList.length) }) : t('lib.likedEmpty')}</span>
              </span>
            </button>
          )}

          {/* Playlists */}
          {show('playlists') && playlists.map((pl) => (
            <button key={pl.id} type="button" className="lib3-row" onClick={() => openPlaylist(pl.id)}>
              <span className="lib3-cover">{pl.tracks?.[0]?.artwork ? <img src={pl.tracks[0].artwork} alt="" loading="lazy" /> : <ListMusic size={24} />}</span>
              <span className="lib3-text">
                <strong dir="auto">{pl.name}</strong>
                <span>{t('c.songs', { n: num((pl.tracks || []).length) })} · {t('lib.subPlaylist')}</span>
              </span>
            </button>
          ))}

          {/* Artists (followed) */}
          {show('artists') && followedList.map((a) => (
            <div key={a.key} className="lib3-row lib3-row--flex">
              <button type="button" className="lib3-row-main" onClick={() => openArtist(a.name)}>
                <span className="lib3-cover lib3-cover--round">{a.artwork ? <img src={a.artwork} alt="" loading="lazy" /> : <Mic2 size={24} />}</span>
                <span className="lib3-text">
                  <strong dir="auto">{a.name}</strong>
                  <span>{t('lib.subArtist')}</span>
                </span>
              </button>
              <button type="button" className="icon-btn" onClick={() => toggleFollow(a.name)} title={t('row.unfollowMenu')} aria-label={t('row.unfollowMenu')}>
                <X size={16} />
              </button>
            </div>
          ))}
          {show('artists') && followedList.length === 0 && <p className="empty-inline">{t('lib.followedEmptyHint')}</p>}

          {/* Albums */}
          {show('albums') && albumsList.map((al) => (
            <button key={al.key} type="button" className="lib3-row" onClick={() => openAlbumRow(al)}>
              <span className="lib3-cover">{al.artwork ? <img src={al.artwork} alt="" loading="lazy" /> : <Music size={24} />}</span>
              <span className="lib3-text">
                <strong dir="auto">{al.title}</strong>
                <span dir="auto">{al.artist} · {t('lib.subAlbum')}</span>
              </span>
            </button>
          ))}
          {show('albums') && albumsList.length === 0 && <p className="empty-inline">{t('lib.followedEmptyHint')}</p>}

          {/* Podcasts (long-form items from history/likes) */}
          {show('podcasts') && podcastsList.map((tr, i) => (
            <button key={`${tr.id}-${i}`} type="button" className="lib3-row" onClick={() => openArtist(tr.artist)}>
              <span className="lib3-cover">{tr.artwork ? <img src={tr.artwork} alt="" loading="lazy" /> : <Mic2 size={24} />}</span>
              <span className="lib3-text">
                <strong dir="auto">{tr.title}</strong>
                <span dir="auto">{tr.artist} · {t('lib.subPodcast')}</span>
              </span>
            </button>
          ))}
          {show('podcasts') && podcastsList.length === 0 && <p className="empty-inline">{t('lib.followedEmptyHint')}</p>}
        </div>

        {/* Liked songs tile on narrow screens replaces nothing; the tile is kept for quick play */}
        {likedList.length === 0 && (
          <p className="empty-inline lib3-empty-hint">{t('lib.likedEmptyHint')}</p>
        )}

        {/* Local files */}
        <section className="sec">
          <div className="sec-head">
            <h2>{t('lib.local')}</h2>
            <button type="button" className="sec-more" onClick={() => fileRef.current?.click()}>
              + {t('lib.addFile')}
            </button>
          </div>
          <p className="empty-inline">{t('lib.localHint')}</p>
          <input ref={fileRef} type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.opus,.flac" multiple hidden onChange={onFiles} />
          {localTracks.length > 0 ? (
            <div className="track-list">
              {localTracks.map((tr, i) => (
                <TrackRow key={tr.id} track={tr} index={i} list={localTracks} listLabel={t('lib.local')} onRemove={removeLocalTrack} removeTitle={t('row.removeLocal')} />
              ))}
            </div>
          ) : (
            <div className="state-box">
              <HardDrive size={24} />
              <strong>{t('lib.localEmpty')}</strong>
              <span>{t('lib.localEmptyHint')}</span>
              <button type="button" className="btn btn-ghost btn-mini" onClick={() => fileRef.current?.click()}>
                <Upload size={14} /> {t('lib.addFile')}
              </button>
            </div>
          )}
        </section>

        {/* Stats */}
        <section className="sec">
          <div className="sec-head">
            <h2>{t('lib.stats')}</h2>
            <span className="sec-hint">{t('lib.statsHint')}</span>
          </div>
          <div className="stat-cards">
            <div className="stat-card">
              <Clock size={18} className="ico-accent" />
              <strong>{formatMinutes(stats?.totalSeconds || 0)}</strong>
              <span>{t('lib.totalTime')}</span>
            </div>
            <div className="stat-card">
              <Music size={18} className="ico-accent" />
              <strong>{num(Object.keys(stats?.tracks || {}).length)}</strong>
              <span>{t('lib.topSongs')}</span>
            </div>
            <div className="stat-card">
              <Star size={18} className="ico-accent" />
              <strong>{num(Object.keys(stats?.artists || {}).length)}</strong>
              <span>{t('lib.topArtists')}</span>
            </div>
          </div>
          {topArtists.length === 0 && topSongs.length === 0 ? (
            <p className="empty-inline">{t('lib.noStats')}</p>
          ) : (
            <div className="stats-panel">
              <div className="seg">
                <button type="button" className={cls('seg-btn', statsTab === 'artists' && 'is-active')} onClick={() => setStatsTab('artists')}>
                  {t('lib.topArtists')}
                </button>
                <button type="button" className={cls('seg-btn', statsTab === 'songs' && 'is-active')} onClick={() => setStatsTab('songs')}>
                  {t('lib.topSongs')}
                </button>
              </div>
              <ol className="stats-list">
                {(statsTab === 'artists' ? topArtists : topSongs).map((it, i) => (
                  <li key={it.name}>
                    <span className="stats-rank">{num(i + 1)}</span>
                    <span className="stats-name">{it.name}</span>
                    <span className="stats-val">{formatMinutes(it.sec)}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>

        {/* History */}
        <section className="sec">
          <div className="sec-head">
            <h2>{t('lib.history')}</h2>
            {history.length > 0 && (
              <button type="button" className="sec-more" onClick={clearHistory}>
                <Trash2 size={13} /> {t('lib.clearHistory')}
              </button>
            )}
          </div>
          {history.length === 0 ? (
            <p className="empty-inline">{t('lib.historyEmpty')}</p>
          ) : (
            <div className="track-list">
              {historyList.slice(0, 40).map((tr, i) => (
                <TrackRow key={`${tr.id}-${i}`} track={tr} index={i} list={historyList} listLabel={t('lib.history')} />
              ))}
            </div>
          )}
        </section>
      </div>

      <PlaylistModal open={plOpen} onClose={() => setPlOpen(false)} onCreated={(pl) => pl && openPlaylist(pl.id)} />
    </div>
  );
}
