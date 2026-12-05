import React, { useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  ListChecks,
  PauseCircle,
  Scale,
  TrendingDown,
  Utensils,
  Zap,
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { runAthleteDiagnostics } from '../desktop/analytics/diagnostics';
import { Sheet } from '../pages/monitoring/Sheet';
import { tr } from '../i18n';

const CATEGORY_META = {
  regression: { label: 'Calo carichi', Icon: TrendingDown },
  plateau: { label: 'Stallo', Icon: PauseCircle },
  under_mev: { label: 'Volume basso', Icon: ArrowDownCircle },
  junk_volume: { label: 'Volume eccessivo', Icon: Flame },
  fatigue_conflict: { label: 'Recupero breve', Icon: Clock },
  imbalance: { label: 'Squilibrio', Icon: Scale },
  nutrition_drift: { label: 'Nutrizione', Icon: Utensils },
};

const SEVERITY_LABEL = {
  critical: 'Priorità alta',
  warning: 'Attenzione',
  optimization: 'Ottimizza',
};

const EMPTY_ARRAY = [];
const EMPTY_OBJECT = {};

export function MobileDiagnosticsSection() {
  const history = useStore(s => s.history) || EMPTY_ARRAY;
  const customExercises = useStore(s => s.customExercises) || EMPTY_ARRAY;
  const exerciseOverrides = useStore(s => s.exerciseOverrides) || EMPTY_OBJECT;
  const scienceState = useStore(s => s.scienceState);
  const weightLog = useStore(s => s.weightLog) || EMPTY_ARRAY;
  const foodDiary = useStore(s => s.foodDiary) || EMPTY_OBJECT;
  const bodyweight = useStore(s => s.bodyweight);

  const [now] = useState(() => Date.now());
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState('issues');

  const diag = useMemo(() => {
    if (!history.length) return null;
    return runAthleteDiagnostics(
      { history, customExercises, exerciseOverrides, scienceState, weightLog, foodDiary, bodyweight },
      { now },
    );
  }, [bodyweight, customExercises, exerciseOverrides, foodDiary, history, now, scienceState, weightLog]);

  if (!diag) return null;

  const top3 = diag.alerts.slice(0, 3);
  const openSheet = (tab) => {
    setSheetTab(tab);
    setSheetOpen(true);
  };

  return (
    <>
      <section className="home-section" aria-labelledby="home-diag-title">
        <div className="ej-section-header">
          <h2 className="ej-section-title" id="home-diag-title">{tr('Cosa non va')}</h2>
          <span className="home-diag-score-pill">
            <strong>{diag.healthScore}</strong>/100
          </span>
        </div>

        {diag.alerts.length === 0 ? (
          <div className="ej-card home-diag-empty">
            <CheckCircle2 size={20} />
            <span>{tr('Tutto in regola.')}</span>
          </div>
        ) : (
          <div className="ej-card home-diag-card">
            <div className="home-diag-list">
              {top3.map(alert => {
                const meta = CATEGORY_META[alert.category] || { label: alert.category, Icon: PauseCircle };
                const CatIcon = meta.Icon;
                return (
                  <button
                    key={alert.id}
                    type="button"
                    className={`home-diag-row is-${alert.severity}`}
                    onClick={() => openSheet('issues')}
                  >
                    <span className="home-diag-icon">
                      <CatIcon size={16} />
                    </span>
                    <div className="home-diag-copy">
                      <div className="home-diag-row-meta">
                        <span className={`home-diag-dot is-${alert.severity}`} />
                        <span>{tr(meta.label)}</span>
                      </div>
                      <strong className="home-diag-row-title">{alert.title}</strong>
                      <p className="home-diag-row-sub">{alert.summary}</p>
                    </div>
                    <ChevronRight size={16} className="home-diag-chevron" />
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className="home-diag-expand-btn"
              onClick={() => openSheet(diag.alerts.length > 3 ? 'issues' : 'plan')}
            >
              <ListChecks size={15} />
              <span>
                {diag.alerts.length > 3
                  ? tr('Espandi tutto ({n}) e Piano d’azione', { n: diag.alerts.length })
                  : tr('Apri Piano d’azione')}
              </span>
            </button>
          </div>
        )}
      </section>

      {sheetOpen && (
        <Sheet title={tr('Cosa non va')} full onClose={() => setSheetOpen(false)}>
          <div className="home-diag-sheet-head">
            <div className="home-diag-sheet-stat">
              <span>Health Score</span>
              <strong>{diag.healthScore}/100</strong>
            </div>
            <div className="home-diag-sheet-stat">
              <span>{tr('Critici')}</span>
              <strong>{diag.counts.critical}</strong>
            </div>
            <div className="home-diag-sheet-stat">
              <span>{tr('Attenzione')}</span>
              <strong>{diag.counts.warning}</strong>
            </div>
            <div className="home-diag-sheet-stat">
              <span>{tr('Ottimizza')}</span>
              <strong>{diag.counts.optimization}</strong>
            </div>
          </div>

          <div className="home-diag-sheet-tabs">
            <button
              type="button"
              className={`home-diag-sheet-tab ${sheetTab === 'issues' ? 'is-active' : ''}`}
              onClick={() => setSheetTab('issues')}
            >
              {tr('Criticità')} ({diag.alerts.length})
            </button>
            <button
              type="button"
              className={`home-diag-sheet-tab ${sheetTab === 'plan' ? 'is-active' : ''}`}
              onClick={() => setSheetTab('plan')}
            >
              {tr("Piano d'azione")} ({diag.alerts.length})
            </button>
          </div>

          {sheetTab === 'issues' ? (
            <div className="home-diag-sheet-list">
              {diag.alerts.map(alert => {
                const meta = CATEGORY_META[alert.category] || { label: alert.category, Icon: PauseCircle };
                const CatIcon = meta.Icon;
                return (
                  <article key={alert.id} className={`home-diag-sheet-card is-${alert.severity}`}>
                    <div className="home-diag-sheet-card-top">
                      <div className="home-diag-cat">
                        <span className="home-diag-icon">
                          <CatIcon size={16} />
                        </span>
                        <span className="home-diag-cat-label">{tr(meta.label)}</span>
                      </div>
                    </div>

                    <h3 className="home-diag-sheet-title">{alert.title}</h3>
                    <p className="home-diag-sheet-sub">{alert.summary}</p>
                    {alert.rationale && alert.category !== 'under_mev' && (
                      <p className="home-diag-sheet-rationale">{alert.rationale}</p>
                    )}

                    {Array.isArray(alert.metrics) && alert.metrics.length > 0 && (
                      <div className="home-diag-metrics">
                        {alert.metrics.slice(0, 2).map(m => (
                          <div key={m.label} className="home-diag-metric">
                            <span>{m.label}</span>
                            <strong>{m.value}</strong>
                          </div>
                        ))}
                      </div>
                    )}

                    {alert.category !== 'under_mev' && (
                      <div className="home-diag-action">
                        <Zap size={14} />
                        <span>
                          <strong>{tr('Azione')}: </strong>
                          {alert.action}
                        </span>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="home-diag-plan-list">
              {diag.alerts.map((alert, idx) => {
                const meta = CATEGORY_META[alert.category] || { label: alert.category };
                return (
                  <article key={alert.id} className={`home-diag-plan-step is-${alert.severity}`}>
                    <span className="home-diag-plan-num">{idx + 1}.</span>
                    <div className="home-diag-plan-body">
                      <div className="home-diag-plan-meta">
                        <span>{tr(meta.label)}</span>
                        <span>· {tr(SEVERITY_LABEL[alert.severity] || '')}</span>
                      </div>
                      <strong>{alert.title}</strong>
                      <p>{alert.action}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}
