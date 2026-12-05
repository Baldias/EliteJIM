import { EXERCISE_CATEGORIES, getAllExercises, normalizeName } from '../../data/exercises';
import { estimate1RM, getBodyweightLoad, resolveBodyweight } from '../../utils/oneRepMax';
import { evaluateExerciseOverload } from '../../utils/gamification';
import { computeOverloadStats } from '../../utils/overload';
import { computeMuscleFatigue, readiness } from '../../utils/muscleFatigue';
import { SCIENCE_VOLUME_REFERENCES } from '../../utils/scienceReferences';
import { annotationFor, classifyScienceExercise, OPTIONAL_MUSCLES, SCIENCE_MUSCLES, scienceVolumes } from '../../utils/scienceV3';
import { dayTotals, toDateKey, weightTrend } from '../../utils/nutrition';

const DAY_MS = 86400000;

const startOfDay = (t) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

const mondayOf = (t) => {
  const d = new Date(startOfDay(t));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
};

const isOrdinaryWorking = (s) => Boolean(s?.done && !s.isWarmup && !s.isDropset && !s.isRestPause && Number(s.reps) > 0);

/**
 * 1. ACWR (Acute:Chronic Workload Ratio) + Foster Training Monotony & Strain.
 */
export function computeAcwrAndMonotony(history = [], { now = Date.now(), weeks = 12 } = {}) {
  const endDay = startOfDay(now);
  const totalDays = weeks * 7 + 28;
  const firstDay = endDay - (totalDays - 1) * DAY_MS;

  const dailySets = new Map();
  const dailyTonnage = new Map();

  for (const w of history || []) {
    const t = Number(w?.startTime);
    if (!t || t > now || t < firstDay) continue;
    const key = startOfDay(t);
    let sets = 0;
    let tonnage = 0;
    for (const ex of w.exercises || []) {
      for (const s of ex.sets || []) {
        if (!s?.done || s.isWarmup) continue;
        sets += s.isDropset ? 0.5 : s.isRestPause ? 0.75 : 1;
        tonnage += Math.max(0, Number(s.kg) || 0) * Math.max(0, Number(s.reps) || 0);
      }
    }
    dailySets.set(key, (dailySets.get(key) || 0) + sets);
    dailyTonnage.set(key, (dailyTonnage.get(key) || 0) + tonnage);
  }

  const calcAt = (targetDay) => {
    let acute7 = 0;
    let chronic28 = 0;
    const sevenVals = [];
    for (let d = 0; d < 28; d++) {
      const k = targetDay - d * DAY_MS;
      const val = dailySets.get(k) || 0;
      chronic28 += val;
      if (d < 7) {
        acute7 += val;
        sevenVals.push(val);
      }
    }
    const chronicAvgWeek = chronic28 / 4;
    const acwr = chronicAvgWeek > 0.5 ? Math.round((acute7 / chronicAvgWeek) * 100) / 100 : null;
    const mean = acute7 / 7;
    const variance = sevenVals.reduce((sum, v) => sum + (v - mean) ** 2, 0) / 7;
    const sd = Math.sqrt(variance);
    const monotony = sd > 0.15 ? Math.round((mean / sd) * 100) / 100 : (acute7 > 0 ? 2.5 : 0);
    const strain = Math.round(acute7 * monotony);
    const zone = acwr == null
      ? 'insufficient'
      : acwr < 0.8
        ? 'detraining'
        : acwr <= 1.3
          ? 'sweet_spot'
          : acwr <= 1.5
            ? 'caution'
            : 'danger';

    return {
      time: targetDay,
      dateKey: toDateKey(new Date(targetDay)),
      acuteSets: Math.round(acute7 * 10) / 10,
      chronicSets: Math.round(chronicAvgWeek * 10) / 10,
      acwr,
      zone,
      monotony,
      strain,
    };
  };

  const series = [];
  for (let w = weeks - 1; w >= 0; w--) {
    series.push(calcAt(endDay - w * 7 * DAY_MS));
  }

  return {
    current: series.at(-1) || calcAt(endDay),
    series,
  };
}

/**
 * 2. Stimulus-to-Fatigue Ratio (SFR) & Personal Volume Dose-Response.
 */
