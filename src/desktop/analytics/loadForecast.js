import { EXERCISE_CATEGORIES, EQUIPMENT_TYPES, getAllExercises, getWeightStep, normalizeName } from '../../data/exercises';
import { estimate1RM, getBodyweightLoad, repFactor, resolveBodyweight } from '../../utils/oneRepMax';
import { isMachineExercise, locationKey } from '../../utils/gymLocation';
import { annotationFor } from '../../utils/scienceV3';

const DAY_MS = 86400000;
const DAYS_PER_MONTH = 30.44;

export const LEVEL_MONTHLY_BENCHMARKS = {
  beginner: { compound: [4.0, 8.0], isolation: [3.0, 6.5] },
  intermediate: { compound: [1.5, 3.5], isolation: [1.0, 2.8] },
  advanced: { compound: [0.5, 1.5], isolation: [0.4, 1.2] },
  elite: { compound: [0.25, 0.75], isolation: [0.2, 0.6] },
};

const LEVEL_LABELS = {
  beginner: 'Novizio',
  intermediate: 'Intermedio',
  advanced: 'Avanzato',
  elite: 'Elite',
};

const COMPOUND_RE = /panca|bench|chest press|incline press|shoulder press|squat|stacc|deadlift|trazion|pull[\s-]?up|chin[\s-]?up|remat|row|military|overhead|pressa|leg press|lat machine|lat pulldown|pulley|dip|affond|lunge|bulgar|hip thrust|smith|hack squat|pendulum|t[\s-]?bar|spint/i;

// World strength standard cutoffs expressed as [NoviceMax, IntermediateMax, AdvancedMax] * Bodyweight
const EXERCISE_STANDARDS = [
  { re: /rumen|rdl|gambe tese/i, bounds: [1.15, 1.55, 2.00], lower: true },
  { re: /stacc|deadlift|sumo/i, bounds: [1.50, 2.00, 2.50], lower: true },
  { re: /pressa|leg press/i, bounds: [2.00, 3.00, 4.20], lower: true },
  { re: /hack squat|pendulum/i, bounds: [1.30, 1.90, 2.55], lower: true },
  { re: /bulgar|affond|lunge|split squat/i, bounds: [0.75, 1.10, 1.45], lower: true },
  { re: /squat/i, bounds: [1.25, 1.65, 2.15], lower: true },
  { re: /hip thrust/i, bounds: [1.40, 2.00, 2.65], lower: true },
  { re: /leg extension/i, bounds: [0.70, 1.05, 1.45], lower: true },
  { re: /leg curl/i, bounds: [0.55, 0.85, 1.15], lower: true },
  { re: /calf|polpacc/i, bounds: [1.10, 1.60, 2.20], lower: true },
  { re: /chest press/i, bounds: [1.00, 1.40, 1.85], lower: false },
  { re: /inclin|manubr.*spint|spinte.*panca|spinte.*manubr/i, bounds: [0.75, 1.05, 1.38], lower: false },
  { re: /croc|fly|pec deck/i, bounds: [0.42, 0.65, 0.90], lower: false },
  { re: /panca|bench/i, bounds: [0.90, 1.25, 1.60], lower: false },
  { re: /trazion|pull[\s-]?up|chin[\s-]?up/i, bounds: [1.05, 1.30, 1.55], lower: false },
  { re: /lat machine|lat pulldown|pulldown/i, bounds: [0.75, 1.05, 1.38], lower: false },
  { re: /remat|row|pulley|t[\s-]?bar/i, bounds: [0.80, 1.10, 1.45], lower: false },
  { re: /military|overhead|lento avanti|shoulder press|arnold/i, bounds: [0.60, 0.85, 1.12], lower: false },
  { re: /alzat|lateral raise|rear delt|face pull/i, bounds: [0.22, 0.36, 0.52], lower: false },
  { re: /dip/i, bounds: [1.10, 1.38, 1.68], lower: false },
  { re: /curl/i, bounds: [0.42, 0.62, 0.85], lower: false },
  { re: /pushdown|french press|skull|tricipit|kickback/i, bounds: [0.40, 0.60, 0.85], lower: false },
];

