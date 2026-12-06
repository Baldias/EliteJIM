import { getAllExercises } from '../../data/exercises';
import { resolveBodyweight } from '../../utils/oneRepMax';
import { computeOverloadStats } from '../../utils/overload';
import { FATIGUE_MUSCLES, muscleSessions, WAIT_FROM } from '../../utils/muscleFatigue';
import { getScienceVolumeReferences } from '../../utils/scienceReferences';
import { resolveUserGender } from '../../utils/splits';
import { classifyScienceExercise, OPTIONAL_MUSCLES, SCIENCE_MUSCLES } from '../../utils/scienceV3';
import { dayTotals, toDateKey, weeklyRate, weightTrend } from '../../utils/nutrition';
import { buildMonthlyForecastMatrix } from './loadForecast';
import { computeBiomechanicalSymmetry } from './scienceMetrics';

const DAY_MS = 86400000;
const HOUR_MS = 3600000;

const CORE_MUSCLES = SCIENCE_MUSCLES.filter(m => !OPTIONAL_MUSCLES.includes(m) && m !== 'Addome');

function mondayOf(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

function fatigueAtTime(sessions = [], t) {
  return Math.min(1, sessions.reduce((sum, s) => {
    const elapsed = (t - s.at) / HOUR_MS;
    if (elapsed <= 0 || elapsed >= s.hours) return sum;
    return sum + Math.min(1, s.dose / 6) * (1 - elapsed / s.hours);
  }, 0));
}

/**
 * Deterministic diagnostic engine ("Cosa non va").
 * Transparent numbers, exact exercises/muscles, actionable recommendations.
 */
export function runAthleteDiagnostics(state = {}, { now = Date.now(), windowDays = 56 } = {}) {
  const history = [...(state?.history || [])]
    .filter(w => Number(w?.startTime) > 0 && Number(w.startTime) <= now)
    .sort((a, b) => Number(a.startTime) - Number(b.startTime));

  if (!history.length) {
    return {
      alerts: [],
      healthScore: 100,
      counts: { critical: 0, warning: 0, optimization: 0 },
      checkedAt: now,
    };
  }

  const db = getAllExercises(state?.customExercises || [], state?.exerciseOverrides || {});
  const science = state?.scienceState;
  const bw = resolveBodyweight(state) || 75;
  const gender = resolveUserGender(state);
  const volumeRefs = getScienceVolumeReferences(gender);
  const effectiveCoreMuscles = gender === 'female'
    ? ['Glutei', 'Quadricipiti', 'Femorali', 'Dorso', 'Spalle']
    : CORE_MUSCLES;
  const alerts = [];

  // Weekly direct sets per muscle for the last 4 complete/active weeks
  const currentMon = mondayOf(now);
  const weekStarts = [
    currentMon - 3 * 7 * DAY_MS,
    currentMon - 2 * 7 * DAY_MS,
    currentMon - 1 * 7 * DAY_MS,
    currentMon,
  ];
  const weeklySetsByMuscle = Object.fromEntries(SCIENCE_MUSCLES.map(m => [m, [0, 0, 0, 0]]));
  const perSessionOverflow = [];

  for (const w of history) {
    const t = Number(w.startTime);
    const wIdx = weekStarts.findIndex((ws, idx) => {
      const nextWs = idx < 3 ? weekStarts[idx + 1] : now + 1;
      return t >= ws && t < nextWs;
    });
    const sessionMuscles = {};
    for (const ex of w.exercises || []) {
      const ordSets = (ex.sets || []).filter(s => s?.done && !s.isWarmup && !s.isDropset && !s.isRestPause && Number(s.reps) > 0).length;
      if (!ordSets) continue;
      const cls = classifyScienceExercise(ex, db, science, w.id);
      if (cls.primary && weeklySetsByMuscle[cls.primary]) {
        sessionMuscles[cls.primary] = (sessionMuscles[cls.primary] || 0) + ordSets;
        if (wIdx >= 0) weeklySetsByMuscle[cls.primary][wIdx] += ordSets;
      }
    }
    if (t >= now - 28 * DAY_MS) {
      for (const [muscle, count] of Object.entries(sessionMuscles)) {
        if (count > 10) {
          perSessionOverflow.push({ muscle, count, date: w.startTime, name: w.name });
        }
      }
    }
  }

  const recentWorkouts28 = history.filter(w => Number(w.startTime) >= now - 28 * DAY_MS);
  const weeklyFreq = recentWorkouts28.length / 4;

  // 1 & 2. Plateau and Regression via loadForecast matrix (3-session moving average + multi-session confirmation)
  const matrix = buildMonthlyForecastMatrix(state, { windowDays, now });
  for (const ex of matrix.exercises) {
    if (ex.status !== 'ready') continue;
    const recent3 = ex.series.slice(-3);
    const smoothedCurrent = ex.smoothedCurrentE1RM ?? ex.currentE1RM ?? 0;
    const smoothedPeak = ex.smoothedPeakE1RM ?? smoothedCurrent;
    const smoothedDrop = ex.smoothedDropFromPeakPct ?? 0;
    const consecutiveDrops = ex.consecutiveDrops ?? 0;

    if (ex.momentum === 'regressing' || (ex.series.length >= 4 && consecutiveDrops >= 2 && smoothedDrop <= -3.0)) {
      const muscleWeeks = weeklySetsByMuscle[ex.category] || [0, 0, 0, 0];
      const avgWeekly = Math.round(((muscleWeeks[0] + muscleWeeks[1] + muscleWeeks[2]) / 3) * 10) / 10;
      const mrv = volumeRefs[ex.category]?.mrv || 20;
      const highVol = avgWeekly >= mrv * 0.85;
      alerts.push({
        id: `reg-${ex.name}`,
        severity: highVol || (consecutiveDrops >= 3 && smoothedDrop <= -5.0) ? 'critical' : 'warning',
        category: 'regression',
        title: `${ex.name}: regressione di prestazione`,
        summary: `Media mobile 3 sedute scesa a ${smoothedCurrent} kg (${smoothedDrop}% dal riferimento di ${smoothedPeak} kg, ${consecutiveDrops} sedute consecutive in calo).`,
        metrics: [
          { label: 'Ritmo mensile', value: `${ex.monthlyPct}%/mese` },
          { label: 'Volume muscolo', value: `${avgWeekly} serie/sett` },
        ],
        rationale: highVol
          ? `Il carico scende mentre il volume su ${ex.category} (${avgWeekly} serie/sett) è vicino al limite di recupero (MRV ${mrv}). Tipico segnale di fatica accumulata.`
          : 'Due o più sedute consecutive sotto lo standard recente senza recupero del carico.',
        action: highVol
          ? `Riduci del 35–40% le serie su ${ex.category} per 1 settimana (deload) prima di riprendere la progressione.`
          : 'Verifica recupero, tecnica e ordine dell’esercizio nella seduta.',
        targetRoute: '/forecast',
        targetFilter: ex.name,
      });
    } else if (ex.momentum === 'plateau' && ex.series.length >= 4) {
      const span = Math.round((recent3.at(-1).time - ex.series[0].time) / DAY_MS);
      alerts.push({
        id: `plat-${ex.name}`,
        severity: ex.series.length >= 6 ? 'warning' : 'optimization',
        category: 'plateau',
        title: `${ex.name}: stallo prolungato`,
        summary: `Stabile intorno a ${smoothedCurrent} kg e1RM (media 3 sedute) nelle ultime ${ex.series.length} sedute (${span} giorni).`,
        metrics: [
          { label: 'Variazione mensile', value: `${ex.monthlyPct >= 0 ? '+' : ''}${ex.monthlyPct}%` },
          { label: 'Sedute nel periodo', value: String(ex.series.length) },
        ],
        rationale: 'Nessun incremento significativo di carico o ripetizioni a parità di RIR/condizioni.',
        action: 'Prova un micro-carico (+1–2 kg), cambia fascia di ripetizioni (es. da 8–10 a 5–7 o 10–12) oppure sposta l’esercizio prima nella seduta.',
        targetRoute: '/progress',
        targetFilter: ex.name,
      });
    }
  }

  // 3. Under-MEV (last 3 completed weeks, only when user trains regularly)
  if (weeklyFreq >= 1.75) {
    for (const muscle of effectiveCoreMuscles) {
      const mev = volumeRefs[muscle]?.mev ?? 0;
      if (mev <= 0) continue;
      const w = weeklySetsByMuscle[muscle];
      const completed3 = w.slice(0, 3);
      const avg = Math.round(((completed3[0] + completed3[1] + completed3[2]) / 3) * 10) / 10;
      const belowCount = completed3.filter(v => v < mev).length;
      if (belowCount >= 2 && avg < mev) {
        alerts.push({
          id: `mev-${muscle}`,
          severity: avg === 0 ? 'warning' : 'optimization',
          category: 'under_mev',
          title: muscle,
          summary: belowCount === 3
            ? 'Sotto il minimo efficace da 3 settimane.'
            : 'Sotto il minimo efficace in 2 delle ultime 3 settimane.',
          metrics: [
            { label: 'Ultime 3 sett.', value: completed3.join(' / ') },
            { label: 'Minimo efficace', value: `${mev} serie` },
          ],
          rationale: avg === 0
            ? 'Nessuno stimolo diretto registrato nelle ultime settimane: rischio di detraining locale.'
            : 'Sotto il minimo efficace lo stimolo basta al mantenimento ma difficilmente genera nuova ipertrofia.',
          action: `Aggiungi +${Math.max(2, Math.ceil(mev - avg))} serie settimanali dirette per ${muscle}.`,
          targetRoute: '/science',
          targetFilter: muscle,
        });
      }
    }
  }

  // 4. Junk Volume (Per-session > 10 direct sets OR weekly > MRV)
  for (const muscle of SCIENCE_MUSCLES) {
    const mrv = volumeRefs[muscle]?.mrv ?? 24;
    const w = weeklySetsByMuscle[muscle];
    const overWeeks = w.filter(v => v > mrv).length;
    if (overWeeks >= 2) {
      const peak = Math.max(...w);
      alerts.push({
        id: `mrv-${muscle}`,
        severity: 'critical',
        category: 'junk_volume',
        title: `${muscle}: oltre il limite recuperabile (MRV)`,
        summary: `Superato MRV (${mrv} serie) in ${overWeeks} delle ultime 4 settimane (picco ${peak} serie).`,
        metrics: [
          { label: 'Ultime 4 sett.', value: w.join(' / ') },
          { label: 'MRV riferimento', value: `${mrv} serie` },
        ],
        rationale: 'Oltre l’MRV la fatica sistemica e il danno muscolare superano la capacità di adattamento.',
        action: `Taglia il volume settimanale su ${muscle} riportandolo in fascia MAV (${volumeRefs[muscle].mav.join('–')} serie).`,
        targetRoute: '/science',
        targetFilter: muscle,
      });
    }
  }

  if (perSessionOverflow.length) {
    const grouped = new Map();
    for (const item of perSessionOverflow) {
      const prev = grouped.get(item.muscle);
      if (!prev || item.count > prev.count) grouped.set(item.muscle, item);
    }
    for (const [muscle, item] of grouped.entries()) {
      alerts.push({
        id: `junk-session-${muscle}`,
        severity: 'warning',
        category: 'junk_volume',
        title: `${muscle}: possibile "junk volume" nella singola seduta`,
        summary: `${item.count} serie dirette in una sola sessione (${item.name || 'Allenamento'}).`,
        metrics: [
          { label: 'Serie in seduta', value: String(item.count) },
          { label: 'Soglia pratica', value: '≤ 8–10 / seduta' },
        ],
        rationale: 'La letteratura mostra rendimenti fortemente decrescenti oltre ~8–10 serie allenanti per muscolo in una singola seduta.',
        action: `Distribuisci queste serie su 2 sedute settimanali invece di concentrarle in un solo giorno.`,
        targetRoute: '/science',
        targetFilter: muscle,
      });
    }
  }

  // 5. Fatigue-Frequency Conflict over last 21 days
  const conflictCounts = {};
  const recent21 = history.filter(w => Number(w.startTime) >= now - 21 * DAY_MS);
  for (const w of recent21) {
    const t = Number(w.startTime);
    const prior = muscleSessions(history, db, t - 1);
    const musclesHit = new Set();
    for (const ex of w.exercises || []) {
      const ord = (ex.sets || []).some(s => s?.done && !s.isWarmup && !s.isDropset);
      if (!ord) continue;
      const cls = classifyScienceExercise(ex, db, science, w.id);
      if (cls.primary) musclesHit.add(cls.primary);
    }
    for (const m of musclesHit) {
      // Map Italian category to muscleFatigue key
      const fatigueKey = Object.entries(FATIGUE_MUSCLES).find(([, label]) => label.toLowerCase() === m.toLowerCase())?.[0];
      if (!fatigueKey || !prior[fatigueKey]) continue;
      const res = fatigueAtTime(prior[fatigueKey], t);
      if (res >= WAIT_FROM) {
        conflictCounts[m] = (conflictCounts[m] || 0) + 1;
      }
    }
  }
  for (const [muscle, hits] of Object.entries(conflictCounts)) {
    if (hits >= 2) {
      alerts.push({
        id: `fatigue-${muscle}`,
        severity: 'warning',
        category: 'fatigue_conflict',
        title: `${muscle}: ri-allenato prima del recupero`,
        summary: `Allenato ${hits} volte negli ultimi 21 giorni con fatica residua stimata ≥ 50%.`,
        metrics: [
          { label: 'Occorrenze (21gg)', value: String(hits) },
          { label: 'Soglia fatica', value: '≥ 50%' },
        ],
        rationale: 'Accumulare serie pesanti quando la fatica residua supera il 50% riduce qualità meccanica ed e1RM.',
        action: `Aumenta di 24h l’intervallo tra le sedute che coinvolgono ${muscle} o riduci il volume della prima seduta.`,
        targetRoute: '/fatigue',
        targetFilter: muscle,
      });
    }
  }

  // 6. Biomechanical Imbalances
  const sym = computeBiomechanicalSymmetry(history, db, { windowDays: 42, now, science });
  const { pushPullRatio, quadPostRatio } = sym.ratios;
  if ((sym.raw.push + sym.raw.pull) >= 12) {
    if ((sym.raw.pull === 0 && sym.raw.push >= 12) || (pushPullRatio != null && pushPullRatio > 1.35)) {
      const ratioText = pushPullRatio != null ? `${pushPullRatio}:1` : `${sym.raw.push}:0`;
      alerts.push({
        id: 'imb-push-pull',
        severity: 'warning',
        category: 'imbalance',
        title: 'Squilibrio Spinta / Tirata (eccesso spinta)',
        summary: `Rapporto Spinta:Tirata ${ratioText} nelle ultime 6 settimane (${sym.raw.push} vs ${sym.raw.pull} serie).`,
        metrics: [
          { label: 'Rapporto attuale', value: ratioText },
          { label: 'Fascia ideale', value: '0.85–1.15:1' },
        ],
        rationale: 'Un eccesso cronico di spinta rispetto alla tirata può favorire anteposizione delle spalle e sovraccarico anteriore.',
        action: 'Aggiungi 3–4 serie settimanali di tirata orizzontale (Pulley/Rematore) o deltoidi posteriori.',
        targetRoute: '/science',
        targetFilter: 'symmetry',
      });
    } else if ((sym.raw.push === 0 && sym.raw.pull >= 12) || (pushPullRatio != null && pushPullRatio < 0.72)) {
      const ratioText = pushPullRatio != null ? `${pushPullRatio}:1` : `0:${sym.raw.pull}`;
      alerts.push({
        id: 'imb-pull-push',
        severity: 'optimization',
        category: 'imbalance',
        title: 'Squilibrio Tirata / Spinta',
        summary: `Rapporto Spinta:Tirata ${ratioText} (${sym.raw.push} spinta vs ${sym.raw.pull} tirata).`,
        metrics: [
          { label: 'Rapporto attuale', value: ratioText },
          { label: 'Fascia ideale', value: '0.85–1.15:1' },
        ],
        rationale: 'Volume di spinta nettamente inferiore alla tirata.',
        action: 'Valuta se aumentare leggermente il lavoro di petto/spalle se non è una scelta di specializzazione.',
        targetRoute: '/science',
        targetFilter: 'symmetry',
      });
    }
  }
  if ((sym.raw.quad + sym.raw.posterior) >= 10 && ((sym.raw.posterior === 0 && sym.raw.quad >= 10) || (quadPostRatio != null && quadPostRatio > 1.9))) {
    const quadRatioText = quadPostRatio != null ? `${quadPostRatio}:1` : `${sym.raw.quad}:0`;
    alerts.push({
      id: 'imb-quad-post',
      severity: 'warning',
      category: 'imbalance',
      title: 'Catena anteriore dominante su Femorali/Glutei',
      summary: `Rapporto Quadricipiti : Catena Posteriore ${quadRatioText} (${sym.raw.quad} vs ${sym.raw.posterior} serie).`,
      metrics: [
        { label: 'Rapporto attuale', value: quadRatioText },
        { label: 'Fascia ideale', value: '0.8–1.3:1' },
      ],
      rationale: 'Poche serie dirette per femorali/anca rispetto al volume sui quadricipiti.',
      action: 'Inserisci 3–4 serie settimanali di Leg Curl o Stacco Rumeno.',
      targetRoute: '/science',
      targetFilter: 'symmetry',
    });
  }

  // 7. Nutrition <-> Strength Drift (when diary or weightLog has data)
  const weightTrendLog = weightTrend([...(state?.weightLog || [])].sort((a, b) => a.date.localeCompare(b.date)));
  const rateKgWeek = weeklyRate(weightTrendLog);
  const recent28Overload = computeOverloadStats(recentWorkouts28, { exercisesDb: db, bodyweight: bw });

  if (rateKgWeek != null && rateKgWeek < -0.01 * bw && recent28Overload.overloadRate != null && recent28Overload.overloadRate < 45) {
    alerts.push({
      id: 'nut-cut-overload',
      severity: 'warning',
      category: 'nutrition_drift',
      title: 'Deficit calorico aggressivo con calo progressioni',
      summary: `Peso in calo a ${rateKgWeek.toFixed(2)} kg/sett (>1% BW) con Overload Rate sceso al ${recent28Overload.overloadRate}%.`,
      metrics: [
        { label: 'Ritmo peso', value: `${rateKgWeek.toFixed(2)} kg/sett` },
        { label: 'Overload Rate', value: `${recent28Overload.overloadRate}%` },
      ],
      rationale: 'Dimagrire oltre l’1% del peso corporeo a settimana aumenta il rischio di perdita di forza e massa magra.',
      action: 'Rallenta il deficit (+200–300 kcal/giorno) o programma un refeed/mantenimento di 5–7 giorni.',
      targetRoute: '/nutrition',
      targetFilter: null,
    });
  }

  const minKey = toDateKey(new Date(now - 28 * DAY_MS));
  const diaryEntries = Object.entries(state?.foodDiary || {})
    .filter(([k]) => k >= minKey)
    .map(([, d]) => dayTotals(d))
    .filter(t => t.kcal >= 600);
  if (diaryEntries.length >= 7) {
    const avgProt = diaryEntries.reduce((s, d) => s + d.protein, 0) / diaryEntries.length;
    const protPerKg = avgProt / bw;
    if (protPerKg < 1.55) {
      alerts.push({
        id: 'nut-protein-low',
        severity: 'optimization',
        category: 'nutrition_drift',
        title: 'Apporto proteico sub-ottimale per l’ipertrofia',
        summary: `Media di ${Math.round(avgProt)} g/giorno (${protPerKg.toFixed(2)} g/kg) negli ultimi ${diaryEntries.length} giorni registrati.`,
        metrics: [
          { label: 'Media attuale', value: `${protPerKg.toFixed(2)} g/kg` },
          { label: 'Target ideale', value: '1.6–2.2 g/kg' },
        ],
        rationale: 'La meta-analisi di Morton et al. (2018) colloca la soglia ottimale per massimizzare la sintesi proteica attorno a 1.6–2.2 g/kg.',
        action: `Aumenta di ~${Math.round((1.7 * bw) - avgProt)} g le proteine giornaliere.`,
        targetRoute: '/nutrition',
        targetFilter: null,
      });
    }
  }

  const severityRank = { critical: 0, warning: 1, optimization: 2 };
  alerts.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  const counts = {
    critical: alerts.filter(a => a.severity === 'critical').length,
    warning: alerts.filter(a => a.severity === 'warning').length,
    optimization: alerts.filter(a => a.severity === 'optimization').length,
  };
  const penalty = counts.critical * 16 + counts.warning * 7 + counts.optimization * 3;
  const healthScore = Math.max(15, Math.min(100, 100 - penalty));

  return {
    alerts,
    healthScore,
    counts,
    checkedAt: now,
  };
}