export function computeVolumeEfficiencySFR(history = [], db = [], bodyweight = null, { now = Date.now(), blockWeeks = 4, science = null } = {}) {
  const sorted = [...(history || [])]
    .filter(w => Number(w?.startTime) > 0 && Number(w.startTime) <= now)
    .sort((a, b) => Number(a.startTime) - Number(b.startTime));

  if (sorted.length < 4) return { points: [], byMuscle: [] };

  const blockMs = blockWeeks * 7 * DAY_MS;
  const firstMonday = mondayOf(sorted[0].startTime);
  const lastTime = Number(sorted.at(-1).startTime);
  const blocks = [];

  for (let start = firstMonday; start <= lastTime; start += blockMs) {
    const end = start + blockMs;
    const workouts = sorted.filter(w => Number(w.startTime) >= start && Number(w.startTime) < end);
    if (!workouts.length) continue;

    const muscleSets = {};
    const exercisePoints = new Map();

    for (const w of workouts) {
      for (const ex of w.exercises || []) {
        const cls = classifyScienceExercise(ex, db, science, w.id);
        const ordSets = (ex.sets || []).filter(isOrdinaryWorking);
        if (!ordSets.length) continue;
        if (cls.primary) {
          muscleSets[cls.primary] = (muscleSets[cls.primary] || 0) + ordSets.length;
        }
        const key = normalizeName(ex.name);
        const bwLoad = getBodyweightLoad(ex.name, db, bodyweight);
        const bestE1rm = Math.max(...ordSets.map(s => estimate1RM(s.kg, s.reps, bwLoad)));
        if (bestE1rm > 0 && cls.primary) {
          if (!exercisePoints.has(key)) exercisePoints.set(key, { muscle: cls.primary, values: [] });
          exercisePoints.get(key).values.push(bestE1rm);
        }
      }
    }

    const muscleGains = {};
    for (const entry of exercisePoints.values()) {
      if (entry.values.length < 2) continue;
      const firstVal = entry.values[0];
      const lastVal = entry.values.at(-1);
      if (firstVal > 0) {
        const pct = ((lastVal - firstVal) / firstVal) * 100;
        (muscleGains[entry.muscle] ||= []).push(pct);
      }
    }

    const activeWeeks = Math.max(1, Math.min(blockWeeks, (Math.min(now, end) - start) / (7 * DAY_MS)));
    blocks.push({ start, end, activeWeeks, muscleSets, muscleGains });
  }

  const points = [];
  const muscleAgg = new Map();

  blocks.forEach((b, idx) => {
    for (const [muscle, totalSets] of Object.entries(b.muscleSets)) {
      const gains = b.muscleGains[muscle];
      if (!gains?.length) continue;
      const weeklySets = Math.round((totalSets / b.activeWeeks) * 10) / 10;
      const gainPct = Math.round((gains.reduce((s, g) => s + g, 0) / gains.length) * 100) / 100;
      const sfr = weeklySets > 0 ? Math.round((gainPct / weeklySets) * 100) / 100 : 0;
      const pt = {
        muscle,
        block: `Blocco ${idx + 1}`,
        start: b.start,
        weeklySets,
        gainPct,
        sfr,
      };
      points.push(pt);
      if (!muscleAgg.has(muscle)) muscleAgg.set(muscle, []);
      muscleAgg.get(muscle).push(pt);
    }
  });

  const byMuscle = [...muscleAgg.entries()].map(([muscle, pts]) => {
    const best = [...pts].sort((a, b) => b.sfr - a.sfr)[0];
    const positive = pts.filter(p => p.gainPct > 0);
    const optimalRange = positive.length
      ? [Math.min(...positive.map(p => p.weeklySets)), Math.max(...positive.map(p => p.weeklySets))]
      : null;
    const avgSfr = Math.round((pts.reduce((s, p) => s + p.sfr, 0) / pts.length) * 100) / 100;
    return {
      muscle,
      blocksCount: pts.length,
      avgSfr,
      bestWeeklySets: best.weeklySets,
      bestGainPct: best.gainPct,
      optimalRange,
    };
  }).sort((a, b) => b.avgSfr - a.avgSfr);

  return { points, byMuscle };
}

/**
 * 3. Intensity Zones (%1RM / rep bands), Effective Reps & RIR Spectrum.
 */
export function computeIntensityAndRirSpectrum(history = [], db = [], science = null, { windowDays = 60, now = Date.now() } = {}) {
  const minTime = windowDays ? now - windowDays * DAY_MS : 0;
  const byMuscle = new Map();
  const overall = {
    totalSets: 0,
    strengthSets: 0,      // 1-5 reps (>85% 1RM)
    hypertrophySets: 0,   // 6-12 reps (67-85% 1RM)
    metabolicSets: 0,     // 13+ reps (<67% 1RM)
    rir0: 0,
    rir1: 0,
    unratedRir: 0,
    dropsets: 0,
    restPause: 0,
  };

  const ensureMuscle = (m) => {
    if (!byMuscle.has(m)) {
      byMuscle.set(m, {
        muscle: m,
        totalSets: 0,
        strengthSets: 0,
        hypertrophySets: 0,
        metabolicSets: 0,
        rir0: 0,
        rir1: 0,
        unratedRir: 0,
        dropsets: 0,
        restPause: 0,
      });
    }
    return byMuscle.get(m);
  };

  for (const w of history || []) {
    const t = Number(w?.startTime);
    if (!t || t < minTime || t > now) continue;
    for (const ex of w.exercises || []) {
      const cls = classifyScienceExercise(ex, db, science, w.id);
      const targetMuscle = cls.primary;
      const bucket = targetMuscle ? ensureMuscle(targetMuscle) : null;

      for (const s of ex.sets || []) {
        if (!s?.done || s.isWarmup) continue;
        const reps = Number(s.reps) || 0;
        if (reps <= 0) continue;

        overall.totalSets++;
        if (bucket) bucket.totalSets++;

        if (s.isDropset) {
          overall.dropsets++;
          if (bucket) bucket.dropsets++;
        } else if (s.isRestPause) {
          overall.restPause++;
          if (bucket) bucket.restPause++;
        }

        if (reps <= 5) {
          overall.strengthSets++;
          if (bucket) bucket.strengthSets++;
        } else if (reps <= 12) {
          overall.hypertrophySets++;
          if (bucket) bucket.hypertrophySets++;
        } else {
          overall.metabolicSets++;
          if (bucket) bucket.metabolicSets++;
        }

        const ann = annotationFor(science, w.id, ex.id, s.id);
        const rir = s.rir === 0 || s.rir === 1 ? s.rir : (ann.rir === 0 || ann.rir === 1 ? ann.rir : null);
        if (rir === 0) {
          overall.rir0++;
          if (bucket) bucket.rir0++;
        } else if (rir === 1) {
          overall.rir1++;
          if (bucket) bucket.rir1++;
        } else {
          overall.unratedRir++;
          if (bucket) bucket.unratedRir++;
        }
      }
    }
  }

  return {
    overall,
    byMuscle: [...byMuscle.values()].sort((a, b) => b.totalSets - a.totalSets),
  };
}

/**
 * 4. Relative Strength, Allometric Scaling & IPF DOTS Score.
 */
const DOTS_COEFF = {
  male: [-307.75076, 24.0900756, -0.1918759221, 0.0007391293, -0.000001093],
  female: [-57.96288, 13.6175032, -0.1126655495, 0.0005158568, -0.0000010706],
};

export function calculateDotsScore(totalKg, bodyweightKg, sex = 'male') {
  const total = Number(totalKg);
  const bw = Number(bodyweightKg);
  if (!(total > 0) || !(bw >= 35)) return 0;
  const clampedBw = Math.min(210, Math.max(40, bw));
  const [a, b, c, d, e] = DOTS_COEFF[sex === 'female' ? 'female' : 'male'];
  const denom = a + b * clampedBw + c * clampedBw ** 2 + d * clampedBw ** 3 + e * clampedBw ** 4;
  if (!(denom > 0)) return 0;
  return Math.round(((total * 500) / denom) * 10) / 10;
}

