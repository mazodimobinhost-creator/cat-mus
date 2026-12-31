import React, { useEffect, useState } from 'react';
import { X, Palette, SlidersHorizontal, Timer, AlarmClock, DownloadCloud, Gauge, Check, Trash2, User, Sparkles, Globe, Server, Wifi, Info, HardDrive, ExternalLink } from 'lucide-react';
import { usePlayer, EQ_PRESETS, SLEEP_OPTIONS, SPEED_OPTIONS, QUALITY_OPTIONS } from '../lib/store.jsx';
import { THEMES, ACCENTS } from '../lib/themes.js';
import { num, formatBytes, formatTime, cls, APP_VERSION } from '../lib/utils.js';
import { isSingleBuild, getApiBase, setApiBase } from '../lib/api.js';

function Remaining({ at }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const sec = Math.max(0, Math.round((at - now) / 1000));
  return <span className="sleep-left">{formatTime(sec)}</span>;
}

const TABS = [
  { id: 'playback', key: 'set.tabs.playback', Icon: Gauge },
  { id: 'look', key: 'set.tabs.look', Icon: Palette },
  { id: 'storage', key: 'set.tabs.storage', Icon: HardDrive },
  { id: 'about', key: 'set.tabs.about', Icon: Info },
];

export default function SettingsModal() {
  const p = usePlayer();
  const { settingsOpen, setSettingsOpen, settings, updateSettings, setSleepTimer, sleepAt, setAlarm, currentTrack, cacheTracks, clearOfflineCache, offline, setAccountOpen, user, notify, t, lang, serverless, eqGraph, localTracks, localBytes, localAccounts } = p;
  const [caching, setCaching] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => getApiBase());
  const [tab, setTab] = useState('playback');
  const [estimate, setEstimate] = useState(0);

  useEffect(() => {
    if (!settingsOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setSettingsOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsOpen, setSettingsOpen]);

  // Storage used by the app (offline cache + local files + settings) when the browser reports it.
  useEffect(() => {
    if (!settingsOpen || tab !== 'storage') return undefined;
    let alive = true;
    (async () => {
      try {
        if (navigator.storage && navigator.storage.estimate) {
          const est = await navigator.storage.estimate();
          if (alive) setEstimate(Number(est.usage) || 0);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      alive = false;
    };
  }, [settingsOpen, tab, offline, localTracks]);

  if (!settingsOpen) return null;
  const alarm = settings.alarm || {};
  const alarmTrack = alarm.track;

  const cacheCurrent = async () => {
    if (serverless) {
      notify(t('sa.cacheOff'), 'error');
      return;
    }
    if (!currentTrack) {
      notify(t('t.cacheNoTrack'), 'error');
      return;
    }
    if (currentTrack.videoOnly || currentTrack.source === 'soundcloud' || currentTrack.source === 'local') {
      notify(t('t.cacheNoPreview'), 'error');
      return;
    }
    setCaching(true);
    const res = await cacheTracks([currentTrack], settings.quality);
    setCaching(false);
    notify(res.done ? t('t.cacheDone') : t('t.cacheFail'), res.done ? 'info' : 'error');
  };

  const saveServer = (e) => {
    e.preventDefault();
    const v = serverUrl.trim();
    if (v && !/^https?:\/\//i.test(v)) {
      notify(t('search.errInvalid'), 'error');
      return;
    }
    if (!setApiBase(v)) {
      notify(t('search.errInvalid'), 'error');
      return;
    }
    notify(v ? t('sa.serverSaved') : t('sa.serverCleared'));
    setTimeout(() => window.location.reload(), 400);
  };

  const eqHint =
    settings.eq === 'flat'
      ? t('set.eqHint')
      : eqGraph === 'on'
        ? t('set.eqOn')
        : eqGraph === 'blocked'
          ? t('set.eqTap')
          : eqGraph === 'failed'
            ? serverless
              ? t('set.eqUnavailable')
              : t('set.eqUnavailable')
            : t('set.eqHint');
  const eqHintClass = settings.eq !== 'flat' && (eqGraph === 'on' || eqGraph === 'blocked') ? 'set-hint set-hint--on' : 'set-hint';

  const usage = estimate || offline.bytes;

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && setSettingsOpen(false)}>
      <div className="modal modal--settings" role="dialog" aria-modal="true" aria-label={t('set.title')}>
        <div className="modal-head">
          <h3>
            <SlidersHorizontal size={18} /> {t('set.title')}
          </h3>
          <button type="button" className="icon-btn" onClick={() => setSettingsOpen(false)} aria-label={t('c.close')}>
            <X size={18} />
          </button>
        </div>

        <div className="set-tabs" role="tablist" aria-label={t('set.title')}>
          {TABS.map(({ id, key, Icon }) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={cls('set-tab', tab === id && 'is-active')} onClick={() => setTab(id)}>
              <Icon size={15} />
              <span>{t(key)}</span>
            </button>
          ))}
        </div>

        <div className="settings-body">
          {/* ============ PLAYBACK ============ */}
          {tab === 'playback' && (
            <>
              <section className="set-sec">
                <h4 className="set-title">
                  <Gauge size={16} className="ico-accent" /> {t('set.playback')}
                </h4>
                <div className="set-row">
                  <div>
                    <div className="set-label">{t('set.quality')}</div>
                    <div className="set-hint">{t('set.qualityHint')}</div>
                  </div>
                  <div className="seg">
                    {QUALITY_OPTIONS.map((q) => (
                      <button key={q.id} type="button" className={cls('seg-btn', settings.quality === q.id && 'is-active')} onClick={() => updateSettings({ quality: q.id })} title={t(q.hintKey)}>
                        {t(q.labelKey)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="set-row">
                  <div>
                    <div className="set-label">{t('set.wifiOnly')}</div>
                    <div className="set-hint">{t('set.wifiOnlyHint')}</div>
                  </div>
                  <button type="button" role="switch" aria-checked={!!settings.wifiOnly} className={cls('switch', settings.wifiOnly && 'is-on')} onClick={() => updateSettings({ wifiOnly: !settings.wifiOnly })} aria-label={t('set.wifiOnly')}>
                    <span />
                  </button>
                </div>
                <div className="set-row">
                  <div>
                    <div className="set-label">{t('set.speed')}</div>
                    <div className="set-hint">{t('set.speedHint')}</div>
                  </div>
                  <div className="seg">
                    {SPEED_OPTIONS.map((sp) => (
                      <button key={sp} type="button" className={cls('seg-btn', Number(settings.speed) === sp && 'is-active')} onClick={() => updateSettings({ speed: sp })}>
                        {num(sp)}×
                      </button>
                    ))}
                  </div>
                </div>
                <div className="set-row">
                  <div>
                    <div className="set-label">{t('set.crossfade')}</div>
                    <div className="set-hint">{t('set.crossfadeHint')}</div>
                  </div>
                  <button type="button" role="switch" aria-checked={!!settings.crossfade} className={cls('switch', settings.crossfade && 'is-on')} onClick={() => updateSettings({ crossfade: !settings.crossfade })} aria-label={t('set.crossfade')}>
                    <span />
                  </button>
                </div>
                <div className="set-row">
                  <div>
                    <div className="set-label">{t('set.autocache')}</div>
                    <div className="set-hint">{serverless ? t('sa.cacheOff') : t('set.autocacheHint')}</div>
                  </div>
                  <button type="button" role="switch" aria-checked={settings.autoCache !== false} disabled={serverless} className={cls('switch', settings.autoCache !== false && 'is-on')} onClick={() => updateSettings({ autoCache: !(settings.autoCache !== false) })} aria-label={t('set.autocache')}>
                    <span />
                  </button>
                </div>
              </section>

              <section className="set-sec">
                <h4 className="set-title">
                  <Sparkles size={16} className="ico-accent" /> {t('set.eq')}
                </h4>
                <div className="chips">
                  {Object.entries(EQ_PRESETS).map(([id]) => (
                    <button key={id} type="button" className={cls('chip', settings.eq === id && 'is-active')} onClick={() => updateSettings({ eq: id })}>
                      {t(`eq.${id}`)}
                    </button>
                  ))}
                </div>
                <div className="eq-bars" aria-hidden="true">
                  {(EQ_PRESETS[settings.eq] || EQ_PRESETS.flat).gains.map((g, i) => (
                    <div className="eq-bar" key={i}>
                      <span className={cls('eq-bar-fill', g >= 0 ? 'is-up' : 'is-down')} style={{ height: `${Math.max(8, 50 + g * 4)}%` }} />
                      <em>{g > 0 ? `+${num(g)}` : num(g)} dB</em>
                    </div>
                  ))}
                </div>
                <p className={eqHintClass}>
                  <Sparkles size={13} /> {eqHint}
                </p>
                {serverless && <p className="set-hint">{t('set.eqPreviewNote')}</p>}
              </section>

              <section className="set-sec">
                <h4 className="set-title">
                  <Timer size={16} className="ico-accent" /> {t('set.sleep')}
                </h4>
                <div className="chips">
                  {SLEEP_OPTIONS.map((m) => (
                    <button key={m} type="button" className="chip" onClick={() => setSleepTimer(m)}>
                      {t('c.minShort', { m: num(m) })}
                    </button>
                  ))}
                  {sleepAt && (
                    <button type="button" className="chip chip--danger" onClick={() => setSleepTimer(null)}>
                      {t('set.sleepOff')}
                    </button>
                  )}
                </div>
                {sleepAt ? (
                  <p className="set-hint set-hint--on">
                    <Timer size={13} /> <Remaining at={sleepAt} /> — {t('set.sleepHint')}
                  </p>
                ) : (
                  <p className="set-hint">{t('set.sleepHint')}</p>
                )}
              </section>

              <section className="set-sec">
                <h4 className="set-title">
                  <AlarmClock size={16} className="ico-accent" /> {t('set.alarm')}
                </h4>
                <div className="alarm-row">
                  <input type="time" className="input input--time" dir="ltr" value={alarm.time || '07:00'} onChange={(e) => updateSettings({ alarm: { time: e.target.value } })} aria-label={t('set.alarmTime')} />
                  <button type="button" className="btn btn-ghost btn-mini" disabled={!currentTrack} onClick={() => updateSettings({ alarm: { track: currentTrack } })}>
                    {t('set.useCurrent')}
                  </button>
                  <button type="button" role="switch" aria-checked={!!alarm.enabled} className={cls('switch', alarm.enabled && 'is-on')} onClick={() => setAlarm({ enabled: !alarm.enabled })} aria-label={t('set.alarmToggle')} title={alarm.enabled ? t('set.alarmOn') : t('set.alarmOff')}>
                    <span />
                  </button>
                </div>
                <div className={`alarm-track ${alarmTrack ? '' : 'is-empty'}`}>
                  {alarmTrack ? (
                    <>
                      {alarmTrack.artwork && <img src={alarmTrack.artwork} alt="" onError={(e) => (e.currentTarget.style.display = 'none')} />}
                      <div>
                        <div className="alarm-track-title">{alarmTrack.title}</div>
                        <div className="alarm-track-sub">{alarmTrack.artist}</div>
                      </div>
                    </>
                  ) : (
                    <span>{t('set.alarmEmptyTrack')}</span>
                  )}
                </div>
                <p className="set-hint">
                  {t('set.alarmHint')}
                  {alarm.enabled ? t('set.alarmHintOn') : ''}
                </p>
              </section>
            </>
          )}

          {/* ============ LOOK & LANGUAGE ============ */}
          {tab === 'look' && (
            <>
              <section className="set-sec">
                <h4 className="set-title">
                  <Palette size={16} className="ico-accent" /> {t('set.appearance')}
                </h4>
                <div className="theme-grid" role="radiogroup" aria-label={t('set.theme')}>
                  {THEMES.map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      role="radio"
                      aria-checked={settings.theme === th.id}
                      className={cls('theme-card', settings.theme === th.id && 'is-active')}
                      onClick={() => updateSettings({ theme: th.id })}
                    >
                      <span className="theme-prev" style={{ background: `linear-gradient(135deg, ${th.swatch[0]} 0%, ${th.swatch[0]} 45%, ${th.swatch[1]} 100%)` }}>
                        <i style={{ background: th.swatch[1] }} />
                        <i style={{ background: th.swatch[2] }} />
                        <i style={{ background: th.swatch[2] }} />
                      </span>
                      <span className="theme-name">
                        {t(`theme.${th.id}`)}
                        {settings.theme === th.id && <Check size={14} />}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="accent-row" role="radiogroup" aria-label={t('set.accent')}>
                  <span className="set-label">{t('set.accent')}:</span>
                  <div className="accent-list">
                    {ACCENTS.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        role="radio"
                        aria-checked={settings.accent === a.id}
                        aria-label={t(`acc.${a.id}`)}
                        title={t(`acc.${a.id}`)}
                        className={cls('accent-dot', settings.accent === a.id && 'is-active')}
                        style={{ background: a.a }}
                        onClick={() => updateSettings({ accent: a.id })}
                      >
                        {settings.accent === a.id && <Check size={14} />}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <section className="set-sec">
                <h4 className="set-title">
                  <Globe size={16} className="ico-accent" /> {t('set.language')}
                </h4>
                <div className="set-row">
                  <div>
                    <div className="set-label">{t('set.language')}</div>
                    <div className="set-hint">{t('set.languageHint')}</div>
                  </div>
                  <div className="seg" role="radiogroup" aria-label={t('set.language')}>
                    <button type="button" role="radio" aria-checked={lang === 'fa'} className={cls('seg-btn', lang === 'fa' && 'is-active')} onClick={() => updateSettings({ lang: 'fa' })}>
                      فارسی
                    </button>
                    <button type="button" role="radio" aria-checked={lang === 'en'} className={cls('seg-btn', lang === 'en' && 'is-active')} onClick={() => updateSettings({ lang: 'en' })}>
                      English
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}

          {/* ============ STORAGE ============ */}
          {tab === 'storage' && (
            <>
              <section className="set-sec">
                <h4 className="set-title">
                  <DownloadCloud size={16} className="ico-accent" /> {t('set.storage')}
                </h4>
                <div className="set-row">
                  <div>
                    <div className="set-label">{offline.count ? t('set.offlineCount', { n: num(offline.count) }) : t('set.offlineNone')}</div>
                    <div className="set-hint">{serverless ? t('sa.offlineCacheHint') : offline.count ? t('set.offlineSize', { size: formatBytes(offline.bytes) }) : t('set.offlineNoneHint')}</div>
                  </div>
                  <div className="set-actions">
                    <button type="button" className="btn btn-ghost btn-mini" onClick={cacheCurrent} disabled={caching || serverless}>
                      {caching ? t('set.saving') : t('set.saveCurrent')}
                    </button>
                    {offline.count > 0 && !serverless && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-mini"
                        disabled={clearing}
                        onClick={async () => {
                          setClearing(true);
                          await clearOfflineCache();
                          setClearing(false);
                          notify(t('t.offlineCleared'));
                        }}
                      >
                        <Trash2 size={14} /> {t('set.clear')}
                      </button>
                    )}
                  </div>
                </div>
                <div className="set-row">
                  <div>
                    <div className="set-label">
                      <Wifi size={14} className="ico-inline" /> {t('set.wifiOnly')}
                    </div>
                    <div className="set-hint">{t('set.wifiOnlyHint')}</div>
                  </div>
                  <button type="button" role="switch" aria-checked={!!settings.wifiOnly} className={cls('switch', settings.wifiOnly && 'is-on')} onClick={() => updateSettings({ wifiOnly: !settings.wifiOnly })} aria-label={t('set.wifiOnly')}>
                    <span />
                  </button>
                </div>
                <div className="set-row">
                  <div>
                    <div className="set-label">{t('set.localFiles')}</div>
                    <div className="set-hint">{localTracks.length ? t('set.localFilesCount', { n: num(localTracks.length), size: formatBytes(localBytes) }) : t('set.localFilesNone')}</div>
                  </div>
                </div>
                <p className="set-hint">
                  <HardDrive size={13} /> {t('set.storageEstimate', { size: formatBytes(usage) })}
                </p>
                <p className="set-hint">{t('set.offlineHint')}</p>
              </section>
            </>
          )}

          {/* ============ ABOUT ============ */}
          {tab === 'about' && (
            <>
              <section className="set-sec">
                <h4 className="set-title">
                  <Info size={16} className="ico-accent" /> {t('set.about')}
                </h4>
                <p className="set-label" dir="ltr">
                  Cat Music — {t('set.version', { v: APP_VERSION })}
                </p>
                <p className="set-hint">{t('set.aboutBody')}</p>
                {serverless && <p className="set-hint">{t('set.aboutOffline')}</p>}
                <div className="set-links">
                  <a className="btn btn-ghost btn-mini" href="https://github.com/mazodimobinhost-creator/cat-mus" target="_blank" rel="noreferrer">
                    <ExternalLink size={14} /> {t('set.linkGithub')}
                  </a>
                  <a className="btn btn-ghost btn-mini" href="https://mazodimobinhost-creator.github.io/cat-mus/" target="_blank" rel="noreferrer">
                    <ExternalLink size={14} /> {t('set.linkLive')}
                  </a>
                </div>
              </section>

              <section className="set-sec">
                <h4 className="set-title">
                  <User size={16} className="ico-accent" /> {t('set.account')}
                </h4>
                <div className="set-row">
                  <div>
                    <div className="set-label">{user ? t('set.accountUser', { name: user.username }) : localAccounts ? t('acc.localTitle') : t('set.accountGuest')}</div>
                    <div className="set-hint">{localAccounts ? t('sa.accountsLocal') : user ? t('set.accountHintUser') : t('set.accountHintGuest')}</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-mini"
                    onClick={() => {
                      setSettingsOpen(false);
                      setAccountOpen(true);
                    }}
                  >
                    {t('set.manage')}
                  </button>
                </div>
              </section>

              {/* Single-file / APK build: optional server address */}
              {isSingleBuild() && (
                <section className="set-sec">
                  <h4 className="set-title">
                    <Server size={16} className="ico-accent" /> {t('sa.serverTitle')}
                  </h4>
                  <form className="server-form" onSubmit={saveServer}>
                    <input className="input" dir="ltr" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder={t('sa.serverPh')} aria-label={t('sa.serverTitle')} />
                    <button type="submit" className="btn btn-primary btn-mini">
                      {t('c.save')}
                    </button>
                  </form>
                  <p className="set-hint">{t('sa.serverHint')}</p>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
