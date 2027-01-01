import React, { useEffect, useRef, useState } from 'react';
import { Home as HomeIcon, Search as SearchIcon, Library as LibraryIcon, ChevronLeft, ChevronRight, Languages, Settings as SettingsIcon, User, Radio, Plus, ListMusic, X, Info, Server } from 'lucide-react';
import { usePlayer } from './lib/store.jsx';
import { isSingleBuild } from './lib/api.js';
import Logo from './components/Logo.jsx';
import PlayerBar from './components/PlayerBar.jsx';
import NowPlaying from './components/NowPlaying.jsx';
import QueueList from './components/QueueList.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import AccountModal from './components/AccountModal.jsx';
import PlaylistModal from './components/PlaylistModal.jsx';
import RemixSheet from './components/RemixSheet.jsx';
import Home from './views/Home.jsx';
import Search from './views/Search.jsx';
import Library from './views/Library.jsx';
import PlaylistView from './views/PlaylistView.jsx';
import CollectionView from './views/CollectionView.jsx';
import Artist from './views/Artist.jsx';
import Album from './views/Album.jsx';
import { cls } from './lib/utils.js';

const NAV = [
  { id: 'home', key: 'nav.home', Icon: HomeIcon },
  { id: 'search', key: 'nav.search', Icon: SearchIcon },
  { id: 'library', key: 'nav.library', Icon: LibraryIcon },
];

function StandaloneBanner({ onClose }) {
  const { t } = usePlayer();
  return (
    <div className="sa-banner" role="status">
      <Server size={18} className="ico-accent" />
      <div className="sa-banner-text">
        <strong>{t('sa.bannerTitle')}</strong>
        <span>{t('sa.banner')}</span>
      </div>
      <button type="button" className="btn btn-ghost btn-mini" onClick={onClose}>
        {t('sa.hide')}
      </button>
    </div>
  );
}

