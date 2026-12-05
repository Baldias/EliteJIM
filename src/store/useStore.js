import { machineHistory, isMachineExercise, applyGymLocationToHistory, restoreGymLocationsInHistory } from '../utils/gymLocation';
import { WORKOUT_AUTO_FINISH_MS } from '../utils/workoutInactivity';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { calculateSessionScore, recalculateTotalXpFromHistory, calculateWeeklyStreak } from '../utils/gamification';
import { EXERCISES_DB, EQUIPMENT_TYPES, getAllExercises, normalizeName } from '../data/exercises';
import { parseNonNegativeInt } from '../utils/number';
import { estimate1RM, resolveBodyweight } from '../utils/oneRepMax';
import { DEFAULT_NUTRITION_GOALS } from '../utils/nutrition';
import { emptyScienceState, captureScienceExercises } from '../utils/scienceV3';
import { acknowledgeTrainingReminder, emptyTrainingReminder, isTrainingRecovery } from '../utils/trainingReminder';
import { hasLegacyScience } from '../utils/scienceV3';
import { scienceScoringReport } from '../utils/scienceMigration';
import { scienceTrackingEnabled } from '../utils/scienceEvolution';
import { SCIENCE_GLOWS, THEMES, THEME_SELECTION_VERSION, themePreferences } from '../utils/theme';
import { scienceActions } from './scienceStore';
import { existingFeaturePreferences } from '../utils/featurePreferences';

const MAX_RECENT_FOODS = 40;
import { IS_DEMO, STORAGE_KEY, getAppStorage } from '../demo/demoMode';
import { buildDemoState } from '../demo/demoData';
import { applyNoteImport, getExerciseNote, moveNote, resolveExerciseNotes, setNote, stripTemplateNotes } from '../utils/exerciseNotes';
import { withSessionNote } from '../utils/sessionNote';
import { resolveDynamicTemplate } from '../utils/splits';

// Only completed sets are real performances: skipped sets keep the values
// pre-filled from the previous session and must not count as "last" or PR.
const completedSets = (exercise) => (exercise?.sets || []).filter(s => s.done);

// Most recent session (history is newest first) where the exercise has completed sets.
// `bodyweightLoad` is the bodyweight moved by the exercise (see getBodyweightLoad).
export const findLastBest1RMSet = (history, exerciseName, bodyweightLoad = 0) => {
  if (!exerciseName || !history || history.length === 0) return null;
  const norm = normalizeName(exerciseName);
  for (const w of history) {
    const pastEx = w.exercises?.find(e => normalizeName(e.name) === norm);
    const doneSets = completedSets(pastEx);
    if (doneSets.length > 0) {
      let maxSet = null;
      let max1RM = -1;
      for (const s of doneSets) {
        const rm = estimate1RM(s.kg, s.reps, bodyweightLoad);
        if (rm > max1RM) {
          max1RM = rm;
          maxSet = s;
        }
      }
      if (!maxSet) maxSet = doneSets[doneSets.length - 1];
      return {
        set: maxSet,
        max1RM: max1RM > 0 ? parseFloat(max1RM.toFixed(1)) : 0,
        notes: pastEx.notes || ''
      };
    }
  }
  return null;
};

export const findAllTimeBest1RMSet = (history, exerciseName, bodyweightLoad = 0) => {
  if (!exerciseName || !history || history.length === 0) return null;
  const norm = normalizeName(exerciseName);
  let allTimeMaxSet = null;
  let allTimeMax1RM = -1;
  let allTimeNotes = '';

  for (const w of history) {
    const pastEx = w.exercises?.find(e => normalizeName(e.name) === norm);
    for (const s of completedSets(pastEx)) {
      const rm = estimate1RM(s.kg, s.reps, bodyweightLoad);
      if (rm > allTimeMax1RM) {
        allTimeMax1RM = rm;
        allTimeMaxSet = s;
        allTimeNotes = pastEx.notes || '';
      }
    }
  }

  if (!allTimeMaxSet || allTimeMax1RM <= 0) return null;
  return {
    set: allTimeMaxSet,
    max1RM: parseFloat(allTimeMax1RM.toFixed(1)),
    notes: allTimeNotes
  };
};

export const getExercise1RMStats = (history, exerciseName, bodyweightLoad = 0) => {
  const lastSession = findLastBest1RMSet(history, exerciseName, bodyweightLoad);
  const allTime = findAllTimeBest1RMSet(history, exerciseName, bodyweightLoad);
  return { lastSession, allTime };
};