/**
 * Classifies an exercise's strength tier against international bodyweight-normalized standards.
 */
export function classifyExerciseStrengthLevel(
  exerciseName,
  e1RM,
  { bodyweight = 75, bodyweightLoad = 0, category = '', isCompound = true, gender = null } = {},
) {
  const bw = Math.max(40, Number(bodyweight) || 75);
  const effectiveLoad = Math.max(0, Number(e1RM) || 0) + Math.max(0, Number(bodyweightLoad) || 0);
  const ratioBW = Math.round((effectiveLoad / bw) * 100) / 100;

  let baseBounds = null;
  let isLower = /quadricipiti|femorali|glutei|polpacci|adduttori|gambe/i.test(category || '');
  const matched = EXERCISE_STANDARDS.find(entry => entry.re.test(exerciseName || ''));
  if (matched) {
    baseBounds = matched.bounds;
    isLower = matched.lower;
  } else if (isLower) {
    baseBounds = isCompound ? [1.15, 1.60, 2.10] : [0.60, 0.95, 1.30];
  } else if (/spalle/i.test(category || '')) {
    baseBounds = isCompound ? [0.58, 0.82, 1.10] : [0.24, 0.38, 0.55];
  } else if (/bicipiti|tricipiti|braccia|avambracci/i.test(category || '')) {
    baseBounds = [0.40, 0.62, 0.85];
  } else if (/petto|dorso/i.test(category || '')) {
    baseBounds = isCompound ? [0.80, 1.15, 1.50] : [0.45, 0.70, 0.95];
  } else {
    baseBounds = isCompound ? [0.85, 1.20, 1.55] : [0.45, 0.70, 0.98];
  }

  const genderFactor = gender === 'female' ? (isLower ? 0.78 : 0.65) : 1;
  const thresholds = baseBounds.map(b => Math.round(b * genderFactor * 100) / 100);
  const [t0, t1, t2] = thresholds;

  let level = 'beginner';
  let percentile = 20;
  let nextLevelLabel = LEVEL_LABELS.intermediate;
  let nextTargetRatio = t0;

  if (ratioBW < t0) {
    level = 'beginner';
    percentile = Math.round(5 + Math.min(1, ratioBW / Math.max(0.1, t0)) * 35);
    nextLevelLabel = LEVEL_LABELS.intermediate;
    nextTargetRatio = t0;
  } else if (ratioBW < t1) {
    level = 'intermediate';
    percentile = Math.round(40 + ((ratioBW - t0) / Math.max(0.1, t1 - t0)) * 32);
    nextLevelLabel = LEVEL_LABELS.advanced;
    nextTargetRatio = t1;
  } else if (ratioBW < t2) {
    level = 'advanced';
    percentile = Math.round(72 + ((ratioBW - t1) / Math.max(0.1, t2 - t1)) * 20);
    nextLevelLabel = LEVEL_LABELS.elite;
    nextTargetRatio = t2;
  } else {
    level = 'elite';
    percentile = Math.min(99, Math.round(92 + ((ratioBW - t2) / Math.max(0.2, t2 * 0.35)) * 7));
    nextLevelLabel = null;
    nextTargetRatio = null;
  }

  const nextLevelE1rm = nextTargetRatio != null
    ? Math.max(0, Math.round((nextTargetRatio * bw - Math.max(0, Number(bodyweightLoad) || 0)) * 10) / 10)
    : null;

  return {
    level,
    levelLabel: LEVEL_LABELS[level],
    ratioBW,
    thresholds,
    percentile,
    topPct: Math.max(1, 100 - percentile),
    nextLevelLabel,
    nextLevelE1rm,
  };
}

/**
 * Estimates how many reps the athlete will perform at `baseKg` given a projected e1RM.
 */
