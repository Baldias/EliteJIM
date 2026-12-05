import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Target } from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { estimate1RM, resolveBodyweight } from '../../utils/oneRepMax';
import { gymLabel, locationKey } from '../../utils/gymLocation';
import { useDesktopAccent, useDesktopState } from '../useDesktopState';
import { buildMonthlyForecastMatrix, estimateGoalEta } from '../analytics/loadForecast';
import DesktopSelect from '../components/DesktopSelect';
import InfoTip from '../components/InfoTip';
import { locale, tr } from '../../i18n';

const MOMENTUM_LABELS = {
  accelerating: 'Accelerazione',
  steady: 'Costante',
  slowing: 'Rallentamento',
  plateau: 'Stallo',
  regressing: 'In calo',
  insufficient: 'Dati insufficienti',
};

const LEVEL_LABELS = {
  beginner: 'Novizio',
  intermediate: 'Intermedio',
  advanced: 'Avanzato',
  elite: 'Elite',
};

export default function LoadForecastPage() {
  const state = useDesktopState();
  const accent = useDesktopAccent();
  const [searchParams] = useSearchParams();
  const initialExercise = searchParams.get('exercise') || '';

  const [now] = useState(() => Date.now());
  const [windowDays, setWindowDays] = useState(90);
  const [gymFilter, setGymFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedName, setSelectedName] = useState(initialExercise);
  const [goalKg, setGoalKg] = useState('');
  const [goalReps, setGoalReps] = useState('1');

  const bw = useMemo(() => resolveBodyweight(state) || 75, [state]);

  const gyms = useMemo(() => {
    const map = new Map();
    for (const w of state.history) {
      if (w?.gymLocation?.id) map.set(locationKey(w), gymLabel(w.gymLocation, state.gymLocationAliases));
    }
    return [...map.entries()];
  }, [state.gymLocationAliases, state.history]);

  const matrix = useMemo(
    () => buildMonthlyForecastMatrix(state, {
      windowDays: windowDays || null,
      level: 'auto',
      gymLocationKey: gymFilter === 'all' ? null : gymFilter,
      now,
    }),
    [gymFilter, now, state, windowDays],
  );

  // Only show consolidated lifts (status === 'ready') to keep the view uncluttered and reliable
  const readyExercises = useMemo(
    () => matrix.exercises.filter(e => e.status === 'ready'),
    [matrix.exercises],
  );

  const categories = useMemo(() => ['all', ...new Set(readyExercises.map(e => e.category))], [readyExercises]);

  const filteredExercises = useMemo(
    () => readyExercises.filter(e => categoryFilter === 'all' || e.category === categoryFilter),
    [categoryFilter, readyExercises],
  );

  const selected = useMemo(() => {
    const found = filteredExercises.find(e => e.name === selectedName);
    return found || filteredExercises[0] || null;
  }, [filteredExercises, selectedName]);

  const chartData = useMemo(() => {
    if (!selected) return [];
    const hist = selected.series.map(pt => ({
      label: new Date(pt.time).toLocaleDateString(locale(), { day: '2-digit', month: 'short' }),
      actual: pt.e1rm,
      smoothed: pt.smoothedE1rm,
      projected: null,
      band: null,
    }));
    const last = hist.at(-1);
    if (last) last.projected = selected.currentE1RM;

    const addProj = (p, tag) => ({
      label: tag,
      actual: null,
      smoothed: null,
      projected: p.expected,
      band: [p.low, p.high],
    });
    return [
      ...hist,
      addProj(selected.projections.d30, '+30g'),
      addProj(selected.projections.d60, '+60g'),
      addProj(selected.projections.d90, '+90g'),
    ];
  }, [selected]);

  const targetE1rm = useMemo(() => {
    const kg = parseFloat(goalKg);
    const reps = parseInt(goalReps, 10) || 1;
    if (!(kg > 0) || !selected) return 0;
    return Math.round(estimate1RM(kg, reps, selected.bodyweightLoad || 0) * 10) / 10;
  }, [goalKg, goalReps, selected]);

  const goalEta = useMemo(
    () => (selected && targetE1rm > 0 ? estimateGoalEta(selected, targetE1rm, now) : null),
    [now, selected, targetE1rm],
  );

  const quickPresets = useMemo(() => {
    if (!selected?.anchorSet) return [];
    const baseKg = Number(selected.anchorSet.kg) || 0;
    const baseReps = Math.max(1, Number(selected.anchorSet.reps) || 8);
    if (baseKg <= 0) {
      return [
        { label: `+2 rep`, kg: '0', reps: String(baseReps + 2) },
        { label: `+4 rep`, kg: '0', reps: String(baseReps + 4) },
      ];
    }
    return [
      { label: `+2.5 kg × ${baseReps}`, kg: String(baseKg + 2.5), reps: String(baseReps) },
      { label: `+5 kg × ${baseReps}`, kg: String(baseKg + 5), reps: String(baseReps) },
      { label: `+10 kg × ${baseReps}`, kg: String(baseKg + 10), reps: String(baseReps) },
      { label: `${baseKg} kg × ${baseReps + 2}`, kg: String(baseKg), reps: String(baseReps + 2) },
    ];
  }, [selected]);

  const simProgressPct = selected && targetE1rm > 0
    ? Math.min(100, Math.max(4, Math.round((selected.currentE1RM / targetE1rm) * 100)))
    : 0;

  return (
    <div className="dj-page">
      <div className="dj-page-header">
        <div className="dj-page-title-row">
          <h1 className="dj-page-title">{tr('Previsioni')}</h1>
          <InfoTip
            title={tr('Previsioni su Standard Mondiali')}
            text={tr('Ogni esercizio viene classificato automaticamente (Novizio, Intermedio, Avanzato, Elite) confrontando il tuo e1RM rispetto al peso corporeo con gli standard mondiali, applicando una media mobile su 3 sedute contro il rumore.')}
          />
        </div>
        <div className="dj-controls-row">
          <div className="dj-tabs">
            {[
              { days: 60, label: '60g' },
              { days: 90, label: '90g' },
              { days: 180, label: '6M' },
              { days: 0, label: tr('Tutto') },
            ].map(w => (
              <button key={w.days} type="button" className={`dj-tab ${windowDays === w.days ? 'is-active' : ''}`} onClick={() => setWindowDays(w.days)}>
                {w.label}
              </button>
            ))}
          </div>

          <DesktopSelect
            value={categoryFilter}
            onChange={setCategoryFilter}
            ariaLabel={tr('Filtra muscolo')}
            minWidth={144}
            options={categories.map(c => ({ value: c, label: c === 'all' ? tr('Tutti i muscoli') : c }))}
          />

          {gyms.length > 0 && (
            <DesktopSelect
              value={gymFilter}
              onChange={setGymFilter}
              ariaLabel={tr('Filtra palestra')}
              minWidth={144}
              options={[{ value: 'all', label: tr('Tutte le palestre') }, ...gyms.map(([id, label]) => ({ value: id, label }))]}
            />
          )}
        </div>
      </div>

      <div className="dj-metric-strip">
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">{tr('Atteso / Mese')}</span>
          <span className="dj-kpi-val">+{matrix.summary.avgExpectedMonthlyPct}%</span>
          <span className="dj-kpi-hint">{tr('Media per classe')}</span>
        </div>
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">{tr('Esercizi')}</span>
          <span className="dj-kpi-val">{matrix.summary.readyCount}</span>
          <span className="dj-kpi-hint">{matrix.summary.progressingCount} {tr('in crescita')} · {matrix.summary.plateauCount} {tr('stallo')}</span>
        </div>
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">
            <span>{tr('Classe Prevalente')}</span>
            <InfoTip
              title={tr('Classe Automatica per Esercizio')}
              text={tr('Calcolata automaticamente esercizio per esercizio rapportando il carico al peso corporeo rispetto agli standard internazionali (e1RM / BW).')}
            />
          </span>
          <span className="dj-kpi-val" style={{ fontSize: '1.25rem' }}>
            {tr(LEVEL_LABELS[matrix.summary.dominantLevel] || 'Intermedio')}
          </span>
          <span className="dj-kpi-hint">{tr('Rilevata automaticamente')}</span>
        </div>
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">{tr('Peso Riferimento')}</span>
          <span className="dj-kpi-val" style={{ fontSize: '1.25rem' }}>{bw} kg</span>
          <span className="dj-kpi-hint">{tr('Base standard mondiali')}</span>
        </div>
      </div>

      <div className="dj-split-pane">
        <div className="dj-card" style={{ padding: 10 }}>
          {filteredExercises.length === 0 ? (
            <div className="dj-empty" style={{ padding: '24px 12px' }}>
              {tr('Servono ≥3 sedute su ≥10 giorni per esercizio.')}
            </div>
          ) : (
            <div className="dj-list" style={{ maxHeight: '64vh' }}>
              {filteredExercises.map(ex => {
                const isSelected = selected?.name === ex.name;
                return (
                  <button
                    key={ex.name}
                    type="button"
                    className={`dj-list-item ${isSelected ? 'is-active' : ''}`}
                    onClick={() => setSelectedName(ex.name)}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.82rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--dj-text)' }}>
                        {ex.name}
                      </div>
                      <div className="dj-tabular" style={{ fontSize: '0.72rem', color: 'var(--dj-dim)', marginTop: 2 }}>
                        {tr(ex.strengthClass?.levelLabel || 'Intermedio')} · {ex.sessionsCount} {tr('sedute')}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div className={`dj-delta ${isSelected ? 'is-accent' : 'is-strong'}`}>
                        +{ex.expectedMonthlyPct}%/m
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {!selected ? (
          <div className="dj-card dj-empty">{tr('Seleziona un esercizio.')}</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="dj-card">
              <div className="dj-card-head" style={{ flexWrap: 'wrap' }}>
                <div>
                  <h2 className="dj-card-title" style={{ fontSize: '1.1rem' }}>{selected.name}</h2>
                  <div className="dj-kpi-hint" style={{ marginTop: 3 }}>
                    <span>{selected.category} · {selected.isCompound ? tr('Multiarticolare') : tr('Isolamento')} · Benchmark {selected.benchmarkRange?.[0]}–{selected.benchmarkRange?.[1]}%/m</span>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {selected.strengthClass && (
                    <span className="dj-tag">
                      <span style={{ color: accent.color, fontWeight: 700 }}>{tr(selected.strengthClass.levelLabel)}</span>
                      <span>· Top {selected.strengthClass.topPct}%</span>
                      <InfoTip
                        title={tr('Standard Mondiale Esercizio')}
                        align="right"
                        text={selected.strengthClass.nextLevelLabel
                          ? tr('Rapporto attuale: {ratio}× peso corporeo ({e1rm} kg). Prossima classe ({next}): ~{nextKg} kg e1RM.', {
                            ratio: selected.strengthClass.ratioBW,
                            e1rm: selected.currentE1RM,
                            next: selected.strengthClass.nextLevelLabel,
                            nextKg: selected.strengthClass.nextLevelE1rm,
                          })
                          : tr('Rapporto attuale: {ratio}× peso corporeo ({e1rm} kg). Hai raggiunto la fascia Elite mondiale per questo esercizio.', {
                            ratio: selected.strengthClass.ratioBW,
                            e1rm: selected.currentE1RM,
                          })}
                      />
                    </span>
                  )}
                  <span className="dj-tag">
                    <span className={`dj-dot ${selected.monthlyPct >= 0.4 ? 'is-accent' : 'is-white'}`} />
                    <span>{tr(MOMENTUM_LABELS[selected.momentum] || '')}</span>
                  </span>
                </div>
              </div>

              <div className="dj-metric-strip">
                {[
                  { key: 'd30', title: '+30g' },
                  { key: 'd60', title: '+60g' },
                  { key: 'd90', title: '+90g' },
                ].map((h, i) => {
                  const p = selected.projections[h.key];
                  return (
                    <div key={h.key} className="dj-metric-cell" style={{ padding: '14px 16px' }}>
                      <span className="dj-kpi-label">
                        <span>{h.title}</span>
                        <span style={{ color: 'var(--dj-muted)' }}>· {p.baseKg > 0 ? `${p.baseKg} kg` : tr('Corpo libero')}</span>
                      </span>
                      <span className="dj-kpi-val" style={{ fontSize: '1.25rem' }}>
                        ~{p.projectedReps} rep
                      </span>
                      <span className="dj-kpi-hint">
                        <span className={`dj-delta ${i === 0 ? 'is-accent' : 'is-strong'}`}>
                          {p.deltaPct >= 0 ? '+' : ''}{p.deltaPct}%
                        </span>
                        <span>({p.projectedRepsExact} {tr('esatte')} · {tr('da')} {p.baseReps})</span>
                      </span>
                    </div>
                  );
                })}
              </div>

              <div style={{ width: '100%', height: 245 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#1A1A1E" />
                    <XAxis dataKey="label" stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                    <YAxis domain={['auto', 'auto']} stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} unit=" kg" />
                    <Tooltip contentStyle={{ background: '#0A0A0A', border: '1px solid #2A2A30', borderRadius: 8, fontSize: 12 }} />
                    <Area type="monotone" dataKey="band" name={tr('Fascia confidenza')} stroke="none" fill={accent.faint} isAnimationActive={false} />
                    <Line type="monotone" dataKey="smoothed" name={tr('Media mobile (3s)')} stroke="#A0A0AA" strokeWidth={1.5} strokeDasharray="3 3" dot={false} connectNulls isAnimationActive={false} />
                    <Line type="monotone" dataKey="actual" name={tr('e1RM Reale')} stroke={accent.color} strokeWidth={2.2} dot={{ r: 3, fill: '#000', stroke: accent.color, strokeWidth: 2 }} connectNulls isAnimationActive={false} />
                    <Line type="monotone" dataKey="projected" name={tr('Proiezione')} stroke="#C6C6CE" strokeWidth={1.8} strokeDasharray="5 4" dot={{ r: 2.8, fill: '#C6C6CE' }} connectNulls isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              {selected.nextMonthConcreteTarget && (
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, padding: '11px 14px', borderRadius: 8, background: '#050505', border: '1px solid #202024', fontSize: '0.82rem' }}>
                  <div>
                    <span style={{ color: 'var(--dj-dim)' }}>{tr('Target palestra +30g')}: </span>
                    <strong className="dj-tabular" style={{ color: accent.color }}>
                      {selected.nextMonthConcreteTarget.kg} kg × {selected.nextMonthConcreteTarget.reps}
                    </strong>
                    <span className="dj-tabular" style={{ color: 'var(--dj-muted)' }}>
                      {' '}({tr('oppure')} {selected.nextMonthConcreteTarget.altKg} kg × {selected.nextMonthConcreteTarget.altReps})
                    </span>
                  </div>
                  <div className="dj-tabular" style={{ color: 'var(--dj-dim)' }}>
                    {selected.monthlyPct >= 0 ? '+' : ''}{selected.monthlyPct}%/m · Benchmark {selected.benchmarkRange?.[0]}–{selected.benchmarkRange?.[1]}%
                  </div>
                </div>
              )}
            </div>

            <div className="dj-card">
              <div className="dj-card-head">
                <h3 className="dj-card-title">
                  <Target size={15} style={{ color: accent.color }} />
                  <span>{tr('Simulatore Traguardo')}</span>
                  <InfoTip
                    title={tr('Simulatore Traguardo')}
                    text={tr('Inserisci un carico e delle ripetizioni target (o scegli un preset) per calcolare le settimane stimate in base alla tua classe attuale su questo esercizio.')}
                  />
                </h3>
                {targetE1rm > 0 && <span className="dj-tag">e1RM {targetE1rm} kg</span>}
              </div>

              <div className="dj-sim-grid">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, justifyContent: 'space-between' }}>
                  <div className="dj-sim-inputs">
                    <div className="dj-sim-field">
                      <label className="dj-sim-label" htmlFor="dj-sim-kg">{tr('Carico (kg)')}</label>
                      <input
                        id="dj-sim-kg"
                        type="number"
                        step="0.5"
                        className="dj-input"
                        placeholder={selected.anchorSet?.kg ? String(selected.anchorSet.kg) : 'kg'}
                        value={goalKg}
                        onChange={e => setGoalKg(e.target.value)}
                      />
                    </div>
                    <div className="dj-sim-field">
                      <label className="dj-sim-label" htmlFor="dj-sim-reps">{tr('Reps')}</label>
                      <input
                        id="dj-sim-reps"
                        type="number"
                        min="1"
                        max="25"
                        className="dj-input"
                        value={goalReps}
                        onChange={e => setGoalReps(e.target.value)}
                      />
                    </div>
                  </div>

                  {quickPresets.length > 0 && (
                    <div className="dj-sim-presets">
                      {quickPresets.map(pr => {
                        const isActive = goalKg === pr.kg && goalReps === pr.reps;
                        return (
                          <button
                            key={pr.label}
                            type="button"
                            className={`dj-sim-chip ${isActive ? 'is-active' : ''}`}
                            onClick={() => { setGoalKg(pr.kg); setGoalReps(pr.reps); }}
                          >
                            {pr.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="dj-sim-result">
                  {!goalEta ? (
                    <div style={{ fontSize: '0.82rem', color: 'var(--dj-muted)', lineHeight: 1.5 }}>
                      {tr('Imposta un carico e delle ripetizioni obiettivo o usa un preset rapido per stimare la data di raggiungimento.')}
                    </div>
                  ) : goalEta.achieved ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <div>
                        <div style={{ fontSize: '1.05rem', fontWeight: 750, color: accent.color }}>{tr('Traguardo già superato')}</div>
                        <div className="dj-kpi-hint" style={{ marginTop: 4 }}>
                          {selected.currentE1RM} kg {tr('attuali')} vs {targetE1rm} kg
                        </div>
                      </div>
                      <span className="dj-tag">100%</span>
                    </div>
                  ) : goalEta.reachable ? (
                    <>
                      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                          <span className="dj-kpi-val" style={{ fontSize: '1.45rem' }}>
                            ~{goalEta.weeks} {tr('settimane')}
                          </span>
                          <span className="dj-kpi-hint">
                            ({goalEta.weeksFast}–{goalEta.weeksSlow} {tr('sett.')})
                          </span>
                        </div>
                        <span className="dj-tag">
                          {new Date(goalEta.etaTime).toLocaleDateString(locale(), { day: '2-digit', month: 'short', year: 'numeric' })}
                        </span>
                      </div>

                      <div className="dj-progress-track">
                        <div className="dj-progress-fill" style={{ width: `${simProgressPct}%`, background: accent.color }} />
                      </div>

                      <div className="dj-tabular" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--dj-muted)' }}>
                        <span>{selected.currentE1RM} kg → <strong style={{ color: 'var(--dj-text)' }}>{targetE1rm} kg</strong></span>
                        <span style={{ color: accent.color, fontWeight: 700 }}>+{goalEta.gapPct}%</span>
                      </div>
                    </>
                  ) : (
                    <div style={{ fontSize: '0.82rem', color: 'var(--dj-muted)' }}>{tr('Inserisci un carico valido')}</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
