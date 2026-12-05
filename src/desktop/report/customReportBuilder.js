import { EXERCISE_CATEGORIES, getAllExercises, normalizeName } from '../../data/exercises';
import { estimate1RM, getBodyweightLoad, resolveBodyweight } from '../../utils/oneRepMax';
import { computeOverloadStats } from '../../utils/overload';
import { calculateWeeklyStreak, getRankByXp } from '../../utils/gamification';
import { locationKey } from '../../utils/gymLocation';
import { SCIENCE_VOLUME_REFERENCES } from '../../utils/scienceReferences';
import { classifyScienceExercise, OPTIONAL_MUSCLES, SCIENCE_MUSCLES } from '../../utils/scienceV3';
import { getSessionNote } from '../../utils/sessionNote';
import { buildMonthlyForecastMatrix, extractExerciseSeries, forecastExercise } from '../analytics/loadForecast';
import { runAthleteDiagnostics } from '../analytics/diagnostics';
import {
  computeAcwrAndMonotony,
  computeAdaptiveTdeeAndNutritionCorrelation,
  computeBiomechanicalSymmetry,
  computeDeloadReadinessIndex,
  computeIntensityAndRirSpectrum,
  computeRelativeStrengthAndDots,
} from '../analytics/scienceMetrics';

const DAY_MS = 86400000;

export const REPORT_SECTIONS_CATALOG = [
  { id: 'kpi', label: 'Copertina & KPI Executive' },
  { id: 'diagnostics', label: 'Diagnostica ("Cosa non va")' },
  { id: 'forecasts', label: 'Previsioni Mensili Carichi' },
  { id: 'exercises', label: 'Progressione Esercizi' },
  { id: 'science', label: 'Science Lab (Volumi, ACWR, Simmetria, DOTS)' },
  { id: 'nutrition', label: 'Nutrizione, Peso & TDEE Adattivo' },
  { id: 'notes', label: 'Note di Sessione' },
];

export const DEFAULT_REPORT_CONFIG = {
  title: 'Report Atleta EliteJIM',
  periodDays: 90, // 30, 60, 90, 180, 365, 0 (all), 'custom'
  customFrom: '',
  customTo: '',
  gymLocationKey: 'all',
  muscleFilter: 'all',
  themeMode: 'science-dark', // 'science-dark' | 'og-dark' | 'print-light'
  athleteLevel: 'intermediate',
  sections: ['kpi', 'diagnostics', 'forecasts', 'exercises', 'science', 'nutrition', 'notes'],
};

function resolveRange(config, history, now) {
  if (config.periodDays === 'custom' && config.customFrom && config.customTo) {
    const start = new Date(`${config.customFrom}T00:00:00`).getTime();
    const end = new Date(`${config.customTo}T23:59:59`).getTime();
    if (Number.isFinite(start) && Number.isFinite(end) && start <= end) {
      return { start, end };
    }
  }
  if (config.periodDays > 0) {
    return { start: now - config.periodDays * DAY_MS, end: now };
  }
  const times = history.map(w => Number(w?.startTime)).filter(t => t > 0 && t <= now);
  return { start: times.length ? Math.min(...times) : now - 90 * DAY_MS, end: now };
}

/**
 * Pure report builder used by Live Preview, PDF exporter, CSV exporter, and AI Markdown.
 */
