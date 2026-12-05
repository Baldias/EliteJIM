import { describe, expect, it } from 'vitest';
import { runAthleteDiagnostics } from '../src/desktop/analytics/diagnostics';

const DAY = 86400000;
const NOW = new Date('2026-12-01T12:00:00Z').getTime();

function w(id, daysAgo, exercises) {
  const startTime = NOW - daysAgo * DAY;
  return {
    id,
    name: 'Sessione',
    startTime,
    endTime: startTime + 3600000,
    exercises,
  };
}

function ex(id, name, setsCount, kg, reps) {
  return {
    id,
    name,
    sets: Array.from({ length: setsCount }, (_, i) => ({
      id: `${id}-s${i}`,
      kg: String(kg),
      reps: String(reps),
      done: true,
      rir: 1,
    })),
  };
}

describe('desktop diagnostics ("Cosa non va")', () => {
  it('returns healthy 100 score on empty history', () => {
    const res = runAthleteDiagnostics({ history: [] }, { now: NOW });
    expect(res.alerts).toEqual([]);
    expect(res.healthScore).toBe(100);
  });

  it('flags plateau, junk volume (>10 sets in session), and push/pull imbalance', () => {
    const history = [
      w('w1', 42, [ex('e1', 'Panca Piana Bilanciere', 6, 80, 8)]),
      w('w2', 30, [ex('e2', 'Panca Piana Bilanciere', 6, 80, 8)]),
      w('w3', 18, [ex('e3', 'Panca Piana Bilanciere', 12, 80, 8)]),
      w('w4', 8, [ex('e4', 'Panca Piana Bilanciere', 6, 80, 8)]),
      w('w5', 4, [ex('e5', 'Panca Piana Bilanciere', 6, 80, 8)]),
    ];
    const res = runAthleteDiagnostics({ history }, { now: NOW });
    const categories = new Set(res.alerts.map(a => a.category));
    expect(categories.has('plateau')).toBe(true);
    expect(categories.has('junk_volume')).toBe(true);
    expect(categories.has('imbalance')).toBe(true);
    expect(res.healthScore).toBeLessThan(100);
  });

  it('flags aggressive cut paired with low overload rate and low protein', () => {
    const history = [
      w('d1', 20, [ex('e1', 'Squat con Bilanciere', 4, 120, 6)]),
      w('d2', 13, [ex('e2', 'Squat con Bilanciere', 4, 115, 5)]),
      w('d3', 6, [ex('e3', 'Squat con Bilanciere', 4, 110, 5)]),
    ];
    const weightLog = [
      { date: '2026-11-05', kg: 82.0 },
      { date: '2026-11-12', kg: 80.9 },
      { date: '2026-11-19', kg: 79.8 },
      { date: '2026-11-26', kg: 78.6 },
    ];
    const foodDiary = {};
    for (let i = 1; i <= 10; i++) {
      const date = `2026-11-${String(i + 10).padStart(2, '0')}`;
      foodDiary[date] = {
        lunch: [{ id: `f-${i}`, grams: 100, food: { per100: { kcal: 1500, protein: 70, carbs: 180, fat: 45 } } }],
      };
    }
    const res = runAthleteDiagnostics({ history, weightLog, foodDiary, bodyweight: 79 }, { now: NOW });
    const nutAlerts = res.alerts.filter(a => a.category === 'nutrition_drift');
    expect(nutAlerts.length).toBeGreaterThanOrEqual(2);
  });

  it('does not raise regression alert after a single off session or after 1 isolated PR spike', () => {
    const singleDipHistory = [
      w('s1', 50, [ex('e1', 'Panca Piana Bilanciere', 4, 80, 8)]),
      w('s2', 38, [ex('e2', 'Panca Piana Bilanciere', 4, 82.5, 8)]),
      w('s3', 26, [ex('e3', 'Panca Piana Bilanciere', 4, 85, 8)]),
      w('s4', 14, [ex('e4', 'Panca Piana Bilanciere', 4, 87.5, 8)]),
      w('s5', 3, [ex('e5', 'Panca Piana Bilanciere', 4, 76, 8)]), // single -13% day
    ];
    const dipRes = runAthleteDiagnostics({ history: singleDipHistory }, { now: NOW });
    expect(dipRes.alerts.filter(a => a.category === 'regression')).toEqual([]);

    const singleSpikeHistory = [
      w('p1', 50, [ex('e1', 'Squat con Bilanciere', 4, 100, 5)]),
      w('p2', 38, [ex('e2', 'Squat con Bilanciere', 4, 100, 5)]),
      w('p3', 26, [ex('e3', 'Squat con Bilanciere', 4, 120, 5)]), // isolated PR spike
      w('p4', 14, [ex('e4', 'Squat con Bilanciere', 4, 100, 5)]),
      w('p5', 3, [ex('e5', 'Squat con Bilanciere', 4, 100, 5)]),
    ];
    const spikeRes = runAthleteDiagnostics({ history: singleSpikeHistory }, { now: NOW });
    expect(spikeRes.alerts.filter(a => a.category === 'regression')).toEqual([]);
  });

  it('flags regression alert when 2+ consecutive sessions decline significantly', () => {
    const decliningHistory = [
      w('c1', 54, [ex('e1', 'Panca Piana Bilanciere', 4, 90, 8)]),
      w('c2', 42, [ex('e2', 'Panca Piana Bilanciere', 4, 90, 8)]),
      w('c3', 30, [ex('e3', 'Panca Piana Bilanciere', 4, 90, 8)]),
      w('c4', 14, [ex('e4', 'Panca Piana Bilanciere', 4, 82.5, 8)]),
      w('c5', 3, [ex('e5', 'Panca Piana Bilanciere', 4, 80, 8)]),
    ];
    const res = runAthleteDiagnostics({ history: decliningHistory }, { now: NOW });
    const regAlerts = res.alerts.filter(a => a.category === 'regression');
    expect(regAlerts.length).toBe(1);
    expect(regAlerts[0].summary).toContain('Media mobile 3 sedute');
  });
});