const KEY_LIFTS = [
  { id: 'squat', label: 'Squat', re: /squat/i, exclude: /bulgar|hack|goblet|front/i, tierBw: [0.8, 1.25, 1.75, 2.25] },
  { id: 'bench', label: 'Panca Piana', re: /panca piana.*bilanciere|bench press/i, exclude: /inclin|manubr/i, tierBw: [0.6, 1.0, 1.35, 1.75] },
  { id: 'deadlift', label: 'Stacco da Terra', re: /stacco da terra|deadlift/i, exclude: /rumeno|romanian/i, tierBw: [1.0, 1.5, 2.0, 2.6] },
  { id: 'ohp', label: 'Military Press', re: /military press|overhead press|lento avanti/i, exclude: /manubr|smith/i, tierBw: [0.4, 0.65, 0.9, 1.15] },
  { id: 'pullup', label: 'Trazioni', re: /trazion|pull[\s-]?up|chin[\s-]?up/i, exclude: /lat|assist/i, tierBw: [0.7, 1.0, 1.3, 1.6] },
];

function strengthTier(ratio, [nov, int, adv, elite]) {
  if (ratio >= elite) return 'Elite';
  if (ratio >= adv) return 'Avanzato';
  if (ratio >= int) return 'Intermedio';
  if (ratio >= nov) return 'Novizio';
  return 'Principiante';
}

export function computeRelativeStrengthAndDots(history = [], db = [], state = {}, { now = Date.now() } = {}) {
  const bwCurrent = resolveBodyweight(state) || 75;
  const sex = state?.nutritionGoals?.profile?.sex || 'male';
  const weightLog = [...(state?.weightLog || [])].sort((a, b) => a.date.localeCompare(b.date));

  const bwAtTime = (time) => {
    if (!weightLog.length) return bwCurrent;
    const key = toDateKey(new Date(time));
    let closest = weightLog[0].kg;
    for (const entry of weightLog) {
      if (entry.date <= key) closest = entry.kg;
      else break;
    }
    return Number(closest) || bwCurrent;
  };

  const sorted = [...(history || [])]
    .filter(w => Number(w?.startTime) > 0 && Number(w.startTime) <= now)
    .sort((a, b) => Number(a.startTime) - Number(b.startTime));

  const lifts = KEY_LIFTS.map((lift) => {
    const timeline = [];
    let bestE1rm = 0;
    let bestDate = null;
    let bestName = lift.label;

    for (const w of sorted) {
      const bw = bwAtTime(w.startTime);
      for (const ex of w.exercises || []) {
        if (!lift.re.test(ex.name || '') || (lift.exclude && lift.exclude.test(ex.name || ''))) continue;
        const bwLoad = getBodyweightLoad(ex.name, db, bw);
        const ord = (ex.sets || []).filter(isOrdinaryWorking);
        if (!ord.length) continue;
        const e1rm = Math.max(...ord.map(s => estimate1RM(s.kg, s.reps, bwLoad)));
        const effectiveTotal = bwLoad > 0 ? e1rm + bwLoad : e1rm;
        if (effectiveTotal > 0) {
          const ratio = Math.round((effectiveTotal / bw) * 100) / 100;
          const allometric = Math.round((effectiveTotal / Math.pow(bw, 2 / 3)) * 10) / 10;
          timeline.push({ time: Number(w.startTime), e1rm: Math.round(effectiveTotal * 10) / 10, bw, ratio, allometric });
          if (effectiveTotal > bestE1rm) {
            bestE1rm = effectiveTotal;
            bestDate = Number(w.startTime);
            bestName = ex.name;
          }
        }
      }
    }

    const latest = timeline.at(-1) || null;
    const ratio = latest ? latest.ratio : (bestE1rm > 0 ? Math.round((bestE1rm / bwCurrent) * 100) / 100 : 0);
    return {
      id: lift.id,
      label: lift.label,
      matchedName: bestName,
      currentE1rm: latest?.e1rm || 0,
      peakE1rm: Math.round(bestE1rm * 10) / 10,
      peakTime: bestDate,
      ratioBW: ratio,
      allometric: latest?.allometric || 0,
      tier: latest ? strengthTier(ratio, lift.tierBw) : null,
      timeline,
    };
  });

  const sbd = ['squat', 'bench', 'deadlift'].reduce((sum, id) => {
    const found = lifts.find(l => l.id === id);
    return sum + (found?.peakE1rm || 0);
  }, 0);
  const hasFullSbd = ['squat', 'bench', 'deadlift'].every(id => (lifts.find(l => l.id === id)?.peakE1rm || 0) > 0);
  const dots = hasFullSbd ? calculateDotsScore(sbd, bwCurrent, sex) : 0;

  return {
    bodyweight: bwCurrent,
    hasLoggedBodyweight: Boolean(resolveBodyweight(state)),
    sex,
    sbdTotal: Math.round(sbd * 10) / 10,
    hasFullSbd,
    dots,
    lifts,
  };
}

/**
 * 5. Biomechanical Symmetry & Structural Ratios.
 */