export function projectRepsAtLoad(baseKg, expectedE1rm, { bodyweightLoad = 0, currentReps = 8 } = {}) {
  const bw = Math.max(0, Number(bodyweightLoad) || 0);
  const totalLoad = Math.max(0, Number(baseKg) || 0) + bw;
  const fallbackReps = Math.max(1, Math.round(Number(currentReps) || 8));
  if (!(totalLoad > 0) || !(expectedE1rm > 0)) {
    return { exactReps: fallbackReps, roundedReps: fallbackReps, deltaReps: 0 };
  }

  const targetFactor = (Number(expectedE1rm) + bw) / totalLoad;
  if (targetFactor <= 1) {
    return {
      exactReps: 1,
      roundedReps: 1,
      deltaReps: Math.round((1 - fallbackReps) * 10) / 10,
    };
  }

  let exactReps = 30;
  for (let r = 1; r < 30; r++) {
    const fLow = repFactor(r);
    const fHigh = repFactor(r + 1);
    if (targetFactor >= fLow && targetFactor <= fHigh) {
      const frac = fHigh > fLow ? (targetFactor - fLow) / (fHigh - fLow) : 0;
      exactReps = r + frac;
      break;
    }
  }

  const roundedExact = Math.round(exactReps * 10) / 10;
  const roundedReps = Math.round(exactReps);
  return {
    exactReps: roundedExact,
    roundedReps,
    deltaReps: Math.round((roundedExact - fallbackReps) * 10) / 10,
  };
}

export function isCompoundExercise(exerciseName, def) {
  if (def?.secondaryCategories?.length) return true;
  if (def?.equipmentType === EQUIPMENT_TYPES.BARBELL) return true;
  return COMPOUND_RE.test(exerciseName || '');
}

const median = (arr) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/**
 * Computes a trailing moving average and rolling median over e1RM values
 * to dampen single-session fatigue or outlier noise.
 */
export function smoothE1rmSeries(series = [], windowSize = 3) {
  if (!Array.isArray(series) || !series.length) return [];
  const winSize = Math.max(1, Math.round(windowSize) || 3);
  return series.map((pt, i) => {
    const start = Math.max(0, i - winSize + 1);
    const win = series.slice(start, i + 1).map(p => Number(p.e1rm) || 0);
    const avg = win.reduce((sum, v) => sum + v, 0) / win.length;
    const med = median(win);
    return {
      ...pt,
      smoothedE1rm: Math.round(avg * 10) / 10,
      medianE1rm: Math.round(med * 10) / 10,
    };
  });
}

/**
 * Robust Theil-Sen linear regression over [{ x, y }].
 * Immune to isolated bad workouts or outlier single sets.
 */
export function theilSenSlope(points = []) {
  if (points.length < 2) return { slope: 0, intercept: points[0]?.y ?? 0 };
  const slopes = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dx = points[j].x - points[i].x;
      if (dx >= 1) {
        slopes.push((points[j].y - points[i].y) / dx);
      }
    }
  }
  const slope = slopes.length ? median(slopes) : 0;
  const intercept = median(points.map(p => p.y - slope * p.x));
  return { slope, intercept };
}

export function computeR2(points = [], slope = 0, intercept = 0) {
  if (points.length < 2) return 0;
  const meanY = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  let ssTot = 0;
  let ssRes = 0;
  for (const p of points) {
    const pred = slope * p.x + intercept;
    ssTot += (p.y - meanY) ** 2;
    ssRes += (p.y - pred) ** 2;
  }
  if (ssTot <= 1e-6) return 1;
  return Math.max(0, Math.min(1, 1 - ssRes / ssTot));
}

function residualSigma(points, slope, intercept) {
  if (points.length < 3) return 0;
  const residuals = points.map(p => p.y - (slope * p.x + intercept));
  const sq = residuals.reduce((s, r) => s + r * r, 0);
  return Math.sqrt(sq / Math.max(1, points.length - 2));
}

/**
 * Extracts chronological ordinary working-set performance for an exercise.
 */
