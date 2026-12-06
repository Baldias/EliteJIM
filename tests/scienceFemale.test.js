import { beforeEach, describe, expect, it } from 'vitest';
import { EXERCISES_DB } from '../src/data/exercises';
import { getRecommendedExercisesForMuscle, getScienceExerciseMeta } from '../src/data/scienceExercises';
import { createScienceProgram, closeScienceWeek, emptyScienceState, scienceWeekRange } from '../src/utils/scienceV3';
import { SCIENCE_FEMALE_VOLUME_REFERENCES, FEMALE_SCIENCE_VERSION, scienceReference, scienceGrowthStep } from '../src/utils/scienceReferences';
import { scienceSessionSetLimit, SCIENCE_FEMALE_SESSION_SET_LIMIT } from '../src/utils/scienceBalanced';
import { scienceWeeklyGrowthBudget } from '../src/utils/scienceAllocation';
import { computeMuscleFatigue, recoveryHours } from '../src/utils/muscleFatigue';
import {
  FEMALE_MUSCLE_SIZE_ORDER,
  buildSplitTemplates,
  getSplitsForDays,
  muscleExerciseBounds,
  rankExercisesForMuscle,
  splitMusclesForSplit,
} from '../src/utils/splits';
import { useStore } from '../src/store/useStore';

const START = new Date(2026, 10, 16, 0, 0, 0).getTime();
const HOUR = 3600 * 1000;
const original = useStore.getInitialState();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  useStore.setState({ ...original, history: [], scienceState: emptyScienceState() }, true);
});