export function computeBiomechanicalSymmetry(history = [], db = [], { windowDays = 42, now = Date.now(), science = null } = {}) {
  const minTime = windowDays ? now - windowDays * DAY_MS : 0;
  const catalog = new Map(db.map(ex => [normalizeName(ex.name), ex]));

  let push = 0;
  let pull = 0;
  let horizontal = 0;
  let vertical = 0;
  let quad = 0;
  let posterior = 0;
  let upper = 0;
  let lower = 0;
  let compound = 0;
  let isolation = 0;
  const muscleTotals = {};

  for (const w of history || []) {
    const t = Number(w?.startTime);
    if (!t || t < minTime || t > now) continue;
    for (const ex of w.exercises || []) {
      const sets = (ex.sets || []).filter(isOrdinaryWorking).length;
      if (!sets) continue;
      const norm = normalizeName(ex.name);
      const def = catalog.get(norm);
      const cat = classifyScienceExercise(ex, db, science, w.id).primary || def?.category;
      if (!cat || cat === EXERCISE_CATEGORIES.CARDIO) continue;

      muscleTotals[cat] = (muscleTotals[cat] || 0) + sets;

      if ([EXERCISE_CATEGORIES.CHEST, EXERCISE_CATEGORIES.SHOULDERS, EXERCISE_CATEGORIES.TRICEPS].includes(cat)) {
        if (/laterali|alzate|face pull|posteriori/i.test(norm) && cat === EXERCISE_CATEGORIES.SHOULDERS) {
          pull += sets * 0.5;
        } else {
          push += sets;
        }
      }
      if ([EXERCISE_CATEGORIES.BACK, EXERCISE_CATEGORIES.BICEPS].includes(cat)) {
        pull += sets;
      }

      if (/panca|chest|croc|remat|row|pulley|face pull|fly/i.test(norm)) horizontal += sets;
      if (/trazion|pull[\s-]?up|lat|military|lento|overhead|alzate|scrollat/i.test(norm)) vertical += sets;

      if (cat === EXERCISE_CATEGORIES.QUADRICEPS) quad += sets;
      if ([EXERCISE_CATEGORIES.HAMSTRINGS, EXERCISE_CATEGORIES.GLUTES].includes(cat)) posterior += sets;

      if ([EXERCISE_CATEGORIES.CHEST, EXERCISE_CATEGORIES.BACK, EXERCISE_CATEGORIES.SHOULDERS, EXERCISE_CATEGORIES.BICEPS, EXERCISE_CATEGORIES.TRICEPS].includes(cat)) {
        upper += sets;
      }
      if ([EXERCISE_CATEGORIES.QUADRICEPS, EXERCISE_CATEGORIES.HAMSTRINGS, EXERCISE_CATEGORIES.GLUTES, EXERCISE_CATEGORIES.ADDUCTORS, EXERCISE_CATEGORIES.CALVES].includes(cat)) {
        lower += sets;
      }

      if (def?.secondaryCategories?.length || /panca|squat|stacc|trazion|remat|military|pressa|dip|pulley|lat/i.test(norm)) {
        compound += sets;
      } else {
        isolation += sets;
      }
    }
  }

  const ratioScore = (a, b, ideal = 1.0) => {
    if (a + b === 0) return 50;
    if (a === 0 || b === 0) return 15;
    const r = a / b;
    const dist = Math.abs(Math.log(r / ideal));
    return Math.round(Math.max(15, Math.min(100, 100 - dist * 55)));
  };

  const weeksSpan = Math.max(1, windowDays / 7);
  const mevCovered = SCIENCE_MUSCLES.filter(m => !['Collo', 'Avambracci', 'Adduttori'].includes(m));
  const coveredCount = mevCovered.filter(m => ((muscleTotals[m] || 0) / weeksSpan) >= (SCIENCE_VOLUME_REFERENCES[m]?.mev || 4)).length;
  const mevCoveragePct = Math.round((coveredCount / mevCovered.length) * 100);

  const pushPullRatio = pull > 0 ? Math.round((push / pull) * 100) / 100 : null;
  const quadPostRatio = posterior > 0 ? Math.round((quad / posterior) * 100) / 100 : null;
  const horizVertRatio = vertical > 0 ? Math.round((horizontal / vertical) * 100) / 100 : null;
  const upperLowerRatio = lower > 0 ? Math.round((upper / lower) * 100) / 100 : null;
  const compIsoRatio = isolation > 0 ? Math.round((compound / isolation) * 100) / 100 : null;

  const radar = [
    { axis: 'Spinta : Tirata', score: ratioScore(push, pull, 1.0), ratio: pushPullRatio, ideal: '0.85–1.15' },
    { axis: 'Orizz. : Vert.', score: ratioScore(horizontal, vertical, 1.0), ratio: horizVertRatio, ideal: '0.8–1.25' },
    { axis: 'Quad : Cat. Post.', score: ratioScore(quad, posterior, 1.05), ratio: quadPostRatio, ideal: '0.8–1.3' },
    { axis: 'Upper : Lower', score: ratioScore(upper, lower, 1.35), ratio: upperLowerRatio, ideal: '1.1–1.6' },
    { axis: 'Multi : Isolam.', score: ratioScore(compound, isolation, 1.5), ratio: compIsoRatio, ideal: '1.0–2.2' },
    { axis: 'Copertura MEV', score: mevCoveragePct, ratio: mevCoveragePct, ideal: '≥ 80%' },
  ];

  return {
    radar,
    raw: { push, pull, horizontal, vertical, quad, posterior, upper, lower, compound, isolation },
    ratios: { pushPullRatio, quadPostRatio, horizVertRatio, upperLowerRatio, compIsoRatio, mevCoveragePct },
  };
}

/**
 * 6. Intra-Session Rep Drop-off & Exercise Order Effect.
 */