export function extractExerciseSeries(
  history = [],
  exerciseName,
  { db = [], bodyweight = null, science = null, gymLocationKey = null, windowDays = 90, now = Date.now() } = {},
) {
  const norm = normalizeName(exerciseName);
  if (!norm) return [];
  const minTime = windowDays ? now - windowDays * DAY_MS : 0;
  const isMachine = isMachineExercise(exerciseName, db);
  const bwLoad = getBodyweightLoad(exerciseName, db, bodyweight);

  const sorted = [...(history || [])]
    .filter(w => w && Number(w.startTime) > 0 && Number(w.startTime) <= now && Number(w.startTime) >= minTime)
    .sort((a, b) => Number(a.startTime) - Number(b.startTime));

  const series = [];
  for (const w of sorted) {
    if (gymLocationKey && isMachine && locationKey(w) !== gymLocationKey) continue;
    const matched = (w.exercises || []).filter(e => normalizeName(e.name) === norm);
    if (!matched.length) continue;

    let bestSet = null;
    let bestE1rm = -1;
    let setsCount = 0;
    let totalReps = 0;
    let tonnage = 0;
    let rirSum = 0;
    let rirCount = 0;

    for (const ex of matched) {
      for (const s of ex.sets || []) {
        if (!s?.done || s.isWarmup || s.isDropset || s.isRestPause) continue;
        const reps = Number(s.reps) || 0;
        const kg = Number(s.kg) || 0;
        if (reps <= 0) continue;
        const e1rm = estimate1RM(kg, reps, bwLoad);
        setsCount++;
        totalReps += reps;
        tonnage += Math.max(0, kg) * reps;
        const ann = annotationFor(science, w.id, ex.id, s.id);
        const rir = s.rir === 0 || s.rir === 1 ? s.rir : (ann.rir === 0 || ann.rir === 1 ? ann.rir : null);
        if (rir != null) {
          rirSum += rir;
          rirCount++;
        }
        if (e1rm > bestE1rm || (e1rm === bestE1rm && reps > (bestSet?.reps || 0))) {
          bestE1rm = e1rm;
          bestSet = { kg, reps, e1rm };
        }
      }
    }

    if (!bestSet || bestE1rm <= 0) continue;
    series.push({
      workoutId: w.id,
      time: Number(w.startTime),
      kg: bestSet.kg,
      reps: bestSet.reps,
      e1rm: Math.round(bestE1rm * 10) / 10,
      setsCount,
      totalReps,
      tonnage: Math.round(tonnage),
      avgRir: rirCount > 0 ? Math.round((rirSum / rirCount) * 10) / 10 : null,
      locationId: locationKey(w),
    });
  }

  if (series.length) {
    const t0 = series[0].time;
    for (const pt of series) {
      pt.dayOffset = (pt.time - t0) / DAY_MS;
    }
  }
  return series;
}

function roundToStep(value, step = 2.5) {
  const s = step > 0 ? step : 2.5;
  return Math.max(0, Math.round(value / s) * s);
}

/**
 * Translates an expected 30d e1RM into concrete gym set targets.
 */
export function computeConcreteTarget(lastSet, expectedE1rm, { weightStep = 2.5, bodyweightLoad = 0 } = {}) {
  if (!lastSet || !(expectedE1rm > 0)) return null;
  const currentReps = Math.max(1, Math.min(20, Math.round(Number(lastSet.reps) || 8)));
  const factor = repFactor(currentReps);
  const rawKg = ((expectedE1rm + bodyweightLoad) / factor) - bodyweightLoad;
  const targetKg = roundToStep(rawKg, weightStep);

  // Alternative: same load, find reps needed to hit or exceed expectedE1rm
  const baseKg = Number(lastSet.kg) || 0;
  let altReps = currentReps;
  for (let r = currentReps; r <= currentReps + 6; r++) {
    if (estimate1RM(baseKg, r, bodyweightLoad) >= expectedE1rm * 0.995) {
      altReps = r;
      break;
    }
    altReps = r;
  }

  return {
    kg: targetKg,
    reps: currentReps,
    altKg: baseKg,
    altReps,
  };
}

