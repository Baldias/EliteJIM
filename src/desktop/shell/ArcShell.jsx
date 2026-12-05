import React, { useEffect, useMemo, useState } from 'react';
import { PanelLeftOpen, RefreshCw, Cloud, X, Keyboard } from 'lucide-react';
import eliteJimLogo from '../../assets/elitejim-logo-script.png?inline';
import { useStore } from '../../store/useStore';
import { useDesktopSync } from '../sync/syncState';
import { runAthleteDiagnostics } from '../analytics/diagnostics';
import ArcSidebar from './ArcSidebar';
import CommandPalette from './CommandPalette';
import IcloudOnboardingModal from './IcloudOnboardingModal';
import { tr } from '../../i18n';
import './ArcShell.css';

export default function ArcShell({ children }) {
  const history = useStore(s => s.history || []);
  const customExercises = useStore(s => s.customExercises);
  const exerciseOverrides = useStore(s => s.exerciseOverrides);
  const scienceState = useStore(s => s.scienceState);
  const weightLog = useStore(s => s.weightLog);
  const foodDiary = useStore(s => s.foodDiary);
  const bodyweight = useStore(s => s.bodyweight);
  const scienceReport = useStore(s => s.scienceReport);

  const {
    status,
    source,
    deltaNotice,
    dismissDeltaNotice,
    syncNow,
    importFileFallback,
  } = useDesktopSync();

  const [collapsed, setCollapsed] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);

  const diagCounts = useMemo(() => {
    const res = runAthleteDiagnostics({
      history,
      customExercises,
      exerciseOverrides,
      scienceState,
      weightLog,
      foodDiary,
      bodyweight,
      scienceReport,
    });
    return res.counts.critical + res.counts.warning;
  }, [bodyweight, customExercises, exerciseOverrides, foodDiary, history, scienceReport, scienceState, weightLog]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen(v => !v);
      } else if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 's' || e.key.toLowerCase() === 'b')) {
        e.preventDefault();
        setCollapsed(v => !v);
      } else if (e.key === '?' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        setShortcutsOpen(v => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showInitialOnboarding = status === 'unlinked' && !onboardingDismissed && !history.length;

  return (
    <div
      className={`dj-frame ${collapsed ? 'is-collapsed' : ''}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const f = e.dataTransfer?.files?.[0];
        if (f && f.name.toLowerCase().endsWith('.json')) {
          e.preventDefault();
          importFileFallback(f);
        }
      }}
    >
      <ArcSidebar
        alertCount={diagCounts}
        onCollapse={() => setCollapsed(true)}
        onOpenCommand={() => setCommandOpen(true)}
        onOpenSyncModal={() => setSyncModalOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      {collapsed && (
        <button
          type="button"
          className="dj-expand-handle"
          onClick={() => setCollapsed(false)}
          title={tr('Mostra barra laterale (⌘S)')}
        >
          <PanelLeftOpen size={14} />
          <img src={eliteJimLogo} alt="EliteJIM" style={{ height: 18, width: 'auto', display: 'block' }} />
        </button>
      )}

      <main className="dj-canvas">
        {status === 'needs_permission' && (
          <div className="dj-canvas-banner">
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Cloud size={14} style={{ color: 'var(--dj-accent)' }} />
              <span>{source?.fileName || source?.name} · {tr('Ricollega per sincronizzare')}</span>
            </span>
            <button type="button" className="dj-btn is-primary is-sm" onClick={() => syncNow({ askPermission: true })}>
              <RefreshCw size={12} />
              <span>{tr('Ricollega')}</span>
            </button>
          </div>
        )}

        {status === 'unlinked' && history.length > 0 && !onboardingDismissed && (
          <div className="dj-canvas-banner">
            <span>{tr('Collega il file EliteJIM_Backup.json su iCloud Drive per l’aggiornamento automatico.')}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="dj-btn is-primary is-sm" onClick={() => setSyncModalOpen(true)}>
                {tr('Collega iCloud')}
              </button>
              <button type="button" className="dj-icon-btn" style={{ width: 24, height: 24 }} onClick={() => setOnboardingDismissed(true)} aria-label={tr('Nascondi')}>
                <X size={13} />
              </button>
            </div>
          </div>
        )}

        {deltaNotice && (
          <div className="dj-canvas-banner">
            <span>
              <span className="dj-dot success" style={{ marginRight: 8 }} />
              {deltaNotice.saved
                ? `${tr('Salvato su iCloud')}: ${deltaNotice.fileName}`
                : `${tr('Sincronizzato da iCloud')}: ${deltaNotice.fileName}${deltaNotice.workoutsDelta > 0 ? ` (+${deltaNotice.workoutsDelta} ${tr('sedute')})` : ''}`}
            </span>
            <button type="button" className="dj-icon-btn" style={{ width: 24, height: 24 }} onClick={dismissDeltaNotice} aria-label={tr('Chiudi')}>
              <X size={12} />
            </button>
          </div>
        )}

        {children}
      </main>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onOpenSyncModal={() => setSyncModalOpen(true)}
      />

      <IcloudOnboardingModal
        open={syncModalOpen || showInitialOnboarding}
        onClose={() => { setSyncModalOpen(false); setOnboardingDismissed(true); }}
      />

      {shortcutsOpen && (
        <div className="dj-modal-backdrop" onClick={() => setShortcutsOpen(false)} role="dialog" aria-modal="true" aria-label={tr('Scorciatoie')}>
          <div className="dj-cmd-modal" style={{ width: 'min(400px, 100%)', padding: 20, gap: 14 }} onClick={e => e.stopPropagation()}>
            <div className="dj-card-head">
              <h3 className="dj-card-title"><Keyboard size={15} /> {tr('Scorciatoie')}</h3>
              <button type="button" className="dj-icon-btn" onClick={() => setShortcutsOpen(false)}><X size={14} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.82rem', color: 'var(--dj-muted)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{tr('Apri Command Palette')}</span><span className="dj-kbd">⌘K / Ctrl+K</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{tr('Mostra/Nascondi Sidebar Arc')}</span><span className="dj-kbd">⌘S / Ctrl+B</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{tr('Mostra questa guida')}</span><span className="dj-kbd">?</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{tr('Import rapido backup')}</span><span className="dj-kbd">Drop .json</span></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