describe('Female Science V3 physiology & RP/Contreras volume landmarks', () => {
  it('scales female starting volumes by experience (beginner 10 glutes, intermediate 14, advanced 16) and excludes chest/arms by default', () => {
    const beginner = createScienceProgram(
      { gender: 'female', experience: 'beginner', daysPerWeek: 4, minutesPerSession: 60, goal: 'balanced', priorities: [], startDate: START },
      [], EXERCISES_DB, emptyScienceState(), null, START,
    );
    const intermediate = createScienceProgram(
      { gender: 'female', experience: 'intermediate', daysPerWeek: 4, minutesPerSession: 60, goal: 'balanced', priorities: [], startDate: START },
      [], EXERCISES_DB, emptyScienceState(), null, START,
    );
    const advanced = createScienceProgram(
      { gender: 'female', experience: 'advanced', daysPerWeek: 4, minutesPerSession: 60, goal: 'balanced', priorities: [], startDate: START },
      [], EXERCISES_DB, emptyScienceState(), null, START,
    );

    // Beginner starts conservatively at MEV (10 Glutes, 8 Quads, 6 Hamstrings at 0-1 RIR)
    expect(beginner.program.targets).toMatchObject({ Glutei: 10, Quadricipiti: 8, Femorali: 6, Dorso: 8, Spalle: 6 });
    expect(beginner.program.landmarks.Glutei.mavTarget).toBe(16);

    // Intermediate & Advanced scale smoothly into higher volumes
    expect(intermediate.program.targets).toMatchObject({ Glutei: 14, Quadricipiti: 12, Femorali: 10, Dorso: 10, Spalle: 8 });
    expect(advanced.program.targets).toMatchObject({ Glutei: 16, Quadricipiti: 14, Femorali: 12, Dorso: 12, Spalle: 10 });

    // Male-focused upper districts are excluded by default unless opted in
    expect(intermediate.program.targets).not.toHaveProperty('Petto');
    expect(intermediate.program.targets).not.toHaveProperty('Bicipiti');
    expect(intermediate.program.targets).not.toHaveProperty('Tricipiti');

    // Higher female MRV & MAV ceiling on Glutes & Lower Body
    expect(intermediate.program.landmarks.Glutei.mavTarget).toBe(19);
    expect(intermediate.program.ceilings.Glutei).toBe(30); // intermediate: 28 + 2
    expect(scienceReference('Glutei', 'advanced', 'female').mrvEstimate).toBe(32);
    expect(scienceSessionSetLimit({ gender: 'female' })).toBe(SCIENCE_FEMALE_SESSION_SET_LIMIT);
    expect(scienceWeeklyGrowthBudget(intermediate.program, intermediate.profile)).toBeGreaterThanOrEqual(5);
  });

  it('uses a 5:1 accumulation-to-deload mesocycle (6 planned weeks) for women vs 4:1 (5 weeks) for men', () => {
    const male = createScienceProgram(
      { gender: 'male', experience: 'intermediate', daysPerWeek: 4, minutesPerSession: 60, goal: 'balanced', startDate: START },
      [], EXERCISES_DB, emptyScienceState(), null, START,
    );
    let female = createScienceProgram(
      { gender: 'female', experience: 'intermediate', daysPerWeek: 4, minutesPerSession: 60, goal: 'balanced', startDate: START },
      [], EXERCISES_DB, emptyScienceState(), null, START,
    );
    expect(male.program.plannedWeeks).toBe(5);
    expect(female.program.plannedWeeks).toBe(6);

    // Closing week 4 does NOT propose deload yet for women; closing week 5 does
    for (let w = 1; w <= 4; w++) {
      female = closeScienceWeek(female, [], EXERCISES_DB, scienceWeekRange(START, w).end);
    }
    expect(female.program.currentWeek).toBe(5);
    expect(female.program.recommendations.some(r => r.type === 'deload')).toBe(false);

    female = closeScienceWeek(female, [], EXERCISES_DB, scienceWeekRange(START, 5).end);
    expect(female.program.currentWeek).toBe(6);
    expect(female.program.recommendations.some(r => r.type === 'deload' && r.week === 5)).toBe(true);
  });

  it('allows female users to opt into optional districts (Adduttori, Bicipiti, Tricipiti, Petto)', () => {
    const science = createScienceProgram(
      {
        gender: 'female',
        experience: 'beginner',
        daysPerWeek: 5,
        minutesPerSession: 60,
        goal: 'balanced',
        optionalMuscles: ['Adduttori', 'Bicipiti'],
        startDate: START,
      },
      [],
      EXERCISES_DB,
      emptyScienceState(),
      null,
      START,
    );
    expect(science.program.targets.Adduttori).toBe(SCIENCE_FEMALE_VOLUME_REFERENCES.Adduttori.mev);
    expect(science.program.targets.Bicipiti).toBe(SCIENCE_FEMALE_VOLUME_REFERENCES.Bicipiti.mev);
    expect(science.program.targets).not.toHaveProperty('Petto');
    expect(science.program.targets).not.toHaveProperty('Tricipiti');
  });

  it('never cuts Glutei, Quadricipiti or Femorali before Polpacci/Addome/Spalle on tight female schedules', () => {
    const science = createScienceProgram(
      { gender: 'female', experience: 'intermediate', daysPerWeek: 2, minutesPerSession: 60, goal: 'balanced', startDate: START },
      [],
      EXERCISES_DB,
      emptyScienceState(),
      null,
      START,
    );
    const t = science.program.targets;
    expect(Object.values(t).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(48);
    expect(t.Glutei).toBeGreaterThanOrEqual(10);
    expect(t.Quadricipiti).toBeGreaterThanOrEqual(8);
    expect(t.Femorali).toBeGreaterThanOrEqual(6);
  });

  it('allows faster weekly progression step (+3/+4) on female lower-body districts', () => {
    const science = createScienceProgram(
      { gender: 'female', experience: 'advanced', daysPerWeek: 5, minutesPerSession: 60, goal: 'specialization', priorities: ['Glutei'], startDate: START },
      [],
      EXERCISES_DB,
      emptyScienceState(),
      null,
      START,
    );
    // Start 14 -> mavTarget 24 over 4 accumulation steps (W1..W5) = +3/week
    expect(scienceGrowthStep(science.program, 'Glutei', true, 'female')).toBe(3);
    expect(scienceGrowthStep(science.program, 'Glutei', false, 'female')).toBe(3);
  });

  it('migrates an existing legacy female Science V3 program cleanly without touching XP or history', () => {
    const oldFemale = createScienceProgram(
      { gender: 'female', experience: 'intermediate', daysPerWeek: 4, minutesPerSession: 60, goal: 'balanced', startDate: START },
      [],
      EXERCISES_DB,
      emptyScienceState(),
      null,
      START,
    );
    oldFemale.program.femaleScienceVersion = null;
    oldFemale.program.targets = { Petto: 12, Bicipiti: 14, Glutei: 4, Quadricipiti: 12, Femorali: 10, Dorso: 14, Spalle: 16, Polpacci: 12, Addome: 16 };
    oldFemale.program.initialTargets = { ...oldFemale.program.targets };
    useStore.setState({ scienceState: oldFemale, userXP: 999 });

    useStore.getState().adoptFemaleSciencePolicy(START);
    const updated = useStore.getState().scienceState;
    expect(updated.program.femaleScienceVersion).toBe(FEMALE_SCIENCE_VERSION);
    expect(updated.program.targets.Glutei).toBe(14);
    expect(updated.program.plannedWeeks).toBe(6);
    expect(updated.program.targets).not.toHaveProperty('Petto');
    expect(updated.program.targets).not.toHaveProperty('Bicipiti');
    expect(useStore.getState().userXP).toBe(999);
  });
});

describe('Female fatigue & recovery physiology', () => {
  it('models faster peripheral clearance and higher per-session glute dose tolerance for women', () => {
    expect(recoveryHours('gluteal', 6, 'female')).toBeLessThan(recoveryHours('gluteal', 6, 'male'));
    const history = [{
      id: 'w1',
      startTime: START - 30 * HOUR,
      endTime: START - 29 * HOUR,
      exercises: [
        { id: 1, name: 'Hip Thrust', sets: Array.from({ length: 6 }, (_, i) => ({ id: i, kg: 90, reps: 10, done: true })) },
      ],
    }];
    const maleFatigue = computeMuscleFatigue(history, EXERCISES_DB, START, { gender: 'male' }).find(m => m.muscle === 'gluteal');
    const femaleFatigue = computeMuscleFatigue(history, EXERCISES_DB, START, { gender: 'female' }).find(m => m.muscle === 'gluteal');

    expect(femaleFatigue.fatigue).toBeLessThan(maleFatigue.fatigue);
    expect(femaleFatigue.readyInHours).toBeLessThan(maleFatigue.readyInHours);
  });
});

describe('Female splits, Smart Sequencing & Jeff Nippard S+/S exercise recommendations', () => {
  it('provides dedicated lower-body focused splits and mandatory Glutei bounds for women', () => {
    const femaleSplits4 = getSplitsForDays(4, 'female');
    expect(femaleSplits4[0].id).toBe('f-3l1u-4');
    expect(femaleSplits4[0].days.filter(d => d.muscles.includes('Glutei'))).toHaveLength(3);

    expect(muscleExerciseBounds('Glutei', 'female')).toEqual({ min: 2, max: 5 });
    expect(muscleExerciseBounds('Petto', 'female')).toEqual({ min: 0, max: 3 });
    expect(muscleExerciseBounds('Bicipiti', 'female')).toEqual({ min: 0, max: 3 });
  });

  it('ranks Jeff Nippard S+/S exercises first and returns balanced biomechanical recommendations', () => {
    const glutesRanked = rankExercisesForMuscle('Glutei', EXERCISES_DB, [], { gender: 'female', preferScience: true });
    expect(glutesRanked[0].scienceTier).toBe('S+');

    const hamsRanked = rankExercisesForMuscle('Femorali', EXERCISES_DB, [], { gender: 'male', preferScience: true });
    expect(['Leg Curl Seduto', 'Stacchi Rumeni (RDL)']).toContain(hamsRanked[0].name);
    expect(hamsRanked[0].scienceTier).toBe('S+');

    const chestRanked = rankExercisesForMuscle('Petto', EXERCISES_DB, [], { gender: 'male', preferScience: true });
    expect(chestRanked[0].scienceTier).toBe('S+');

    const gluteRecs = getRecommendedExercisesForMuscle('Glutei', EXERCISES_DB, { gender: 'female', count: 3 });
    expect(gluteRecs).toHaveLength(3);
    // Covers distinct roles (stretch + isolation/abduction + shortened)
    const roles = new Set(gluteRecs.map(name => getScienceExerciseMeta(name, 'female')?.role));
    expect(roles.size).toBe(3);

    // Female shoulders prioritize lateral/rear delts over heavy overhead press
    const shoulderRecs = getRecommendedExercisesForMuscle('Spalle', EXERCISES_DB, { gender: 'female', count: 2 });
    expect(shoulderRecs).toContain('Alzate Laterali ai Cavi');
  });

  it('orders Glutei FIRST before Quadricipiti (Smart Sequencing) in female templates', () => {
    const split = getSplitsForDays(4, 'female')[0];
    const active = splitMusclesForSplit(split, 'female', ['Glutei', 'Quadricipiti', 'Femorali', 'Dorso', 'Spalle', 'Addome']);
    expect(active).not.toContain('Petto');
    expect(active).not.toContain('Bicipiti');

    const selectedByMuscle = Object.fromEntries(
      active.map(m => [m, getRecommendedExercisesForMuscle(m, EXERCISES_DB, { gender: 'female', count: m === 'Glutei' ? 4 : 2 })])
    );
    const built = buildSplitTemplates({ split, selectedByMuscle, allExercises: EXERCISES_DB, scienceSync: true, gender: 'female', now: START });

    const lowerA = built[0];
    const muscleOrder = lowerA.exercises.map(e => FEMALE_MUSCLE_SIZE_ORDER.indexOf(e.muscle));
    expect(muscleOrder).toEqual([...muscleOrder].sort((a, b) => a - b));
    expect(lowerA.exercises[0].muscle).toBe('Glutei');
    expect(built.every(t => t.scienceSync)).toBe(true);
  });
});
