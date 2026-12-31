import React, { useEffect, useState } from 'react';
import { X, Palette, SlidersHorizontal, Timer, AlarmClock, DownloadCloud, Gauge, Check, Trash2, User, Sparkles, Globe, Server } from 'lucide-react';
import { usePlayer, EQ_PRESETS, SLEEP_OPTIONS, SPEED_OPTIONS, QUALITY_OPTIONS } from '../lib/store.jsx';
import { THEMES, ACCENTS } from '../lib/themes.js';
import { num, formatBytes, formatTime, cls } from '../lib/utils.js';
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

export default function SettingsModal() {
  const p = usePlayer();
  const { settingsOpen, setSettingsOpen, settings, updateSettings, setSleepTimer, sleepAt, setAlarm, currentTrack, cacheTracks, clearOfflineCache, offline, setAccountOpen, user, notify, t, lang, serverless } = p;
  const [caching, setCaching] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => getApiBase());

  useEffect(() => {
    if (!settingsOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setSettingsOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsOpen, setSettingsOpen]);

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

        <div className="settings-body">
          {/* Theme + accent */}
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
                    style={{ background: `linear-gradient(135deg, ${a.a}, ${a.b})` }}
                    onClick={() => updateSettings({ accent: a.id })}
                  >
                    {settings.accent === a.id && <Check size={14} />}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Language */}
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

          {/* Quality + playback */}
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

          {/* Equalizer */}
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
            <p className="set-hint">{serverless ? t('sa.needsServerBody') : t('set.eqHint')}</p>
          </section>

          {/* Sleep timer */}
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

          {/* Alarm */}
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

          {/* Offline cache */}
          <section className="set-sec">
            <h4 className="set-title">
              <DownloadCloud size={16} className="ico-accent" /> {t('set.offline')}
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
            <p className="set-hint">{t('set.offlineHint')}</p>
          </section>

          {/* Account shortcut */}
          <section className="set-sec">
            <h4 className="set-title">
              <User size={16} className="ico-accent" /> {t('set.account')}
            </h4>
            <div className="set-row">
              <div>
                <div className="set-label">{user ? t('set.accountUser', { name: user.username }) : serverless ? t('sa.needsServerTitle') : t('set.accountGuest')}</div>
                <div className="set-hint">{serverless ? t('sa.needsServerBody') : user ? t('set.accountHintUser') : t('set.accountHintGuest')}</div>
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

          {/* Single-file build: optional server address */}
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
        </div>
      </div>
    </div>
  );
}
