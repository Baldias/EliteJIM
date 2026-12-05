import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { getAllExercises, EXERCISES_DB } from '../src/data/exercises';
import { useStore, getExercise1RMStats } from '../src/store/useStore';
import {
  cityFromGeocode,
  machineHistory,
  isMachineExercise,
  gymLabel,
  detectGymCity,
  workoutDateKey,
  manualGymLocation,
  resolveManualGymLocation,
  knownGymLocations,
  unlocatedSummary,
  workoutsInDateRange,
} from '../src/utils/gymLocation';
import { calculateSessionScore } from '../src/utils/gamification';

const cityA = { id: 'it:it-25:milano', name: 'Milano', country: 'IT', region: 'IT-25' };
const cityB = { id: 'it:it-25:monza', name: 'Monza', country: 'IT', region: 'IT-25' };
const start = new Date(2026, 9, 29, 10).getTime();
const workout = (id, city, kg = 60) => ({ id, startTime: start - (10 - id) * 86400000, endTime: start, gymLocation: city, exercises: ['Chest Press', 'Panca Piana Bilanciere', 'Spinte Manubri Panca Piana'].map((name, i) => ({ id: i, name, sets: [{ id: i, done: true, kg, reps: 10 }] })) });
const history = [workout(3, cityB, 120), workout(2, cityA, 60), workout(1, null, 200)];
const template = { id: 'tpl', name: 'Test', exercises: history[0].exercises.map(ex => ({ name: ex.name, setsCount: 1 })) };
const original = useStore.getInitialState();
beforeEach(() => useStore.setState({ ...original, history: structuredClone(history), activeWorkout: null, customExercises: [], exerciseOverrides: {}, gymLocationPreferences: { introVersion: 1, capture: true, adaptLoads: true }, gymLocationAliases: {} }, true));
afterEach(() => vi.unstubAllGlobals());

describe('machine-only location comparisons', () => {
  it('distinguishes catalog machines, cables and free/bodyweight exercises', () => {
    for (const name of ['Chest Press', 'Lat Machine Avanti', 'Pushdown Corda', 'Panca Inclinata MultiPower']) expect(isMachineExercise(name, EXERCISES_DB)).toBe(true);
    for (const name of ['Panca Piana Bilanciere', 'Spinte Manubri Panca Piana', 'Dip alla Panca', 'Trazioni alla Sbarra (Pull-up)']) expect(isMachineExercise(name, EXERCISES_DB)).toBe(false);
  });
  it('keeps old machine overrides compatible and allows explicitly changing equipment', () => {
    expect(isMachineExercise('Chest Press', getAllExercises([], { c4: { equipmentType: 'barbell' } }))).toBe(true);
    expect(isMachineExercise('Chest Press', getAllExercises([], { c4: { equipmentType: 'barbell', machineTypeVersion: 1 } }))).toBe(false);
    expect(isMachineExercise('Custom', getAllExercises([{ name: 'Custom', equipmentType: 'machine' }], {}))).toBe(true);
  });
  it('limits machine PRs to the local city, leaving weights and dumbbells global', () => {
    const current = { gymLocation: cityA, machineLocationScoped: true };
    expect(getExercise1RMStats(machineHistory(history, 'Chest Press', EXERCISES_DB, current), 'Chest Press').lastSession.set.kg).toBe(60);
    for (const name of ['Panca Piana Bilanciere', 'Spinte Manubri Panca Piana']) expect(machineHistory(history, name, EXERCISES_DB, current)).toBe(history);
    expect(machineHistory(history, 'Chest Press', EXERCISES_DB, { ...current, machineLocationScoped: false })).toBe(history);
  });
  it('falls back to the generic history while location is missing or the city has no data', () => {
    expect(machineHistory(history, 'Chest Press', EXERCISES_DB, { machineLocationScoped: true })).toBe(history);
    expect(machineHistory(history, 'Chest Press', EXERCISES_DB, { machineLocationScoped: true, gymLocation: { id: 'new' } })).toBe(history);
    const stats = getExercise1RMStats(machineHistory(history, 'Chest Press', EXERCISES_DB, { machineLocationScoped: true, gymLocation: { id: 'new' } }), 'Chest Press');
    expect(stats.lastSession.set.kg).toBe(120);
    expect(stats.allTime.set.kg).toBe(200);
  });
  it('ignores city workouts without completed sets for that machine', () => {
    const pending = { ...workout(4, { id: 'new' }, 90), exercises: workout(4, { id: 'new' }, 90).exercises.map(ex => ({ ...ex, sets: ex.sets.map(s => ({ ...s, done: false })) })) };
    expect(machineHistory([pending, ...history], 'Chest Press', EXERCISES_DB, { machineLocationScoped: true, gymLocation: { id: 'new' } })).toHaveLength(4);
  });
  it('keeps scoring comparisons on the same machine location', () => {
    const current = { ...workout(9, cityB, 80), machineLocationScoped: true, exercises: [workout(9, cityB, 80).exercises[0]] };
    const score = calculateSessionScore(current, history, EXERCISES_DB);
    expect(score.exercisesAnalysis[0].overloaded).toBe(false);
    current.gymLocation = cityA;
    expect(calculateSessionScore(current, history, EXERCISES_DB).exercisesAnalysis[0].overloaded).toBe(true);
    current.gymLocation = { id: 'new', name: 'Nuovo' };
    expect(calculateSessionScore(current, history, EXERCISES_DB).exercisesAnalysis[0].status).not.toBe('new');
  });
});