export function buildCustomDesktopReport(state = {}, rawConfig = {}, { now = Date.now() } = {}) {
  const config = { ...DEFAULT_REPORT_CONFIG, ...rawConfig };
  const enabled = new Set(config.sections || DEFAULT_REPORT_CONFIG.sections);
  const allHistory = [...(state?.history || [])]
    .filter(w => Number(w?.startTime) > 0 && Number(w.startTime) <= now)
    .sort((a, b) => Number(a.startTime) - Number(b.startTime));

  const range = resolveRange(config, allHistory, now);
  const filteredHistory = allHistory.filter(w => {
    const t = Number(w.startTime);
    if (t < range.start || t > range.end) return false;
    if (config.gymLocationKey && config.gymLocationKey !== 'all') {
      return locationKey(w) === config.gymLocationKey;
    }
    return true;
  });

  const db = getAllExercises(state?.customExercises || [], state?.exerciseOverrides || {});
  const bw = resolveBodyweight(state) || 75;
  const catalog = new Map(db.map(e => [normalizeName(e.name), e]));

  let totalSets = 0;
  let totalReps = 0;
  let totalTonnage = 0;
  let totalMinutes = 0;
  const exerciseMap = new Map();
  const muscleSets = Object.fromEntries(SCIENCE_MUSCLES.map(m => [m, 0]));
  const sessionNotes = [];

  for (const w of filteredHistory) {
    totalMinutes += Math.max(0, (Number(w.endTime) - Number(w.startTime)) / 60000 || 0);
    const note = getSessionNote(w);
    if (note) sessionNotes.push({ date: w.startTime, workout: w.name || 'Allenamento', note });

    for (const ex of w.exercises || []) {
      const cls = classifyScienceExercise(ex, db, state?.scienceState, w.id);
      const group = cls.primary || catalog.get(normalizeName(ex.name))?.category || 'Altri esercizi';
      if (config.muscleFilter && config.muscleFilter !== 'all' && group !== config.muscleFilter) continue;

      const bwLoad = getBodyweightLoad(ex.name, db, bw);
      const key = normalizeName(ex.name);
      let bestE1rm = 0;
      let bestSet = null;
      let exSets = 0;

      for (const s of ex.sets || []) {
        if (!s?.done || s.isWarmup) continue;
        const reps = Number(s.reps) || 0;
        const kg = Math.max(0, Number(s.kg) || 0);
        totalSets++;
        totalReps += reps;
        totalTonnage += kg * reps;
        exSets++;
        if (!s.isDropset && !s.isRestPause && reps > 0) {
          if (cls.primary && muscleSets[cls.primary] != null) muscleSets[cls.primary]++;
          const rm = estimate1RM(kg, reps, bwLoad);
          if (rm > bestE1rm) {
            bestE1rm = rm;
            bestSet = { kg, reps };
          }
        }
      }

      if (key && exSets > 0 && bestE1rm > 0) {
        if (!exerciseMap.has(key)) {
          exerciseMap.set(key, { name: ex.name, group, sessions: 0, sets: 0, firstE1rm: bestE1rm, latestE1rm: bestE1rm, peakE1rm: bestE1rm, latestSet: bestSet });
        }
        const entry = exerciseMap.get(key);
        entry.sessions++;
        entry.sets += exSets;
        entry.latestE1rm = Math.round(bestE1rm * 10) / 10;
        entry.peakE1rm = Math.max(entry.peakE1rm, Math.round(bestE1rm * 10) / 10);
        entry.latestSet = bestSet;
      }
    }
  }

  const exercises = [...exerciseMap.values()]
    .map(e => ({
      ...e,
      deltaPct: e.firstE1rm > 0 && e.sessions > 1 ? Math.round(((e.latestE1rm - e.firstE1rm) / e.firstE1rm) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.sets - a.sets);

  const scopedState = { ...state, history: filteredHistory };
  const overload = computeOverloadStats(filteredHistory, { exercisesDb: db, bodyweight: bw });
  const streak = calculateWeeklyStreak(allHistory, now);
  const rank = getRankByXp(Number(state?.userXP) || 0);

  const weeksInRange = Math.max(1, (range.end - range.start) / (7 * DAY_MS));
  const muscleSummary = SCIENCE_MUSCLES
    .filter(m => config.muscleFilter === 'all' || m === config.muscleFilter)
    .map(m => ({
      muscle: m,
      totalSets: muscleSets[m] || 0,
      avgWeeklySets: Math.round(((muscleSets[m] || 0) / weeksInRange) * 10) / 10,
      mev: SCIENCE_VOLUME_REFERENCES[m]?.mev || 0,
      mav: SCIENCE_VOLUME_REFERENCES[m]?.mav || [0, 0],
      mrv: SCIENCE_VOLUME_REFERENCES[m]?.mrv || 20,
    }));

  const diagnostics = enabled.has('diagnostics')
    ? runAthleteDiagnostics(scopedState, { now })
    : null;

  const forecasts = enabled.has('forecasts')
    ? buildMonthlyForecastMatrix(scopedState, {
      windowDays: null,
      level: config.athleteLevel,
      gymLocationKey: config.gymLocationKey === 'all' ? null : config.gymLocationKey,
      now,
    })
    : null;

  const acwr = enabled.has('science') ? computeAcwrAndMonotony(allHistory, { now }) : null;
  const deload = enabled.has('science') ? computeDeloadReadinessIndex(state, { acwrData: acwr, diagnostics, now }) : null;
  const symmetry = enabled.has('science') ? computeBiomechanicalSymmetry(filteredHistory, db, { windowDays: null, now, science: state?.scienceState }) : null;
  const spectrum = enabled.has('science') ? computeIntensityAndRirSpectrum(filteredHistory, db, state?.scienceState, { windowDays: null, now }) : null;
  const relativeStrength = enabled.has('science') ? computeRelativeStrengthAndDots(filteredHistory, db, state, { now }) : null;
  const nutrition = enabled.has('nutrition') ? computeAdaptiveTdeeAndNutritionCorrelation(state, { windowDays: Math.max(28, Math.round((range.end - range.start) / DAY_MS)), now }) : null;

  return {
    config,
    generatedAt: now,
    range,
    kpi: enabled.has('kpi') ? {
      workouts: filteredHistory.length,
      totalSets,
      totalReps,
      totalTonnage: Math.round(totalTonnage),
      totalMinutes: Math.round(totalMinutes),
      overloadRate: overload.overloadRate,
      prCount: overload.prCount,
      currentStreak: streak.currentStreak,
      rankTitle: rank.title,
    } : null,
    diagnostics,
    forecasts: forecasts ? {
      ...forecasts,
      exercises: config.muscleFilter === 'all'
        ? forecasts.exercises
        : forecasts.exercises.filter(e => e.category === config.muscleFilter),
    } : null,
    exercises: enabled.has('exercises') ? exercises : null,
    science: enabled.has('science') ? {
      muscleSummary,
      acwr,
      deload,
      symmetry,
      spectrum,
      relativeStrength,
    } : null,
    nutrition,
    notes: enabled.has('notes') ? sessionNotes.slice(-20).reverse() : null,
  };
}

function csvEscape(v) {
  const s = String(v ?? '');
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function reportToCsv(report) {
  const lines = [];
  lines.push(['Sezione', 'Elemento', 'Metrica 1', 'Metrica 2', 'Metrica 3', 'Dettaglio'].map(csvEscape).join(','));

  if (report.kpi) {
    const k = report.kpi;
    lines.push(['KPI', 'Riepilogo Periodo', `${k.workouts} sedute`, `${k.totalSets} serie`, `${k.totalTonnage} kg`, `Overload ${k.overloadRate ?? '—'}% · PR ${k.prCount}`].map(csvEscape).join(','));
  }
  for (const ex of report.exercises || []) {
    lines.push(['Esercizio', ex.name, ex.group, `${ex.latestE1rm} kg e1RM`, `${ex.deltaPct >= 0 ? '+' : ''}${ex.deltaPct}%`, `${ex.sessions} sedute · ${ex.sets} serie`].map(csvEscape).join(','));
  }
  for (const f of (report.forecasts?.exercises || []).filter(x => x.status === 'ready')) {
    lines.push(['Previsione Mensile', f.name, `${f.expectedMonthlyPct >= 0 ? '+' : ''}${f.expectedMonthlyPct}%/mese`, `${f.monthlyPct >= 0 ? '+' : ''}${f.monthlyPct}%/mese`, `30gg: ${f.projections?.d30?.expected} kg`, f.momentum].map(csvEscape).join(','));
  }
  for (const a of report.diagnostics?.alerts || []) {
    lines.push(['Diagnostica', a.title, a.severity, a.category, a.summary, a.action].map(csvEscape).join(','));
  }
  for (const m of report.science?.muscleSummary || []) {
    lines.push(['Volume Muscolo', m.muscle, `${m.avgWeeklySets} serie/sett`, `MEV ${m.mev}`, `MAV ${m.mav[0]}-${m.mav[1]}`, `MRV ${m.mrv}`].map(csvEscape).join(','));
  }
  return lines.join('\n');
}

export function reportToMarkdown(report) {
  const out = [];
  const d = (t) => new Date(t).toISOString().slice(0, 10);
  out.push(`# ${report.config.title}`);
  out.push(`Periodo: ${d(report.range.start)} → ${d(report.range.end)}`);
  out.push('');

  if (report.kpi) {
    const k = report.kpi;
    out.push('## KPI Executive');
    out.push(`- Sedute: **${k.workouts}** · Serie: **${k.totalSets}** · Tonnellaggio: **${k.totalTonnage} kg** · Tempo: **${k.totalMinutes} min**`);
    out.push(`- Overload Rate: **${k.overloadRate ?? '—'}%** · PR: **${k.prCount}** · Streak: **${k.currentStreak} sett.** (${k.rankTitle})`);
    out.push('');
  }

  if (report.diagnostics) {
    out.push(`## Diagnostica ("Cosa non va") — Health Score ${report.diagnostics.healthScore}/100`);
    if (!report.diagnostics.alerts.length) out.push('- Nessuna criticità rilevata.');
    for (const a of report.diagnostics.alerts) {
      out.push(`- **[${a.severity.toUpperCase()}] ${a.title}**: ${a.summary} → *Azione*: ${a.action}`);
    }
    out.push('');
  }

  if (report.forecasts) {
    out.push(`## Previsioni Mensili sui Carichi (Media ${report.forecasts.summary.avgMonthlyPct >= 0 ? '+' : ''}${report.forecasts.summary.avgMonthlyPct}%/mese)`);
    for (const f of report.forecasts.exercises.filter(x => x.status === 'ready').slice(0, 20)) {
      out.push(`- **${f.name}**: e1RM ${f.currentE1RM} kg · ritmo ${f.monthlyPct >= 0 ? '+' : ''}${f.monthlyPct}%/mese · atteso +30gg: **${f.projections?.d30?.expected} kg**`);
    }
    out.push('');
  }

  if (report.science) {
    out.push('## Science Lab');
    if (report.science.deload) {
      out.push(`- Deload Readiness: **${report.science.deload.score}/100** (${report.science.deload.recommendation})`);
    }
    if (report.science.acwr?.current?.acwr != null) {
      out.push(`- ACWR: **${report.science.acwr.current.acwr}** (${report.science.acwr.current.zone}) · Monotony: ${report.science.acwr.current.monotony}`);
    }
    if (report.science.relativeStrength?.hasFullSbd) {
      out.push(`- DOTS Score: **${report.science.relativeStrength.dots}** (Totale SBD ${report.science.relativeStrength.sbdTotal} kg @ ${report.science.relativeStrength.bodyweight} kg)`);
    }
    out.push('');
  }

  if (report.nutrition) {
    const n = report.nutrition;
    out.push('## Nutrizione & TDEE Adattivo');
    out.push(`- TDEE stimato: **${n.adaptiveTdee ?? '—'} kcal** · Intake medio: **${n.avgKcal ?? '—'} kcal** · Proteine: **${n.avgProtein ?? '—'} g** (${n.proteinPerKg ?? '—'} g/kg)`);
    out.push('');
  }

  return out.join('\n');
}

const CORE_REPORT_MUSCLES = SCIENCE_MUSCLES.filter(m => !OPTIONAL_MUSCLES.includes(m) && m !== 'Addome');

/**
 * Executive athlete report presentation (30d / 90d / 180d).
 * Excludes newly started exercises or lifts with too few logged sessions so
 * progressions and stall risks reflect real, consolidated training blocks.
 */
export function buildExecutiveReport(state = {}, { periodDays = 90, now = Date.now() } = {}) {
  const days = [30, 90, 180].includes(Number(periodDays)) ? Number(periodDays) : 90;
  const minSessions = days <= 35 ? 3 : 4;
  const minSpanDays = days <= 35 ? 10 : 21;
  const range = { start: now - days * DAY_MS, end: now };

  const allHistory = [...(state?.history || [])]
    .filter(w => Number(w?.startTime) > 0 && Number(w.startTime) <= now)
    .sort((a, b) => Number(a.startTime) - Number(b.startTime));
  const workouts = allHistory.filter(w => Number(w.startTime) >= range.start && Number(w.startTime) <= range.end);

  const db = getAllExercises(state?.customExercises || [], state?.exerciseOverrides || {});
  const bw = resolveBodyweight(state) || 75;
  const catalog = new Map(db.map(e => [normalizeName(e.name), e]));

  let totalSets = 0;
  const muscleSets = Object.fromEntries(SCIENCE_MUSCLES.map(m => [m, 0]));
  const seenExercises = new Map();

  for (const w of workouts) {
    for (const ex of w.exercises || []) {
      const ordSets = (ex.sets || []).filter(s => s?.done && !s.isWarmup && !s.isDropset && !s.isRestPause && Number(s.reps) > 0).length;
      const doneSets = (ex.sets || []).filter(s => s?.done && !s.isWarmup).length;
      totalSets += doneSets;
      if (!ordSets) continue;
      const cls = classifyScienceExercise(ex, db, state?.scienceState, w.id);
      if (cls.primary && muscleSets[cls.primary] != null) {
        muscleSets[cls.primary] += ordSets;
      }
      const norm = normalizeName(ex.name);
      if (norm && !seenExercises.has(norm)) seenExercises.set(norm, ex.name);
    }
  }

  const overload = computeOverloadStats(workouts, { exercisesDb: db, bodyweight: bw });

  const consolidated = [];
  let excludedSparseCount = 0;

  for (const [norm, displayName] of seenExercises.entries()) {
    const def = catalog.get(norm);
    if (def?.category === EXERCISE_CATEGORIES.CARDIO) continue;
    const series = extractExerciseSeries(workouts, displayName, {
      db,
      bodyweight: bw,
      science: state?.scienceState,
      windowDays: null,
      now,
    });
    const spanDays = series.length >= 2 ? (series.at(-1).time - series[0].time) / DAY_MS : 0;
    if (series.length < minSessions || spanDays < minSpanDays) {
      excludedSparseCount++;
      continue;
    }

    const forecast = forecastExercise(series, {
      bodyweightLoad: getBodyweightLoad(displayName, db, bw),
      now,
    });
    if (forecast.status !== 'ready') {
      excludedSparseCount++;
      continue;
    }

    const startWindow = series.slice(0, Math.min(2, series.length));
    const firstE1rm = Math.round((startWindow.reduce((s, p) => s + p.e1rm, 0) / startWindow.length) * 10) / 10;
    const latestE1rm = forecast.currentE1RM;
    const deltaKg = Math.round((latestE1rm - firstE1rm) * 10) / 10;
    const deltaPct = firstE1rm > 0 ? Math.round(((latestE1rm - firstE1rm) / firstE1rm) * 1000) / 10 : 0;

    consolidated.push({
      name: displayName,
      group: def?.category || 'Altro',
      sessions: series.length,
      spanDays: Math.round(spanDays),
      firstE1rm,
      latestE1rm,
      deltaKg,
      deltaPct,
      monthlyKg: forecast.monthlyKg,
      monthlyPct: forecast.monthlyPct,
      momentum: forecast.momentum,
      dropFromPeakPct: forecast.smoothedDropFromPeakPct,
      consecutiveDrops: forecast.consecutiveDrops,
    });
  }

  const topProgressions = [...consolidated]
    .filter(e => e.deltaPct > 1.0 && e.deltaKg > 0)
    .sort((a, b) => b.deltaPct - a.deltaPct)
    .slice(0, 6);

  const stallRisks = [...consolidated]
    .filter(e => (
      e.momentum === 'plateau'
      || (e.momentum === 'regressing' && e.consecutiveDrops >= 2)
      || (e.consecutiveDrops >= 2 && e.dropFromPeakPct <= -3.0)
      || (e.deltaPct <= 0.5 && e.consecutiveDrops === 0 && e.monthlyPct <= 0.4)
    ))
    .sort((a, b) => a.monthlyPct - b.monthlyPct)
    .slice(0, 6)
    .map(e => ({
      ...e,
      reason: e.consecutiveDrops >= 2 && e.dropFromPeakPct <= -3.0
        ? `Media 3 sedute ${e.dropFromPeakPct}% dal picco (${e.consecutiveDrops} sedute consecutive in calo)`
        : `Fermo da ${e.sessions} sedute (${e.spanDays}g)`,
    }));

  const weeksInPeriod = Math.max(1, days / 7);
  const weeklyFreq = workouts.length / weeksInPeriod;

  const volumeGaps = weeklyFreq >= 1.2
    ? CORE_REPORT_MUSCLES.map(muscle => {
      const ref = SCIENCE_VOLUME_REFERENCES[muscle];
      const avgWeekly = Math.round(((muscleSets[muscle] || 0) / weeksInPeriod) * 10) / 10;
      const gap = Math.round(Math.max(0, ref.mev - avgWeekly) * 10) / 10;
      return {
        muscle,
        avgWeekly,
        mev: ref.mev,
        mavLow: ref.mav[0],
        mavHigh: ref.mav[1],
        gap,
        ratio: ref.mev > 0 ? Math.min(1, avgWeekly / ref.mev) : 1,
      };
    })
      .filter(m => m.mev > 0 && m.gap > 0.4)
      .sort((a, b) => b.gap - a.gap)
    : [];

  const acwr = computeAcwrAndMonotony(allHistory, { now });
  const deload = computeDeloadReadinessIndex(state, { acwrData: acwr, now });

  const actionPlan = [];
  if (deload.status === 'deload_recommended') {
    actionPlan.push({
      priority: 1,
      title: 'Programma una settimana di scarico',
      detail: `Prontezza scesa a ${deload.score}/100: riduci le serie del 40–50% mantenendo i carichi abituali.`,
    });
  }
  if (volumeGaps.length > 0) {
    const topGaps = volumeGaps.slice(0, 3);
    const gapText = topGaps.map(g => `${g.muscle} (+${Math.max(2, Math.ceil(g.gap))} serie/sett)`).join(', ');
    actionPlan.push({
      priority: actionPlan.length + 1,
      title: 'Colma i distretti sotto il minimo efficace (MEV)',
      detail: `Aumenta gradualmente il volume diretto su: ${gapText}.`,
    });
  }
  if (stallRisks.length > 0) {
    const names = stallRisks.slice(0, 2).map(s => s.name).join(' e ');
    actionPlan.push({
      priority: actionPlan.length + 1,
      title: `Sblocca ${names}`,
      detail: 'Varia la fascia di ripetizioni (es. 5–7 o 10–12), sposta l’esercizio a inizio seduta o applica micro-carichi.',
    });
  }
  if (topProgressions.length > 0) {
    const best = topProgressions[0];
    actionPlan.push({
      priority: actionPlan.length + 1,
      title: `Capitalizza il momentum su ${best.name}`,
      detail: `In crescita (+${best.deltaPct}% nel periodo): mantieni la progressione lineare attuale finché resta pulita.`,
    });
  }
  if (actionPlan.length === 0 && workouts.length > 0) {
    actionPlan.push({
      priority: 1,
      title: 'Mantieni la struttura attuale',
      detail: 'Volumi e progressioni risultano equilibrati nel periodo analizzato.',
    });
  }

  return {
    periodDays: days,
    range,
    generatedAt: now,
    minSessions,
    minSpanDays,
    kpi: {
      workouts: workouts.length,
      totalSets,
      overloadRate: overload.overloadRate,
      prCount: overload.prCount,
      consolidatedCount: consolidated.length,
      excludedSparseCount,
    },
    topProgressions,
    stallRisks,
    volumeGaps,
    actionPlan: actionPlan.slice(0, 5),
  };
}

export function executiveReportToMarkdown(report) {
  const d = (t) => new Date(t).toISOString().slice(0, 10);
  const out = [];
  out.push(`# Report EliteJIM · Ultimi ${report.periodDays} giorni`);
  out.push(`${d(report.range.start)} → ${d(report.range.end)}`);
  out.push('');
  out.push(`- Sedute: **${report.kpi.workouts}** · Serie: **${report.kpi.totalSets}** · Overload Rate: **${report.kpi.overloadRate ?? '—'}%** · PR: **${report.kpi.prCount}**`);
  out.push('');
  out.push('## Progressioni migliori');
  if (!report.topProgressions.length) out.push('- Nessuna progressione consolidata nel periodo.');
  for (const p of report.topProgressions) {
    out.push(`- **${p.name}**: ${p.firstE1rm} → ${p.latestE1rm} kg (**+${p.deltaPct}%**, ${p.sessions} sedute)`);
  }
  out.push('');
  out.push('## Esercizi a rischio stallo');
  if (!report.stallRisks.length) out.push('- Nessuno stallo rilevato tra gli esercizi consolidati.');
  for (const s of report.stallRisks) {
    out.push(`- **${s.name}**: ${s.latestE1rm} kg e1RM — ${s.reason}`);
  }
  out.push('');
  out.push('## Mancanze di serie settimanali (< MEV)');
  if (!report.volumeGaps.length) out.push('- Tutti i distretti principali raggiungono il MEV.');
  for (const g of report.volumeGaps) {
    out.push(`- **${g.muscle}**: ${g.avgWeekly} / ${g.mev} serie/sett (mancano ~${Math.ceil(g.gap)} serie)`);
  }
  out.push('');
  out.push("## Piano d'azione");
  for (const step of report.actionPlan) {
    out.push(`${step.priority}. **${step.title}** — ${step.detail}`);
  }
  return out.join('\n');
}

