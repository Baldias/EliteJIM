import { emptyTrainingReminder } from './trainingReminder';
import { themePreferences } from './theme';
import { useStore } from '../store/useStore';
import { STORAGE_KEY, getAppStorage } from '../demo/demoMode';
import { emptyScienceState } from './scienceV3';
import { existingFeaturePreferences } from './featurePreferences';
import { tr } from '../i18n';

export function normalizeBackupPayload(parsed) {
  const payload = parsed.state ? parsed : { state: parsed, version: 0 };
  return { ...payload, state: { ...payload.state, ...existingFeaturePreferences(payload.state), ...themePreferences(payload.state), trainingReminder:payload.state.trainingReminder || emptyTrainingReminder(), scienceState: payload.state.scienceState || emptyScienceState(), desktopPins: Array.isArray(payload.state.desktopPins) ? payload.state.desktopPins : [] } };
}

/**
 * Genera e scarica istantaneamente il file JSON di backup di EliteJIM
 * @returns {boolean} true se il download è avvenuto con successo
 */
export function exportDataBackup() {
  try {
    let data = getAppStorage().getItem(STORAGE_KEY);
    
    // Fallback: se per qualche motivo il localStorage non è ancora sincronizzato
    if (!data) {
      const currentState = useStore.getState();
      data = JSON.stringify({
        state: {
          templates: currentState.templates || [],
          archivedTemplates: currentState.archivedTemplates || [],
          history: currentState.history || [],
          customExercises: currentState.customExercises || [],
          exerciseOverrides: currentState.exerciseOverrides || {},
          gymLocationPreferences: currentState.gymLocationPreferences,
          gymLocationAliases: currentState.gymLocationAliases || {},
          scienceReport: currentState.scienceReport || null,
          scienceState: currentState.scienceState || emptyScienceState(),
          userXP: currentState.userXP || 0,
          muscleXP: currentState.muscleXP || {},
          currentStreak: currentState.currentStreak || 0,
          highestStreak: currentState.highestStreak || 0,
          lastWorkoutDate: currentState.lastWorkoutDate || null,
          bodyweight: currentState.bodyweight ?? null,
          weightLog: currentState.weightLog || [],
          foodDiary: currentState.foodDiary || {},
          nutritionGoals: currentState.nutritionGoals,
          recentFoods: currentState.recentFoods || [],
          customFoods: currentState.customFoods || [],
          dietSetup: currentState.dietSetup,
          showScience: currentState.showScience ?? false,
          showDiary: currentState.showDiary ?? false,
          showRirSelector: currentState.showRirSelector ?? true,
          showDropsets: currentState.showDropsets ?? false,
          ...themePreferences(currentState),
          trainingReminder: currentState.trainingReminder || emptyTrainingReminder(),
          desktopPins: currentState.desktopPins || [],
          autoBackupEnabled: currentState.autoBackupEnabled ?? true,
          autoBackupFrequency: currentState.autoBackupFrequency || 'after_workout',
          lastBackupDate: Date.now()
        },
        version: 0
      });
    }

    const filename = 'EliteJIM_Backup.json';

    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    // Registra la data del backup effettuato
    if (useStore.getState().recordBackupExported) {
      useStore.getState().recordBackupExported();
    }

    return true;
  } catch (err) {
    console.error('Errore durante l\'esportazione del backup:', err);
    alert(tr('Errore durante il salvataggio del backup: {message}', { message: err.message }));
    return false;
  }
}

/**
 * Importa e ripristina un file di backup JSON
 * @param {File} file 
 * @param {Function} onComplete Callback opzionale
 */
export function importDataBackup(file, onComplete) {
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const content = e.target.result;
      const parsed = JSON.parse(content);

      if (!parsed || (!parsed.state && !parsed.history && !parsed.templates)) {
        alert(tr('Il file selezionato non sembra essere un backup valido di EliteJIM.'));
        return;
      }

      // Normalizza la struttura se proviene da versioni differenti
      const normalizedData = normalizeBackupPayload(parsed);

      if (window.confirm(tr('Attenzione: Importando questo backup sovrascriverai schede, progressi e cronologia attuali. Sei sicuro di voler procedere?'))) {
        getAppStorage().setItem(STORAGE_KEY, JSON.stringify(normalizedData));
        if (onComplete) {
          onComplete(true);
        } else {
          window.location.reload();
        }
      }
    } catch (err) {
      console.error('Errore durante l\'importazione:', err);
      alert(tr('Errore durante la lettura del file: {message}', { message: err.message }));
    }
  };
  reader.readAsText(file);
}

/**
 * Richiede la persistenza della memoria locale (Persistent Storage API)
 * per evitare che il browser cancelli LocalStorage/IndexedDB quando lo spazio è ridotto.
 */
export async function initPersistentStorage() {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
      let isPersisted = await navigator.storage.persisted();
      if (!isPersisted) {
        isPersisted = await navigator.storage.persist();
      }
      if (useStore.getState().setStoragePersisted) {
        useStore.getState().setStoragePersisted(Boolean(isPersisted));
      }
      return Boolean(isPersisted);
    }
  } catch (err) {
    console.warn('Persistent Storage API non supportata o errore:', err);
  }
  return false;
}

/**
 * Formatta un timestamp in una data leggibile per l'utente
 * @param {number|null} timestamp 
 * @returns {string}
 */
export function formatLastBackupDate(timestamp) {
  if (!timestamp) return tr('Mai effettuato');

  const date = new Date(timestamp);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();

  const pad = (n) => String(n).padStart(2, '0');
  const timeStr = `${pad(date.getHours())}:${pad(date.getMinutes())}`;

  if (isToday) {
    return tr('Oggi alle {time}', { time: timeStr });
  }

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return tr('Ieri alle {time}', { time: timeStr });
  }

  return tr('{date} alle {time}', { date: `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`, time: timeStr });
}

/**
 * Determina se mostrare il banner o il promemoria di backup
 * @param {Object} state Stato di useStore
 * @returns {boolean}
 */
export function shouldShowBackupBanner(state) {
  if (!state) return false;
  if (state.autoBackupEnabled === false) return false;

  // Se l'utente ha posticipato il promemoria
  if (state.dismissedBackupReminderUntil && Date.now() < state.dismissedBackupReminderUntil) {
    return false;
  }

  const history = state.history || [];
  if (history.length === 0) return false; // Nessun dato importante da proteggere ancora

  const lastBackup = state.lastBackupDate;
  const lastWorkout = state.lastWorkoutDate;
  const freq = state.autoBackupFrequency || 'after_workout';

  if (!lastBackup) {
    return true; // Mai fatto backup e c'è dello storico
  }

  if (freq === 'after_workout') {
    // Se c'è stato un workout dopo l'ultimo backup
    return lastWorkout && lastWorkout > lastBackup;
  }

  if (freq === 'weekly') {
    const ONE_WEEK = 7 * 24 * 60 * 60 * 1000;
    return (Date.now() - lastBackup) > ONE_WEEK;
  }

  if (freq === 'monthly') {
    const ONE_MONTH = 30 * 24 * 60 * 60 * 1000;
    return (Date.now() - lastBackup) > ONE_MONTH;
  }

  return false;
}