export const useStore = create(
  persist(
    (set, get) => ({
      // Array of predefined templates
      templates: [
        {
          id: 'tpl-1',
          name: 'Spinta (Petto/Spalle/Tricipiti)',
          exercises: [
            { name: 'Panca Piana Bilanciere', setsCount: 3, targetReps: '8-10', restTime: 90 },
            { name: 'Military Press', setsCount: 3, targetReps: '8-10', restTime: 90 },
            { name: 'Alzate Laterali Manubri', setsCount: 3, targetReps: '12-15', restTime: 60 },
            { name: 'Pushdown Tricipiti ai Cavi', setsCount: 3, targetReps: '12-15', restTime: 60 }
          ]
        },
        {
          id: 'tpl-2',
          name: 'Trazione (Dorso/Bicipiti)',
          exercises: [
            { name: 'Trazioni alla Sbarra (Pull-up)', setsCount: 3, targetReps: '6-8', restTime: 120 },
            { name: 'Rematore con Bilanciere', setsCount: 3, targetReps: '8-10', restTime: 90 },
            { name: 'Pulley Basso', setsCount: 3, targetReps: '10-12', restTime: 90 },
            { name: 'Curl Bilanciere', setsCount: 3, targetReps: '10-12', restTime: 60 }
          ]
        },
        {
          id: 'tpl-3',
          name: 'Leg Day (Quadricipiti & Femorali)',
          exercises: [
            { name: 'Squat con Bilanciere', setsCount: 3, targetReps: '6-8', restTime: 120 },
            { name: 'Leg Extension', setsCount: 3, targetReps: '12-15', restTime: 60 },
            { name: 'Leg Curl', setsCount: 3, targetReps: '12-15', restTime: 60 },
            { name: 'Calf Raise Seduto', setsCount: 3, targetReps: '15-20', restTime: 60 }
          ]
        }
      ],
      archivedTemplates: [],
      // Array of completed workouts
      history: [],
      // One note per exercise (normalized name -> text), shared by every plan and session
      exerciseNotes: {},
      setExerciseNote: (name, note) => set(state => ({ exerciseNotes: setNote(state.exerciseNotes, name, note) })),
      // Array of custom exercises created by user
      customExercises: [],
      // Map of overrides for default DB exercises: { [id]: { name, category, secondaryCategories, equipmentType } }
      exerciseOverrides: {},
      gymLocationPreferences: { introVersion: 0, capture: false, adaptLoads: false },
      gymLocationAliases: {},
      setGymLocationPreferences: changes => set(state => {
        const firstChoice = !state.gymLocationPreferences?.introVersion;
        const db = getAllExercises(state.customExercises, state.exerciseOverrides);
        const activeWorkout = firstChoice && changes.adaptLoads && state.activeWorkout ? { ...state.activeWorkout, machineLocationScoped: true, exercises: state.activeWorkout.exercises.map(ex => !state.activeWorkout.gymIntroFresh || state.activeWorkout.lastActivityAt > state.activeWorkout.startTime + 10 || !isMachineExercise(ex.name, db) ? ex : { ...ex, sets: ex.sets.map(s => s.done || (s.kg === '' && s.reps === '') ? s : { ...s, genericPrefill: true }) }) } : state.activeWorkout;
        return { gymLocationPreferences: { ...state.gymLocationPreferences, ...changes }, activeWorkout };
      }),
      renameGymLocation: (id, name) => set(state => ({ gymLocationAliases: { ...state.gymLocationAliases, [id]: name.trim().slice(0, 80) } })),
      assignGymLocationByDateRange: (fromDate, toDate, location, options = {}) => {
        let result = { updatedCount: 0, previous: [] };
        set(state => {
          const applied = applyGymLocationToHistory(state.history, fromDate, toDate, location, options);
          if (applied.updatedCount === 0) return state;
          result = { updatedCount: applied.updatedCount, previous: applied.previous };
          return { history: applied.history };
        });
        return result;
      },
      restoreGymLocations: (previous = []) => set(state => (
        previous?.length ? { history: restoreGymLocationsInHistory(state.history, previous) } : state
      )),
      attachWorkoutLocation: (workoutId, location) => set(state => {
        const workout = state.activeWorkout;
        if (!workout || workout.id !== workoutId || !state.gymLocationPreferences.capture) return state;
        if (!location?.id || !location?.name) return state;
        const city = { id: location.id, name: location.name, region: location.region || '', country: location.country || '' };
        const context = { ...workout, gymLocation: city, machineLocationScoped: Boolean(workout.machineLocationScoped) };
        const db = getAllExercises(state.customExercises, state.exerciseOverrides);
        const exercises = workout.exercises.map(ex => {
          if (!context.machineLocationScoped || !isMachineExercise(ex.name, db)) return ex;
          const past = machineHistory(state.history, ex.name, db, context).find(w => w.exercises.some(e => normalizeName(e.name) === normalizeName(ex.name) && e.sets.some(s => s.done && !s.isDropset)));
          const sets = past?.exercises.find(e => normalizeName(e.name) === normalizeName(ex.name))?.sets.filter(s => s.done && !s.isDropset) || [];
          return { ...ex, sets: ex.sets.map((s, i) => {
            if (s.done || (!s.genericPrefill && (s.kg !== '' || s.reps !== ''))) return s;
            const { genericPrefill: _GENERIC_PREFILL, ...rest } = s;
            const source = sets[i] || sets.at(-1);
            return source ? { ...rest, kg: source.kg || '', reps: source.reps || '' } : rest;
          }) };
        });
        return { activeWorkout: { ...context, exercises } };
      }),
      // Currently active workout session
      activeWorkout: null,
      // Saved science assessment report
      scienceReport: null,
      scienceState: emptyScienceState(),
      ...scienceActions(set),
      // User bodyweight in kg (null = not set): used for the 1RM of pull-ups, dips, push-ups
      bodyweight: null,
      // Persistent rest timer end timestamp
      globalRestEndTime: null,

      // --- Diario (peso & alimentazione) ---
      // [{ date: 'YYYY-MM-DD', kg }] ordinato per data crescente
      weightLog: [],
      // { 'YYYY-MM-DD': { breakfast: [entry], lunch: [], dinner: [], snacks: [] } }
      // entry = { id, food: { name, brand, per100, servingSize, servingLabel, ... }, grams }
      foodDiary: {},
      nutritionGoals: DEFAULT_NUTRITION_GOALS,
      recentFoods: [],
      customFoods: [],
      // Test iniziale del Diario: completedAt = piano calcolato,
      // postponedAt = "più tardi" (non si riapre da solo), cardHidden = invito nascosto
      dietSetup: { completedAt: null, postponedAt: null, cardHidden: false },

      // --- Gamification State ---
      userXP: 0,
      muscleXP: {}, // Track XP per muscle group
      currentStreak: 0,
      highestStreak: 0,
      lastWorkoutDate: null,
      recapData: null,
      releaseNotesSeen: '',
      dismissReleaseNotes: (version) => set({ releaseNotesSeen: version }),
      theme: 'science-v3',
      themeChosen: false,
      themeChoiceVersion: 0,
      scienceGlow: 'gold',
      // Language picked in the Profile; null follows the browser language
      language: null,
      setLanguage: (language) => set({ language }),
      chooseTheme: (theme, glow = get().scienceGlow) => { if (THEMES.includes(theme)) set({ theme, themeChosen: true, themeChoiceVersion: THEME_SELECTION_VERSION, scienceGlow: SCIENCE_GLOWS.some(g => g.id === glow) ? glow : get().scienceGlow }); },
      trainingReminder: emptyTrainingReminder(),
      acknowledgeTrainingReminder: (now = Date.now()) => set(state => {
        const next = acknowledgeTrainingReminder(state.trainingReminder, state.activeWorkout, now, isTrainingRecovery(state));
        return next === state.trainingReminder ? state : { trainingReminder:next };
      }),
      showScience: false,
      showDiary: false,
      // Per-set RIR 0/1 selector during workouts (Scienza always records RIR)
      showRirSelector: true,
      // Optional "+ Drop" button in the workout (off by default)
      showDropsets: false,
      // --- Backup & Storage State ---
      autoBackupEnabled: true,
      autoBackupFrequency: 'after_workout', // 'after_workout' | 'weekly' | 'monthly'
      lastBackupDate: null,
      dismissedBackupReminderUntil: null,
      isStoragePersisted: false,
      desktopPins: [],

      // Demo link: fake history in place of the empty defaults (see demo/demoMode.js)
      ...(IS_DEMO ? buildDemoState() : {}),

      // --- Desktop ↔ Mobile Pinned Bridge ---
      toggleDesktopPin: (pin) => set((state) => {
        if (!pin?.id) return state;
        const prev = state.desktopPins || [];
        if (prev.some(p => p.id === pin.id)) {
          return { desktopPins: prev.filter(p => p.id !== pin.id) };
        }
        const entry = {
          id: String(pin.id),
          kind: pin.kind || 'note',
          categoryLabel: String(pin.categoryLabel || 'Pinned'),
          title: String(pin.title || '').trim(),
          value: pin.value != null ? String(pin.value) : null,
          detail: String(pin.detail || '').trim(),
          action: pin.action ? String(pin.action).trim() : null,
          metrics: Array.isArray(pin.metrics) ? pin.metrics.slice(0, 2) : [],
          pinnedAt: Date.now(),
        };
        if (!entry.title) return state;
        return { desktopPins: [entry, ...prev].slice(0, 12) };
      }),
      addDesktopNotePin: ({ title, detail = '' }) => set((state) => {
        const cleanTitle = String(title || '').trim();
        if (!cleanTitle) return state;
        const entry = {
          id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'note',
          categoryLabel: 'Promemoria',
          title: cleanTitle,
          value: null,
          detail: String(detail || '').trim(),
          action: null,
          metrics: [],
          pinnedAt: Date.now(),
        };
        return { desktopPins: [entry, ...(state.desktopPins || [])].slice(0, 12) };
      }),
      removeDesktopPin: (id) => set((state) => ({
        desktopPins: (state.desktopPins || []).filter(p => p.id !== id),
      })),

      // --- Backup & Storage Actions ---
      setAutoBackupSettings: (settings) => set((state) => ({ ...state, ...settings })),
      recordBackupExported: () => set({ lastBackupDate: Date.now(), dismissedBackupReminderUntil: null }),
      setStoragePersisted: (isPersisted) => set({ isStoragePersisted: isPersisted }),
      snoozeBackupReminder: (hours = 24) => set({ dismissedBackupReminderUntil: Date.now() + (hours * 60 * 60 * 1000) }),

      setBodyweight: (kg) => {
        const value = parseFloat(kg);
        set({ bodyweight: value > 0 ? Math.round(value * 10) / 10 : null });
      },

      // --- Diario Actions ---
      // Registra (o sostituisce) il peso di un giorno; il peso più recente
      // diventa anche il peso corporeo usato per il 1RM a corpo libero.
      addWeightEntry: (date, kg) => {
        const value = Math.round(parseFloat(kg) * 10) / 10;
        if (!date || !(value > 0)) return;
        set((state) => {
          const weightLog = [...(state.weightLog || []).filter(e => e.date !== date), { date, kg: value }]
            .sort((a, b) => a.date.localeCompare(b.date));
          return { weightLog, bodyweight: weightLog[weightLog.length - 1].kg };
        });
      },
      deleteWeightEntry: (date) => {
        set((state) => {
          const weightLog = (state.weightLog || []).filter(e => e.date !== date);
          const latest = weightLog[weightLog.length - 1];
          return { weightLog, ...(latest ? { bodyweight: latest.kg } : {}) };
        });
      },
      // Restituisce l'id della voce creata (serve per l'annullamento)
      addFoodEntry: (date, meal, food, grams) => {
        const g = parseFloat(grams);
        if (!date || !meal || !food || !(g > 0)) return null;
        const cleanFood = { ...food };
        delete cleanFood.lastGrams;
        const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, food: cleanFood, grams: g };
        set((state) => {
          const day = state.foodDiary?.[date] || {};
          const recentFoods = food.source === 'quick'
            ? state.recentFoods
            : [{ ...cleanFood, lastGrams: g }, ...(state.recentFoods || []).filter(f => f.id !== food.id)].slice(0, MAX_RECENT_FOODS);
          return {
            foodDiary: { ...state.foodDiary, [date]: { ...day, [meal]: [...(day[meal] || []), entry] } },
            recentFoods
          };
        });
        return entry.id;
      },
      // Aggiorna grammi e/o pasto di una voce già registrata
      updateFoodEntry: (date, meal, entryId, { grams, meal: newMeal }) => {
        set((state) => {
          const day = state.foodDiary?.[date];
          const entry = day?.[meal]?.find(e => e.id === entryId);
          if (!entry) return state;
          const updated = { ...entry, grams: parseFloat(grams) > 0 ? parseFloat(grams) : entry.grams };
          const target = newMeal || meal;
          const nextDay = { ...day };
          if (target === meal) {
            nextDay[meal] = day[meal].map(e => (e.id === entryId ? updated : e));
          } else {
            nextDay[meal] = day[meal].filter(e => e.id !== entryId);
            nextDay[target] = [...(day[target] || []), updated];
          }
          return { foodDiary: { ...state.foodDiary, [date]: nextDay } };
        });
      },
      deleteFoodEntry: (date, meal, entryId) => {
        set((state) => {
          const day = state.foodDiary?.[date];
          if (!day?.[meal]) return state;
          return { foodDiary: { ...state.foodDiary, [date]: { ...day, [meal]: day[meal].filter(e => e.id !== entryId) } } };
        });
      },
      // Rimette una voce appena eliminata nella stessa posizione (per "Annulla")
      restoreFoodEntry: (date, meal, entry, index) => {
        set((state) => {
          const day = state.foodDiary?.[date] || {};
          const list = [...(day[meal] || [])];
          list.splice(Math.min(Math.max(0, index), list.length), 0, entry);
          return { foodDiary: { ...state.foodDiary, [date]: { ...day, [meal]: list } } };
        });
      },
      copyMeal: (fromDate, toDate, meal) => {
        set((state) => {
          const source = state.foodDiary?.[fromDate]?.[meal] || [];
          if (source.length === 0) return state;
          const day = state.foodDiary?.[toDate] || {};
          const copies = source.map((e, i) => ({ ...e, id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}` }));
          return { foodDiary: { ...state.foodDiary, [toDate]: { ...day, [meal]: [...(day[meal] || []), ...copies] } } };
        });
      },
      setNutritionGoals: (goals) => set((state) => ({ nutritionGoals: { ...DEFAULT_NUTRITION_GOALS, ...state.nutritionGoals, ...goals } })),
      // Salva il piano del test; il peso indicato diventa la pesata di oggi
      // se per oggi non ce n'è già una
      completeDietSetup: (goals, { date, kg } = {}) => {
        set((state) => ({
          nutritionGoals: { ...DEFAULT_NUTRITION_GOALS, ...state.nutritionGoals, ...goals },
          dietSetup: { ...state.dietSetup, completedAt: Date.now(), cardHidden: false },
        }));
        if (date && kg > 0 && !(get().weightLog || []).some(e => e.date === date)) get().addWeightEntry(date, kg);
      },
      postponeDietSetup: () => set((state) => ({ dietSetup: { ...state.dietSetup, postponedAt: Date.now() } })),
      hideDietSetupCard: () => set((state) => ({ dietSetup: { ...state.dietSetup, cardHidden: true } })),
      // Aggiunge o aggiorna un alimento creato (anche un pasto composto);
      // la copia tra i recenti si aggiorna, con la porzione nuova per i pasti
      addCustomFood: (food) => set((state) => ({
        customFoods: [food, ...(state.customFoods || []).filter(f => f.id !== food.id)],
        recentFoods: (state.recentFoods || []).map(f => (f.id === food.id
          ? { ...food, lastGrams: food.source === 'recipe' && food.servingSize ? food.servingSize : f.lastGrams }
          : f)),
      })),
      deleteCustomFood: (foodId) => set((state) => ({
        customFoods: (state.customFoods || []).filter(f => f.id !== foodId),
        recentFoods: (state.recentFoods || []).filter(f => f.id !== foodId)
      })),

      // --- Gamification Actions ---
      clearRecapData: () => set({ recapData: null }),
      syncGamificationWithHistory: () => {
        set((state) => {
          const allKnown = getAllExercises(state.customExercises, state.exerciseOverrides);
          const { userXP, muscleXP, currentStreak, highestStreak } = recalculateTotalXpFromHistory(state.history, allKnown, resolveBodyweight(state));
          return { userXP, muscleXP, currentStreak, highestStreak };
        });
      },

      // --- Rest Timer Actions ---
      setGlobalRestEndTime: (timestamp) => set({ globalRestEndTime: timestamp }),
      clearGlobalRestTimer: () => set({ globalRestEndTime: null }),

      // --- Science Actions ---
      saveScienceReport: (report) => set({ scienceReport: report }),
      startScienceMesocycle: (startDateTimestamp) => set(state => {
        if (!state.scienceReport) return state;
        const start = startDateTimestamp || Date.now();
        return {
          scienceReport: {
            ...state.scienceReport,
            status: 'active',
            startDate: start,
            currentWeek: 1,
            currentWeekStartDate: start,
            weekHistory: state.scienceReport.weekHistory || {}
          }
        };
      }),
      completeScienceMesocycle: () => set(state => {
        if (!state.scienceReport) return state;
        return {
          scienceReport: {
            ...state.scienceReport,
            status: 'completed'
          }
        };
      }),
      toggleScience: () => set((state) => ({ showScience: !state.showScience })),
      toggleDiary: () => set((state) => ({ showDiary: !state.showDiary })),
      toggleRirSelector: () => set((state) => ({ showRirSelector: !(state.showRirSelector ?? true) })),
      toggleDropsets: () => set((state) => ({ showDropsets: !state.showDropsets })),
      
      // --- Exercise Management Actions ---
      // Adds several custom exercises at once (e.g. from a JSON import), skipping names already in the DB.
      addCustomExercises: (exercises) => {
        const state = get();
        const known = new Set(getAllExercises(state.customExercises, state.exerciseOverrides).map(ex => normalizeName(ex.name)));
        const stamp = Date.now();
        const added = [];
        (exercises || []).forEach((ex, idx) => {
          const name = (ex?.name || '').trim();
          const norm = normalizeName(name);
          if (!name || !ex.category || known.has(norm)) return;
          known.add(norm);
          added.push({
            name,
            category: ex.category,
            secondaryCategories: (ex.secondaryCategories || []).filter(c => c !== ex.category),
            equipmentType: ex.equipmentType || EQUIPMENT_TYPES.BARBELL,
            id: `custom-${stamp}-${idx}`,
            isCustom: true
          });
        });
        if (added.length) set({ customExercises: [...(state.customExercises || []), ...added] });
        return added.length;
      },
      addCustomExercise: (exercise) =>
        set((state) => ({ customExercises: [...(state.customExercises || []), { ...exercise, id: `custom-${Date.now()}`, isCustom: true }] })),

      removeCustomExercise: (id) =>
        set((state) => ({ customExercises: (state.customExercises || []).filter((ex) => ex.id !== id) })),

      updateExercise: ({ id, name, category, secondaryCategories = [], equipmentType, updateHistoryAndTemplates = true }) => {
        set((state) => {
          const customExercises = state.customExercises || [];
          const exerciseOverrides = state.exerciseOverrides || {};
          const currentAll = getAllExercises(customExercises, exerciseOverrides);
          const currentEx = currentAll.find(e => e.id === id);
          if (!currentEx) return state;

          const oldName = currentEx.name;
          const newName = (name || '').trim();
          const cleanSecondary = (secondaryCategories || []).filter(c => c && c !== category);

          let nextCustom = customExercises;
          let nextOverrides = { ...exerciseOverrides };

          if (currentEx.isCustom || String(id).startsWith('custom-')) {
            nextCustom = customExercises.map(ex => {
              if (ex.id === id) {
                return {
                  ...ex,
                  name: newName || ex.name,
                  category,
                  secondaryCategories: cleanSecondary,
                  equipmentType, machineTypeVersion: 1
                };
              }
              return ex;
            });
          } else {
            // Default exercise from EXERCISES_DB
            nextOverrides[id] = {
              name: newName || currentEx.name,
              category,
              secondaryCategories: cleanSecondary,
              equipmentType, machineTypeVersion: 1
            };
          }

          let nextTemplates = state.templates;
          let nextHistory = state.history;
          let nextActiveWorkout = state.activeWorkout;

          // Propagate rename to templates, history and active session
          if (updateHistoryAndTemplates && oldName && newName && normalizeName(oldName) !== normalizeName(newName)) {
            const oldNorm = normalizeName(oldName);

            nextTemplates = state.templates.map(tpl => ({
              ...tpl,
              exercises: (tpl.exercises || []).map(ex => {
                if (normalizeName(ex.name) === oldNorm) {
                  return { ...ex, name: newName };
                }
                return ex;
              })
            }));

            nextHistory = state.history.map(w => ({
              ...w,
              exercises: (w.exercises || []).map(ex => {
                if (normalizeName(ex.name) === oldNorm) {
                  return { ...ex, name: newName };
                }
                return ex;
              })
            }));

            if (nextActiveWorkout && nextActiveWorkout.exercises) {
              nextActiveWorkout = {
                ...nextActiveWorkout,
                exercises: nextActiveWorkout.exercises.map(ex => {
                  if (normalizeName(ex.name) === oldNorm) {
                    return { ...ex, name: newName };
                  }
                  return ex;
                })
              };
            }
          }

          const updatedAllExercises = getAllExercises(nextCustom, nextOverrides);
          const { userXP, muscleXP, currentStreak, highestStreak } = recalculateTotalXpFromHistory(nextHistory, updatedAllExercises, resolveBodyweight(state));

          return {
            customExercises: nextCustom,
            exerciseOverrides: nextOverrides,
            templates: nextTemplates,
            history: nextHistory,
            exerciseNotes: moveNote(state.exerciseNotes, oldName, newName),
            activeWorkout: nextActiveWorkout,
            userXP,
            muscleXP,
            currentStreak,
            highestStreak
          };
        });
      },

      resetExerciseToDefault: (id, updateHistoryAndTemplates = true) => {
        set((state) => {
          const exerciseOverrides = state.exerciseOverrides || {};
          if (!exerciseOverrides[id]) return state;

          const defaultEx = EXERCISES_DB.find(e => e.id === id);
          if (!defaultEx) return state;

          const currentOverride = exerciseOverrides[id];
          const oldName = currentOverride.name || defaultEx.name;
          const defaultName = defaultEx.name;

          const nextOverrides = { ...exerciseOverrides };
          delete nextOverrides[id];

          let nextTemplates = state.templates;
          let nextHistory = state.history;
          let nextActiveWorkout = state.activeWorkout;

          if (updateHistoryAndTemplates && oldName && defaultName && normalizeName(oldName) !== normalizeName(defaultName)) {
            const oldNorm = normalizeName(oldName);

            nextTemplates = state.templates.map(tpl => ({
              ...tpl,
              exercises: (tpl.exercises || []).map(ex => {
                if (normalizeName(ex.name) === oldNorm) {
                  return { ...ex, name: defaultName };
                }
                return ex;
              })
            }));

            nextHistory = state.history.map(w => ({
              ...w,
              exercises: (w.exercises || []).map(ex => {
                if (normalizeName(ex.name) === oldNorm) {
                  return { ...ex, name: defaultName };
                }
                return ex;
              })
            }));

            if (nextActiveWorkout && nextActiveWorkout.exercises) {
              nextActiveWorkout = {
                ...nextActiveWorkout,
                exercises: nextActiveWorkout.exercises.map(ex => {
                  if (normalizeName(ex.name) === oldNorm) {
                    return { ...ex, name: defaultName };
                  }
                  return ex;
                })
              };
            }
          }

          const updatedAllExercises = getAllExercises(state.customExercises, nextOverrides);
          const { userXP, muscleXP, currentStreak, highestStreak } = recalculateTotalXpFromHistory(nextHistory, updatedAllExercises, resolveBodyweight(state));

          return {
            exerciseOverrides: nextOverrides,
            templates: nextTemplates,
            history: nextHistory,
            exerciseNotes: moveNote(state.exerciseNotes, oldName, defaultName),
            activeWorkout: nextActiveWorkout,
            userXP,
            muscleXP,
            currentStreak,
            highestStreak
          };
        });
      },

      // --- Template Actions ---
      addTemplate: (template) =>
        set((state) => ({ templates: [...state.templates, { ...template, id: Date.now() }] })),
      updateTemplate: (updatedTemplate) =>
        set((state) => ({ templates: state.templates.map(t => t.id === updatedTemplate.id ? updatedTemplate : t) })),
      deleteTemplate: (id) =>
        set((state) => ({ templates: state.templates.filter((t) => t.id !== id) })),
      // `replaceNoteKeys`: exercises whose saved note the user chose to replace with the imported one
      importTemplates: (newTemplates, { replaceNoteKeys = [] } = {}) => {
        const list = Array.isArray(newTemplates) ? newTemplates : [newTemplates];
        if (list.length === 0) return 0;
        const normalizedList = list.map((t, idx) => ({
          ...t,
          id: `tpl-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
          name: (t.name || 'Scheda Importata').trim(),
          exercises: (t.exercises || []).map(ex => ({
            name: (ex.name || '').trim(),
            setsCount: parseInt(ex.setsCount) || 3,
            targetReps: String(ex.targetReps || '8-10').trim(),
            restTime: parseNonNegativeInt(ex.restTime, 90),
            notes: (ex.notes || '').trim()
          }))
        }));
        set((state) => ({
          exerciseNotes: applyNoteImport(state.exerciseNotes, normalizedList, replaceNoteKeys),
          templates: [...(state.templates || []), ...normalizedList.map(t => ({ ...t, exercises: stripTemplateNotes(t.exercises) }))]
        }));
        return normalizedList.length;
      },
      createSplitTemplates: (newTemplates, { archiveExisting = true } = {}) =>
        set((state) => {
          const incoming = Array.isArray(newTemplates) ? newTemplates : [];
          if (incoming.length === 0) return state;
          const now = Date.now();
          const current = state.templates || [];
          if (!archiveExisting) {
            return { templates: [...current, ...incoming] };
          }
          const existingArchived = state.archivedTemplates || [];
          const movedIds = new Set(current.map(t => t.id));
          const moved = current.map(t => ({ ...t, archivedAt: t.archivedAt || now }));
          return {
            templates: incoming,
            archivedTemplates: [...moved, ...existingArchived.filter(t => !movedIds.has(t.id))],
          };
        }),
      restoreArchivedTemplate: (id) =>
        set((state) => {
          const archived = state.archivedTemplates || [];
          const target = archived.find(t => t.id === id);
          if (!target) return state;
          const { archivedAt: _ARCHIVED_AT, ...restored } = target;
          return {
            archivedTemplates: archived.filter(t => t.id !== id),
            templates: [...(state.templates || []).filter(t => t.id !== id), restored],
          };
        }),
      deleteArchivedTemplate: (id) =>
        set((state) => ({
          archivedTemplates: (state.archivedTemplates || []).filter(t => t.id !== id),
        })),

      // --- Workout Actions ---
      startWorkout: (template) => {
        const state = get();
        const history = state.history;
        const db = getAllExercises(state.customExercises, state.exerciseOverrides);
        const scoped = Boolean(state.gymLocationPreferences?.adaptLoads && state.gymLocationPreferences?.capture);
        const effectiveTemplate = template ? resolveDynamicTemplate(template, state) : null;

        // Helper: completed working sets (no drop sets) of the most recent session with this exercise
        const findLastSets = (exerciseName) => {
          const norm = normalizeName(exerciseName);
          for (const w of history) {
            const pastEx = w.exercises?.find(e => normalizeName(e.name) === norm);
            const workingSets = completedSets(pastEx).filter(s => !s.isDropset);
            if (workingSets.length > 0) {
              return workingSets;
            }
          }
          return null;
        };

        // Build a fresh session from a template
        const session = {
          id: Date.now(),
          machineLocationScoped: scoped,
          gymIntroFresh: !state.gymLocationPreferences?.introVersion,
          templateId: effectiveTemplate ? effectiveTemplate.id : null,
          name: effectiveTemplate ? effectiveTemplate.name : 'Allenamento Libero',
          startTime: Date.now(),
          lastActivityAt: Date.now(),
          exercises: effectiveTemplate ? effectiveTemplate.exercises.map(ex => {
            const pastSets = findLastSets(ex.name);
            // Location is detected after start: machine loads begin from the generic
            // history and are replaced by the city's own data once it is known.
            const genericPrefill = scoped && isMachineExercise(ex.name, db) && Boolean(pastSets);
            return {
              id: Date.now() + Math.random(),
              name: ex.name,
              notes: getExerciseNote(state.exerciseNotes, ex.name),
              restTime: parseNonNegativeInt(ex.restTime, 90),
              isAdded: false,
              sets: Array.from({ length: parseInt(ex.setsCount) || 1 }, (_, i) => {
                const pastSet = pastSets && pastSets[i] ? pastSets[i] : (pastSets ? pastSets[pastSets.length - 1] : null);
                return {
                  id: Date.now() + i + Math.random(),
                  kg: pastSet ? (pastSet.kg || '') : '',
                  reps: pastSet ? (pastSet.reps || '') : '',
                  targetReps: ex.targetReps,
                  done: false,
                  ...(genericPrefill ? { genericPrefill: true } : {})
                };
              })
            };
          }) : []
        };
        set({ activeWorkout: session });
      },

      updateActiveWorkoutSet: (exerciseId, setId, field, value) => {
        set((state) => {
          if (!state.activeWorkout?.exercises.some(ex => ex.id === exerciseId && ex.sets.some(s => s.id === setId && s[field] !== value))) return state;
          const updatedExercises = state.activeWorkout.exercises.map((ex) => {
            if (ex.id !== exerciseId) return ex;
            const updatedSets = ex.sets.map((s) => {
              if (s.id !== setId) return s;
              const { genericPrefill: _GENERIC_PREFILL, ...rest } = s;
              return { ...rest, [field]: value };
            });
            return { ...ex, sets: updatedSets };
          });
          return { activeWorkout: { ...state.activeWorkout, lastActivityAt: Date.now(), exercises: updatedExercises } };
        });
      },

      updateActiveWorkoutExerciseNotes: (exerciseId, notes) => {
        set((state) => {
          const target = state.activeWorkout?.exercises.find(ex => ex.id === exerciseId);
          if (!target || target.notes === notes) return state;
          const exerciseNotes = target.name ? setNote(state.exerciseNotes, target.name, notes) : state.exerciseNotes;
          const updatedExercises = state.activeWorkout.exercises.map((ex) => {
            if (ex.id !== exerciseId) return ex;
            return { ...ex, notes };
          });
          return { exerciseNotes, activeWorkout: { ...state.activeWorkout, lastActivityAt: Date.now(), exercises: updatedExercises } };
        });
      },

      // Note for this session only: saved with the workout, never carried to the next one
      updateActiveWorkoutSessionNote: (note) => {
        set((state) => {
          if (!state.activeWorkout || (state.activeWorkout.sessionNote || '') === note) return state;
          return { activeWorkout: { ...state.activeWorkout, lastActivityAt: Date.now(), sessionNote: note } };
        });
      },

      addExerciseToActiveSession: (name) => {
        set((state) => {
          if (!state.activeWorkout) return state;
          const history = state.history || [];
          const db = getAllExercises(state.customExercises, state.exerciseOverrides);
          const bestData = name ? findLastBest1RMSet(machineHistory(history, name, db, state.activeWorkout), name) : null;
          const bestSet = bestData?.set;
          const initialNotes = getExerciseNote(state.exerciseNotes, name);

          const newExercise = {
            id: Date.now(),
            name: name || '',
            notes: initialNotes,
            restTime: 90, // default
            isAdded: true,
            sets: [{
              id: Date.now() + 1,
              kg: bestSet ? (bestSet.kg || '') : '',
              reps: bestSet ? (bestSet.reps || '') : '',
              targetReps: '',
              done: false
            }]
          };
          return {
            activeWorkout: {
              ...state.activeWorkout,
              lastActivityAt: Date.now(),
              exercises: [...state.activeWorkout.exercises, newExercise]
            }
          };
        });
      },

      addSetToActiveExercise: (exerciseId) => {
        set((state) => {
          if (!state.activeWorkout?.exercises.some(ex => ex.id === exerciseId)) return state;
          const updatedExercises = state.activeWorkout.exercises.map((ex) => {
            if (ex.id !== exerciseId) return ex;

            let lastKg = '';
            let lastReps = '';
            let targetReps = '';

            if (ex.sets && ex.sets.length > 0) {
              const lastSet = ex.sets[ex.sets.length - 1];
              lastKg = lastSet.kg || '';
              lastReps = lastSet.reps || '';
              targetReps = lastSet.targetReps || '';
            }

            return {
              ...ex,
              sets: [...ex.sets, { id: Date.now(), kg: lastKg, reps: lastReps, targetReps, done: false }]
            };
          });
          return { activeWorkout: { ...state.activeWorkout, lastActivityAt: Date.now(), exercises: updatedExercises } };
        });
      },

      // A drop set continues the last set with less load: same kg/reps as a
      // starting point, no target reps, flagged so stats count it apart.
      addDropsetToActiveExercise: (exerciseId) => {
        set((state) => {
          if (!state.activeWorkout?.exercises.some(ex => ex.id === exerciseId)) return state;
          const updatedExercises = state.activeWorkout.exercises.map((ex) => {
            if (ex.id !== exerciseId) return ex;
            const lastSet = ex.sets?.[ex.sets.length - 1];
            return {
              ...ex,
              sets: [...(ex.sets || []), { id: Date.now(), kg: lastSet?.kg || '', reps: lastSet?.reps || '', targetReps: '', done: false, isDropset: true }]
            };
          });
          return { activeWorkout: { ...state.activeWorkout, lastActivityAt: Date.now(), exercises: updatedExercises } };
        });
      },

      initializeWorkoutActivity: (now = Date.now()) => set(state => {
        if (!state.activeWorkout || Number.isFinite(state.activeWorkout.lastActivityAt)) return state;
        return { activeWorkout: { ...state.activeWorkout, lastActivityAt: now } };
      }),
      keepWorkoutActive: (now = Date.now()) => set(state => (state.activeWorkout ? { activeWorkout: { ...state.activeWorkout, lastActivityAt: now } } : state)),
      finishWorkout: (options = {}) => {
        set((state) => {
          if (!state.activeWorkout) return state;
          const now = options.now ?? Date.now();
          const lastActivity = state.activeWorkout.lastActivityAt;
          if (options.auto && (state.activeWorkout.id !== options.workoutId || lastActivity !== options.lastActivityAt || !Number.isFinite(lastActivity) || now < lastActivity + WORKOUT_AUTO_FINISH_MS)) return state;
          const completedWorkout = withSessionNote({
            ...state.activeWorkout,
            endTime: options.auto ? Math.max(state.activeWorkout.startTime, lastActivity) : now
          }, state.activeWorkout.sessionNote);

          const allKnown = getAllExercises(state.customExercises, state.exerciseOverrides);
          const sessionScore = calculateSessionScore(completedWorkout, state.history, allKnown, scienceScoringReport(state), resolveBodyweight(state));
          
          const updatedHistory = [completedWorkout, ...state.history];
          const { currentStreak: newStreak, highestStreak: calculatedHighest } = calculateWeeklyStreak(updatedHistory);
          const highestStreak = Math.max(state.highestStreak || 0, calculatedHighest, newStreak);
          const newXP = (state.userXP || 0) + sessionScore.xp;
          
          // Merge Muscle XP
          const newMuscleXP = { ...(state.muscleXP || {}) };
          if (sessionScore.muscleXpGained) {
            Object.keys(sessionScore.muscleXpGained).forEach(muscle => {
              newMuscleXP[muscle] = (newMuscleXP[muscle] || 0) + sessionScore.muscleXpGained[muscle];
            });
          }

          const recapData = {
            workout: completedWorkout,
            score: sessionScore,
            xpGained: sessionScore.xp,
            newTotalXp: newXP,
            streak: newStreak
          };

          // Notes are saved per exercise while typing (see updateActiveWorkoutExerciseNotes)
          return {
            history: updatedHistory,
            ...(scienceTrackingEnabled(state) ? { scienceState: captureScienceExercises(state.scienceState, completedWorkout, allKnown) } : {}),
            activeWorkout: null,
            globalRestEndTime: null,
            userXP: newXP,
            muscleXP: newMuscleXP,
            currentStreak: newStreak,
            highestStreak,
            lastWorkoutDate: completedWorkout.endTime,
            recapData
          };
        });
      },

      cancelWorkout: () => set({ activeWorkout: null, globalRestEndTime: null }),

      deleteWorkout: (workoutId) => {
        set((state) => {
          const newHistory = state.history.filter(w => w.id !== workoutId);
          const allKnown = getAllExercises(state.customExercises, state.exerciseOverrides);
          const { userXP, muscleXP, currentStreak, highestStreak } = recalculateTotalXpFromHistory(newHistory, allKnown, resolveBodyweight(state));
          return {
            history: newHistory,
            userXP,
            muscleXP,
            currentStreak,
            highestStreak
          };
        });
      },

      updateHistoryWorkout: (workoutId, updates) => {
        set((state) => {
          // Keep history newest-first: "last session" lookups and pre-fill rely on it
          const newHistory = state.history
            .map(w => w.id === workoutId ? { ...w, ...updates } : w)
            .sort((a, b) => (Number(b.startTime) || 0) - (Number(a.startTime) || 0));
          const allKnown = getAllExercises(state.customExercises, state.exerciseOverrides);
          const { userXP, muscleXP, currentStreak, highestStreak } = recalculateTotalXpFromHistory(newHistory, allKnown, resolveBodyweight(state));
          const latest = newHistory[0];
          return {
            history: newHistory,
            userXP,
            muscleXP,
            currentStreak,
            highestStreak,
            lastWorkoutDate: latest ? (Number(latest.endTime) || Number(latest.startTime) || null) : null
          };
        });
      },

      // Moves an exercise of the running session to a new position (drag handle / arrows)
      moveExerciseInActiveSession: (exerciseId, toIndex) => {
        set((state) => {
          const list = state.activeWorkout?.exercises;
          const from = list ? list.findIndex(ex => ex.id === exerciseId) : -1;
          if (from < 0) return state;
          const to = Math.max(0, Math.min(list.length - 1, Number(toIndex)));
          if (!Number.isInteger(to) || to === from) return state;
          const exercises = [...list];
          const [moved] = exercises.splice(from, 1);
          exercises.splice(to, 0, moved);
          return {
            activeWorkout: { ...state.activeWorkout, lastActivityAt: Date.now(), exercises },
          };
        });
      },

      deleteExerciseFromActiveSession: (exerciseId) => {
        set((state) => {
          if (!state.activeWorkout?.exercises.some(ex => ex.id === exerciseId)) return state;
          return {
            activeWorkout: {
              ...state.activeWorkout,
              lastActivityAt: Date.now(),
              exercises: state.activeWorkout.exercises.filter(ex => ex.id !== exerciseId)
            }
          };
        });
      },

      advanceScienceWeek: () => set(state => {
        if (!hasLegacyScience(state.scienceReport, state.scienceState)) return state;
        if (!state.scienceReport) return state;
        const currentW = state.scienceReport.currentWeek || 1;
        const now = Date.now();
        const weekStart = state.scienceReport.currentWeekStartDate || state.scienceReport.startDate || state.scienceReport.timestamp;

        const updatedHistory = {
          ...(state.scienceReport.weekHistory || {}),
          [currentW]: {
            startDate: weekStart,
            completedDate: now
          }
        };

        if (currentW >= 12) {
          return {
            scienceReport: {
              ...state.scienceReport,
              status: 'completed',
              weekHistory: updatedHistory
            }
          };
        }

        return {
          scienceReport: {
            ...state.scienceReport,
            currentWeek: currentW + 1,
            currentWeekStartDate: now,
            weekHistory: updatedHistory
          }
        };
      }),

      deleteSetFromActiveExercise: (exerciseId, setId) => {
        set((state) => {
          if (!state.activeWorkout?.exercises.some(ex => ex.id === exerciseId && ex.sets.some(s => s.id === setId))) return state;
          const updatedExercises = state.activeWorkout.exercises.map(ex => {
            if (ex.id !== exerciseId) return ex;
            return {
              ...ex,
              sets: ex.sets.filter(s => s.id !== setId)
            };
          });
          return {
            activeWorkout: {
              ...state.activeWorkout,
              lastActivityAt: Date.now(),
              exercises: updatedExercises
            }
          };
        });
      }
    }),
    {
      name: STORAGE_KEY, // demo mode uses its own key in sessionStorage
      storage: createJSONStorage(getAppStorage),
      merge: (saved, current) => ({
        ...current,
        ...saved,
        ...(saved ? { exerciseNotes: resolveExerciseNotes(saved) } : {}),
        ...existingFeaturePreferences(saved),
        ...themePreferences(saved),
        trainingReminder: saved?.trainingReminder || emptyTrainingReminder(),
        history: Array.isArray(saved?.history) ? saved.history : current.history,
        customExercises: Array.isArray(saved?.customExercises) ? saved.customExercises : current.customExercises,
        exerciseOverrides: saved?.exerciseOverrides && typeof saved.exerciseOverrides === 'object' ? saved.exerciseOverrides : current.exerciseOverrides,
        gymLocationAliases: saved?.gymLocationAliases && typeof saved.gymLocationAliases === 'object' ? saved.gymLocationAliases : current.gymLocationAliases,
        muscleXP: saved?.muscleXP && typeof saved.muscleXP === 'object' ? saved.muscleXP : current.muscleXP,
        weightLog: Array.isArray(saved?.weightLog) ? saved.weightLog : current.weightLog,
        foodDiary: saved?.foodDiary && typeof saved.foodDiary === 'object' ? saved.foodDiary : current.foodDiary,
        desktopPins: Array.isArray(saved?.desktopPins) ? saved.desktopPins : (current.desktopPins || []),
      }),
    }
  )
);