export function computeIntraSessionFatigue(history = [], { windowDays = 90, now = Date.now() } = {}) {
  const minTime = windowDays ? now - windowDays * DAY_MS : 0;
  const dropMap = new Map();
  const orderMap = new Map();

  for (const w of history || []) {
    const t = Number(w?.startTime);
    if (!t || t < minTime || t > now) continue;
    (w.exercises || []).forEach((ex, idx) => {
      const ord = (ex.sets || []).filter(isOrdinaryWorking);
      if (!ord.length) return;
      const key = normalizeName(ex.name);
      if (!key) return;

      // Order tracking
      const bestE1rm = Math.max(...ord.map(s => estimate1RM(s.kg, s.reps, 0)));
      if (bestE1rm > 0) {
        if (!orderMap.has(key)) orderMap.set(key, { name: ex.name, early: [], late: [] });
        const entry = orderMap.get(key);
        if (idx <= 1) entry.early.push(bestE1rm);
        else if (idx >= 3) entry.late.push(bestE1rm);
      }

      // Same-load rep drop-off
      if (ord.length >= 3) {
        const firstKg = Number(ord[0].kg) || 0;
        const firstReps = Number(ord[0].reps) || 0;
        const sameKg = ord.filter(s => Math.abs((Number(s.kg) || 0) - firstKg) < 0.01);
        if (sameKg.length >= 3 && firstReps > 0) {
          const lastReps = Number(sameKg.at(-1).reps) || 0;
          const dropPct = Math.round(((firstReps - lastReps) / firstReps) * 1000) / 10;
          if (!dropMap.has(key)) dropMap.set(key, { name: ex.name, samples: [], setCurves: [[], [], [], []] });
          const dm = dropMap.get(key);
          dm.samples.push(dropPct);
          sameKg.slice(0, 4).forEach((s, si) => dm.setCurves[si].push(Number(s.reps)));
        }
      }
    });
  }

  const dropOffs = [...dropMap.values()]
    .filter(d => d.samples.length >= 2)
    .map(d => {
      const avgDropPct = Math.round((d.samples.reduce((s, v) => s + v, 0) / d.samples.length) * 10) / 10;
      const avgRepsBySet = d.setCurves
        .filter(arr => arr.length > 0)
        .map(arr => Math.round((arr.reduce((s, v) => s + v, 0) / arr.length) * 10) / 10);
      const firstSetReps = avgRepsBySet[0] || 0;
      const setsN = avgRepsBySet.length;
      const healthyRepsBySet = avgRepsBySet.map((_, idx) => (
        Math.round(firstSetReps * (1 - 0.175 * (idx / Math.max(1, setsN - 1))) * 10) / 10
      ));
      const status = avgDropPct < 10 ? 'low' : avgDropPct <= 25 ? 'optimal' : 'steep';
      const statusLabel = avgDropPct < 10 ? 'RIR alto' : avgDropPct <= 25 ? 'Ottimale' : 'Fatica alta';
      return {
        name: d.name,
        sessions: d.samples.length,
        avgDropPct,
        avgRepsBySet,
        healthyRepsBySet,
        benchmarkRange: [10, 25],
        status,
        statusLabel,
        steep: avgDropPct > 25,
      };
    })
    .sort((a, b) => b.avgDropPct - a.avgDropPct);

  const orderEffects = [...orderMap.values()]
    .filter(o => o.early.length >= 2 && o.late.length >= 2)
    .map(o => {
      const earlyAvg = o.early.reduce((s, v) => s + v, 0) / o.early.length;
      const lateAvg = o.late.reduce((s, v) => s + v, 0) / o.late.length;
      const deltaPct = earlyAvg > 0 ? Math.round(((lateAvg - earlyAvg) / earlyAvg) * 1000) / 10 : 0;
      return {
        name: o.name,
        earlySessions: o.early.length,
        lateSessions: o.late.length,
        earlyAvgE1rm: Math.round(earlyAvg * 10) / 10,
        lateAvgE1rm: Math.round(lateAvg * 10) / 10,
        deltaPct,
      };
    })
    .sort((a, b) => a.deltaPct - b.deltaPct);

  return { dropOffs, orderEffects };
}

/**
 * 7. Adaptive TDEE & Nutrition <-> Performance Correlation.
 */
export function computeAdaptiveTdeeAndNutritionCorrelation(state = {}, { windowDays = 56, now = Date.now() } = {}) {
  const diary = state?.foodDiary || {};
  const weightLog = [...(state?.weightLog || [])].sort((a, b) => a.date.localeCompare(b.date));
  const bw = resolveBodyweight(state) || 75;
  const db = getAllExercises(state?.customExercises || [], state?.exerciseOverrides || {});
  const history = state?.history || [];

  const minKey = toDateKey(new Date(now - windowDays * DAY_MS));
  const maxKey = toDateKey(new Date(now));

  const loggedDays = Object.entries(diary)
    .filter(([k]) => k >= minKey && k <= maxKey)
    .map(([date, day]) => ({ date, ...dayTotals(day) }))
    .filter(d => d.kcal >= 600)
    .sort((a, b) => a.date.localeCompare(b.date));

  const trend = weightTrend(weightLog).filter(w => w.date >= minKey && w.date <= maxKey);

  let adaptiveTdee = null;
  let avgKcal = null;
  let avgProtein = null;
  let proteinPerKg = null;
  let weeklyWeightChangeKg = null;

  if (loggedDays.length) {
    avgKcal = Math.round(loggedDays.reduce((s, d) => s + d.kcal, 0) / loggedDays.length);
    avgProtein = Math.round(loggedDays.reduce((s, d) => s + d.protein, 0) / loggedDays.length);
    proteinPerKg = Math.round((avgProtein / bw) * 100) / 100;
  }

  if (loggedDays.length >= 7 && trend.length >= 2) {
    const firstT = trend[0];
    const lastT = trend.at(-1);
    const spanDays = (new Date(`${lastT.date}T12:00:00`) - new Date(`${firstT.date}T12:00:00`)) / DAY_MS;
    if (spanDays >= 7) {
      const weightDeltaKg = lastT.trend - firstT.trend;
      weeklyWeightChangeKg = Math.round((weightDeltaKg / spanDays) * 7 * 100) / 100;
      const dailyBalance = (weightDeltaKg * 7700) / spanDays;
      adaptiveTdee = Math.max(1000, Math.round(avgKcal - dailyBalance));
    }
  }

  // Weekly correlation points: nutrition vs overload rate
  const weeklyMap = new Map();
  for (const d of loggedDays) {
    const wk = mondayOf(new Date(`${d.date}T12:00:00`).getTime());
    if (!weeklyMap.has(wk)) weeklyMap.set(wk, { time: wk, kcals: [], proteins: [], workouts: [] });
    weeklyMap.get(wk).kcals.push(d.kcal);
    weeklyMap.get(wk).proteins.push(d.protein);
  }
  for (const w of history) {
    const t = Number(w?.startTime);
    if (!t || t > now || t < now - windowDays * DAY_MS) continue;
    const wk = mondayOf(t);
    if (!weeklyMap.has(wk)) weeklyMap.set(wk, { time: wk, kcals: [], proteins: [], workouts: [] });
    weeklyMap.get(wk).workouts.push(w);
  }

  const weeklyCorrelation = [...weeklyMap.values()]
    .sort((a, b) => a.time - b.time)
    .map(bucket => {
      const stats = bucket.workouts.length >= 1
        ? computeOverloadStats(bucket.workouts, { exercisesDb: db, bodyweight: bw })
        : { prCount: 0, overloadRate: null };
      return {
        weekStart: bucket.time,
        label: new Date(bucket.time).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
        avgKcal: bucket.kcals.length ? Math.round(bucket.kcals.reduce((s, v) => s + v, 0) / bucket.kcals.length) : null,
        avgProtein: bucket.proteins.length ? Math.round(bucket.proteins.reduce((s, v) => s + v, 0) / bucket.proteins.length) : null,
        workouts: bucket.workouts.length,
        prCount: stats.prCount,
        overloadRate: stats.overloadRate,
      };
    });

  return {
    loggedDaysCount: loggedDays.length,
    weightEntriesCount: trend.length,
    adaptiveTdee,
    targetKcal: state?.nutritionGoals?.kcal || null,
    avgKcal,
    avgProtein,
    proteinPerKg,
    weeklyWeightChangeKg,
    weightSeries: trend,
    weeklyCorrelation,
  };
}