/**
 * Computes monthly velocity, confidence, 30/60/90d projections, and momentum.
 */
export function forecastExercise(
  series = [],
  {
    weightStep = 2.5,
    level = 'auto',
    isCompound = true,
    bodyweight = 75,
    bodyweightLoad = 0,
    exerciseName = '',
    category = '',
    gender = null,
    now = Date.now(),
  } = {},
) {
  const sessionsCount = series.length;
  if (!sessionsCount) {
    return {
      status: 'insufficient',
      sessionsCount: 0,
      currentE1RM: 0,
      rawCurrentE1RM: 0,
      smoothedCurrentE1RM: 0,
      medianCurrentE1RM: 0,
      smoothedPeakE1RM: 0,
      smoothedDropFromPeakPct: 0,
      consecutiveDrops: 0,
      isSingleSessionDip: false,
      monthlyKg: 0,
      monthlyPct: 0,
      momentum: 'insufficient',
      confidence: 'low',
      r2: 0,
      projections: null,
      nextMonthConcreteTarget: null,
      benchmarkStatus: 'unknown',
    };
  }

  const latest = series[series.length - 1];
  const first = series[0];
  const spanDays = (latest.time - first.time) / DAY_MS;

  if (sessionsCount < 3 || spanDays < 10) {
    return {
      status: 'insufficient',
      sessionsCount,
      spanDays: Math.round(spanDays),
      currentE1RM: latest.e1rm,
      rawCurrentE1RM: latest.e1rm,
      smoothedCurrentE1RM: latest.e1rm,
      medianCurrentE1RM: latest.e1rm,
      smoothedPeakE1RM: Math.max(...series.map(p => p.e1rm)),
      smoothedDropFromPeakPct: 0,
      consecutiveDrops: 0,
      isSingleSessionDip: false,
      lastSet: { kg: latest.kg, reps: latest.reps },
      lastTime: latest.time,
      monthlyKg: 0,
      monthlyPct: 0,
      momentum: 'insufficient',
      confidence: 'low',
      r2: 0,
      projections: null,
      nextMonthConcreteTarget: null,
      benchmarkStatus: 'unknown',
    };
  }

  const smoothed = smoothE1rmSeries(series, 3);
  const latestSmoothed = smoothed.at(-1).smoothedE1rm;
  const latestMedian = smoothed.at(-1).medianE1rm;
  const smoothedPeakE1RM = Math.max(...smoothed.map(p => p.medianE1rm));
  const smoothedDropFromPeakPct = smoothedPeakE1RM > 0
    ? Math.round(((latestMedian - smoothedPeakE1RM) / smoothedPeakE1RM) * 1000) / 10
    : 0;
  const dropThreshold = smoothedPeakE1RM * 0.97;
  let consecutiveDrops = 0;
  for (let i = series.length - 1; i >= 0; i--) {
    if ((Number(series[i].e1rm) || 0) < dropThreshold) consecutiveDrops++;
    else break;
  }

  const points = smoothed.map(p => ({ x: p.dayOffset, y: p.smoothedE1rm }));
  const { slope, intercept } = theilSenSlope(points);
  const r2 = computeR2(points, slope, intercept);
  const sigma = residualSigma(points, slope, intercept);

  const baseline = Math.max(1, slope * latest.dayOffset + intercept);
  const monthlyKg = Math.round(slope * DAYS_PER_MONTH * 100) / 100;
  const monthlyPct = Math.round((monthlyKg / baseline) * 1000) / 10;

  // Recent 30-day momentum vs full window (smoothed to ignore single off days)
  const recentCut = latest.time - 32 * DAY_MS;
  const recentPts = smoothed.filter(p => p.time >= recentCut).map(p => ({ x: p.dayOffset, y: p.smoothedE1rm }));
  let recentMonthlyPct = monthlyPct;
  if (recentPts.length >= 2 && (recentPts.at(-1).x - recentPts[0].x) >= 5) {
    const rec = theilSenSlope(recentPts);
    recentMonthlyPct = Math.round(((rec.slope * DAYS_PER_MONTH) / Math.max(1, latestSmoothed)) * 1000) / 10;
  }

  const isConfirmedRegression = consecutiveDrops >= 2
    && (smoothedDropFromPeakPct <= -3.0 || (monthlyPct <= -1.2 && recentMonthlyPct <= -1.5));

  let momentum = 'steady';
  if (isConfirmedRegression) {
    momentum = 'regressing';
  } else if (Math.abs(monthlyPct) < 0.35 && Math.abs(recentMonthlyPct) < 0.4) {
    momentum = 'plateau';
  } else if (recentMonthlyPct > monthlyPct + 0.8 && monthlyPct > 0) {
    momentum = 'accelerating';
  } else if (monthlyPct > 0.35 && recentMonthlyPct < monthlyPct * 0.45) {
    momentum = 'slowing';
  }

  const confidence = sessionsCount >= 6 && r2 >= 0.55 ? 'high' : sessionsCount >= 4 && r2 >= 0.25 ? 'medium' : 'low';

  const isSingleSessionDip = consecutiveDrops === 1 && latest.e1rm < latestMedian * 0.97;
  let anchorE1RM;
  let anchorSet;
  if (consecutiveDrops === 1) {
    anchorE1RM = latestMedian;
    const tail = series.slice(-3);
    const closest = tail.reduce((best, cur) => (
      Math.abs((Number(cur.e1rm) || 0) - latestMedian) < Math.abs((Number(best.e1rm) || 0) - latestMedian)
        ? cur
        : best
    ), tail[0]);
    anchorSet = { kg: closest.kg, reps: closest.reps };
  } else if (consecutiveDrops >= 2) {
    anchorE1RM = latestSmoothed;
    anchorSet = { kg: latest.kg, reps: latest.reps };
  } else {
    anchorE1RM = latest.e1rm >= latestSmoothed * 0.97 ? latest.e1rm : latestSmoothed;
    anchorSet = { kg: latest.kg, reps: latest.reps };
  }

  const strengthClass = classifyExerciseStrengthLevel(exerciseName, anchorE1RM, {
    bodyweight,
    bodyweightLoad,
    category,
    isCompound,
    gender,
  });
  const effectiveLevel = (level && level !== 'auto' && LEVEL_MONTHLY_BENCHMARKS[level])
    ? level
    : strengthClass.level;

  const benchPair = LEVEL_MONTHLY_BENCHMARKS[effectiveLevel]?.[isCompound ? 'compound' : 'isolation']
    || LEVEL_MONTHLY_BENCHMARKS.intermediate.compound;
  const benchLowPct = benchPair[0];
  const benchHighPct = benchPair[1];
  const benchMidPct = Math.round(((benchLowPct + benchHighPct) / 2) * 100) / 100;

  const expectedMonthlyPct = Math.round(benchMidPct * 10) / 10;
  const expectedMonthlyKg = Math.round(anchorE1RM * (benchMidPct / 100) * 100) / 100;

  // Forward projections follow scientific level benchmarks (compound vs isolation),
  // rather than extrapolating short-term historical spikes or stalls.
  const buildProj = (days) => {
    const months = days / DAYS_PER_MONTH;
    const expected = Math.max(0, Math.round(anchorE1RM * Math.pow(1 + benchMidPct / 100, months) * 10) / 10);
    const low = Math.max(0, Math.round(anchorE1RM * Math.pow(1 + benchLowPct / 100, months) * 10) / 10);
    const high = Math.max(low, Math.round(anchorE1RM * Math.pow(1 + benchHighPct / 100, months) * 10) / 10);
    const deltaKg = Math.round((expected - anchorE1RM) * 10) / 10;
    const deltaPct = anchorE1RM > 0 ? Math.round((deltaKg / anchorE1RM) * 1000) / 10 : 0;
    const repProj = projectRepsAtLoad(anchorSet.kg, expected, {
      bodyweightLoad,
      currentReps: anchorSet.reps,
    });
    return {
      days,
      targetTime: now + days * DAY_MS,
      expected,
      low,
      high,
      deltaKg,
      deltaPct,
      baseKg: anchorSet.kg,
      baseReps: anchorSet.reps,
      projectedReps: repProj.roundedReps,
      projectedRepsExact: repProj.exactReps,
      deltaReps: repProj.deltaReps,
    };
  };

  const projections = {
    d30: buildProj(30),
    d60: buildProj(60),
    d90: buildProj(90),
  };

  let benchmarkStatus = 'on_track';
  if (monthlyPct > benchHighPct) benchmarkStatus = 'above';
  else if (monthlyPct < benchLowPct) benchmarkStatus = 'below';

  const nextMonthConcreteTarget = computeConcreteTarget(
    anchorSet,
    projections.d30.expected,
    { weightStep, bodyweightLoad },
  );

  return {
    status: 'ready',
    level: effectiveLevel,
    strengthClass,
    anchorSet,
    sessionsCount,
    spanDays: Math.round(spanDays),
    currentE1RM: anchorE1RM,
    rawCurrentE1RM: latest.e1rm,
    smoothedCurrentE1RM: latestSmoothed,
    medianCurrentE1RM: latestMedian,
    smoothedPeakE1RM,
    smoothedDropFromPeakPct,
    consecutiveDrops,
    isSingleSessionDip,
    peakE1RM: Math.max(...series.map(p => p.e1rm)),
    lastSet: { kg: latest.kg, reps: latest.reps },
    lastTime: latest.time,
    slopePerDay: slope,
    intercept,
    monthlyKg,
    monthlyPct,
    expectedMonthlyKg,
    expectedMonthlyPct,
    recentMonthlyPct,
    momentum,
    confidence,
    r2: Math.round(r2 * 100) / 100,
    sigma: Math.round(sigma * 10) / 10,
    projections,
    nextMonthConcreteTarget,
    benchmarkRange: benchPair,
    benchmarkStatus,
  };
}