export default function App() {
  const p = usePlayer();
  const { view, playlistId, collection, artistName, albumId, openArtist, openAlbum, navigate, openPlaylist, openCollection, t, lang, serverless, settings, updateSettings, user, setAccountOpen, setSettingsOpen, settingsOpen, accountOpen, toasts, dismissToast, nowPlayingOpen, queueOpen, setQueueOpen, playlists, state, stopRadio } = p;
  const [saClosed, setSaClosed] = useState(false);
  const [splash, setSplash] = useState(true);

  // Splash: black with green logo + tagline for a moment on launch.
  useEffect(() => {
    const tm = setTimeout(() => setSplash(false), 1300);
    return () => clearTimeout(tm);
  }, []);
  const [plModal, setPlModal] = useState(false);
  const [canBack, setCanBack] = useState(false);
  const [canFwd, setCanFwd] = useState(false);
  const mainRef = useRef(null);

  // ---- view history for the back / forward buttons ----
  const colKey = collection ? `${collection.kind || ''}|${collection.title || ''}` : '';
  const curKey = `${view}|${playlistId || ''}|${colKey}|${view === 'artist' ? artistName : ''}|${view === 'album' ? albumId : ''}`;
  const lastKeyRef = useRef(curKey);
  const stackRef = useRef([{ view, playlistId, collection, artistName, albumId, key: curKey }]);
  const idxRef = useRef(0);
  const skipPushRef = useRef(false);

  const refreshFlags = () => {
    setCanBack(idxRef.current > 0);
    setCanFwd(idxRef.current < stackRef.current.length - 1);
  };

  useEffect(() => {
    if (curKey === lastKeyRef.current) return;
    lastKeyRef.current = curKey;
    if (skipPushRef.current) {
      skipPushRef.current = false;
      refreshFlags();
      return;
    }
    stackRef.current = [...stackRef.current.slice(0, idxRef.current + 1), { view, playlistId, collection, artistName, albumId, key: curKey }];
    idxRef.current = stackRef.current.length - 1;
    refreshFlags();
  }, [curKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Scroll to top on view change. The mini player NEVER hides while scrolling.
  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [curKey]);

  // Document title follows the language
  useEffect(() => {
    document.title = 'Cat Music | کت میوزیک';
    document.documentElement.lang = lang === 'en' ? 'en' : 'fa';
    document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
  }, [lang, t]);

  const applyEntry = (e) => {
    skipPushRef.current = true;
    lastKeyRef.current = e.key;
    if (e.view === 'playlist') openPlaylist(e.playlistId);
    else if (e.view === 'collection') {
      navigate('collection');
      openCollection(e.collection);
    } else if (e.view === 'artist') openArtist(e.artistName);
    else if (e.view === 'album') openAlbum(e.albumId);
    else navigate(e.view);
  };
  const goBack = () => {
    if (idxRef.current <= 0) return;
    idxRef.current -= 1;
    applyEntry(stackRef.current[idxRef.current]);
    refreshFlags();
  };
  const goFwd = () => {
    if (idxRef.current >= stackRef.current.length - 1) return;
    idxRef.current += 1;
    applyEntry(stackRef.current[idxRef.current]);
    refreshFlags();
  };

  const toggleLang = () => updateSettings({ lang: lang === 'fa' ? 'en' : 'fa' });

  const renderView = () => {
    switch (view) {
      case 'search':
        return <Search />;
      case 'library':
        return <Library />;
      case 'playlist':
        return <PlaylistView />;
      case 'collection':
        return <CollectionView />;
      case 'artist':
        return <Artist />;
      case 'album':
        return <Album />;
      case 'home':
      default:
        return <Home />;
    }
  };

  return (
    <div className="app">
      {/* ---------- Splash (black, green logo, tagline) ---------- */}
      {splash && (
        <div className="splash" role="status" aria-label={t('app.name')}>
          <div className="splash-logo">
            <Logo size={92} />
          </div>
          <div className="splash-name">Cat Music</div>
          <div className="splash-tag">{t('app.tagline') || 'Music for every cat'}</div>
        </div>
      )}
      {/* ---------- Sidebar (desktop) ---------- */}
      <aside className="sidebar">
        <button type="button" className="brand" onClick={() => navigate('home')} aria-label={t('app.name')}>
          <Logo size={34} />
        </button>
        <nav className="side-nav" aria-label={t('nav.home')}>
          {NAV.map(({ id, key, Icon }) => (
            <button key={id} type="button" className={cls('side-item', view === id && 'is-active')} onClick={() => navigate(id)} aria-current={view === id ? 'page' : undefined}>
              <Icon size={22} />
              <span>{t(key)}</span>
            </button>
          ))}
        </nav>
        <div className="side-sep" />
        <div className="side-lib">
          <div className="side-lib-head">
            <span>{t('nav.playlists')}</span>
            <button type="button" className="icon-btn" onClick={() => setPlModal(true)} title={t('nav.newPlaylist')} aria-label={t('nav.newPlaylist')}>
              <Plus size={18} />
            </button>
          </div>
          {playlists.length === 0 ? (
            <button type="button" className="side-empty" onClick={() => setPlModal(true)}>
              {t('nav.firstPlaylist')}
            </button>
          ) : (
            <div className="side-pls">
              {playlists.slice(0, 24).map((pl) => (
                <button key={pl.id} type="button" className={cls('side-pl', view === 'playlist' && playlistId === pl.id && 'is-active')} onClick={() => openPlaylist(pl.id)} title={pl.name}>
                  {pl.tracks?.[0]?.artwork ? <img src={pl.tracks[0].artwork} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <span className="side-pl-ph"><ListMusic size={14} /></span>}
                  <span className="side-pl-name">{pl.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="side-foot">
          {state.radio && (
            <button type="button" className="side-radio" onClick={stopRadio} title={t('pb.radioOn')}>
              <Radio size={13} /> {t('nav.radioOn')} <X size={12} />
            </button>
          )}
          {serverless ? (
            <span className="side-note side-note--warn">
              <Server size={12} /> {t('sa.short')}
            </span>
          ) : (
            <span className="side-note">{t('nav.footNote')}</span>
          )}
        </div>
      </aside>

      {/* ---------- Top bar ---------- */}
      <header className="topbar">
        <div className="topbar-nav">
          <button type="button" className="nav-round" onClick={goBack} disabled={!canBack} title={t('top.back')} aria-label={t('top.back')}>
            <ChevronLeft size={20} className="flip-rtl" />
          </button>
          <button type="button" className="nav-round" onClick={goFwd} disabled={!canFwd} title={t('top.forward')} aria-label={t('top.forward')}>
            <ChevronRight size={20} className="flip-rtl" />
          </button>
        </div>
        <div className="topbar-right">
          <button type="button" className="lang-switch" onClick={toggleLang} title={t('top.langSwitch')} aria-label={t('top.langSwitch')}>
            <Languages size={16} />
            <span>{t('top.langName')}</span>
          </button>
          <button type="button" className="icon-btn top-settings" onClick={() => setSettingsOpen(true)} title={t('nav.settings')} aria-label={t('nav.settings')}>
            <SettingsIcon size={18} />
          </button>
          <button type="button" className="profile-chip" onClick={() => setAccountOpen(true)} title={t('top.profile')} aria-label={t('top.profile')}>
            <span className="profile-avatar">{user ? (user.username || '?').slice(0, 1).toUpperCase() : <User size={15} />}</span>
            <span className="profile-name">{user ? user.username : t('top.guest')}</span>
          </button>
        </div>
      </header>

      {/* ---------- Main content ---------- */}
      <main className="main" ref={mainRef} id="main">
        {serverless && isSingleBuild() && !saClosed && <StandaloneBanner onClose={() => setSaClosed(true)} />}
        <div className="view-anim" key={curKey}>
          {renderView()}
        </div>
      </main>

      {/* ---------- Player ---------- */}
      <PlayerBar />

      {/* ---------- Mobile bottom nav ---------- */}
      <nav className="mobilenav" aria-label={t('nav.home')}>
        {NAV.map(({ id, key, Icon }) => (
          <button key={id} type="button" className={cls('mnav-item', view === id && 'is-active')} onClick={() => navigate(id)}>
            <Icon size={22} />
            <span>{t(key)}</span>
          </button>
        ))}
      </nav>

      {/* ---------- Queue drawer ---------- */}
      {queueOpen && (
        <>
          <div className="drawer-scrim" onClick={() => setQueueOpen(false)} aria-hidden="true" />
          <aside className="queue-panel" role="dialog" aria-label={t('q.title')}>
            <QueueList onClose={() => setQueueOpen(false)} compact />
          </aside>
        </>
      )}

      {/* ---------- Overlays ---------- */}
      {nowPlayingOpen && <NowPlaying />}
      <RemixSheet />
      <SettingsModal />
      <AccountModal />
      <PlaylistModal open={plModal} onClose={() => setPlModal(false)} onCreated={(pl) => pl && openPlaylist(pl.id)} />

      {/* ---------- Toasts ---------- */}
      <div className="toasts" aria-live="polite">
        {toasts.map((to) => (
          <button key={to.id} type="button" className={cls('toast', to.kind === 'error' && 'toast--err')} onClick={() => dismissToast(to.id)}>
            {to.message}
          </button>
        ))}
      </div>
    </div>
  );
}