/**
 * 8. Composite Deload & Readiness Index (0-100).
 */
export function computeDeloadReadinessIndex(state = {}, { acwrData = null, fatigue = null, diagnostics = null, now = Date.now() } = {}) {
  const history = state?.history || [];
  const db = getAllExercises(state?.customExercises || [], state?.exerciseOverrides || {});
  const bw = resolveBodyweight(state);

  const acwrObj = acwrData || computeAcwrAndMonotony(history, { now });
  const fatigueList = fatigue || computeMuscleFatigue(history, db, now);

  // 1) ACWR stability (25 pts)
  const acwrVal = acwrObj.current?.acwr;
  let acwrPts = 22;
  if (acwrVal != null) {
    if (acwrVal <= 1.25 && acwrVal >= 0.8) acwrPts = 25;
    else if (acwrVal <= 1.4) acwrPts = 17;
    else if (acwrVal <= 1.55) acwrPts = 9;
    else acwrPts = 3;
  }

  // 2) Residual fatigue load (20 pts)
  const tiredCount = fatigueList.filter(f => readiness(f.fatigue) === 2).length;
  const maxFatigue = fatigueList.length ? Math.max(...fatigueList.map(f => f.fatigue)) : 0;
  const fatiguePts = Math.max(2, Math.round(20 - tiredCount * 3.5 - maxFatigue * 6));

  // 3) Recent 14d Overload Rate vs baseline (25 pts) — requires >= 3 sessions to avoid single-session noise
  const recent14 = history.filter(w => Number(w.startTime) >= now - 14 * DAY_MS && Number(w.startTime) <= now);
  const recent28 = history.filter(w => Number(w.startTime) >= now - 28 * DAY_MS && Number(w.startTime) <= now);
  const overloadWindow = recent14.length >= 3 ? recent14 : recent28;
  const overallStats = computeOverloadStats(history, { exercisesDb: db, bodyweight: bw });
  const recentStats = computeOverloadStats(overloadWindow, { exercisesDb: db, bodyweight: bw });
  let overloadPts = 20;
  if (overloadWindow.length >= 3 && recentStats.overloadRate != null) {
    if (recentStats.overloadRate >= 60) overloadPts = 25;
    else if (recentStats.overloadRate >= 45) overloadPts = 18;
    else if (recentStats.overloadRate >= 30) overloadPts = 11;
    else overloadPts = 5;
  }

  // 4) Consecutive hard weeks without a deload (15 pts)
  const series = acwrObj.series || [];
  const avgSets = series.length ? series.reduce((s, x) => s + x.acuteSets, 0) / series.length : 0;
  let weeksSinceDeload = 0;
  for (let i = series.length - 1; i >= 0; i--) {
    if (series[i].acuteSets > 0 && avgSets > 0 && series[i].acuteSets < avgSets * 0.62) break;
    if (series[i].acuteSets > 0) weeksSinceDeload++;
  }
  const deloadGapPts = weeksSinceDeload <= 4 ? 15 : weeksSinceDeload <= 6 ? 10 : weeksSinceDeload <= 8 ? 5 : 2;

  // 5) Diagnostic regression / fatigue conflict alerts (15 pts)
  const criticalAlerts = (diagnostics?.alerts || []).filter(a => a.severity === 'critical').length;
  const warningAlerts = (diagnostics?.alerts || []).filter(a => a.severity === 'warning').length;
  const diagPts = Math.max(0, 15 - criticalAlerts * 6 - warningAlerts * 2);

  const score = Math.max(0, Math.min(100, acwrPts + fatiguePts + overloadPts + deloadGapPts + diagPts));
  const status = score >= 70 ? 'optimal' : score >= 48 ? 'manageable' : 'deload_recommended';

  const recommendation = status === 'deload_recommended'
    ? 'Consigliato scarico di 5–7 giorni: riduci il volume del 45% mantenendo l’intensità di carico (RIR 2–3).'
    : status === 'manageable'
      ? 'Carico gestibile ma fatica in accumulo: evita serie extra a cedimento e monitora la qualità del sonno.'
      : 'Prontezza ottimale: puoi continuare la progressione programmata.';

  return {
    score,
    status,
    weeksSinceDeload,
    recentOverloadRate: recentStats.overloadRate,
    baselineOverloadRate: overallStats.overloadRate,
    recommendation,
    breakdown: [
      { label: 'Stabilità ACWR', points: acwrPts, max: 25 },
      { label: 'Fatica Residua', points: fatiguePts, max: 20 },
      { label: 'Trend Overload 14gg', points: overloadPts, max: 25 },
      { label: 'Distanza da Scarico', points: deloadGapPts, max: 15 },
      { label: 'Segnali Diagnostici', points: diagPts, max: 15 },
    ],
  };
}