/**
 * Estimates when a user-supplied target e1RM will be reached using the selected
 * level's scientific monthly benchmark rate.
 */
export function estimateGoalEta(forecast, targetE1RM, now = Date.now()) {
  const target = Number(targetE1RM);
  if (!forecast || forecast.status !== 'ready' || !(target > 0) || !(forecast.currentE1RM > 0)) {
    return { reachable: false, reason: 'insufficient' };
  }
  if (target <= forecast.currentE1RM) {
    return { reachable: true, achieved: true, days: 0, weeks: 0, etaTime: now, requiredMonthlyKg: 0, gapPct: 0 };
  }
  const gap = target - forecast.currentE1RM;
  const gapPct = Math.round((gap / forecast.currentE1RM) * 1000) / 10;
  const ratePct = forecast.expectedMonthlyPct > 0 ? forecast.expectedMonthlyPct : 2.0;
  const [lowPct, highPct] = forecast.benchmarkRange || [ratePct, ratePct];

  const daysForPct = (pct) => {
    const months = Math.log(target / forecast.currentE1RM) / Math.log(1 + pct / 100);
    return Math.min(1095, Math.max(1, Math.ceil(months * DAYS_PER_MONTH)));
  };

  const days = daysForPct(ratePct);
  const daysFast = daysForPct(highPct);
  const daysSlow = daysForPct(lowPct);

  return {
    reachable: true,
    achieved: false,
    days,
    weeks: Math.round((days / 7) * 10) / 10,
    weeksFast: Math.round((daysFast / 7) * 10) / 10,
    weeksSlow: Math.round((daysSlow / 7) * 10) / 10,
    etaTime: now + days * DAY_MS,
    gapKg: Math.round(gap * 10) / 10,
    gapPct,
    requiredMonthlyKg90d: Math.round((gap / 3) * 10) / 10,
  };
}