describe('location capture and prefill', () => {
  it('prefills machines from generic data, then switches to local weights once the city is known', () => {
    useStore.getState().startWorkout(template);
    const session = useStore.getState().activeWorkout;
    expect(session.exercises[0].sets[0].kg).toBe(120);
    expect(session.exercises[1].sets[0].kg).toBe(120);
    useStore.getState().attachWorkoutLocation(session.id, cityA);
    expect(useStore.getState().activeWorkout.exercises[0].sets[0].kg).toBe(60);
    expect(useStore.getState().activeWorkout.exercises[1].sets[0].kg).toBe(120);
  });
  it('does not overwrite typed sets or attach a late result to another session', () => {
    useStore.getState().startWorkout(template);
    const session = useStore.getState().activeWorkout;
    const ex = session.exercises[0];
    useStore.getState().updateActiveWorkoutSet(ex.id, ex.sets[0].id, 'kg', '45');
    useStore.getState().attachWorkoutLocation(session.id + 1, cityA);
    expect(useStore.getState().activeWorkout.gymLocation).toBeUndefined();
    useStore.getState().attachWorkoutLocation(session.id, cityA);
    expect(useStore.getState().activeWorkout.exercises[0].sets[0].kg).toBe('45');
  });
  it('keeps generic data in a new city and replaces untouched prefill when local data exists', () => {
    useStore.getState().startWorkout(template);
    const session = useStore.getState().activeWorkout;
    useStore.getState().attachWorkoutLocation(session.id, { id: 'new', name: 'Nuovo' });
    expect(useStore.getState().activeWorkout.exercises[0].sets[0].kg).toBe(120);
  });
  it('keeps global prefill as a fallback when the user opts in on the first workout', () => {
    useStore.setState({ gymLocationPreferences: { introVersion: 0, capture: false, adaptLoads: false } });
    useStore.getState().startWorkout(template);
    expect(useStore.getState().activeWorkout.exercises[0].sets[0].kg).toBe(120);
    useStore.getState().setGymLocationPreferences({ introVersion: 1, capture: true, adaptLoads: true });
    const session = useStore.getState().activeWorkout;
    expect(session.exercises[0].sets[0].kg).toBe(120);
    useStore.getState().attachWorkoutLocation(session.id, cityA);
    expect(useStore.getState().activeWorkout.exercises[0].sets[0].kg).toBe(60);
  });
  it('preserves existing active-session entries when opting in after an upgrade', () => {
    useStore.setState({ gymLocationPreferences: { introVersion: 0, capture: false, adaptLoads: false } });
    useStore.getState().startWorkout(template);
    const session = { ...useStore.getState().activeWorkout }; delete session.gymIntroFresh;
    useStore.setState({ activeWorkout: session });
    useStore.getState().setGymLocationPreferences({ introVersion: 1, capture: true, adaptLoads: true });
    expect(useStore.getState().activeWorkout.exercises[0].sets[0].kg).toBe(120);
  });
  it('does not persist coordinates even if the provider result contains extra fields', () => {
    useStore.getState().startWorkout(template);
    useStore.getState().attachWorkoutLocation(useStore.getState().activeWorkout.id, { ...cityA, latitude: 45, longitude: 9, address: 'private' });
    expect(useStore.getState().activeWorkout.gymLocation).toEqual(cityA);
  });
  it('tags sessions while keeping global defaults when adaptation is disabled', () => {
    useStore.setState({ gymLocationPreferences: { introVersion: 1, capture: true, adaptLoads: false } });
    useStore.getState().startWorkout(template);
    const session = useStore.getState().activeWorkout;
    useStore.getState().attachWorkoutLocation(session.id, cityA);
    expect(useStore.getState().activeWorkout.exercises[0].sets[0].kg).toBe(120);
    expect(useStore.getState().activeWorkout.gymLocation).toEqual(cityA);
  });
  it('keeps the stored location when saving, and aliases never change IDs or history', () => {
    useStore.getState().startWorkout(template);
    useStore.getState().attachWorkoutLocation(useStore.getState().activeWorkout.id, cityA);
    useStore.getState().finishWorkout();
    useStore.getState().renameGymLocation(cityA.id, '  Palestra Centrale  ');
    expect(useStore.getState().history[0].gymLocation).toEqual(cityA);
    expect(gymLabel(cityA, useStore.getState().gymLocationAliases)).toBe('Palestra Centrale');
    expect(gymLabel(null)).toBe('Località non disponibile');
  });
});

