import React, { useRef, useState } from 'react';
import { Cloud, FileJson, FolderOpen, Upload, X } from 'lucide-react';
import { useDesktopSync } from '../sync/syncState';
import { tr } from '../../i18n';

export default function IcloudOnboardingModal({ open, onClose }) {
  const {
    source,
    error,
    fsSupported,
    dirSupported,
    linkFile,
    linkDirectory,
    importFileFallback,
    unlinkSource,
  } = useDesktopSync();

  const fileInputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  if (!open) return null;

  const handleFilePick = async (file) => {
    if (!file) return;
    const ok = await importFileFallback(file);
    if (ok) onClose();
  };

  return (
    <div className="dj-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={tr('Sincronizzazione iCloud Drive')}>
      <div className="dj-cmd-modal" style={{ width: 'min(540px, 100%)', padding: 22, gap: 16 }} onClick={e => e.stopPropagation()}>
        <div className="dj-card-head">
          <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 750, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Cloud size={17} style={{ color: 'var(--dj-accent)' }} />
            <span>{tr('Collega il backup su iCloud Drive')}</span>
          </h2>
          <button type="button" className="dj-icon-btn" onClick={onClose} aria-label={tr('Chiudi')}>
            <X size={14} />
          </button>
        </div>

        {source && (
          <div className="dj-sync-pill" style={{ padding: '9px 12px' }}>
            <span className="dj-sync-pill-left">
              <span className="dj-dot success" />
              <span style={{ fontSize: '0.8rem' }}>{source.fileName || source.name}</span>
            </span>
            <button type="button" className="dj-btn is-sm" onClick={unlinkSource}>
              {tr('Scollega')}
            </button>
          </div>
        )}

        {error && (
          <div style={{ padding: '8px 12px', borderRadius: 8, background: '#140b0b', border: '1px solid #3a1818', color: '#FF453A', fontSize: '0.8rem' }}>
            {error}
          </div>
        )}

        <div className="dj-bento-equal" style={{ gap: 10 }}>
          <button
            type="button"
            className="dj-card"
            style={{ textAlign: 'left', padding: 15, cursor: fsSupported ? 'pointer' : 'not-allowed', opacity: fsSupported ? 1 : 0.5 }}
            disabled={!fsSupported}
            onClick={async () => {
              const ok = await linkFile();
              if (ok) onClose();
            }}
          >
            <FileJson size={18} style={{ color: 'var(--dj-accent)' }} />
            <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>{tr('Singolo file iCloud')}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--dj-muted)' }}>EliteJIM_Backup.json</div>
          </button>

          <button
            type="button"
            className="dj-card"
            style={{ textAlign: 'left', padding: 15, cursor: dirSupported ? 'pointer' : 'not-allowed', opacity: dirSupported ? 1 : 0.5 }}
            disabled={!dirSupported}
            onClick={async () => {
              const ok = await linkDirectory();
              if (ok) onClose();
            }}
          >
            <FolderOpen size={18} style={{ color: 'var(--dj-muted)' }} />
            <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>{tr('Cartella iCloud')}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--dj-muted)' }}>{tr('Auto-rileva il più recente')}</div>
          </button>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer?.files?.[0];
            if (f) handleFilePick(f);
          }}
          style={{
            border: `1px dashed ${dragging ? 'var(--dj-accent)' : '#262626'}`,
            borderRadius: 10,
            padding: '14px',
            textAlign: 'center',
            background: '#050505',
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={(e) => handleFilePick(e.target.files?.[0])}
          />
          <button type="button" className="dj-btn is-sm" onClick={() => fileInputRef.current?.click()}>
            <Upload size={12} />
            <span>{tr('Carica file JSON manuale')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
