import React, { useEffect, useRef, useState } from 'react';
import { X, Plus } from 'lucide-react';
import { usePlayer } from '../lib/store.jsx';

export default function PlaylistModal({ open, onClose, onCreated }) {
  const { createPlaylist, t } = usePlayer();
  const [name, setName] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setName('');
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  const submit = (e) => {
    e.preventDefault();
    const pl = createPlaylist(name);
    onClose();
    onCreated?.(pl);
  };
  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal modal--sm" onSubmit={submit} role="dialog" aria-modal="true" aria-label={t('nav.newPlaylist')}>
        <div className="modal-head">
          <h3>{t('nav.newPlaylist')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('c.close')}>
            <X size={18} />
          </button>
        </div>
        <p className="modal-sub">{t('home.newPlaylistHint')}.</p>
        <input ref={inputRef} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('home.newPlaylist')} maxLength={60} />
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t('c.cancel')}
          </button>
          <button type="submit" className="btn btn-primary">
            <Plus size={16} /> {t('row.createPlaylist')}
          </button>
        </div>
      </form>
    </div>
  );
}
