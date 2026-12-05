import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Dumbbell, FileBarChart2, RefreshCw, Save, Search } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { getExerciseStats, sortExercisesByStreakAndRecency } from '../../utils/exerciseStreaks';
import { SCIENCE_MUSCLES } from '../../utils/scienceV3';
import { useDesktopSync } from '../sync/syncState';
import { tr } from '../../i18n';

export default function CommandPalette({ open, onClose, onOpenSyncModal }) {
  const navigate = useNavigate();
  const history = useStore(s => s.history || []);
  const { source, syncNow, saveToIcloud, isDemo } = useDesktopSync();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const trainedExercises = useMemo(() => {
    const stats = getExerciseStats(history);
    return sortExercisesByStreakAndRecency(new Set(stats.keys()), stats).slice(0, 60);
  }, [history]);

  const items = useMemo(() => {
    const base = [
      { id: 'nav-overview', group: tr('Pagine'), label: tr('Overview'), icon: ArrowRight, run: () => navigate('/') },
      { id: 'nav-diag', group: tr('Pagine'), label: tr('Diagnostica'), icon: ArrowRight, run: () => navigate('/diagnostics') },
      { id: 'nav-forecast', group: tr('Pagine'), label: tr('Previsioni'), icon: ArrowRight, run: () => navigate('/forecast') },
      { id: 'nav-progress', group: tr('Pagine'), label: tr('Progressi'), icon: ArrowRight, run: () => navigate('/progress') },
      { id: 'nav-science', group: tr('Pagine'), label: 'Science Lab', icon: ArrowRight, run: () => navigate('/science') },
      { id: 'nav-fatigue', group: tr('Pagine'), label: tr('Fatica & Recupero'), icon: ArrowRight, run: () => navigate('/fatigue') },
      { id: 'nav-history', group: tr('Pagine'), label: tr('Cronologia'), icon: ArrowRight, run: () => navigate('/history') },
      { id: 'nav-routines', group: tr('Pagine'), label: tr('Schede'), icon: ArrowRight, run: () => navigate('/routines') },
      { id: 'nav-nutrition', group: tr('Pagine'), label: tr('Nutrizione'), icon: ArrowRight, run: () => navigate('/nutrition') },
      { id: 'nav-report', group: tr('Pagine'), label: tr('Report'), icon: FileBarChart2, run: () => navigate('/report-studio') },
    ];

    if (!isDemo) {
      base.push({
        id: 'act-icloud-config',
        group: tr('Azioni'),
        label: tr('Configura sorgente iCloud'),
        icon: RefreshCw,
        run: () => onOpenSyncModal(),
      });
      if (source) {
        base.push({
          id: 'act-icloud-sync',
          group: tr('Azioni'),
          label: tr('Sincronizza ora da iCloud'),
          icon: RefreshCw,
          run: () => syncNow({ askPermission: true }),
        });
        base.push({
          id: 'act-icloud-save',
          group: tr('Azioni'),
          label: tr('Salva modifiche desktop su iCloud'),
          icon: Save,
          run: () => saveToIcloud(),
        });
      }
    }

    for (const m of SCIENCE_MUSCLES) {
      base.push({
        id: `mus-${m}`,
        group: tr('Muscoli'),
        label: m,
        icon: ArrowRight,
        run: () => navigate(`/science?muscle=${encodeURIComponent(m)}`),
      });
    }

    for (const ex of trainedExercises) {
      base.push({
        id: `ex-${ex}`,
        group: tr('Esercizi'),
        label: ex,
        icon: Dumbbell,
        run: () => navigate(`/progress?exercise=${encodeURIComponent(ex)}`),
      });
    }

    const q = query.trim().toLowerCase();
    if (!q) return base.slice(0, 12);
    return base.filter(it => it.label.toLowerCase().includes(q) || it.group.toLowerCase().includes(q)).slice(0, 16);
  }, [isDemo, navigate, onOpenSyncModal, query, saveToIcloud, source, syncNow, trainedExercises]);

  const activeIdx = items.length ? Math.min(selectedIndex, items.length - 1) : 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(i => (items.length ? (i + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(i => (items.length ? (i - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIdx]) {
        e.preventDefault();
        items[activeIdx].run();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIdx, items, onClose, open]);

  if (!open) return null;

  return (
    <div className="dj-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Command Palette">
      <div className="dj-cmd-modal" onClick={e => e.stopPropagation()}>
        <div className="dj-cmd-input-row">
          <Search size={15} style={{ color: 'var(--dj-dim)' }} />
          <input
            autoFocus
            className="dj-cmd-input"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSelectedIndex(0); }}
            placeholder={tr('Cerca o vai a…')}
          />
          <span className="dj-kbd">ESC</span>
        </div>
        <div className="dj-cmd-results">
          {items.length === 0 ? (
            <div className="dj-empty" style={{ padding: '24px 16px' }}>
              {tr('Nessun risultato trovato.')}
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const isAct = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`dj-cmd-row ${isAct ? 'is-active' : ''}`}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => { item.run(); onClose(); }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <Icon size={13} style={{ color: isAct ? 'var(--dj-accent)' : 'var(--dj-dim)' }} />
                    <span>{item.label}</span>
                  </span>
                  <span style={{ fontSize: '0.72rem', color: 'var(--dj-dim)' }}>{item.group}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
