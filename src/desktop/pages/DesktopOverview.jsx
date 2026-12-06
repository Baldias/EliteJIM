import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, CheckCircle2, Dumbbell, Pin, X } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useStore } from '../../store/useStore';
import { getAllExercises } from '../../data/exercises';
import { computeOverloadStats } from '../../utils/overload';
import { calculateWeeklyStreak, getRankByXp } from '../../utils/gamification';
import { computeMuscleFatigue } from '../../utils/muscleFatigue';
import { resolveUserGender } from '../../utils/splits';
import { resolveBodyweight } from '../../utils/oneRepMax';
import { useDesktopSync } from '../sync/syncState';
import { useDesktopAccent, useDesktopState } from '../useDesktopState';
import { runAthleteDiagnostics } from '../analytics/diagnostics';
import { buildMonthlyForecastMatrix } from '../analytics/loadForecast';
import { computeAcwrAndMonotony, computeDeloadReadinessIndex } from '../analytics/scienceMetrics';
import InfoTip from '../components/InfoTip';
import { locale, tr } from '../../i18n';

export default function DesktopOverview() {
  const navigate = useNavigate();
  const state = useDesktopState();
  const accent = useDesktopAccent();
  const addDesktopNotePin = useStore(s => s.addDesktopNotePin);
  const removeDesktopPin = useStore(s => s.removeDesktopPin);
  const { markDesktopDirty, hasUnsavedDesktopEdits, source, saveToIcloud } = useDesktopSync();
  const [now] = useState(() => Date.now());
  const [noteTitle, setNoteTitle] = useState('');
  const [noteDetail, setNoteDetail] = useState('');

  const db = useMemo(
    () => getAllExercises(state.customExercises, state.exerciseOverrides),
    [state.customExercises, state.exerciseOverrides],
  );
  const bw = useMemo(() => resolveBodyweight(state), [state]);

  const diagnostics = useMemo(() => runAthleteDiagnostics(state, { now }), [state, now]);
  const forecasts = useMemo(() => buildMonthlyForecastMatrix(state, { windowDays: 90, now }), [state, now]);
  const acwrData = useMemo(() => computeAcwrAndMonotony(state.history, { now, weeks: 12 }), [state.history, now]);
  const gender = resolveUserGender(state);
  const fatigue = useMemo(() => computeMuscleFatigue(state.history, db, now, { gender }), [state.history, db, now, gender]);
  const deload = useMemo(
    () => computeDeloadReadinessIndex(state, { acwrData, fatigue, diagnostics, now }),
    [acwrData, diagnostics, fatigue, now, state],
  );
  const overload = useMemo(
    () => computeOverloadStats(state.history, { exercisesDb: db, bodyweight: bw }),
    [bw, db, state.history],
  );
  const streak = useMemo(() => calculateWeeklyStreak(state.history, now), [now, state.history]);
  const rank = useMemo(() => getRankByXp(state.userXP), [state.userXP]);

  const acwrChartSeries = useMemo(
    () => acwrData.series.map(pt => ({
      label: new Date(pt.time).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' }),
      acuteSets: pt.acuteSets,
      chronicSets: pt.chronicSets,
    })),
    [acwrData.series],
  );

  const recentWorkouts = useMemo(
    () => [...state.history].sort((a, b) => Number(b.startTime) - Number(a.startTime)).slice(0, 4),
    [state.history],
  );

  const topForecasts = useMemo(
    () => forecasts.exercises.filter(e => e.status === 'ready' && e.sessionsCount >= 4).slice(0, 4),
    [forecasts.exercises],
  );
  const topAlerts = diagnostics.alerts.slice(0, 3);

  if (!state.history.length) {
    return (
      <div className="dj-page">
        <div className="dj-page-header">
          <h1 className="dj-page-title">Overview</h1>
        </div>
        <div className="dj-card dj-empty">
          <Dumbbell size={24} style={{ color: 'var(--dj-dim)' }} />
          <div style={{ fontWeight: 650, color: 'var(--dj-text)' }}>{tr('Nessuna seduta ancora caricata')}</div>
          <div style={{ maxWidth: 420 }}>
            {tr('Collega il file EliteJIM_Backup.json su iCloud Drive dalla barra laterale oppure apri ?demo.')}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="dj-page">
      <div className="dj-page-header">
        <div className="dj-page-title-row">
          <h1 className="dj-page-title">Overview</h1>
          <span className="dj-page-datum">{state.history.length} {tr('sedute')}</span>
        </div>
        <div className="dj-controls-row">
          <button type="button" className="dj-btn is-sm" onClick={() => navigate('/diagnostics')}>
            <span>{tr('Cosa non va')} ({diagnostics.counts.critical + diagnostics.counts.warning})</span>
          </button>
          <button type="button" className="dj-btn is-primary is-sm" onClick={() => navigate('/report-studio')}>
            <span>{tr('Report')}</span>
            <ArrowUpRight size={13} />
          </button>
        </div>
      </div>

      {/* 4-cell Clean Monochrome Metric Strip */}
      <div className="dj-metric-strip">
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">
            <span>{tr('Prontezza')}</span>
            <InfoTip
              title={tr('Indice Prontezza & Deload')}
              text={tr('Punteggio 0–100 calcolato da ACWR, fatica residua 96h, trend Overload, settimane senza scarico e segnali di fatica. Sotto 48 consiglia uno scarico.')}
            />
          </span>
          <span className="dj-kpi-val">{deload.score}/100</span>
          <span className="dj-kpi-hint">
            <span className={`dj-dot ${deload.score >= 70 ? 'is-accent' : 'is-white'}`} />
            <span>{deload.status === 'optimal' ? tr('Pronto a spingere') : deload.status === 'manageable' ? tr('Carico moderato') : tr('Scarico consigliato')}</span>
          </span>
        </div>

        <div className="dj-metric-cell">
          <span className="dj-kpi-label">
            <span>{tr('Atteso / Mese')}</span>
            <InfoTip
              title={tr('Previsioni su Benchmark')}
              text={tr('Crescita mensile attesa in base ai benchmark scientifici per il tuo livello (distinti tra multiarticolari e isolamento).')}
            />
          </span>
          <span className="dj-kpi-val">
            +{forecasts.summary.avgExpectedMonthlyPct}%
          </span>
          <span className="dj-kpi-hint">{forecasts.summary.progressingCount} {tr('in crescita')}</span>
        </div>

        <div className="dj-metric-cell">
          <span className="dj-kpi-label">
            <span>Overload Rate</span>
            <InfoTip
              title="Overload Rate"
              text={tr('Quota di sedute in cui almeno un esercizio supera l’1RM stimato della seduta precedente.')}
            />
          </span>
          <span className="dj-kpi-val">{overload.overloadRate != null ? `${overload.overloadRate}%` : '—'}</span>
          <span className="dj-kpi-hint">{overload.prCount} PR</span>
        </div>

        <div className="dj-metric-cell">
          <span className="dj-kpi-label">Streak</span>
          <span className="dj-kpi-val">{streak.currentStreak}w</span>
          <span className="dj-kpi-hint">{rank.title}</span>
        </div>
      </div>

      {/* Main 2-Col */}
      <div className="dj-bento-2">
        <div className="dj-card">
          <div className="dj-card-head">
            <h2 className="dj-card-title">
              <span>{tr('Carico 12 settimane')}</span>
              <InfoTip
                title={tr('Carico Acuto vs Cronico')}
                text={tr('Confronta le serie degli ultimi 7 giorni (linea colorata) con la media settimanale delle ultime 4 settimane (linea tratteggiata).')}
              />
            </h2>
            <span className="dj-page-datum">ACWR {acwrData.current?.acwr != null ? acwrData.current.acwr.toFixed(2) : '—'}</span>
          </div>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={acwrChartSeries} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="djAcuteGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={accent.color} stopOpacity={0.2} />
                    <stop offset="100%" stopColor={accent.color} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#1A1A1E" />
                <XAxis dataKey="label" stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                <YAxis stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                <Tooltip contentStyle={{ background: '#0A0A0A', border: '1px solid #2A2A30', borderRadius: 8, fontSize: 12, color: '#F7F7F8' }} />
                <Area type="monotone" dataKey="acuteSets" name={tr('Carico 7gg (serie)')} stroke={accent.color} fill="url(#djAcuteGrad)" strokeWidth={2} isAnimationActive={false} />
                <Area type="monotone" dataKey="chronicSets" name={tr('Media cronica 28gg')} stroke="#9A9AA6" fill="none" strokeWidth={1.5} strokeDasharray="4 4" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="dj-card">
          <div className="dj-card-head">
            <h2 className="dj-card-title">{tr('Cosa richiede attenzione')}</h2>
            <button type="button" className="dj-btn is-sm" onClick={() => navigate('/diagnostics')}>
              {tr('Vedi tutti')} ({diagnostics.alerts.length})
            </button>
          </div>
          {topAlerts.length === 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 0', color: 'var(--dj-muted)', fontSize: '0.84rem' }}>
              <CheckCircle2 size={15} style={{ color: accent.color }} />
              <span>{tr('Nessuna anomalia rilevata.')}</span>
            </div>
          ) : (
            <div className="dj-row-list">
              {topAlerts.map((a, idx) => (
                <button
                  key={a.id}
                  type="button"
                  className="dj-row-item"
                  onClick={() => navigate(a.targetRoute || '/diagnostics')}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className={`dj-dot ${idx === 0 || a.severity === 'critical' ? 'is-accent' : ''}`} />
                      <span style={{ fontWeight: 600, fontSize: '0.83rem', color: 'var(--dj-text)' }}>{a.title}</span>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--dj-muted)', marginTop: 2, paddingLeft: 14 }}>{a.summary}</div>
                  </div>
                  <ArrowUpRight size={13} style={{ flexShrink: 0, color: 'var(--dj-dim)' }} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom 2-Col */}
      <div className="dj-bento-2">
        <div className="dj-card">
          <div className="dj-card-head">
            <h2 className="dj-card-title">{tr('Previsioni +30gg')}</h2>
            <button type="button" className="dj-btn is-sm" onClick={() => navigate('/forecast')}>
              {tr('Tutte')}
            </button>
          </div>
          {topForecasts.length === 0 ? (
            <div className="dj-kpi-hint">{tr('Servono ≥4 sedute consolidate per esercizio.')}</div>
          ) : (
            <div className="dj-table-wrap">
              <table className="dj-table">
                <thead>
                  <tr>
                    <th>{tr('Esercizio')}</th>
                    <th>e1RM</th>
                    <th>{tr('Ritmo / Mese')}</th>
                    <th>+30g</th>
                  </tr>
                </thead>
                <tbody>
                  {topForecasts.map((ex, i) => (
                    <tr key={ex.name} className="is-clickable" onClick={() => navigate(`/forecast?exercise=${encodeURIComponent(ex.name)}`)}>
                      <td style={{ fontWeight: 600 }}>{ex.name}</td>
                      <td style={{ color: 'var(--dj-muted)' }}>{ex.currentE1RM} kg</td>
                      <td>
                        <span className={`dj-delta ${i === 0 ? 'is-accent' : 'is-strong'}`}>
                          +{ex.expectedMonthlyPct}%
                        </span>
                      </td>
                      <td style={{ fontWeight: 650 }}>{ex.projections ? `${ex.projections.d30.expected} kg` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="dj-card">
          <div className="dj-card-head">
            <h2 className="dj-card-title">{tr('Ultime Sedute')}</h2>
            <button type="button" className="dj-btn is-sm" onClick={() => navigate('/history')}>
              {tr('Cronologia')}
            </button>
          </div>
          <div className="dj-table-wrap">
            <table className="dj-table">
              <thead>
                <tr>
                  <th>{tr('Data')}</th>
                  <th>{tr('Allenamento')}</th>
                  <th>{tr('Serie')}</th>
                  <th>{tr('Durata')}</th>
                </tr>
              </thead>
              <tbody>
                {recentWorkouts.map(w => {
                  const sets = (w.exercises || []).reduce((s, e) => s + (e.sets || []).filter(x => x.done && !x.isWarmup).length, 0);
                  const mins = Math.max(0, Math.round((Number(w.endTime) - Number(w.startTime)) / 60000 || 0));
                  return (
                    <tr key={w.id} className="is-clickable" onClick={() => navigate(`/history?workout=${encodeURIComponent(w.id)}`)}>
                      <td style={{ color: 'var(--dj-muted)' }}>{new Date(w.startTime).toLocaleDateString(locale(), { day: '2-digit', month: 'short' })}</td>
                      <td style={{ fontWeight: 600 }}>{w.name || tr('Allenamento')}</td>
                      <td>{sets}</td>
                      <td style={{ color: 'var(--dj-muted)' }}>{mins > 0 ? `${mins} min` : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="dj-card">
        <div className="dj-card-head" style={{ flexWrap: 'wrap' }}>
          <h2 className="dj-card-title">
            <Pin size={15} style={{ color: accent.color }} />
            <span>{tr('Pinned su Mobile')}</span>
            <InfoTip
              title={tr('Promemoria & Pin Desktop → Mobile')}
              text={tr('Tutto ciò che pinni (promemoria rapidi, metriche Science Lab o segnali di Cosa non va) viene salvato nel backup iCloud e mostrato come prima striscia in Home Mobile.')}
            />
          </h2>
          {source && hasUnsavedDesktopEdits && (
            <button type="button" className="dj-btn is-primary is-sm" onClick={saveToIcloud}>
              {tr('Salva su iCloud')}
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!noteTitle.trim()) return;
            addDesktopNotePin({ title: noteTitle, detail: noteDetail });
            markDesktopDirty();
            setNoteTitle('');
            setNoteDetail('');
          }}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
        >
          <input
            type="text"
            className="dj-input"
            style={{ flex: '1 1 200px' }}
            placeholder={tr('Promemoria rapido per la palestra (es. Panca: fermo 1s)…')}
            value={noteTitle}
            onChange={e => setNoteTitle(e.target.value)}
            maxLength={90}
          />
          <input
            type="text"
            className="dj-input"
            style={{ flex: '1.2 1 240px' }}
            placeholder={tr('Dettaglio opzionale…')}
            value={noteDetail}
            onChange={e => setNoteDetail(e.target.value)}
            maxLength={220}
          />
          <button type="submit" className="dj-btn is-primary" disabled={!noteTitle.trim()}>
            <Pin size={13} />
            <span>{tr('Pinna nota')}</span>
          </button>
        </form>

        {(state.desktopPins || []).length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {state.desktopPins.map(pin => (
              <span key={pin.id} className="dj-tag" style={{ gap: 8, paddingRight: 5 }}>
                <span style={{ color: accent.color, fontWeight: 700 }}>{pin.categoryLabel}:</span>
                <span style={{ color: 'var(--dj-text)', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pin.title}</span>
                {pin.value && <span style={{ color: 'var(--dj-muted)' }}>({pin.value})</span>}
                <button
                  type="button"
                  onClick={() => { removeDesktopPin(pin.id); markDesktopDirty(); }}
                  style={{ color: 'var(--dj-muted)', display: 'inline-flex', padding: 2 }}
                  title={tr('Rimuovi')}
                  aria-label={tr('Rimuovi')}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