/**
 * 9a. Period / Mesocycle A vs B Comparator.
 */
export function comparePeriods(state = {}, rangeA, rangeB) {
  const history = state?.history || [];
  const db = getAllExercises(state?.customExercises || [], state?.exerciseOverrides || {});
  const bw = resolveBodyweight(state) || 75;
  const science = state?.scienceState;

  const summarize = (range) => {
    const start = Number(range?.start) || 0;
    const end = Number(range?.end) || Date.now();
    const workouts = history
      .filter(w => Number(w?.startTime) >= start && Number(w?.startTime) <= end)
      .sort((a, b) => Number(a.startTime) - Number(b.startTime));

    let sets = 0;
    let tonnage = 0;
    let totalMinutes = 0;
    const muscleSets = {};
    const exerciseBest = new Map();

    for (const w of workouts) {
      totalMinutes += Math.max(0, (Number(w.endTime) - Number(w.startTime)) / 60000 || 0);
      for (const ex of w.exercises || []) {
        const cls = classifyScienceExercise(ex, db, science, w.id);
        const bwLoad = getBodyweightLoad(ex.name, db, bw);
        const key = normalizeName(ex.name);
        let exBest = 0;
        for (const s of ex.sets || []) {
          if (!s?.done || s.isWarmup) continue;
          sets++;
          tonnage += Math.max(0, Number(s.kg) || 0) * Math.max(0, Number(s.reps) || 0);
          if (!s.isDropset && !s.isRestPause && Number(s.reps) > 0) {
            if (cls.primary) muscleSets[cls.primary] = (muscleSets[cls.primary] || 0) + 1;
            const rm = estimate1RM(s.kg, s.reps, bwLoad);
            if (rm > exBest) exBest = rm;
          }
        }
        if (exBest > 0 && key) {
          const prev = exerciseBest.get(key);
          if (!prev || exBest > prev.e1rm) exerciseBest.set(key, { name: ex.name, e1rm: Math.round(exBest * 10) / 10 });
        }
      }
    }

    const overload = computeOverloadStats(workouts, { exercisesDb: db, bodyweight: bw });

    const startKey = toDateKey(new Date(start));
    const endKey = toDateKey(new Date(end));
    const weights = (state?.weightLog || []).filter(w => w.date >= startKey && w.date <= endKey).map(w => Number(w.kg)).filter(v => v > 0);
    const avgWeight = weights.length ? Math.round((weights.reduce((s, v) => s + v, 0) / weights.length) * 10) / 10 : null;

    const diaryDays = Object.entries(state?.foodDiary || {})
      .filter(([k]) => k >= startKey && k <= endKey)
      .map(([, d]) => dayTotals(d))
      .filter(t => t.kcal >= 600);
    const avgKcal = diaryDays.length ? Math.round(diaryDays.reduce((s, d) => s + d.kcal, 0) / diaryDays.length) : null;
    const avgProtein = diaryDays.length ? Math.round(diaryDays.reduce((s, d) => s + d.protein, 0) / diaryDays.length) : null;

    return {
      workouts: workouts.length,
      sets,
      tonnage: Math.round(tonnage),
      avgDuration: workouts.length ? Math.round(totalMinutes / workouts.length) : 0,
      prCount: overload.prCount,
      overloadRate: overload.overloadRate,
      muscleSets,
      exerciseBest,
      avgWeight,
      avgKcal,
      avgProtein,
    };
  };

  const a = summarize(rangeA);
  const b = summarize(rangeB);

  const sharedExercises = [];
  for (const [key, itemB] of b.exerciseBest.entries()) {
    const itemA = a.exerciseBest.get(key);
    if (!itemA) continue;
    const deltaKg = Math.round((itemB.e1rm - itemA.e1rm) * 10) / 10;
    const deltaPct = itemA.e1rm > 0 ? Math.round((deltaKg / itemA.e1rm) * 1000) / 10 : 0;
    sharedExercises.push({
      name: itemB.name,
      e1rmA: itemA.e1rm,
      e1rmB: itemB.e1rm,
      deltaKg,
      deltaPct,
    });
  }
  sharedExercises.sort((x, y) => Math.abs(y.deltaPct) - Math.abs(x.deltaPct));

  const muscleComparison = SCIENCE_MUSCLES.map(m => ({
    muscle: m,
    setsA: a.muscleSets[m] || 0,
    setsB: b.muscleSets[m] || 0,
    delta: (b.muscleSets[m] || 0) - (a.muscleSets[m] || 0),
  })).filter(row => row.setsA > 0 || row.setsB > 0);

  return { a, b, sharedExercises, muscleComparison };
}

/**
 * 9b. 365-Day GitHub-Style Activity Heatmap.
 */
