import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Check, Copy, Download } from 'lucide-react';
import { useDesktopState } from '../useDesktopState';
import InfoTip from '../components/InfoTip';
import PinToMobileButton from '../components/PinToMobileButton';
import { buildExecutiveReport, executiveReportToMarkdown } from '../report/customReportBuilder';
import { exportExecutiveReportPdf } from '../report/customReportPdf';
import { locale, tr } from '../../i18n';

const PERIODS = [
  { days: 30, label: '30 giorni' },
  { days: 90, label: '3 mesi' },
  { days: 180, label: '6 mesi' },
];

export default function ReportStudioPage() {
  const navigate = useNavigate();
  const state = useDesktopState();
  const [now] = useState(() => Date.now());
  const [periodDays, setPeriodDays] = useState(90);
  const [copied, setCopied] = useState(false);

  const report = useMemo(() => buildExecutiveReport(state, { periodDays, now }), [now, periodDays, state]);

  const handleCopy = async () => {
    await navigator.clipboard?.writeText(executiveReportToMarkdown(report));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="dj-page is-editorial">
      <div className="dj-page-header">
        <div className="dj-page-title-row">
          <h1 className="dj-page-title">{tr('Report')}</h1>
          <span className="dj-page-datum">
            {new Date(report.range.start).toLocaleDateString(locale(), { day: '2-digit', month: 'short' })} → {new Date(report.range.end).toLocaleDateString(locale(), { day: '2-digit', month: 'short' })}
          </span>
        </div>

        <div className="dj-controls-row">
          <div className="dj-tabs">
            {PERIODS.map(p => (
              <button
                key={p.days}
                type="button"
                className={`dj-tab ${periodDays === p.days ? 'is-active' : ''}`}
                onClick={() => setPeriodDays(p.days)}
              >
                {tr(p.label)}
              </button>
            ))}
          </div>

          <button type="button" className="dj-btn is-sm" onClick={handleCopy}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? tr('Copiato!') : tr('Copia AI')}</span>
          </button>

          <button type="button" className="dj-btn is-primary is-sm" onClick={() => exportExecutiveReportPdf(report)}>
            <Download size={13} />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Period Summary Strip */}
      <div className="dj-metric-strip">
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">{tr('Sedute')}</span>
          <span className="dj-kpi-val">{report.kpi.workouts}</span>
        </div>
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">{tr('Serie allenanti')}</span>
          <span className="dj-kpi-val">{report.kpi.totalSets}</span>
        </div>
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">
            <span>Overload</span>
            <InfoTip
              title="Overload Rate"
              text={tr('Percentuale di sedute in cui almeno un esercizio ha migliorato l’1RM stimato rispetto alla seduta precedente.')}
            />
          </span>
          <span className="dj-kpi-val">{report.kpi.overloadRate != null ? `${report.kpi.overloadRate}%` : '—'}</span>
        </div>
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">PR</span>
          <span className="dj-kpi-val">{report.kpi.prCount}</span>
        </div>
      </div>

      {/* 1. Progressioni migliori */}
      <section className="dj-card">
        <div className="dj-card-head">
          <h2 className="dj-card-title">
            <span>{tr('Progressioni migliori')}</span>
            <InfoTip
              title={tr('Filtro esercizi consolidati')}
              text={tr('Vengono mostrati solo gli esercizi con almeno {min} sedute distribuite su {days}+ giorni, escludendo quelli appena iniziati o con pochi inserimenti.', { min: report.minSessions, days: report.minSpanDays })}
            />
          </h2>
          {report.kpi.excludedSparseCount > 0 && (
            <span className="dj-page-datum">
              {tr('{n} esercizi recenti esclusi', { n: report.kpi.excludedSparseCount })}
            </span>
          )}
        </div>

        {report.topProgressions.length === 0 ? (
          <div className="dj-kpi-hint">{tr('Nessuna progressione consolidata rilevata in questa finestra.')}</div>
        ) : (
          <div className="dj-table-wrap">
            <table className="dj-table">
              <thead>
                <tr>
                  <th>{tr('Esercizio')}</th>
                  <th>{tr('Inizio')}</th>
                  <th>{tr('Attuale')}</th>
                  <th>{tr('Guadagno')}</th>
                  <th>{tr('Sedute')}</th>
                </tr>
              </thead>
              <tbody>
                {report.topProgressions.map((ex, i) => (
                  <tr
                    key={ex.name}
                    className="is-clickable"
                    onClick={() => navigate(`/progress?exercise=${encodeURIComponent(ex.name)}`)}
                  >
                    <td style={{ fontWeight: 600 }}>{ex.name}</td>
                    <td style={{ color: 'var(--dj-muted)' }}>{ex.firstE1rm} kg</td>
                    <td>{ex.latestE1rm} kg</td>
                    <td>
                      <span className={`dj-delta ${i === 0 ? 'is-accent' : 'is-strong'}`}>
                        +{ex.deltaPct}%
                      </span>
                    </td>
                    <td style={{ color: 'var(--dj-dim)' }}>{ex.sessions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. Esercizi a rischio stallo */}
      <section className="dj-card">
        <div className="dj-card-head">
          <h2 className="dj-card-title">
            <span>{tr('Esercizi a rischio stallo')}</span>
            <InfoTip
              title={tr('Rischio Stallo')}
              text={tr('Esercizi consolidati in cui la media mobile su 3 sedute non cresce o cala per almeno 2 sedute consecutive, ignorando una singola giornata sotto tono.')}
            />
          </h2>
        </div>

        {report.stallRisks.length === 0 ? (
          <div className="dj-kpi-hint">{tr('Nessuno stallo rilevato tra gli esercizi consolidati.')}</div>
        ) : (
          <div className="dj-row-list">
            {report.stallRisks.map(ex => (
              <button
                key={ex.name}
                type="button"
                className="dj-row-item"
                onClick={() => navigate(`/forecast?exercise=${encodeURIComponent(ex.name)}`)}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.86rem', color: 'var(--dj-text)' }}>{ex.name}</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--dj-muted)', marginTop: 2 }}>{ex.reason}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="dj-tabular" style={{ fontSize: '0.82rem', color: 'var(--dj-text)', fontWeight: 600 }}>{ex.latestE1rm} kg</span>
                  <ArrowUpRight size={14} style={{ color: 'var(--dj-dim)' }} />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 3. Mancanze di serie settimanali */}
      <section className="dj-card">
        <div className="dj-card-head">
          <h2 className="dj-card-title">
            <span>{tr('Mancanze di serie settimanali')}</span>
            <InfoTip
              title="MEV (Minimum Effective Volume)"
              text={tr('Numero minimo di serie allenanti dirette a settimana necessario per stimolare nuova ipertrofia. Sotto questa soglia il muscolo mantiene appena o regredisce.')}
            />
          </h2>
        </div>

        {report.volumeGaps.length === 0 ? (
          <div className="dj-kpi-hint">{tr('Tutti i distretti principali raggiungono almeno il volume minimo efficace (MEV).')}</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {report.volumeGaps.map((g, idx) => (
              <div key={g.muscle} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="dj-tabular" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.83rem' }}>
                  <span style={{ fontWeight: 600 }}>{g.muscle}</span>
                  <span>
                    <span style={{ color: idx === 0 ? 'var(--dj-accent)' : 'var(--dj-text)', fontWeight: 700 }}>{g.avgWeekly}</span>
                    <span style={{ color: 'var(--dj-dim)' }}> / {g.mev} {tr('serie/sett')} · {tr('mancano')} +{Math.max(1, Math.ceil(g.gap))}</span>
                  </span>
                </div>
                <div className="dj-progress-track">
                  <div
                    className="dj-progress-fill"
                    style={{
                      width: `${Math.round(g.ratio * 100)}%`,
                      background: idx === 0 ? 'var(--dj-accent)' : '#F5F5F5',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Piano d'azione */}
      <section className="dj-card">
        <div className="dj-card-head">
          <h2 className="dj-card-title">{tr("Piano d'azione")}</h2>
        </div>

        <div className="dj-row-list">
          {report.actionPlan.map(step => (
            <div key={step.priority} className="dj-row-item" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                <span className="dj-tabular" style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--dj-accent)', width: 18, flexShrink: 0 }}>
                  {step.priority}.
                </span>
                <div>
                  <div style={{ fontWeight: 650, fontSize: '0.86rem', color: 'var(--dj-text)' }}>{step.title}</div>
                  <div style={{ fontSize: '0.79rem', color: 'var(--dj-muted)', marginTop: 2, lineHeight: 1.45 }}>{step.detail}</div>
                </div>
              </div>
              <PinToMobileButton
                compact
                pin={{
                  id: `act:report-${step.priority}-${step.title}`,
                  kind: 'action',
                  categoryLabel: tr("Piano d'azione"),
                  title: step.title,
                  detail: step.detail,
                  action: step.detail,
                }}
              />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