/**
 * Builds monthly load forecasts across all exercises trained in the window.
 */
export function buildMonthlyForecastMatrix(
  state,
  { windowDays = 90, level = 'auto', gymLocationKey = null, now = Date.now() } = {},
) {
  const history = state?.history || [];
  const db = getAllExercises(state?.customExercises || [], state?.exerciseOverrides || {});
  const bodyweight = resolveBodyweight(state);
  const science = state?.scienceState;
  const gender = science?.profile?.gender || null;

  const catalog = new Map(db.map(ex => [normalizeName(ex.name), ex]));
  const seen = new Map();
  const minTime = windowDays ? now - windowDays * DAY_MS : 0;

  for (const w of history) {
    const t = Number(w?.startTime);
    if (!t || t < minTime || t > now) continue;
    for (const ex of w.exercises || []) {
      const norm = normalizeName(ex.name);
      if (!norm) continue;
      if (!seen.has(norm)) seen.set(norm, ex.name);
    }
  }

  const exercises = [];
  for (const [norm, displayName] of seen.entries()) {
    const def = catalog.get(norm);
    if (def?.category === EXERCISE_CATEGORIES.CARDIO) continue;
    const series = extractExerciseSeries(history, displayName, {
      db,
      bodyweight,
      science,
      gymLocationKey,
      windowDays,
      now,
    });
    if (series.length < 2) continue;

    const compound = isCompoundExercise(displayName, def);
    const weightStep = getWeightStep(displayName, db);
    const bwLoad = getBodyweightLoad(displayName, db, bodyweight);
    const forecast = forecastExercise(series, {
      weightStep,
      level,
      isCompound: compound,
      bodyweight: bodyweight || 75,
      bodyweightLoad: bwLoad,
      exerciseName: displayName,
      category: def?.category || '',
      gender,
      now,
    });

    exercises.push({
      name: displayName,
      category: def?.category || 'Altri esercizi',
      isCompound: compound,
      isMachine: isMachineExercise(displayName, db),
      bodyweightLoad: bwLoad,
      series: smoothE1rmSeries(series, 3),
      ...forecast,
    });
  }

  exercises.sort((a, b) => {
    const readyA = a.status === 'ready' ? 1 : 0;
    const readyB = b.status === 'ready' ? 1 : 0;
    if (readyA !== readyB) return readyB - readyA;
    return (b.lastTime || 0) - (a.lastTime || 0);
  });

  const ready = exercises.filter(e => e.status === 'ready');
  const avgMonthlyPct = ready.length
    ? Math.round((ready.reduce((s, e) => s + e.monthlyPct, 0) / ready.length) * 10) / 10
    : 0;
  const avgExpectedMonthlyPct = ready.length
    ? Math.round((ready.reduce((s, e) => s + e.expectedMonthlyPct, 0) / ready.length) * 10) / 10
    : 0;
  const progressingCount = ready.filter(e => e.momentum === 'accelerating' || e.momentum === 'steady' || e.momentum === 'slowing').length;
  const plateauCount = ready.filter(e => e.momentum === 'plateau').length;
  const regressingCount = ready.filter(e => e.momentum === 'regressing').length;
  const sortedByPct = [...ready].sort((a, b) => b.monthlyPct - a.monthlyPct);

  const levelBreakdown = { beginner: 0, intermediate: 0, advanced: 0, elite: 0 };
  for (const ex of ready) {
    if (levelBreakdown[ex.level] != null) levelBreakdown[ex.level]++;
  }
  const dominantLevel = Object.entries(levelBreakdown).sort((a, b) => b[1] - a[1])[0]?.[1] > 0
    ? Object.entries(levelBreakdown).sort((a, b) => b[1] - a[1])[0][0]
    : 'intermediate';

  return {
    exercises,
    summary: {
      totalTracked: exercises.length,
      readyCount: ready.length,
      avgMonthlyPct,
      avgExpectedMonthlyPct,
      progressingCount,
      plateauCount,
      regressingCount,
      levelBreakdown,
      dominantLevel,
      topGainer: sortedByPct[0] || null,
      mostStalled: ready.filter(e => e.momentum === 'plateau' || e.momentum === 'regressing').sort((a, b) => a.monthlyPct - b.monthlyPct)[0] || null,
    },
  };
}
