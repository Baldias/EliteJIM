import { describe, expect, it } from 'vitest';
import {
  buildAnnualHeatmap,
  calculateDotsScore,
  comparePeriods,
  computeAcwrAndMonotony,
  computeAdaptiveTdeeAndNutritionCorrelation,
  computeBiomechanicalSymmetry,
  computeDeloadReadinessIndex,
  computeIntensityAndRirSpectrum,
  computeIntraSessionFatigue,
  computeMuscleVolumeScores,
  computeRelativeStrengthAndDots,
  computeVolumeEfficiencySFR,
} from '../src/desktop/analytics/scienceMetrics';
import { getAllExercises } from '../src/data/exercises';

const DAY = 86400000;
const NOW = new Date('2026-12-01T12:00:00Z').getTime();

function workout(id, daysAgo, exercises) {
  const startTime = NOW - daysAgo * DAY;
  return { id, name: 'Test', startTime, endTime: startTime + 3600000, exercises };
}

function makeSet(id, kg, reps, opts = {}) {
  return { id, kg: String(kg), reps: String(reps), done: true, rir: 1, ...opts };
}

describe('desktop scienceMetrics (9 science-based modules)', () => {
  const db = getAllExercises();

  it('computes ACWR sweet spot and Foster monotony/strain', () => {
    const history = [];
    for (let d = 56; d >= 1; d -= 3) {
      history.push(workout(`w-${d}`, d, [
        { id: `ex-${d}`, name: 'Panca Piana Bilanciere', sets: [makeSet('1', 80, 8), makeSet('2', 80, 8), makeSet('3', 80, 8), makeSet('4', 80, 8)] },
      ]));
    }
    const res = computeAcwrAndMonotony(history, { now: NOW, weeks: 8 });
    expect(res.series.length).toBe(8);
    expect(res.current.acwr).toBeGreaterThan(0.7);
    expect(res.current.acwr).toBeLessThan(1.4);
    expect(res.current.zone).toBe('sweet_spot');
    expect(res.current.monotony).toBeGreaterThan(0);
  });

  it('computes SFR volume efficiency across 4-week blocks', () => {
    const history = [
      workout('b1a', 55, [{ id: 'e1', name: 'Panca Piana Bilanciere', sets: [makeSet('1', 80, 8), makeSet('2', 80, 8), makeSet('3', 80, 8)] }]),
      workout('b1b', 35, [{ id: 'e2', name: 'Panca Piana Bilanciere', sets: [makeSet('1', 85, 8), makeSet('2', 85, 8), makeSet('3', 85, 8)] }]),
      workout('b2a', 25, [{ id: 'e3', name: 'Panca Piana Bilanciere', sets: [makeSet('1', 85, 8), makeSet('2', 85, 8), makeSet('3', 85, 8)] }]),
      workout('b2b', 5, [{ id: 'e4', name: 'Panca Piana Bilanciere', sets: [makeSet('1', 87.5, 8), makeSet('2', 87.5, 8), makeSet('3', 87.5, 8)] }]),
    ];
    const sfr = computeVolumeEfficiencySFR(history, db, 80, { now: NOW });
    expect(sfr.points.length).toBeGreaterThanOrEqual(1);
    expect(sfr.byMuscle[0].muscle).toBe('Petto');
  });

  it('classifies intensity rep zones and RIR spectrum accurately', () => {
    const history = [
      workout('z1', 4, [
        { id: 'e1', name: 'Squat con Bilanciere', sets: [makeSet('1', 120, 3, { rir: 0 }), makeSet('2', 100, 10, { rir: 1 })] },
        { id: 'e2', name: 'Leg Extension', sets: [makeSet('3', 50, 16, { isDropset: true, rir: null })] },
      ]),
    ];
    const spec = computeIntensityAndRirSpectrum(history, db, null, { now: NOW });
    expect(spec.overall.strengthSets).toBe(1);
    expect(spec.overall.hypertrophySets).toBe(1);
    expect(spec.overall.metabolicSets).toBe(1);
    expect(spec.overall.rir0).toBe(1);
    expect(spec.overall.rir1).toBe(1);
    expect(spec.overall.dropsets).toBe(1);
  });

  it('computes IPF DOTS score and relative strength ratios', () => {
    const dots = calculateDotsScore(500, 80, 'male');
    expect(dots).toBeGreaterThan(320);
    expect(dots).toBeLessThan(360);

    const history = [
      workout('sbd', 2, [
        { id: 'sq', name: 'Squat con Bilanciere', sets: [makeSet('1', 140, 5)] },
        { id: 'bp', name: 'Panca Piana Bilanciere', sets: [makeSet('1', 100, 5)] },
        { id: 'dl', name: 'Stacco da Terra (Deadlift)', sets: [makeSet('1', 180, 5)] },
      ]),
    ];
    const rel = computeRelativeStrengthAndDots(history, db, { bodyweight: 80 }, { now: NOW });
    expect(rel.hasFullSbd).toBe(true);
    expect(rel.dots).toBeGreaterThan(280);
    expect(rel.lifts.find(l => l.id === 'squat').ratioBW).toBeGreaterThan(1.5);
  });

  it('computes biomechanical symmetry, intra-session fatigue, adaptive TDEE, deload index, comparator & heatmap', () => {
    const history = [
      workout('h1', 40, [
        { id: 'a1', name: 'Panca Piana Bilanciere', sets: [makeSet('1', 80, 10), makeSet('2', 80, 8), makeSet('3', 80, 6)] },
        { id: 'a2', name: 'Rematore con Bilanciere', sets: [makeSet('1', 70, 10), makeSet('2', 70, 9), makeSet('3', 70, 8)] },
      ]),
      workout('h2', 10, [
        { id: 'b1', name: 'Panca Piana Bilanciere', sets: [makeSet('1', 82.5, 10), makeSet('2', 82.5, 8), makeSet('3', 82.5, 6)] },
        { id: 'b2', name: 'Rematore con Bilanciere', sets: [makeSet('1', 72.5, 10), makeSet('2', 72.5, 9), makeSet('3', 72.5, 8)] },
      ]),
    ];

    const sym = computeBiomechanicalSymmetry(history, db, { now: NOW });
    expect(sym.radar.length).toBe(6);
    expect(sym.ratios.pushPullRatio).toBeCloseTo(1, 1);

    const intra = computeIntraSessionFatigue(history, { now: NOW });
    expect(intra.dropOffs.length).toBeGreaterThanOrEqual(1);
    expect(intra.dropOffs[0].avgDropPct).toBeGreaterThan(0);
    expect(intra.dropOffs[0].benchmarkRange).toEqual([10, 25]);
    expect(intra.dropOffs[0].healthyRepsBySet.length).toBe(intra.dropOffs[0].avgRepsBySet.length);
    expect(['low', 'optimal', 'steep']).toContain(intra.dropOffs[0].status);

    const foodDiary = {};
    for (let d = 1; d <= 14; d++) {
      foodDiary[`2026-11-${String(d + 10).padStart(2, '0')}`] = {
        lunch: [{ id: '1', grams: 100, food: { per100: { kcal: 2400, protein: 160, carbs: 260, fat: 70 } } }],
      };
    }
    const weightLog = [
      { date: '2026-11-11', kg: 80.0 },
      { date: '2026-11-24', kg: 80.0 },
    ];
    const nut = computeAdaptiveTdeeAndNutritionCorrelation({ history, foodDiary, weightLog, bodyweight: 80 }, { now: NOW });
    expect(nut.adaptiveTdee).toBe(2400);
    expect(nut.proteinPerKg).toBe(2);

    const deload = computeDeloadReadinessIndex({ history, bodyweight: 80 }, { now: NOW });
    expect(deload.score).toBeGreaterThanOrEqual(0);
    expect(deload.score).toBeLessThanOrEqual(100);

    const cmp = comparePeriods({ history, bodyweight: 80 }, { start: NOW - 45 * DAY, end: NOW - 20 * DAY }, { start: NOW - 19 * DAY, end: NOW });
    expect(cmp.sharedExercises[0].deltaKg).toBeGreaterThan(0);

    const heat = buildAnnualHeatmap(history, { now: NOW, days: 365 });
    expect(heat.length).toBe(365);
    expect(heat.filter(c => c.workouts > 0).length).toBe(2);
  });

  it('computes 30d/90d/180d average weekly volume and benchmark scores without MEV/MAV/MRV labels', () => {
    const mkSets = (prefix, count, kg = 80, reps = 8) =>
      Array.from({ length: count }, (_, i) => makeSet(`${prefix}-${i}`, kg, reps));

    // Over 30 days (~4.29 weeks):
    // - Petto: 4 workouts * 17 sets = 68 sets -> ~15.9 sets/wk (benchmark 12-20 -> optimal 90-100)
    // - Dorso: 4 workouts * 3 sets = 12 sets -> ~2.8 sets/wk (below benchmark -> low < 65)
    // - Bicipiti: 4 workouts * 32 sets = 128 sets -> ~29.9 sets/wk (excessive > ceiling -> < 70)
    // - Spalle: 0 sets -> score 0 ('none')
    const history = [28, 21, 14, 7].map((d, idx) => workout(`v-${idx}`, d, [
      { id: `p-${idx}`, name: 'Panca Piana Bilanciere', sets: mkSets(`p${idx}`, 17) },
      { id: `r-${idx}`, name: 'Rematore con Bilanciere', sets: mkSets(`r${idx}`, 3) },
      { id: `b-${idx}`, name: 'Curl Bilanciere', sets: mkSets(`b${idx}`, 32, 35, 10) },
    ]));

    const res30 = computeMuscleVolumeScores(history, db, null, { periodDays: 30, now: NOW });
    expect(res30.periodDays).toBe(30);
    expect(res30.overallScore).toBeGreaterThan(0);
    expect(res30.overallScore).toBeLessThanOrEqual(100);

    const chest = res30.muscles.find(m => m.muscle === 'Petto');
    const back = res30.muscles.find(m => m.muscle === 'Dorso');
    const biceps = res30.muscles.find(m => m.muscle === 'Bicipiti');
    const shoulders = res30.muscles.find(m => m.muscle === 'Spalle');

    expect(chest.avgWeekly).toBeCloseTo(15.9, 1);
    expect(chest.status).toBe('optimal');
    expect(chest.score).toBeGreaterThanOrEqual(90);

    expect(back.status).toBe('low');
    expect(back.score).toBeLessThan(65);

    expect(biceps.status).toBe('excessive');
    expect(biceps.score).toBeLessThan(70);

    expect(shoulders.score).toBe(0);
    expect(shoulders.status).toBe('none');

    const res90 = computeMuscleVolumeScores(history, db, null, { periodDays: 90, now: NOW });
    const res180 = computeMuscleVolumeScores(history, db, null, { periodDays: 180, now: NOW });
    const chest90 = res90.muscles.find(m => m.muscle === 'Petto');
    const chest180 = res180.muscles.find(m => m.muscle === 'Petto');
    expect(chest90.avgWeekly).toBeLessThan(chest.avgWeekly);
    expect(chest180.avgWeekly).toBeLessThan(chest90.avgWeekly);
  });
});