describe('GPS and geocoding privacy and failure handling', () => {
  it('creates stable city identifiers without storing coordinates', () => {
    const location = cityFromGeocode({ countryCode: 'IT', principalSubdivisionCode: 'IT-25', city: 'Milano', locality: 'Quartiere', latitude: 45, longitude: 9 });
    expect(location).toEqual(cityA);
    expect(() => cityFromGeocode({ countryCode: 'IT' })).toThrow();
  });
  it('uses live GPS once per request and returns only city data', async () => {
    const getCurrentPosition = vi.fn(resolve => resolve({ coords: { latitude: 45.46, longitude: 9.18 } }));
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ countryCode: 'IT', principalSubdivisionCode: 'IT-25', city: 'Milano' }) }));
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } }); vi.stubGlobal('fetch', fetch);
    expect(await detectGymCity()).toEqual(cityA);
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toContain('latitude=45.46000');
  });
  it('does not geocode or guess location from IP when permission is denied', async () => {
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (_, reject) => reject({ code: 1 }) } });
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    await expect(detectGymCity()).rejects.toThrow('negato');
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('date-range gym location backfill', () => {
  const mkWorkout = (id, year, month, day, city = null, kg = 60) => {
    const startTime = new Date(year, month - 1, day, 18, 30).getTime();
    return {
      id,
      startTime,
      endTime: startTime + 3600000,
      ...(city ? { gymLocation: city } : {}),
      exercises: [{ id: 1, name: 'Chest Press', sets: [{ id: 1, done: true, kg, reps: 10 }] }],
    };
  };

  it('formats local calendar dates and builds or reuses manual locations', () => {
    expect(workoutDateKey(new Date(2025, 0, 5, 23, 55).getTime())).toBe('2025-01-05');
    expect(workoutDateKey(null)).toBeNull();
    expect(manualGymLocation('   ')).toBeNull();
    expect(manualGymLocation('  Palestra Roma  ')).toEqual({ id: 'manual:palestra roma', name: 'Palestra Roma', region: '', country: '' });

    const known = knownGymLocations([mkWorkout(1, 2026, 9, 1, cityA)], { [cityA.id]: 'Virgin Milano' });
    expect(resolveManualGymLocation('milano', known)).toEqual(cityA);
    expect(resolveManualGymLocation('Virgin Milano', known)).toEqual(cityA);
    expect(resolveManualGymLocation('Torino', known)).toEqual({ id: 'manual:torino', name: 'Torino', region: '', country: '' });
  });

  it('summarizes unlocated workouts and validates inclusive date ranges', () => {
    const items = [
      mkWorkout(10, 2026, 1, 10, null),
      mkWorkout(11, 2026, 2, 15, cityA),
      mkWorkout(12, 2026, 3, 20, null),
    ];
    expect(unlocatedSummary(items)).toEqual({ count: 2, total: 3, firstDate: '2026-01-10', lastDate: '2026-03-20' });
    expect(workoutsInDateRange(items, '2026-03-20', '2026-01-10').valid).toBe(false);
    expect(workoutsInDateRange(items, 'bad', '2026-03-20').valid).toBe(false);

    const onlyUnlocated = workoutsInDateRange(items, '2026-01-10', '2026-03-20', { onlyUnlocated: true });
    expect(onlyUnlocated.valid).toBe(true);
    expect(onlyUnlocated.matched.map(w => w.id)).toEqual([10, 12]);
    expect(onlyUnlocated.skippedLocated).toBe(1);

    const allInRange = workoutsInDateRange(items, '2026-01-10', '2026-03-20', { onlyUnlocated: false });
    expect(allInRange.matched.map(w => w.id)).toEqual([10, 11, 12]);
    expect(allInRange.skippedLocated).toBe(0);
  });

  it('assigns locations by date range, supports overwrite/clear/undo, and feeds machineHistory', () => {
    const items = [
      mkWorkout(104, 2026, 10, 5, cityB, 110),
      mkWorkout(103, 2026, 6, 15, null, 75),
      mkWorkout(102, 2026, 5, 1, cityB, 95),
      mkWorkout(101, 2026, 4, 1, null, 55),
    ];
    useStore.setState({ history: items });

    const res1 = useStore.getState().assignGymLocationByDateRange('2026-04-01', '2026-06-30', cityA, { onlyUnlocated: true });
    expect(res1.updatedCount).toBe(2);

    let updated = useStore.getState().history;
    expect(updated.map(w => w.id)).toEqual([104, 103, 102, 101]);
    expect(updated[1].gymLocation).toEqual(cityA);
    expect(updated[2].gymLocation).toEqual(cityB);
    expect(updated[3].gymLocation).toEqual(cityA);
    expect(updated[1].exercises).toEqual(items[1].exercises);

    // Backfilled sessions immediately scope machineHistory for cityA
    const scopedForA = machineHistory(updated, 'Chest Press', EXERCISES_DB, { gymLocation: cityA, machineLocationScoped: true });
    expect(scopedForA.map(w => w.id)).toEqual([103, 101]);

    // Undo restores the exact previous state (unlocated stays without gymLocation key)
    useStore.getState().restoreGymLocations(res1.previous);
    updated = useStore.getState().history;
    expect(updated[1].gymLocation).toBeUndefined();
    expect(updated[2].gymLocation).toEqual(cityB);
    expect(updated[3].gymLocation).toBeUndefined();

    // Overwrite all workouts in range, then clear them
    const manual = manualGymLocation('Palestra Quartiere');
    const res2 = useStore.getState().assignGymLocationByDateRange('2026-04-01', '2026-06-30', manual, { onlyUnlocated: false });
    expect(res2.updatedCount).toBe(3);
    expect(useStore.getState().history[2].gymLocation).toEqual(manual);

    const res3 = useStore.getState().assignGymLocationByDateRange('2026-05-01', '2026-05-01', null, { onlyUnlocated: false });
    expect(res3.updatedCount).toBe(1);
    expect(useStore.getState().history[2].gymLocation).toBeUndefined();

    // Restoring res2 brings back cityB for id 102 and unlocated for 101 & 103
    useStore.getState().restoreGymLocations(res2.previous);
    expect(useStore.getState().history[1].gymLocation).toBeUndefined();
    expect(useStore.getState().history[2].gymLocation).toEqual(cityB);
    expect(useStore.getState().history[3].gymLocation).toBeUndefined();
  });
});
