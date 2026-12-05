import { useMemo } from 'react';
import { useStore } from '../store/useStore';
import { SCIENCE_GLOWS } from '../utils/theme';

export function useDesktopState() {
  const history = useStore(s => s.history || []);
  const templates = useStore(s => s.templates || []);
  const archivedTemplates = useStore(s => s.archivedTemplates || []);
  const customExercises = useStore(s => s.customExercises || []);
  const exerciseOverrides = useStore(s => s.exerciseOverrides || {});
  const exerciseNotes = useStore(s => s.exerciseNotes || {});
  const scienceState = useStore(s => s.scienceState);
  const scienceReport = useStore(s => s.scienceReport);
  const weightLog = useStore(s => s.weightLog || []);
  const foodDiary = useStore(s => s.foodDiary || {});
  const nutritionGoals = useStore(s => s.nutritionGoals);
  const bodyweight = useStore(s => s.bodyweight);
  const userXP = useStore(s => s.userXP || 0);
  const muscleXP = useStore(s => s.muscleXP || {});
  const gymLocationAliases = useStore(s => s.gymLocationAliases || {});
  const desktopPins = useStore(s => s.desktopPins || []);

  return useMemo(() => ({
    history,
    templates,
    archivedTemplates,
    customExercises,
    exerciseOverrides,
    exerciseNotes,
    scienceState,
    scienceReport,
    weightLog,
    foodDiary,
    nutritionGoals,
    bodyweight,
    userXP,
    muscleXP,
    gymLocationAliases,
    desktopPins,
  }), [
    archivedTemplates,
    bodyweight,
    customExercises,
    desktopPins,
    exerciseNotes,
    exerciseOverrides,
    foodDiary,
    gymLocationAliases,
    history,
    muscleXP,
    nutritionGoals,
    scienceReport,
    scienceState,
    templates,
    userXP,
    weightLog,
  ]);
}

/**
 * Returns the live accent color (RGB string, CSS color, and translucent fills)
 * synced with the user's chosen scienceGlow / theme so Recharts SVGs and body
 * silhouettes always render the exact active 10% accent color.
 */
export function useDesktopAccent() {
  const theme = useStore(s => s.theme);
  const scienceGlow = useStore(s => s.scienceGlow);

  return useMemo(() => {
    if (theme === 'og') {
      const rgb = '0, 180, 230';
      return {
        rgb,
        color: `rgb(${rgb})`,
        soft: `rgba(${rgb}, 0.14)`,
        faint: `rgba(${rgb}, 0.06)`,
      };
    }
    const found = SCIENCE_GLOWS.find(g => g.id === scienceGlow) || SCIENCE_GLOWS[0];
    const rgb = found.rgb;
    return {
      rgb,
      color: `rgb(${rgb})`,
      soft: `rgba(${rgb}, 0.16)`,
      faint: `rgba(${rgb}, 0.06)`,
    };
  }, [scienceGlow, theme]);
}
