import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceArea,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { getAllExercises } from '../../data/exercises';
import { resolveBodyweight } from '../../utils/oneRepMax';
import { computeMuscleFatigue } from '../../utils/muscleFatigue';
import { resolveUserGender } from '../../utils/splits';
import { SCIENCE_MUSCLES } from '../../utils/scienceV3';
import { useDesktopAccent, useDesktopState } from '../useDesktopState';
import { runAthleteDiagnostics } from '../analytics/diagnostics';
import {
  computeAcwrAndMonotony,
  computeBiomechanicalSymmetry,
  computeDeloadReadinessIndex,
  computeIntensityAndRirSpectrum,
  computeMuscleVolumeScores,
  computeRelativeStrengthAndDots,
  computeVolumeEfficiencySFR,
} from '../analytics/scienceMetrics';
import DesktopSelect from '../components/DesktopSelect';
import InfoTip from '../components/InfoTip';
import PinToMobileButton from '../components/PinToMobileButton';
import { locale, tr } from '../../i18n';

const VOLUME_PERIODS = [
  { days: 30, label: '30 giorni' },
  { days: 90, label: '3 mesi' },
  { days: 180, label: '6 mesi' },
];

export default function ScienceLabPage() {
  const state = useDesktopState();
  const accent = useDesktopAccent();
  const [searchParams] = useSearchParams();
  const initialFilter = searchParams.get('muscle') || '';

  const [now] = useState(() => Date.now());
  const [tab, setTab] = useState(() => (initialFilter === 'symmetry' ? 'symmetry' : initialFilter ? 'volume' : 'acwr'));
  const [volumePeriodDays, setVolumePeriodDays] = useState(90);
  const [selectedMuscle, setSelectedMuscle] = useState(SCIENCE_MUSCLES.includes(initialFilter) ? initialFilter : 'all');

  const db = useMemo(
    () => getAllExercises(state.customExercises, state.exerciseOverrides),
    [state.customExercises, state.exerciseOverrides],
  );
  const bw = useMemo(() => resolveBodyweight(state), [state]);

  const acwrData = useMemo(() => computeAcwrAndMonotony(state.history, { now, weeks: 12 }), [now, state.history]);
  const gender = resolveUserGender(state);
  const fatigue = useMemo(() => computeMuscleFatigue(state.history, db, now, { gender }), [db, gender, now, state.history]);
  const diagnostics = useMemo(() => runAthleteDiagnostics(state, { now }), [now, state]);
  const deload = useMemo(
    () => computeDeloadReadinessIndex(state, { acwrData, fatigue, diagnostics, now }),
    [acwrData, diagnostics, fatigue, now, state],
  );
  const sfrData = useMemo(
    () => computeVolumeEfficiencySFR(state.history, db, bw, { now, science: state.scienceState }),
    [bw, db, now, state.history, state.scienceState],
  );
  const spectrum = useMemo(
    () => computeIntensityAndRirSpectrum(state.history, db, state.scienceState, { windowDays: 60, now }),
    [db, now, state.history, state.scienceState],
  );
  const relStrength = useMemo(
    () => computeRelativeStrengthAndDots(state.history, db, state, { now }),
    [db, now, state],
  );
  const symmetry = useMemo(
    () => computeBiomechanicalSymmetry(state.history, db, { windowDays: 42, now, science: state.scienceState }),
    [db, now, state.history, state.scienceState],
  );

  const volumeScores = useMemo(
    () => computeMuscleVolumeScores(state.history, db, state.scienceState, { periodDays: volumePeriodDays, now }),
    [db, now, state.history, state.scienceState, volumePeriodDays],
  );

  const filteredSfrPoints = useMemo(
    () => (selectedMuscle === 'all' ? sfrData.points : sfrData.points.filter(p => p.muscle === selectedMuscle)),
    [selectedMuscle, sfrData.points],
  );

  return (
    <div className="dj-page">
      <div className="dj-page-header">
        <div className="dj-page-title-row">
          <h1 className="dj-page-title">Science Lab</h1>
        </div>
        <div className="dj-tabs">
          {[
            { id: 'acwr', label: tr('ACWR & Deload') },
            { id: 'volume', label: tr('Volumi & SFR') },
            { id: 'intensity', label: tr('Intensità & RIR') },
            { id: 'strength', label: tr('Forza Relativa & DOTS') },
            { id: 'symmetry', label: tr('Simmetria') },
          ].map(t => (
            <button key={t.id} type="button" className={`dj-tab ${tab === t.id ? 'is-active' : ''}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'acwr' && (
        <>
          <div className="dj-metric-strip">
            <div className="dj-metric-cell">
              <span className="dj-kpi-label" style={{ width: '100%', justifyContent: 'space-between' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span>{tr('Prontezza Deload')}</span>
                  <InfoTip
                    title={tr('Indice Prontezza & Deload')}
                    text={tr('Combina 5 segnali oggettivi (ACWR, fatica residua, overload recente, settimane dallo scarico e alert diagnostici). Sotto 48 consiglia scarico.')}
                  />
                </span>
                <PinToMobileButton
                  compact
                  pin={{
                    id: 'sci:readiness',
                    kind: 'science',
                    categoryLabel: 'Science Lab',
                    title: tr('Prontezza Deload'),
                    value: `${deload.score}/100`,
                    detail: deload.recommendation,
                    metrics: [
                      { label: 'ACWR', value: acwrData.current?.acwr != null ? acwrData.current.acwr.toFixed(2) : '—' },
                      { label: tr('Senza scarico'), value: `${deload.weeksSinceDeload} ${tr('sett.')}` },
                    ],
                  }}
                />
              </span>
              <span className="dj-kpi-val">{deload.score}/100</span>
              <span className="dj-kpi-hint">{deload.weeksSinceDeload} {tr('sett. senza scarico')}</span>
            </div>
            <div className="dj-metric-cell">
              <span className="dj-kpi-label">
                <span>ACWR</span>
                <InfoTip
                  title="ACWR (Acute:Chronic Workload Ratio)"
                  text={tr('Rapporto tra le serie degli ultimi 7 giorni e la media settimanale degli ultimi 28 giorni. La fascia 0.80–1.30 (Sweet Spot) massimizza i progressi riducendo il rischio infortuni.')}
                />
              </span>
              <span className="dj-kpi-val">{acwrData.current?.acwr != null ? acwrData.current.acwr.toFixed(2) : '—'}</span>
              <span className="dj-kpi-hint">Sweet Spot 0.80–1.30</span>
            </div>
            <div className="dj-metric-cell">
              <span className="dj-kpi-label">
                <span>Monotony</span>
                <InfoTip
                  title="Training Monotony (Foster)"
                  text={tr('Misura quanto i tuoi allenamenti sono sempre uguali giorno dopo giorno. Valori sotto 2.0 indicano una buona alternanza tra giorni pesanti e recupero.')}
                />
              </span>
              <span className="dj-kpi-val">{acwrData.current?.monotony ?? '—'}</span>
              <span className="dj-kpi-hint">&lt; 2.0</span>
            </div>
            <div className="dj-metric-cell">
              <span className="dj-kpi-label">Strain</span>
              <span className="dj-kpi-val">{acwrData.current?.strain ?? '—'}</span>
              <span className="dj-kpi-hint">{acwrData.current?.acuteSets ?? 0} / {acwrData.current?.chronicSets ?? 0} {tr('serie')}</span>
            </div>
          </div>

          <div className="dj-bento-2">
            <div className="dj-card">
              <div className="dj-card-head">
                <h2 className="dj-card-title">{tr('ACWR (12 settimane)')}</h2>
                <span className="dj-tag">Sweet Spot 0.8–1.3</span>
              </div>
              <div style={{ width: '100%', height: 250 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={acwrData.series.map(pt => ({
                      label: new Date(pt.time).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' }),
                      acwr: pt.acwr,
                    }))}
                    margin={{ top: 10, right: 12, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} stroke="#1A1A1E" />
                    <XAxis dataKey="label" stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                    <YAxis domain={[0, 2]} stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                    <Tooltip contentStyle={{ background: '#0A0A0A', border: '1px solid #242424', borderRadius: 8, fontSize: 12 }} />
                    <ReferenceArea y1={0.8} y2={1.3} fill={accent.faint} />
                    <Line type="monotone" dataKey="acwr" name="ACWR" stroke={accent.color} strokeWidth={2.2} dot={{ r: 3, fill: '#000', stroke: accent.color, strokeWidth: 2 }} connectNulls isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="dj-card">
              <h2 className="dj-card-title">{tr('Fattori Prontezza')}</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                {deload.breakdown.map(b => (
                  <div key={b.label} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div className="dj-tabular" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.79rem' }}>
                      <span style={{ color: 'var(--dj-muted)' }}>{tr(b.label)}</span>
                      <span style={{ fontWeight: 650 }}>{b.points}/{b.max}</span>
                    </div>
                    <div className="dj-progress-track">
                      <div className="dj-progress-fill" style={{ width: `${(b.points / b.max) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ padding: '10px 12px', borderRadius: 8, background: '#050505', border: '1px solid #181818', fontSize: '0.79rem', color: 'var(--dj-muted)' }}>
                {deload.recommendation}
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'volume' && (
        <>
          <div className="dj-metric-strip">
            <div className="dj-metric-cell">
              <span className="dj-kpi-label" style={{ width: '100%', justifyContent: 'space-between' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span>{tr('Score Volume')}</span>
                  <InfoTip
                    title={tr('Score Volume su Benchmark')}
                    text={tr('Confronta la media settimanale di serie allenanti nel periodo scelto (30 giorni, 3 mesi o 6 mesi) con la fascia benchmark ideale per ciascun muscolo, generando uno score da 0 a 100.')}
                  />
                </span>
                <PinToMobileButton
                  compact
                  pin={{
                    id: `sci:volume-overall-${volumePeriodDays}`,
                    kind: 'science',
                    categoryLabel: 'Science Lab',
                    title: `${tr('Score Volume')} (${volumePeriodDays}g)`,
                    value: `${volumeScores.overallScore}/100`,
                    detail: `${volumeScores.optimalCount}/${volumeScores.muscles.length} ${tr('In Benchmark').toLowerCase()} · ${volumeScores.totalAvgWeekly} ${tr('serie/sett')}`,
                  }}
                />
              </span>
              <span className="dj-kpi-val">{volumeScores.overallScore}/100</span>
            </div>
            <div className="dj-metric-cell">
              <span className="dj-kpi-label">{tr('Media Serie / Sett')}</span>
              <span className="dj-kpi-val">{volumeScores.totalAvgWeekly}</span>
            </div>
            <div className="dj-metric-cell">
              <span className="dj-kpi-label">{tr('In Benchmark')}</span>
              <span className="dj-kpi-val">{volumeScores.optimalCount}/{volumeScores.muscles.length}</span>
            </div>
            <div className="dj-metric-cell">
              <span className="dj-kpi-label">{tr('Sotto Benchmark')}</span>
              <span className="dj-kpi-val">{volumeScores.lowCount}</span>
            </div>
          </div>

          <div className="dj-bento-2">
            <div className="dj-card">
              <div className="dj-card-head">
                <h2 className="dj-card-title">
                  <span>{tr('Volume Medio Settimanale')}</span>
                  <InfoTip
                    title={tr('Volume Medio & Benchmark')}
                    text={tr('Media delle serie dirette settimanali nell’arco di tempo selezionato. Lo score premia la vicinanza al range ottimale e penalizza sia lo scarso stimolo sia gli eccessi.')}
                  />
                </h2>
                <div className="dj-tabs">
                  {VOLUME_PERIODS.map(p => (
                    <button
                      key={p.days}
                      type="button"
                      className={`dj-tab ${volumePeriodDays === p.days ? 'is-active' : ''}`}
                      onClick={() => setVolumePeriodDays(p.days)}
                    >
                      {tr(p.label)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="dj-table-wrap">
                <table className="dj-table">
                  <thead>
                    <tr>
                      <th>{tr('Muscolo')}</th>
                      <th>{tr('Media / sett')}</th>
                      <th>Benchmark</th>
                      <th>Score</th>
                      <th>{tr('Stato')}</th>
                      <th aria-label="Pin" />
                    </tr>
                  </thead>
                  <tbody>
                    {volumeScores.muscles.map(row => {
                      const fillColor = row.status === 'optimal'
                        ? accent.color
                        : row.status === 'good' || row.status === 'high'
                          ? '#F5F5F5'
                          : '#787882';
                      return (
                        <tr key={row.muscle}>
                          <td style={{ fontWeight: 600 }}>{row.muscle}</td>
                          <td>
                            <span style={{ fontWeight: 700 }}>{row.avgWeekly}</span>
                            {row.avgIndirect > 0 && (
                              <span style={{ color: 'var(--dj-dim)', fontSize: '0.73rem', marginLeft: 5 }}>
                                (+{row.avgIndirect})
                              </span>
                            )}
                          </td>
                          <td style={{ color: 'var(--dj-muted)' }}>
                            {row.benchmarkLow}–{row.benchmarkHigh} / {tr('sett.')}
                          </td>
                          <td style={{ minWidth: 118 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <div className="dj-progress-track" style={{ flex: 1, height: 4 }}>
                                <div
                                  className="dj-progress-fill"
                                  style={{ width: `${row.score}%`, background: fillColor }}
                                />
                              </div>
                              <span className="dj-tabular" style={{ fontSize: '0.76rem', fontWeight: 650, width: 28, textAlign: 'right' }}>
                                {row.score}
                              </span>
                            </div>
                          </td>
                          <td>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: row.status === 'optimal' ? 'var(--dj-text)' : 'var(--dj-muted)' }}>
                              <span className={`dj-dot ${row.status === 'optimal' ? 'is-accent' : row.status === 'good' || row.status === 'high' ? 'is-white' : ''}`} />
                              <span>{tr(row.statusLabel)}</span>
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <PinToMobileButton
                              compact
                              pin={{
                                id: `sci:vol-${row.muscle}`,
                                kind: 'science',
                                categoryLabel: 'Volume',
                                title: `${tr('Volume')} ${row.muscle}`,
                                value: `${row.avgWeekly}/${tr('sett.')} · ${row.score}`,
                                detail: `${tr('Media / sett')}: ${row.avgWeekly} (Benchmark ${row.benchmarkLow}–${row.benchmarkHigh} · ${tr(row.statusLabel)}).`,
                              }}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="dj-card">
              <div className="dj-card-head">
                <h2 className="dj-card-title">
                  <span>{tr('Curva Dose-Risposta (SFR)')}</span>
                  <InfoTip
                    title={tr('Stimulus-to-Fatigue Ratio')}
                    text={tr('Incrocia le serie settimanali fatte in blocchi da 4 settimane con il guadagno % di 1RM: ti mostra a quale volume cresci di più.')}
                  />
                </h2>
                <DesktopSelect
                  value={selectedMuscle}
                  onChange={setSelectedMuscle}
                  ariaLabel={tr('Filtra muscolo')}
                  minWidth={144}
                  options={[{ value: 'all', label: tr('Tutti i muscoli') }, ...SCIENCE_MUSCLES.map(m => ({ value: m, label: m }))]}
                />
              </div>
              {filteredSfrPoints.length === 0 ? (
                <div className="dj-empty">{tr('Servono ≥2 blocchi da 4 settimane.')}</div>
              ) : (
                <div style={{ width: '100%', height: 255 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                      <CartesianGrid stroke="#1A1A1E" />
                      <XAxis type="number" dataKey="weeklySets" name={tr('Serie/sett')} stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                      <YAxis type="number" dataKey="gainPct" name="Δ e1RM %" stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} unit="%" />
                      <ZAxis dataKey="muscle" name={tr('Muscolo')} />
                      <Tooltip contentStyle={{ background: '#0A0A0A', border: '1px solid #242424', borderRadius: 8, fontSize: 12 }} />
                      <Scatter name={tr('Blocchi')} data={filteredSfrPoints} fill={accent.color} isAnimationActive={false} />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              )}
              {sfrData.byMuscle.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {sfrData.byMuscle.slice(0, 6).map(m => (
                    <span key={m.muscle} className="dj-tag">
                      {m.muscle}: {m.bestWeeklySets} {tr('serie/sett')} ({m.bestGainPct >= 0 ? '+' : ''}{m.bestGainPct}%)
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {tab === 'intensity' && (
        <>
          <div className="dj-metric-strip">
            <div className="dj-metric-cell">
              <span className="dj-kpi-label">{tr('Forza (1–5)')}</span>
              <span className="dj-kpi-val">{spectrum.overall.strengthSets}</span>
            </div>
            <div className="dj-metric-cell">
              <span className="dj-kpi-label">{tr('Ipertrofia (6–12)')}</span>
              <span className="dj-kpi-val">{spectrum.overall.hypertrophySets}</span>
            </div>
            <div className="dj-metric-cell">
              <span className="dj-kpi-label">{tr('Metabolica (13+)')}</span>
              <span className="dj-kpi-val">{spectrum.overall.metabolicSets}</span>
            </div>
            <div className="dj-metric-cell">
              <span className="dj-kpi-label">
                <span>RIR 0 / 1</span>
                <InfoTip
                  title="RIR (Reps In Reserve)"
                  text={tr('Ripetizioni lasciate in riserva. RIR 0 = cedimento concentrico, RIR 1 = 1 ripetizione prima del cedimento. Entrambe producono massimo stimolo meccanico.')}
                  align="right"
                />
              </span>
              <span className="dj-kpi-val">{spectrum.overall.rir0} / {spectrum.overall.rir1}</span>
              <span className="dj-kpi-hint">{spectrum.overall.dropsets} drop · {spectrum.overall.restPause} RP</span>
            </div>
          </div>

          <div className="dj-card">
            <h2 className="dj-card-title">{tr('Distribuzione Zone di Intensità (60g)')}</h2>
            <div style={{ width: '100%', height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={spectrum.byMuscle} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#1A1A1E" />
                  <XAxis dataKey="muscle" stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                  <Tooltip contentStyle={{ background: '#0A0A0A', border: '1px solid #2A2A30', borderRadius: 8, fontSize: 12 }} />
                  <Bar dataKey="strengthSets" stackId="z" name={tr('Forza (1–5)')} fill="#F5F5F5" isAnimationActive={false} />
                  <Bar dataKey="hypertrophySets" stackId="z" name={tr('Ipertrofia (6–12)')} fill={accent.color} isAnimationActive={false} />
                  <Bar dataKey="metabolicSets" stackId="z" name={tr('Metabolica (13+)')} fill="#44444C" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}

      {tab === 'strength' && (
        <>
          <div className="dj-metric-strip">
            <div className="dj-metric-cell">
              <span className="dj-kpi-label" style={{ width: '100%', justifyContent: 'space-between' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span>DOTS (SBD)</span>
                  <InfoTip
                    title="Punteggio IPF DOTS"
                    text={tr('Indice standard internazionale che normalizza il totale Squat + Panca + Stacco rispetto al tuo peso corporeo per confrontare la forza relativa.')}
                  />
                </span>
                {relStrength.hasFullSbd && (
                  <PinToMobileButton
                    compact
                    pin={{
                      id: 'sci:dots',
                      kind: 'science',
                      categoryLabel: 'Science Lab',
                      title: 'IPF DOTS (SBD)',
                      value: String(relStrength.dots),
                      detail: `${tr('Totale SBD')}: ${relStrength.sbdTotal} kg @ ${relStrength.bodyweight} kg BW`,
                    }}
                  />
                )}
              </span>
              <span className="dj-kpi-val">{relStrength.hasFullSbd ? relStrength.dots : '—'}</span>
              <span className="dj-kpi-hint">{relStrength.hasFullSbd ? `${relStrength.sbdTotal} kg` : tr('Registra Squat, Panca e Stacco')}</span>
            </div>
            <div className="dj-metric-cell">
              <span className="dj-kpi-label">
                <span>{tr('Peso Riferimento')}</span>
                <InfoTip
                  title="Scaling Allometrico (BW^2/3)"
                  text={tr('Rapporto fisiologico più equo rispetto a kg/BW semplice perché la forza cresce proporzionalmente alla sezione muscolare (~BW^2/3).')}
                />
              </span>
              <span className="dj-kpi-val">{relStrength.bodyweight} kg</span>
            </div>
          </div>

          <div className="dj-card">
            <h2 className="dj-card-title">{tr('Forza Relativa (e1RM / BW)')}</h2>
            <div className="dj-table-wrap">
              <table className="dj-table">
                <thead>
                  <tr>
                    <th>{tr('Alzata')}</th>
                    <th>{tr('Esercizio')}</th>
                    <th>e1RM</th>
                    <th>Peak</th>
                    <th>× BW</th>
                    <th>BW^2/3</th>
                    <th>{tr('Livello')}</th>
                  </tr>
                </thead>
                <tbody>
                  {relStrength.lifts.map(l => (
                    <tr key={l.id}>
                      <td style={{ fontWeight: 650 }}>{l.label}</td>
                      <td style={{ color: 'var(--dj-muted)' }}>{l.currentE1rm ? l.matchedName : '—'}</td>
                      <td>{l.currentE1rm ? `${l.currentE1rm} kg` : '—'}</td>
                      <td>{l.peakE1rm ? `${l.peakE1rm} kg` : '—'}</td>
                      <td style={{ fontWeight: 700 }}>{l.ratioBW ? `${l.ratioBW}×` : '—'}</td>
                      <td style={{ color: 'var(--dj-muted)' }}>{l.allometric || '—'}</td>
                      <td>{l.tier ? <span className="dj-tag">{l.tier}</span> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'symmetry' && (
        <div className="dj-bento-2">
          <div className="dj-card">
            <div className="dj-card-head">
              <h2 className="dj-card-title">
                <span>{tr('Bilanciamento Strutturale')}</span>
                <InfoTip
                  title={tr('Radar Simmetria Biomeccanica')}
                  text={tr('Valuta l’equilibrio delle ultime 6 settimane tra spinta/tirata, piani orizzontale/verticale, catena anteriore/posteriore, upper/lower e copertura MEV.')}
                />
              </h2>
              <PinToMobileButton
                compact
                pin={{
                  id: 'sci:symmetry',
                  kind: 'science',
                  categoryLabel: 'Science Lab',
                  title: tr('Simmetria Biomeccanica'),
                  value: `${symmetry.overallScore ?? '—'}/100`,
                  detail: `Push:Pull ${symmetry.ratios.pushPullRatio ?? '—'}:1 · Quad:Post ${symmetry.ratios.quadPostRatio ?? '—'}:1`,
                }}
              />
            </div>
            <div style={{ width: '100%', height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={symmetry.radar}>
                  <PolarGrid stroke="#1C1C1E" />
                  <PolarAngleAxis dataKey="axis" stroke="#B4B4BC" fontSize={12} />
                  <PolarRadiusAxis domain={[0, 100]} stroke="#45454E" fontSize={10} />
                  <Radar name={tr('Simmetria')} dataKey="score" stroke={accent.color} fill={accent.soft} strokeWidth={2} isAnimationActive={false} />
                  <Tooltip contentStyle={{ background: '#0A0A0A', border: '1px solid #242424', borderRadius: 8, fontSize: 12 }} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="dj-card">
            <h2 className="dj-card-title">{tr('Rapporti Biomeccanici')}</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
              {symmetry.radar.map(r => (
                <div key={r.axis} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div className="dj-tabular" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.81rem' }}>
                    <span style={{ fontWeight: 600 }}>{r.axis}</span>
                    <span>
                      {r.ratio != null ? (r.axis === 'Copertura MEV' ? `${r.ratio}%` : `${r.ratio}:1`) : '—'}{' '}
                      <span style={{ color: 'var(--dj-dim)' }}>({r.ideal})</span>
                    </span>
                  </div>
                  <div className="dj-progress-track">
                    <div
                      className="dj-progress-fill"
                      style={{
                        width: `${r.score}%`,
                        background: r.score >= 75 ? accent.color : '#F5F5F5',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
