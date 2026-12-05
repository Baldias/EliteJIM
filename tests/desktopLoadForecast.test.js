import { describe, expect, it } from 'vitest';
import {
  buildMonthlyForecastMatrix,
  classifyExerciseStrengthLevel,
  computeConcreteTarget,
  estimateGoalEta,
  extractExerciseSeries,
  forecastExercise,
  projectRepsAtLoad,
  smoothE1rmSeries,
  theilSenSlope,
} from '../src/desktop/analytics/loadForecast';

const DAY = 86400000;
const NOW = new Date('2026-12-01T12:00:00Z').getTime();

function makeWorkout(id, daysAgo, name, kg, reps, extraSets = 2) {
  const startTime = NOW - daysAgo * DAY;
  const sets = Array.from({ length: extraSets + 1 }, (_, i) => ({
    id: `${id}-s${i}`,
    kg: String(kg),
    reps: String(reps),
    done: true,
    rir: 1,
  }));
  return {
    id,
    name: 'Spinta',
    startTime,
    endTime: startTime + 3600000,
    exercises: [{ id: `${id}-ex1`, name, sets }],
  };
}

describe('desktop loadForecast (benchmark-based projections)', () => {
  it('computes Theil-Sen slope resilient to an isolated outlier', () => {
    const points = [
      { x: 0, y: 100 },
      { x: 10, y: 102 },
      { x: 20, y: 104 },
      { x: 30, y: 80 }, // isolated bad day
      { x: 40, y: 108 },
      { x: 50, y: 110 },
    ];
    const { slope } = theilSenSlope(points);
    expect(slope).toBeCloseTo(0.2, 2);
  });

  it('returns insufficient when fewer than 3 sessions or short span', () => {
    const shortSeries = [
      { time: NOW - 3 * DAY, dayOffset: 0, kg: 80, reps: 8, e1rm: 101.3 },
      { time: NOW, dayOffset: 3, kg: 82.5, reps: 8, e1rm: 104.5 },
    ];
    const res = forecastExercise(shortSeries, { now: NOW });
    expect(res.status).toBe('insufficient');
  });

  it('projects 30/60/90d loads using selected level benchmark instead of recent user slope', () => {
    const history = [
      makeWorkout('w1', 60, 'Panca Piana Bilanciere', 80, 8),
      makeWorkout('w2', 45, 'Panca Piana Bilanciere', 90, 8),
      makeWorkout('w3', 30, 'Panca Piana Bilanciere', 100, 8),
      makeWorkout('w4', 15, 'Panca Piana Bilanciere', 110, 8),
      makeWorkout('w5', 2, 'Panca Piana Bilanciere', 120, 8),
    ];
    const series = extractExerciseSeries(history, 'Panca Piana Bilanciere', { now: NOW });
    expect(series.length).toBe(5);

    const beg = forecastExercise(series, { weightStep: 2.5, level: 'beginner', isCompound: true, now: NOW });
    const mid = forecastExercise(series, { weightStep: 2.5, level: 'intermediate', isCompound: true, now: NOW });
    const adv = forecastExercise(series, { weightStep: 2.5, level: 'advanced', isCompound: true, now: NOW });

    // Intermediate compound benchmark midpoint = 2.5%/month (NOT the +20%/mo recent spike!)
    expect(mid.status).toBe('ready');
    expect(mid.expectedMonthlyPct).toBe(2.5);
    expect(mid.projections.d30.deltaPct).toBeCloseTo(2.5, 0);
    expect(beg.expectedMonthlyPct).toBeGreaterThan(mid.expectedMonthlyPct);
    expect(mid.expectedMonthlyPct).toBeGreaterThan(adv.expectedMonthlyPct);
    expect(mid.nextMonthConcreteTarget.kg).toBeGreaterThanOrEqual(120);

    const eta = estimateGoalEta(mid, mid.currentE1RM + 10, NOW);
    expect(eta.reachable).toBe(true);
    expect(eta.weeks).toBeGreaterThan(0);
    expect(eta.weeksFast).toBeLessThanOrEqual(eta.weeks);
    expect(eta.weeksSlow).toBeGreaterThanOrEqual(eta.weeks);
  });

  it('still detects observed plateau while keeping benchmark projection and ETA valid', () => {
    const history = [
      makeWorkout('p1', 50, 'Squat con Bilanciere', 100, 5),
      makeWorkout('p2', 35, 'Squat con Bilanciere', 100, 5),
      makeWorkout('p3', 20, 'Squat con Bilanciere', 100, 5),
      makeWorkout('p4', 5, 'Squat con Bilanciere', 100, 5),
    ];
    const matrix = buildMonthlyForecastMatrix({ history }, { windowDays: 90, level: 'intermediate', now: NOW });
    expect(matrix.exercises[0].momentum).toBe('plateau');
    expect(matrix.exercises[0].expectedMonthlyPct).toBe(2.5);
    expect(matrix.summary.plateauCount).toBe(1);

    const eta = estimateGoalEta(matrix.exercises[0], matrix.exercises[0].currentE1RM + 10, NOW);
    expect(eta.reachable).toBe(true);
  });

  it('computes concrete alternative reps when staying at current weight', () => {
    const target = computeConcreteTarget({ kg: 80, reps: 8 }, 108, { weightStep: 2.5 });
    expect(target.kg).toBeGreaterThan(80);
    expect(target.altReps).toBeGreaterThan(8);
  });

  it('computes 3-session moving average and rolling median via smoothE1rmSeries', () => {
    const smoothed = smoothE1rmSeries([
      { e1rm: 100 },
      { e1rm: 110 },
      { e1rm: 95 },
      { e1rm: 105 },
    ], 3);
    expect(smoothed[0].smoothedE1rm).toBe(100);
    expect(smoothed[1].smoothedE1rm).toBe(105);
    expect(smoothed[2].smoothedE1rm).toBe(101.7);
    expect(smoothed[2].medianE1rm).toBe(100);
    expect(smoothed[3].smoothedE1rm).toBe(103.3);
    expect(smoothed[3].medianE1rm).toBe(105);
  });

  it('filters a single isolated off session without flipping momentum to regressing or crashing anchor', () => {
    const history = [
      makeWorkout('n1', 56, 'Panca Piana Bilanciere', 80, 8),
      makeWorkout('n2', 42, 'Panca Piana Bilanciere', 82.5, 8),
      makeWorkout('n3', 28, 'Panca Piana Bilanciere', 85, 8),
      makeWorkout('n4', 14, 'Panca Piana Bilanciere', 87.5, 8),
      makeWorkout('n5', 2, 'Panca Piana Bilanciere', 76, 8), // single bad day (~-13%)
    ];
    const series = extractExerciseSeries(history, 'Panca Piana Bilanciere', { now: NOW });
    const fc = forecastExercise(series, { weightStep: 2.5, level: 'intermediate', isCompound: true, now: NOW });

    expect(fc.status).toBe('ready');
    expect(fc.momentum).not.toBe('regressing');
    expect(fc.consecutiveDrops).toBe(1);
    expect(fc.isSingleSessionDip).toBe(true);
    expect(fc.currentE1RM).toBeGreaterThan(105);
    expect(fc.nextMonthConcreteTarget.kg).toBeGreaterThanOrEqual(85);
  });

  it('confirms regression only after 2+ consecutive declining sessions', () => {
    const history = [
      makeWorkout('r1', 60, 'Panca Piana Bilanciere', 87.5, 8),
      makeWorkout('r2', 45, 'Panca Piana Bilanciere', 87.5, 8),
      makeWorkout('r3', 30, 'Panca Piana Bilanciere', 87.5, 8),
      makeWorkout('r4', 14, 'Panca Piana Bilanciere', 80, 8),
      makeWorkout('r5', 2, 'Panca Piana Bilanciere', 77.5, 8),
    ];
    const series = extractExerciseSeries(history, 'Panca Piana Bilanciere', { now: NOW });
    const fc = forecastExercise(series, { weightStep: 2.5, level: 'intermediate', isCompound: true, now: NOW });

    expect(fc.status).toBe('ready');
    expect(fc.consecutiveDrops).toBeGreaterThanOrEqual(2);
    expect(fc.momentum).toBe('regressing');
  });

  it('classifies each lift against world bodyweight standards automatically and projects reps at same load', () => {
    // Squat @ 80kg BW: bounds [1.25, 1.65, 2.15] => [100, 132, 172]
    expect(classifyExerciseStrengthLevel('Squat con Bilanciere', 85, { bodyweight: 80 }).level).toBe('beginner');
    expect(classifyExerciseStrengthLevel('Squat con Bilanciere', 115, { bodyweight: 80 }).level).toBe('intermediate');
    expect(classifyExerciseStrengthLevel('Squat con Bilanciere', 150, { bodyweight: 80 }).level).toBe('advanced');
    expect(classifyExerciseStrengthLevel('Squat con Bilanciere', 180, { bodyweight: 80 }).level).toBe('elite');

    // Auto mode detects different tiers per exercise
    const mixHistory = [
      { ...makeWorkout('m1', 50, 'Panca Piana Bilanciere', 110, 5), exercises: [
        ...makeWorkout('m1', 50, 'Panca Piana Bilanciere', 110, 5).exercises,
        ...makeWorkout('m1s', 50, 'Squat con Bilanciere', 55, 8).exercises,
      ] },
      { ...makeWorkout('m2', 35, 'Panca Piana Bilanciere', 112.5, 5), exercises: [
        ...makeWorkout('m2', 35, 'Panca Piana Bilanciere', 112.5, 5).exercises,
        ...makeWorkout('m2s', 35, 'Squat con Bilanciere', 57.5, 8).exercises,
      ] },
      { ...makeWorkout('m3', 20, 'Panca Piana Bilanciere', 115, 5), exercises: [
        ...makeWorkout('m3', 20, 'Panca Piana Bilanciere', 115, 5).exercises,
        ...makeWorkout('m3s', 20, 'Squat con Bilanciere', 60, 8).exercises,
      ] },
      { ...makeWorkout('m4', 5, 'Panca Piana Bilanciere', 117.5, 5), exercises: [
        ...makeWorkout('m4', 5, 'Panca Piana Bilanciere', 117.5, 5).exercises,
        ...makeWorkout('m4s', 5, 'Squat con Bilanciere', 62.5, 8).exercises,
      ] },
    ];
    const matrix = buildMonthlyForecastMatrix({ history: mixHistory, bodyweight: 75 }, { windowDays: 90, now: NOW });
    const bench = matrix.exercises.find(e => e.name === 'Panca Piana Bilanciere');
    const squat = matrix.exercises.find(e => e.name === 'Squat con Bilanciere');
    expect(bench.level).toBe('elite');
    expect(squat.level).toBe('beginner');
    expect(squat.expectedMonthlyPct).toBeGreaterThan(bench.expectedMonthlyPct);

    // Reps at same load grow smoothly with expected e1RM
    const rp30 = projectRepsAtLoad(100, 125, { currentReps: 7 });
    const rp90 = projectRepsAtLoad(100, 134, { currentReps: 7 });
    expect(rp90.exactReps).toBeGreaterThan(rp30.exactReps);
    expect(squat.projections.d90.projectedReps).toBeGreaterThan(squat.projections.d30.projectedReps);
  });
});