export function buildAnnualHeatmap(history = [], { now = Date.now(), days = 365 } = {}) {
  const db = [];
  const sorted = [...(history || [])].sort((a, b) => Number(a.startTime) - Number(b.startTime));
  const bestSoFar = new Map();
  const prByWorkout = new Map();

  for (const w of sorted) {
    let prs = 0;
    for (const ex of w.exercises || []) {
      const key = normalizeName(ex.name);
      const ord = (ex.sets || []).filter(isOrdinaryWorking);
      if (!key || !ord.length) continue;
      const bwLoad = getBodyweightLoad(ex.name, db, 75);
      const top = Math.round(Math.max(...ord.map(s => estimate1RM(s.kg, s.reps, bwLoad))) * 10) / 10;
      if (top > 0) {
        if (bestSoFar.has(key) && top > bestSoFar.get(key)) prs++;
        bestSoFar.set(key, Math.max(bestSoFar.get(key) || 0, top));
      }
    }
    prByWorkout.set(w.id, prs);
  }

  const dayMap = new Map();
  for (const w of sorted) {
    const t = Number(w?.startTime);
    if (!t || t > now) continue;
    const key = toDateKey(new Date(t));
    const prev = dayMap.get(key) || { workouts: 0, sets: 0, tonnage: 0, prCount: 0, durationMin: 0, workoutIds: [] };
    prev.workouts++;
    prev.durationMin += Math.max(0, Math.round((Number(w.endTime) - Number(w.startTime)) / 60000 || 0));
    prev.prCount += prByWorkout.get(w.id) || 0;
    prev.workoutIds.push(w.id);
    for (const ex of w.exercises || []) {
      for (const s of ex.sets || []) {
        if (!s?.done || s.isWarmup) continue;
        prev.sets++;
        prev.tonnage += Math.round(Math.max(0, Number(s.kg) || 0) * Math.max(0, Number(s.reps) || 0));
      }
    }
    dayMap.set(key, prev);
  }

  const endDay = startOfDay(now);
  const startDay = endDay - (days - 1) * DAY_MS;
  const cells = [];
  for (let d = 0; d < days; d++) {
    const time = startDay + d * DAY_MS;
    const date = new Date(time);
    const key = toDateKey(date);
    const weekday = (date.getDay() + 6) % 7; // 0 = Mon, 6 = Sun
    const info = dayMap.get(key) || { workouts: 0, sets: 0, tonnage: 0, prCount: 0, durationMin: 0, workoutIds: [] };
    cells.push({
      time,
      dateKey: key,
      weekday,
      weekIndex: Math.floor(d / 7),
      ...info,
    });
  }

  return cells;
}

/**
 * Helper: detect which exercise categories exist in ordinary evaluateExerciseOverload calls.
 */
export function evaluateQuickOverload(latestSets, prevSets, bwLoad) {
  return evaluateExerciseOverload(latestSets, prevSets, bwLoad);
}

/**
 * 10. Multi-month Average Weekly Muscle Volume & Benchmark Scoring (0-100).
 */
export function computeMuscleVolumeScores(history = [], db = [], science = null, { periodDays = 90, now = Date.now() } = {}) {
  const days = [30, 90, 180].includes(Number(periodDays)) ? Number(periodDays) : 90;
  const start = now - days * DAY_MS;
  const weeksInPeriod = days / 7;
  const vols = scienceVolumes(history, db, science, start, now + 1).muscles;

  const muscles = [];
  for (const m of SCIENCE_MUSCLES) {
    const ref = SCIENCE_VOLUME_REFERENCES[m];
    if (!ref) continue;
    const directTotal = vols[m]?.ordinary || 0;
    const indirectTotal = vols[m]?.indirect || 0;

    if (OPTIONAL_MUSCLES.includes(m) && directTotal === 0 && indirectTotal === 0) {
      continue;
    }

    const avgWeekly = Math.round((directTotal / weeksInPeriod) * 10) / 10;
    const avgIndirect = Math.round((indirectTotal / weeksInPeriod) * 10) / 10;
    const benchmarkLow = ref.mav[0];
    const benchmarkHigh = ref.mav[1];
    const minFloor = ref.mev;
    const ceiling = ref.mrv;

    let score = 0;
    let status = 'none';
    let statusLabel = 'Assente';

    if (avgWeekly === 0) {
      score = 0;
      status = 'none';
      statusLabel = 'Assente';
    } else if (avgWeekly >= benchmarkLow && avgWeekly <= benchmarkHigh) {
      const mid = (benchmarkLow + benchmarkHigh) / 2;
      const half = Math.max(1, (benchmarkHigh - benchmarkLow) / 2);
      score = Math.round(100 - (Math.abs(avgWeekly - mid) / half) * 10);
      status = 'optimal';
      statusLabel = 'Ottimale';
    } else if (avgWeekly < benchmarkLow) {
      if (minFloor > 0 && avgWeekly >= minFloor) {
        const ratio = (avgWeekly - minFloor) / Math.max(1, benchmarkLow - minFloor);
        score = Math.round(65 + ratio * 24);
        status = 'good';
        statusLabel = 'Adeguato';
      } else {
        const denom = minFloor > 0 ? minFloor : benchmarkLow;
        score = Math.min(64, Math.max(1, Math.round((avgWeekly / Math.max(1, denom)) * 64)));
        status = 'low';
        statusLabel = 'Basso';
      }
    } else if (avgWeekly <= ceiling) {
      const ratio = (avgWeekly - benchmarkHigh) / Math.max(1, ceiling - benchmarkHigh);
      score = Math.round(89 - ratio * 19);
      status = 'high';
      statusLabel = 'Alto';
    } else {
      const excess = Math.min(1, (avgWeekly - ceiling) / Math.max(4, ceiling * 0.4));
      score = Math.round(69 - excess * 34);
      status = 'excessive';
      statusLabel = 'Eccessivo';
    }

    muscles.push({
      muscle: m,
      directTotal,
      indirectTotal,
      avgWeekly,
      avgIndirect,
      benchmarkLow,
      benchmarkHigh,
      score,
      status,
      statusLabel,
    });
  }

  muscles.sort((a, b) => (b.score - a.score) || (b.avgWeekly - a.avgWeekly));

  const scoredMuscles = muscles.filter(r => r.muscle !== 'Addome' && !OPTIONAL_MUSCLES.includes(r.muscle));
  const overallScore = scoredMuscles.length
    ? Math.round(scoredMuscles.reduce((s, r) => s + r.score, 0) / scoredMuscles.length)
    : 0;
  const totalAvgWeekly = Math.round(muscles.reduce((s, r) => s + r.avgWeekly, 0) * 10) / 10;
  const optimalCount = muscles.filter(r => r.status === 'optimal').length;
  const lowCount = scoredMuscles.filter(r => r.status === 'low' || r.status === 'none').length;

  return {
    periodDays: days,
    weeksInPeriod: Math.round(weeksInPeriod * 10) / 10,
    overallScore,
    totalAvgWeekly,
    optimalCount,
    lowCount,
    muscles,
  };
}
