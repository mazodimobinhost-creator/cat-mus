import React, { useEffect, useState } from 'react';
import { X, User, LogIn, UserPlus, LogOut, RefreshCw, CheckCircle2, AlertTriangle, Cloud, Server } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { formatDateTime, num, cls } from '../lib/utils.js';

export default function AccountModal() {
  const p = usePlayer();
  const { accountOpen, setAccountOpen, user, authBusy, authSubmit, logout, syncState, syncNow, likedList, playlists, history, t, serverless } = p;
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!accountOpen) return undefined;
    setError('');
    setPassword('');
    const onKey = (e) => e.key === 'Escape' && setAccountOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [accountOpen, setAccountOpen]);

  if (!accountOpen) return null;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const res = await authSubmit(mode, username, password);
    if (!res?.ok) setError(res?.error || t('t.errAuthNet'));
    else setPassword('');
  };

  const syncLabel =
    syncState.status === 'syncing'
      ? t('acc.syncing')
      : syncState.status === 'error'
        ? t('acc.syncError')
        : syncState.at
          ? t('acc.syncSynced', { at: formatDateTime(new Date(syncState.at).toISOString()) })
          : t('acc.syncIdle');

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && setAccountOpen(false)}>
      <div className="modal modal--account" role="dialog" aria-modal="true" aria-label={t('acc.title')}>
        <div className="modal-head">
          <h3>
            <User size={18} /> {t('acc.title')}
          </h3>
          <button type="button" className="icon-btn" onClick={() => setAccountOpen(false)} aria-label={t('c.close')}>
            <X size={18} />
          </button>
        </div>

        {serverless && !user ? (
          <div className="server-only">
            <Server size={22} className="ico-accent" />
            <h4>{t('sa.needsServerTitle')}</h4>
            <p className="modal-sub">{t('sa.needsServerBody')}</p>
            <div className="modal-actions">
              <button type="button" className="btn btn-primary" onClick={() => setAccountOpen(false)}>
                {t('acc.later')}
              </button>
            </div>
          </div>
        ) : !user ? (
          <>
            <p className="modal-sub">{t('acc.sub')}</p>
            <div className="seg seg--full">
              <button type="button" className={cls('seg-btn', mode === 'login' && 'is-active')} onClick={() => { setMode('login'); setError(''); }}>
                <LogIn size={14} /> {t('acc.login')}
              </button>
              <button type="button" className={cls('seg-btn', mode === 'register' && 'is-active')} onClick={() => { setMode('register'); setError(''); }}>
                <UserPlus size={14} /> {t('acc.register')}
              </button>
            </div>
            <form className="auth-form" onSubmit={submit}>
              <label className="field">
                <span className="field-label">{t('acc.username')}</span>
                <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder={t('acc.usernamePh')} autoComplete="username" dir="ltr" maxLength={24} autoFocus required />
              </label>
              <label className="field">
                <span className="field-label">{t('acc.password')}</span>
                <div className="field-pass">
                  <input className="input" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('acc.passwordPh')} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} dir="ltr" maxLength={100} required />
                  <button type="button" className="btn btn-ghost btn-mini" onClick={() => setShow((v) => !v)}>
                    {show ? t('acc.hide') : t('acc.show')}
                  </button>
                </div>
              </label>
              {mode === 'register' && <p className="set-hint">{t('acc.registerHint')}</p>}
              {error && (
                <div className="auth-error" role="alert">
                  <AlertTriangle size={15} /> {error}
                </div>
              )}
              <div className="modal-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setAccountOpen(false)}>
                  {t('acc.later')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={authBusy}>
                  {mode === 'register' ? <UserPlus size={16} /> : <LogIn size={16} />}
                  {authBusy ? t('acc.busy') : mode === 'register' ? t('acc.registerBtn') : t('acc.loginBtn')}
                </button>
              </div>
            </form>
            <div className="auth-note">
              <Cloud size={15} />
              <span>{t('acc.note')}</span>
            </div>
          </>
        ) : (
          <>
            <div className="account-card">
              <div className="account-avatar">
                <User size={26} />
              </div>
              <div className="account-info">
                <div className="account-name" dir="auto">
                  {user.username}
                </div>
                <div className="account-sub">{t('acc.cardSub', { likes: num(likedList.length), playlists: num(playlists.length), history: num(history.length) })}</div>
                <div className={cls('account-sync', syncState.status === 'error' && 'is-error')}>
                  {syncState.status === 'error' ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}
                  {syncLabel}
                </div>
              </div>
            </div>
            <p className="modal-sub">{t('acc.loggedTitle')}</p>
            <div className="modal-actions modal-actions--between">
              <button type="button" className="btn btn-ghost" onClick={syncNow} disabled={syncState.status === 'syncing'}>
                <RefreshCw size={15} className={syncState.status === 'syncing' ? 'spin' : ''} /> {t('acc.syncNow')}
              </button>
              <button type="button" className="btn btn-danger" onClick={async () => { await logout(); setMode('login'); setUsername(''); setError(''); }}>
                <LogOut size={15} /> {t('acc.logout')}
              </button>
            </div>
            <p className="set-hint">{t('acc.logoutHint')}</p>
          </>
        )}
      </div>
    </div>
  );
}
