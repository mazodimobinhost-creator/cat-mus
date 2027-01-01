import React, { useEffect, useState } from 'react';
import { X, User, LogIn, UserPlus, LogOut, RefreshCw, CheckCircle2, AlertTriangle, Cloud, Server, Smartphone } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';
import { formatDateTime, num, cls } from '../lib/utils.js';
import Logo from './Logo.jsx';

/** Account / login sheet — "Welcome back" mockup: email or username + password, green pill Log In,
 *  alternative sign-in ("Continue on this device"), sign-up link at the bottom. */
export default function AccountModal() {
  const p = usePlayer();
  const { accountOpen, setAccountOpen, user, authBusy, authSubmit, logout, syncState, syncNow, likedList, playlists, history, t, localAccounts } = p;
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!accountOpen) return undefined;
    setError('');
    setPassword('');
    setMode('login');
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
    syncState.status === 'error'
      ? t('acc.syncError')
      : localAccounts
        ? t('acc.localSync')
        : syncState.status === 'syncing'
          ? t('acc.syncing')
          : syncState.at
            ? t('acc.syncSynced', { at: formatDateTime(new Date(syncState.at).toISOString()) })
            : t('acc.syncIdle');

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && setAccountOpen(false)}>
      <div className="modal modal--account auth3" role="dialog" aria-modal="true" aria-label={t('acc.title')}>
        <button type="button" className="icon-btn auth3-close" onClick={() => setAccountOpen(false)} aria-label={t('c.close')}>
          <X size={20} />
        </button>

        {!user ? (
          <>
            <div className="auth3-logo">
              <Logo size={54} />
            </div>
            <h2 className="auth3-title">{mode === 'register' ? t('acc.register') : t('acc.welcomeBack')}</h2>
            <p className="auth3-sub">{mode === 'register' ? t('acc.registerHint') : t('acc.welcomeSub')}</p>
            <form className="auth3-form" onSubmit={submit}>
              <label className="auth3-field">
                <span>{t('acc.emailOrUser')}</span>
                <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder={t('acc.usernamePh')} autoComplete="username" dir="ltr" maxLength={24} autoFocus required />
              </label>
              <label className="auth3-field">
                <span>{t('acc.password')}</span>
                <div className="field-pass">
                  <input className="input" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('acc.passwordPh')} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} dir="ltr" maxLength={100} required />
                  <button type="button" className="btn btn-ghost btn-mini" onClick={() => setShow((v) => !v)}>
                    {show ? t('acc.hide') : t('acc.show')}
                  </button>
                </div>
              </label>
              {error && (
                <div className="auth-error" role="alert">
                  <AlertTriangle size={15} /> {error}
                </div>
              )}
              <button type="submit" className="btn auth3-submit" disabled={authBusy}>
                {authBusy ? t('acc.busy') : mode === 'register' ? t('acc.registerBtn') : t('acc.login')}
              </button>
            </form>
            <div className="auth3-or">
              <span>{t('acc.or') || 'or'}</span>
            </div>
            <div className="auth3-alt">
              <button type="button" className="auth3-alt-btn" onClick={() => setAccountOpen(false)}>
                <Smartphone size={17} /> {t('acc.altSignIn')}
              </button>
              <div className="auth3-alt-row">
                <span className="auth3-alt-chip">
                  {localAccounts ? <Server size={15} /> : <Cloud size={16} />} {localAccounts ? t('acc.localSync') : t('acc.note')}
                </span>
              </div>
            </div>
            <p className="auth3-switch">
              {mode === 'register' ? t('acc.haveAccount') : t('acc.noAccount')}{' '}
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'register' ? 'login' : 'register');
                  setError('');
                }}
              >
                {mode === 'register' ? t('acc.loginLink') : t('acc.signUpLink')}
              </button>
            </p>
          </>
        ) : (
          <>
            <div className="modal-head">
              <h3>
                <User size={18} /> {t('acc.title')}
              </h3>
              <button type="button" className="icon-btn" onClick={() => setAccountOpen(false)} aria-label={t('c.close')}>
                <X size={18} />
              </button>
            </div>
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
