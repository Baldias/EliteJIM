import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  Check,
  Cloud,
  Dna,
  Dumbbell,
  FileBarChart2,
  FolderSync,
  Keyboard,
  LayoutDashboard,
  LineChart,
  PanelLeftClose,
  RefreshCw,
  Save,
  Search,
  Smartphone,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import eliteJimLogo from '../../assets/elitejim-logo-script.png?inline';
import { useStore } from '../../store/useStore';
import { SCIENCE_GLOWS } from '../../utils/theme';
import { useDesktopSync } from '../sync/syncState';
import { setViewOverride } from '../useDesktopMode';
import { tr } from '../../i18n';

export default function ArcSidebar({
  alertCount = 0,
  onCollapse,
  onOpenCommand,
  onOpenSyncModal,
  onOpenShortcuts,
}) {
  const location = useLocation();
  const theme = useStore(s => s.theme);
  const scienceGlow = useStore(s => s.scienceGlow);
  const language = useStore(s => s.language);
  const chooseTheme = useStore(s => s.chooseTheme);
  const setLanguage = useStore(s => s.setLanguage);

  const [accentOpen, setAccentOpen] = useState(false);
  const accentRef = useRef(null);

  useEffect(() => {
    if (!accentOpen) return;
    const onDown = (e) => {
      if (accentRef.current && !accentRef.current.contains(e.target)) setAccentOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setAccentOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [accentOpen]);

  const {
    status,
    source,
    hasUnsavedDesktopEdits,
    syncNow,
    saveToIcloud,
  } = useDesktopSync();

  const favorites = [
    { to: '/', label: tr('Overview'), icon: LayoutDashboard },
    { to: '/diagnostics', label: tr('Cosa non va'), icon: AlertTriangle, badge: alertCount > 0 ? alertCount : null },
    { to: '/forecast', label: tr('Previsioni'), icon: TrendingUp },
    { to: '/report-studio', label: tr('Report'), icon: FileBarChart2 },
  ];

  const analysisLinks = [
    { to: '/progress', label: tr('Progressi'), icon: LineChart },
    { to: '/science', label: 'Science Lab', icon: Dna },
    { to: '/fatigue', label: tr('Fatica & Recupero'), icon: Activity },
  ];

  const trainingLinks = [
    { to: '/history', label: tr('Cronologia'), icon: CalendarDays },
    { to: '/routines', label: tr('Schede'), icon: Dumbbell },
    { to: '/nutrition', label: tr('Nutrizione'), icon: Utensils },
  ];

  const syncLabel = status === 'demo'
    ? 'Demo'
    : source?.fileName || source?.name || tr('Collega iCloud');

  const activeGlow = SCIENCE_GLOWS.find(g => g.id === scienceGlow) || SCIENCE_GLOWS[0];

  return (
    <aside className="dj-sidebar" aria-label={tr('Navigazione desktop')}>
      <div className="dj-sidebar-top">
        <div className="dj-brand">
          {theme === 'og'
            ? <span className="dj-brand-wordmark">EliteJIM</span>
            : <img src={eliteJimLogo} alt="EliteJIM" className="dj-brand-logo" width="146" height="62" />}
        </div>
        <button
          type="button"
          className="dj-icon-btn"
          onClick={onCollapse}
          title={tr('Comprimi barra laterale (⌘S)')}
          aria-label={tr('Comprimi barra laterale')}
        >
          <PanelLeftClose size={15} />
        </button>
      </div>

      {/* Arc Command Bar trigger */}
      <button type="button" className="dj-cmd-trigger" onClick={onOpenCommand}>
        <span className="dj-cmd-trigger-left">
          <Search size={13} />
          <span>{tr('Cerca o vai a…')}</span>
        </span>
        <span className="dj-kbd">⌘K</span>
      </button>

      {/* Compact 1-line iCloud Sync Pill */}
      <div className={`dj-sync-pill ${hasUnsavedDesktopEdits ? 'is-dirty' : ''}`}>
        <button
          type="button"
          className="dj-sync-pill-left"
          style={{ textAlign: 'left' }}
          onClick={status === 'demo' ? undefined : onOpenSyncModal}
          title={status === 'demo' ? tr('Dati dimostrativi attivi') : tr('Configura sorgente iCloud')}
        >
          <span className={`dj-sync-dot ${status}`} />
          <span className="dj-sync-name">{syncLabel}</span>
        </button>

        {status !== 'demo' && (
          <div className="dj-sync-pill-actions">
            {source ? (
              <>
                <button
                  type="button"
                  className="dj-icon-btn"
                  style={{ width: 24, height: 24 }}
                  onClick={() => syncNow({ askPermission: true })}
                  title={tr('Ricarica ora dal file iCloud')}
                >
                  <RefreshCw size={12} />
                </button>
                <button
                  type="button"
                  className="dj-icon-btn"
                  style={{ width: 24, height: 24, color: hasUnsavedDesktopEdits ? 'var(--dj-accent)' : undefined }}
                  onClick={saveToIcloud}
                  title={tr('Salva le modifiche desktop sul file iCloud')}
                >
                  <Save size={12} />
                </button>
              </>
            ) : (
              <button
                type="button"
                className="dj-icon-btn"
                style={{ width: 24, height: 24, color: 'var(--dj-accent)' }}
                onClick={onOpenSyncModal}
                title={tr('Collega iCloud')}
              >
                <Cloud size={13} />
              </button>
            )}
            <button
              type="button"
              className="dj-icon-btn"
              style={{ width: 24, height: 24 }}
              onClick={onOpenSyncModal}
              title={tr('Configura sorgente iCloud')}
            >
              <FolderSync size={12} />
            </button>
          </div>
        )}
      </div>

      {/* Arc Favorites 2x2 Grid */}
      <div className="dj-favorites">
        {favorites.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.to;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={`dj-fav-tile ${active ? 'is-active' : ''}`}
            >
              <Icon size={15} />
              <span>{item.label}</span>
              {item.badge != null && <span className="dj-fav-count">{item.badge}</span>}
            </NavLink>
          );
        })}
      </div>

      {/* Spaces */}
      <div className="dj-nav-group">
        <div className="dj-nav-heading">{tr('Analisi')}</div>
        {analysisLinks.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `dj-nav-item ${isActive ? 'is-active' : ''}`}
            >
              <span className="dj-nav-item-left">
                <Icon size={14} />
                <span>{item.label}</span>
              </span>
            </NavLink>
          );
        })}
      </div>

      <div className="dj-nav-group">
        <div className="dj-nav-heading">{tr('Dati')}</div>
        {trainingLinks.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `dj-nav-item ${isActive ? 'is-active' : ''}`}
            >
              <span className="dj-nav-item-left">
                <Icon size={14} />
                <span>{item.label}</span>
              </span>
            </NavLink>
          );
        })}
      </div>

      <div className="dj-sidebar-spacer" />

      {/* Minimal Footer Dock with Accent Color Picker */}
      <div className="dj-footer-dock" ref={accentRef}>
        <button
          type="button"
          className="dj-dock-pill"
          onClick={() => setAccentOpen(v => !v)}
          title={tr('Scegli accent colour')}
        >
          <span
            className="dj-accent-swatch"
            style={{ background: theme === 'og' ? 'rgb(0, 180, 230)' : `rgb(${activeGlow.rgb})` }}
          />
          <span>{tr('Colore')}</span>
        </button>

        {accentOpen && (
          <div className="dj-accent-popover" role="menu">
            {SCIENCE_GLOWS.map(g => {
              const active = theme !== 'og' && scienceGlow === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  className={`dj-accent-opt ${active ? 'is-active' : ''}`}
                  onClick={() => { chooseTheme('science-v3', g.id); setAccentOpen(false); }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <span className="dj-accent-swatch" style={{ background: `rgb(${g.rgb})` }} />
                    <span>{g.name}</span>
                  </span>
                  {active && <Check size={12} style={{ color: `rgb(${g.rgb})` }} />}
                </button>
              );
            })}
            <button
              type="button"
              className={`dj-accent-opt ${theme === 'og' ? 'is-active' : ''}`}
              onClick={() => { chooseTheme('og', scienceGlow); setAccentOpen(false); }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className="dj-accent-swatch" style={{ background: 'rgb(0, 180, 230)' }} />
                <span>OG Blue</span>
              </span>
              {theme === 'og' && <Check size={12} style={{ color: 'rgb(0, 180, 230)' }} />}
            </button>
          </div>
        )}

        <button
          type="button"
          className="dj-dock-pill"
          onClick={() => setLanguage(language === 'en' ? 'it' : 'en')}
          title={tr('Cambia lingua')}
        >
          <span>{(language || 'it').toUpperCase()}</span>
        </button>

        <button
          type="button"
          className="dj-dock-pill"
          onClick={onOpenShortcuts}
          title={tr('Scorciatoie da tastiera')}
        >
          <Keyboard size={11} />
          <span>?</span>
        </button>

        <button
          type="button"
          className="dj-dock-pill"
          onClick={() => setViewOverride('mobile')}
          title={tr('Anteprima vista mobile')}
        >
          <Smartphone size={11} />
          <span>{tr('Mobile')}</span>
        </button>
      </div>
    </aside>
  );
}
