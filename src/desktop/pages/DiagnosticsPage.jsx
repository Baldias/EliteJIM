import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Flame,
  PauseCircle,
  Scale,
  TrendingDown,
  Utensils,
  Zap,
} from 'lucide-react';
import { useDesktopAccent, useDesktopState } from '../useDesktopState';
import { runAthleteDiagnostics } from '../analytics/diagnostics';
import InfoTip from '../components/InfoTip';
import PinToMobileButton from '../components/PinToMobileButton';
import { tr } from '../../i18n';

const CATEGORY_META = {
  regression: { label: 'Calo carichi', Icon: TrendingDown },
  plateau: { label: 'Stallo', Icon: PauseCircle },
  under_mev: { label: 'Volume basso', Icon: ArrowDownCircle },
  junk_volume: { label: 'Volume eccessivo', Icon: Flame },
  fatigue_conflict: { label: 'Recupero breve', Icon: Clock },
  imbalance: { label: 'Squilibrio', Icon: Scale },
  nutrition_drift: { label: 'Nutrizione', Icon: Utensils },
};

const SEVERITY_META = {
  critical: { label: 'Priorità alta', sectionTitle: 'Priorità alta' },
  warning: { label: 'Attenzione', sectionTitle: 'Da correggere' },
  optimization: { label: 'Ottimizza', sectionTitle: 'Margini di ottimizzazione' },
};

