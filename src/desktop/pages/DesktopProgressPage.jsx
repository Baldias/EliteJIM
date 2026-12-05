import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getAllExercises, getWeightStep, normalizeName } from '../../data/exercises';
import { getExerciseStats, sortExercisesByStreakAndRecency } from '../../utils/exerciseStreaks';
import { getBodyweightLoad, resolveBodyweight } from '../../utils/oneRepMax';
import { getExerciseNote } from '../../utils/exerciseNotes';
import { useDesktopAccent, useDesktopState } from '../useDesktopState';
import { extractExerciseSeries, forecastExercise, isCompoundExercise, smoothE1rmSeries } from '../analytics/loadForecast';
import { comparePeriods, computeIntraSessionFatigue } from '../analytics/scienceMetrics';
import InfoTip from '../components/InfoTip';
import { locale, tr } from '../../i18n';

const toIsoDate = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function DesktopProgressPage() {
  const state = useDesktopState();
  const accent = useDesktopAccent();
  const [searchParams] = useSearchParams();
  const reqEx = searchParams.get('exercise') || '';

  const [now] = useState(() => Date.now());
  const [tab, setTab] = useState('exercise');
  const [query, setQuery] = useState('');
  const [selectedName, setSelectedName] = useState(reqEx);
  const [metric, setMetric] = useState('e1rm');
  const [windowDays, setWindowDays] = useState(180);

  const [aFrom, setAFrom] = useState(() => toIsoDate(now - 56 * 86400000));
  const [aTo, setATo] = useState(() => toIsoDate(now - 29 * 86400000));
  const [bFrom, setBFrom] = useState(() => toIsoDate(now - 28 * 86400000));
  const [bTo, setBTo] = useState(() => toIsoDate(now));

  const db = useMemo(
    () => getAllExercises(state.customExercises, state.exerciseOverrides),
    [state.customExercises, state.exerciseOverrides],
  );
  const bw = useMemo(() => resolveBodyweight(state), [state]);
  const statsMap = useMemo(() => getExerciseStats(state.history), [state.history]);

  const trainedExercises = useMemo(() => {
    const names = new Set(statsMap.keys());
    if (reqEx) names.add(reqEx);
    const list = sortExercisesByStreakAndRecency(names, statsMap);
    const q = query.trim().toLowerCase();
    return q ? list.filter(n => n.toLowerCase().includes(q)) : list;
  }, [query, reqEx, statsMap]);

  const activeName = trainedExercises.includes(selectedName) ? selectedName : (trainedExercises[0] || '');

  const series = useMemo(
    () => (activeName
      ? extractExerciseSeries(state.history, activeName, {
        db,
        bodyweight: bw,
        science: state.scienceState,
        windowDays: windowDays || null,
        now,
      })
      : []),
    [activeName, bw, db, now, state.history, state.scienceState, windowDays],
  );

  const exerciseForecast = useMemo(() => {
    if (!activeName || series.length < 3) return null;
    const norm = normalizeName(activeName);
    const def = db.find(e => normalizeName(e.name) === norm);
    return forecastExercise(series, {
      weightStep: getWeightStep(activeName, db),
      level: 'auto',
      isCompound: isCompoundExercise(activeName, def),
      bodyweight: bw || 75,
      bodyweightLoad: getBodyweightLoad(activeName, db, bw),
      exerciseName: activeName,
      category: def?.category || '',
      gender: state.scienceState?.profile?.gender || null,
      now,
    });
  }, [activeName, bw, db, now, series, state.scienceState]);

  const intraFatigue = useMemo(
    () => computeIntraSessionFatigue(state.history, { windowDays: 120, now }),
    [now, state.history],
  );

  const activeDropOff = useMemo(
    () => intraFatigue.dropOffs.find(d => normalizeName(d.name) === normalizeName(activeName)) || null,
    [activeName, intraFatigue.dropOffs],
  );
  const activeOrder = useMemo(
    () => intraFatigue.orderEffects.find(o => normalizeName(o.name) === normalizeName(activeName)) || null,
    [activeName, intraFatigue.orderEffects],
  );

  const chartSeries = useMemo(
    () => smoothE1rmSeries(series, 3).map(pt => ({
      ...pt,
      label: new Date(pt.time).toLocaleDateString(locale(), { day: '2-digit', month: 'short' }),
      topKg: pt.kg,
    })),
    [series],
  );

  const comparison = useMemo(() => {
    if (tab !== 'compare') return null;
    const parse = (s, end) => new Date(`${s}T${end ? '23:59:59' : '00:00:00'}`).getTime();
    return comparePeriods(
      state,
      { start: parse(aFrom, false), end: parse(aTo, true) },
      { start: parse(bFrom, false), end: parse(bTo, true) },
    );
  }, [aFrom, aTo, bFrom, bTo, state, tab]);

  const activeNote = activeName ? getExerciseNote(state.exerciseNotes, activeName) : '';

  return (
    <div className="dj-page">
      <div className="dj-page-header">
        <div className="dj-page-title-row">
          <h1 className="dj-page-title">{tr('Progressi')}</h1>
          <span className="dj-page-datum">{trainedExercises.length} {tr('esercizi')}</span>
        </div>
        <div className="dj-tabs">
          <button type="button" className={`dj-tab ${tab === 'exercise' ? 'is-active' : ''}`} onClick={() => setTab('exercise')}>
            {tr('Analisi Esercizio')}
          </button>
          <button type="button" className={`dj-tab ${tab === 'compare' ? 'is-active' : ''}`} onClick={() => setTab('compare')}>
            {tr('Confronto A–B')}
          </button>
        </div>
      </div>

      {tab === 'exercise' ? (
        <div className="dj-split-pane">
          <div className="dj-card" style={{ padding: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 8, background: '#000', border: '1px solid #1C1C1C' }}>
              <Search size={13} style={{ color: 'var(--dj-dim)' }} />
              <input
                className="dj-cmd-input"
                style={{ fontSize: '0.8rem' }}
                placeholder={tr('Filtra esercizio…')}
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </div>
            <div className="dj-list" style={{ maxHeight: '64vh' }}>
              {trainedExercises.map(name => {
                const st = statsMap.get(name);
                return (
                  <button
                    key={name}
                    type="button"
                    className={`dj-list-item ${activeName === name ? 'is-active' : ''}`}
                    onClick={() => setSelectedName(name)}
                  >
                    <span style={{ fontWeight: 600, fontSize: '0.81rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                    <span className="dj-tabular" style={{ fontSize: '0.73rem', color: 'var(--dj-dim)' }}>{st?.streak ? `${st.streak}w` : (st?.count || 0)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {!activeName ? (
            <div className="dj-card dj-empty">{tr('Nessun esercizio registrato.')}</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="dj-card">
                <div className="dj-card-head">
                  <div>
                    <h2 className="dj-card-title" style={{ fontSize: '1.1rem' }}>{activeName}</h2>
                    <div className="dj-kpi-hint">
                      <span>{series.length} {tr('sedute')}</span>
                      {exerciseForecast?.status === 'ready' && exerciseForecast.strengthClass && (
                        <>
                          <span>·</span>
                          <span style={{ color: accent.color, fontWeight: 650 }}>{tr(exerciseForecast.strengthClass.levelLabel)}</span>
                          <span>(Top {exerciseForecast.strengthClass.topPct}%)</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="dj-controls-row">
                    <div className="dj-tabs">
                      {[
                        { id: 'e1rm', label: 'e1RM' },
                        { id: 'topKg', label: tr('Carico') },
                        { id: 'tonnage', label: tr('Tonnellaggio') },
                      ].map(m => (
                        <button key={m.id} type="button" className={`dj-tab ${metric === m.id ? 'is-active' : ''}`} onClick={() => setMetric(m.id)}>
                          {m.label}
                        </button>
                      ))}
                    </div>
                    <div className="dj-tabs">
                      {[
                        { days: 90, label: '90g' },
                        { days: 180, label: '6M' },
                        { days: 365, label: '1A' },
                        { days: 0, label: tr('Tutto') },
                      ].map(w => (
                        <button key={w.days} type="button" className={`dj-tab ${windowDays === w.days ? 'is-active' : ''}`} onClick={() => setWindowDays(w.days)}>
                          {w.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {series.length === 0 ? (
                  <div className="dj-empty">{tr('Nessun dato in questa finestra temporale.')}</div>
                ) : (
                  <div style={{ width: '100%', height: 245 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartSeries} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke="#1A1A1E" />
                        <XAxis dataKey="label" stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                        <YAxis domain={['auto', 'auto']} stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                        <Tooltip contentStyle={{ background: '#0A0A0A', border: '1px solid #2A2A30', borderRadius: 8, fontSize: 12 }} />
                        <Line type="monotone" dataKey={metric} stroke={accent.color} strokeWidth={2.2} dot={{ r: 3, fill: '#000', stroke: accent.color, strokeWidth: 2 }} isAnimationActive={false} />
                        {metric === 'e1rm' && (
                          <Line type="monotone" dataKey="smoothedE1rm" name={tr('Media mobile (3s)')} stroke="#A0A0AA" strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
                        )}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {exerciseForecast?.status === 'ready' && exerciseForecast.projections && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="dj-kpi-label" style={{ gap: 6 }}>
                      <span>{tr('Stima ripetizioni a carico attuale')}</span>
                      <span style={{ color: 'var(--dj-text)' }}>
                        ({exerciseForecast.anchorSet?.kg > 0 ? `${exerciseForecast.anchorSet.kg} kg` : tr('Corpo libero')})
                      </span>
                      <InfoTip
                        title={tr('Proiezione Ripetizioni a Carico Costante')}
                        text={tr('Stima quante ripetizioni riuscirai a completare mantenendo lo stesso carico attuale nei prossimi 30, 60 e 90 giorni in base alla tua classe su questo esercizio.')}
                      />
                    </div>
                    <div className="dj-metric-strip">
                      {[
                        { key: 'd30', label: '+30g' },
                        { key: 'd60', label: '+60g' },
                        { key: 'd90', label: '+90g' },
                      ].map((h, i) => {
                        const p = exerciseForecast.projections[h.key];
                        return (
                          <div key={h.key} className="dj-metric-cell" style={{ padding: '11px 14px' }}>
                            <span className="dj-kpi-label">{h.label}</span>
                            <span className="dj-kpi-val" style={{ fontSize: '1.18rem' }}>~{p.projectedReps} rep</span>
                            <span className="dj-kpi-hint">
                              <span className={`dj-delta ${i === 0 ? 'is-accent' : 'is-strong'}`}>
                                {p.deltaPct >= 0 ? '+' : ''}{p.deltaPct}%
                              </span>
                              <span>({p.projectedRepsExact} · {tr('da')} {p.baseReps})</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeNote && (
                  <div style={{ padding: '8px 11px', borderRadius: 8, background: '#050505', border: '1px solid #202024', fontSize: '0.8rem', color: 'var(--dj-muted)' }}>
                    <strong style={{ color: 'var(--dj-text)' }}>{tr('Nota')}:</strong> {activeNote}
                  </div>
                )}
              </div>

              {(activeDropOff || activeOrder) && (
                <div className="dj-bento-equal">
                  {activeDropOff && (
                    <div className="dj-card">
                      <div className="dj-card-head">
                        <h3 className="dj-card-title">
                          <span>{tr('Decadimento Rep')}</span>
                          <InfoTip
                            title={tr('Benchmark Sano a Carico Costante')}
                            text={tr('Misura quante ripetizioni calano tra prima e ultima serie con lo stesso carico. Un calo tra 10% e 25% indica stimolo ottimale e recupero adeguato; oltre 25% segnala fatica eccessiva o pause troppo brevi.')}
                          />
                        </h3>
                        <span className="dj-tag">
                          <span className={`dj-dot ${activeDropOff.status === 'optimal' ? 'is-accent' : activeDropOff.status === 'low' ? 'is-white' : ''}`} />
                          <span>{tr(activeDropOff.statusLabel)} (-{activeDropOff.avgDropPct}%)</span>
                        </span>
                      </div>
                      <div className="dj-kpi-hint">
                        <span>{tr('Benchmark sano (stesso carico)')}: <strong style={{ color: 'var(--dj-text)' }}>10–25%</strong></span>
                      </div>
                      <div style={{ width: '100%', height: 145 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <ComposedChart
                            data={activeDropOff.avgRepsBySet.map((r, i) => ({
                              set: `S${i + 1}`,
                              reps: r,
                              healthy: activeDropOff.healthyRepsBySet?.[i] ?? null,
                            }))}
                          >
                            <CartesianGrid vertical={false} stroke="#1A1A1E" />
                            <XAxis dataKey="set" stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                            <YAxis stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                            <Tooltip contentStyle={{ background: '#0A0A0A', border: '1px solid #2A2A30', borderRadius: 8, fontSize: 12 }} />
                            <Bar dataKey="reps" name={tr('Reps medie')} fill={accent.color} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                            <Line type="monotone" dataKey="healthy" name={tr('Benchmark sano')} stroke="#B4B4BC" strokeWidth={1.8} strokeDasharray="4 4" dot={{ r: 2.5, fill: '#B4B4BC' }} isAnimationActive={false} />
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {activeOrder && (
                    <div className="dj-card">
                      <div className="dj-card-head">
                        <h3 className="dj-card-title">
                          <span>{tr('Effetto Ordine')}</span>
                          <InfoTip
                            title={tr('Effetto Ordine nella Seduta')}
                            text={tr('Confronta il tuo 1RM stimato quando esegui questo esercizio tra i primi 2 della seduta rispetto a quando lo fai per 4° o oltre.')}
                            align="right"
                          />
                        </h3>
                        <span className="dj-delta is-strong">
                          {activeOrder.deltaPct >= 0 ? '+' : ''}{activeOrder.deltaPct}%
                        </span>
                      </div>
                      <div className="dj-metric-strip">
                        <div className="dj-metric-cell">
                          <span className="dj-kpi-label">1°–2°</span>
                          <span className="dj-kpi-val" style={{ fontSize: '1.2rem' }}>{activeOrder.earlyAvgE1rm} kg</span>
                          <span className="dj-kpi-hint">{activeOrder.earlySessions} {tr('sedute')}</span>
                        </div>
                        <div className="dj-metric-cell">
                          <span className="dj-kpi-label">4°+</span>
                          <span className="dj-kpi-val" style={{ fontSize: '1.2rem' }}>{activeOrder.lateAvgE1rm} kg</span>
                          <span className="dj-kpi-hint">{activeOrder.lateSessions} {tr('sedute')}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="dj-card">
                <h3 className="dj-card-title">{tr('Storico Prestazioni')}</h3>
                <div className="dj-table-wrap">
                  <table className="dj-table">
                    <thead>
                      <tr>
                        <th>{tr('Data')}</th>
                        <th>{tr('Top Set')}</th>
                        <th>e1RM</th>
                        <th>{tr('Serie')}</th>
                        <th>{tr('Tonnellaggio')}</th>
                        <th>RIR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...series].reverse().slice(0, 16).map(pt => (
                        <tr key={pt.workoutId + pt.time}>
                          <td style={{ color: 'var(--dj-muted)' }}>{new Date(pt.time).toLocaleDateString(locale(), { day: '2-digit', month: 'short', year: '2-digit' })}</td>
                          <td style={{ fontWeight: 600 }}>{pt.kg > 0 ? `${pt.kg} kg × ${pt.reps}` : `${pt.reps} reps`}</td>
                          <td>{pt.e1rm} kg</td>
                          <td>{pt.setsCount}</td>
                          <td>{pt.tonnage.toLocaleString(locale())} kg</td>
                          <td style={{ color: 'var(--dj-dim)' }}>{pt.avgRir != null ? `R${pt.avgRir}` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="dj-card">
            <div className="dj-bento-equal">
              <div className="dj-controls-row">
                <span className="dj-tag">A</span>
                <input type="date" className="dj-input" value={aFrom} onChange={e => setAFrom(e.target.value)} />
                <span style={{ color: 'var(--dj-dim)' }}>→</span>
                <input type="date" className="dj-input" value={aTo} onChange={e => setATo(e.target.value)} />
              </div>
              <div className="dj-controls-row">
                <span className="dj-tag">B</span>
                <input type="date" className="dj-input" value={bFrom} onChange={e => setBFrom(e.target.value)} />
                <span style={{ color: 'var(--dj-dim)' }}>→</span>
                <input type="date" className="dj-input" value={bTo} onChange={e => setBTo(e.target.value)} />
              </div>
            </div>
          </div>

          {comparison && (
            <>
              <div className="dj-metric-strip">
                {[
                  { label: tr('Sedute'), a: comparison.a.workouts, b: comparison.b.workouts, unit: '' },
                  { label: tr('Serie'), a: comparison.a.sets, b: comparison.b.sets, unit: '' },
                  { label: tr('Tonnellaggio'), a: comparison.a.tonnage, b: comparison.b.tonnage, unit: ' kg' },
                  { label: 'Overload', a: comparison.a.overloadRate ?? '—', b: comparison.b.overloadRate ?? '—', unit: '%' },
                  { label: tr('Peso Medio'), a: comparison.a.avgWeight ?? '—', b: comparison.b.avgWeight ?? '—', unit: ' kg' },
                ].map(item => (
                  <div key={item.label} className="dj-metric-cell">
                    <span className="dj-kpi-label">{item.label}</span>
                    <div className="dj-tabular" style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <span style={{ color: 'var(--dj-dim)', fontSize: '0.9rem', fontWeight: 600 }}>{item.a}{typeof item.a === 'number' ? item.unit : ''}</span>
                      <span style={{ color: 'var(--dj-dim)' }}>→</span>
                      <span className="dj-kpi-val" style={{ fontSize: '1.25rem' }}>{item.b}{typeof item.b === 'number' ? item.unit : ''}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="dj-bento-equal">
                <div className="dj-card">
                  <h3 className="dj-card-title">{tr('Variazione e1RM Esercizi Comuni')}</h3>
                  <div className="dj-table-wrap">
                    <table className="dj-table">
                      <thead>
                        <tr><th>{tr('Esercizio')}</th><th>A</th><th>B</th><th>Δ</th></tr>
                      </thead>
                      <tbody>
                        {comparison.sharedExercises.slice(0, 14).map(row => (
                          <tr key={row.name}>
                            <td style={{ fontWeight: 600 }}>{row.name}</td>
                            <td style={{ color: 'var(--dj-muted)' }}>{row.e1rmA} kg</td>
                            <td>{row.e1rmB} kg</td>
                            <td>
                              <span className={`dj-delta ${row.deltaPct > 0 ? 'is-accent' : ''}`}>
                                {row.deltaPct >= 0 ? '+' : ''}{row.deltaPct}%
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="dj-card">
                  <h3 className="dj-card-title">{tr('Confronto Serie per Muscolo')}</h3>
                  <div className="dj-table-wrap">
                    <table className="dj-table">
                      <thead>
                        <tr><th>{tr('Muscolo')}</th><th>A</th><th>B</th><th>Δ</th></tr>
                      </thead>
                      <tbody>
                        {comparison.muscleComparison.map(row => (
                          <tr key={row.muscle}>
                            <td style={{ fontWeight: 600 }}>{row.muscle}</td>
                            <td style={{ color: 'var(--dj-muted)' }}>{row.setsA}</td>
                            <td>{row.setsB}</td>
                            <td>
                              <span className={`dj-delta ${row.delta > 0 ? 'is-accent' : ''}`}>
                                {row.delta >= 0 ? '+' : ''}{row.delta}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