export default function DiagnosticsPage() {
  const navigate = useNavigate();
  const state = useDesktopState();
  const accent = useDesktopAccent();
  const [now] = useState(() => Date.now());
  const [severityFilter, setSeverityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [expandedId, setExpandedId] = useState(null);

  const diag = useMemo(() => runAthleteDiagnostics(state, { now }), [now, state]);

  const categoryCounts = useMemo(() => {
    const map = {};
    for (const a of diag.alerts) {
      map[a.category] = (map[a.category] || 0) + 1;
    }
    return map;
  }, [diag.alerts]);

  const activeCategories = useMemo(
    () => Object.entries(CATEGORY_META).filter(([key]) => (categoryCounts[key] || 0) > 0),
    [categoryCounts],
  );

  const filtered = useMemo(() => diag.alerts.filter(a => {
    if (severityFilter !== 'all' && a.severity !== severityFilter) return false;
    if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
    return true;
  }), [categoryFilter, diag.alerts, severityFilter]);

  const groupedSections = useMemo(() => {
    if (severityFilter !== 'all') {
      return [{
        severity: severityFilter,
        title: tr(SEVERITY_META[severityFilter]?.sectionTitle || ''),
        items: filtered,
      }];
    }
    return ['critical', 'warning', 'optimization']
      .map(sev => ({
        severity: sev,
        title: tr(SEVERITY_META[sev].sectionTitle),
        items: filtered.filter(a => a.severity === sev),
      }))
      .filter(sec => sec.items.length > 0);
  }, [filtered, severityFilter]);

  const toggleSeverity = (sev) => {
    setSeverityFilter(prev => (prev === sev ? 'all' : sev));
  };

  const openTarget = (alert) => {
    if (!alert.targetRoute) return;
    if (alert.targetFilter && (alert.targetRoute === '/progress' || alert.targetRoute === '/forecast')) {
      navigate(`${alert.targetRoute}?exercise=${encodeURIComponent(alert.targetFilter)}`);
    } else if (alert.targetFilter && alert.targetRoute === '/science') {
      navigate(`${alert.targetRoute}?muscle=${encodeURIComponent(alert.targetFilter)}`);
    } else {
      navigate(alert.targetRoute);
    }
  };

  return (
    <div className="dj-page" style={{ maxWidth: 1120 }}>
      <div className="dj-page-header">
        <div className="dj-page-title-row">
          <h1 className="dj-page-title">{tr('Cosa non va')}</h1>
          <InfoTip
            title={tr('Diagnostica Automatica')}
            text={tr('Analizza 7 regole scientifiche: stalli reali, regressioni confermate (media mobile su 3 sedute e ≥2 cali consecutivi per evitare falsi allarmi), volumi sotto MEV o sopra MRV, conflitti fatica-frequenza, squilibri spinta/tirata e nutrizione.')}
          />
        </div>
        {(severityFilter !== 'all' || categoryFilter !== 'all') && (
          <button
            type="button"
            className="dj-btn is-sm"
            onClick={() => { setSeverityFilter('all'); setCategoryFilter('all'); }}
          >
            {tr('Mostra tutti')}
          </button>
        )}
      </div>

      {/* Interactive Health + Severity Hero */}
      <div className="dj-diag-hero">
        <div className="dj-diag-health">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="dj-kpi-label">
              <span>Health Score</span>
              <InfoTip
                title="Health Score"
                text={tr('Parte da 100 e scala punti in base a criticità (-16), avvisi (-7) e ottimizzazioni (-3) rilevati nei tuoi dati.')}
              />
            </span>
            <span className="dj-kpi-val">{diag.healthScore}/100</span>
          </div>
          <div className="dj-progress-track">
            <div
              className="dj-progress-fill"
              style={{ width: `${diag.healthScore}%`, background: accent.color }}
            />
          </div>
        </div>

        {[
          { sev: 'critical', label: tr('Critici'), count: diag.counts.critical, dot: 'is-accent' },
          { sev: 'warning', label: tr('Attenzione'), count: diag.counts.warning, dot: 'is-white' },
          { sev: 'optimization', label: tr('Ottimizza'), count: diag.counts.optimization, dot: '' },
        ].map(item => (
          <button
            key={item.sev}
            type="button"
            className={`dj-diag-sev-btn ${severityFilter === item.sev ? 'is-active' : ''}`}
            onClick={() => toggleSeverity(item.sev)}
          >
            <span className="dj-kpi-label">
              <span className={`dj-dot ${item.dot}`} />
              <span>{item.label}</span>
            </span>
            <span className="dj-kpi-val">{item.count}</span>
            <span className="dj-kpi-hint">
              {severityFilter === item.sev ? tr('Filtro attivo') : tr('Clicca per filtrare')}
            </span>
          </button>
        ))}
      </div>

      {/* Visual Category Pill Strip with Icons */}
      {activeCategories.length > 0 && (
        <div className="dj-diag-pills">
          <button
            type="button"
            className={`dj-diag-pill ${categoryFilter === 'all' ? 'is-active' : ''}`}
            onClick={() => setCategoryFilter('all')}
          >
            <span>{tr('Tutte le categorie')}</span>
            <span className="dj-diag-pill-count">{diag.alerts.length}</span>
          </button>
          {activeCategories.map(([key, meta]) => {
            const IconComp = meta.Icon;
            return (
              <button
                key={key}
                type="button"
                className={`dj-diag-pill ${categoryFilter === key ? 'is-active' : ''}`}
                onClick={() => setCategoryFilter(prev => (prev === key ? 'all' : key))}
              >
                <IconComp size={14} />
                <span>{tr(meta.label)}</span>
                <span className="dj-diag-pill-count">{categoryCounts[key]}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Priority-Grouped Scannable Issue Cards */}
      {filtered.length === 0 ? (
        <div className="dj-card dj-empty">
          <CheckCircle2 size={24} style={{ color: accent.color }} />
          <div style={{ fontWeight: 650, color: 'var(--dj-text)', fontSize: '0.95rem' }}>
            {diag.alerts.length === 0
              ? tr('Tutto in regola.')
              : tr('Nessun avviso corrisponde ai filtri selezionati.')}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          {groupedSections.map(sec => (
            <section key={sec.severity} className="dj-diag-section">
              <div className="dj-diag-section-head">
                <div className="dj-diag-section-title">
                  <span className={`dj-dot ${sec.severity === 'critical' ? 'is-accent' : sec.severity === 'warning' ? 'is-white' : ''}`} />
                  <span>{sec.title}</span>
                </div>
                <span className="dj-tag">{sec.items.length}</span>
              </div>

              <div className="dj-diag-grid">
                {sec.items.map(alert => {
                  const meta = CATEGORY_META[alert.category] || { label: alert.category, Icon: PauseCircle };
                  const CatIcon = meta.Icon;
                  const isUnderMev = alert.category === 'under_mev';
                  const isResolveOpen = !isUnderMev && expandedId === alert.id;
                  return (
                    <article key={alert.id} className={`dj-diag-card is-${alert.severity}`}>
                      <div className="dj-diag-card-top">
                        <div className="dj-diag-cat">
                          <span className="dj-diag-icon">
                            <CatIcon size={17} />
                          </span>
                          <span className="dj-diag-cat-name">{tr(meta.label)}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                          <PinToMobileButton
                            compact
                            pin={{
                              id: `diag:${alert.id}`,
                              kind: 'diagnostic',
                              categoryLabel: tr(meta.label),
                              title: alert.title,
                              value: alert.metrics?.[0]?.value || null,
                              detail: alert.summary,
                              action: alert.action,
                              metrics: alert.metrics || [],
                            }}
                          />
                          {!isUnderMev && (
                            <button
                              type="button"
                              className={`dj-btn is-sm ${isResolveOpen ? 'is-primary' : ''}`}
                              onClick={() => setExpandedId(prev => (prev === alert.id ? null : alert.id))}
                            >
                              <span>{isResolveOpen ? tr('Chiudi') : tr('Risolvi')}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <h3 className="dj-diag-title">{alert.title}</h3>
                        <p className="dj-diag-summary">{alert.summary}</p>
                      </div>

                      {Array.isArray(alert.metrics) && alert.metrics.length > 0 && (
                        <div className="dj-diag-metrics">
                          {alert.metrics.slice(0, 2).map(m => (
                            <div key={m.label} className="dj-diag-metric">
                              <span className="dj-diag-metric-k">{m.label}</span>
                              <span className="dj-diag-metric-v">{m.value}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {!isUnderMev && (
                        <div className="dj-diag-action">
                          <Zap size={14} />
                          <span>
                            <strong style={{ color: 'var(--dj-text)' }}>{tr('Azione')}: </strong>
                            {alert.action}
                          </span>
                        </div>
                      )}

                      {isResolveOpen && (
                        <div style={{ padding: '12px 14px', borderRadius: 9, background: '#050505', border: '1px solid #26262E', display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.79rem', lineHeight: 1.5, color: 'var(--dj-muted)' }}>
                          {alert.rationale && (
                            <div>
                              <strong style={{ color: 'var(--dj-text)' }}>{tr('Perché succede')}: </strong>
                              <span>{alert.rationale}</span>
                            </div>
                          )}
                          <div>
                            <strong style={{ color: accent.color }}>{tr('Come procedere')}: </strong>
                            <span style={{ color: 'var(--dj-text)' }}>{alert.action}</span>
                          </div>
                          {alert.targetRoute && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 2 }}>
                              <button type="button" className="dj-btn is-sm" onClick={() => openTarget(alert)}>
                                <span>{tr('Vai ai dati')}</span>
                                <ArrowUpRight size={12} />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
