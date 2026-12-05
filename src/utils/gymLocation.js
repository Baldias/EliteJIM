import { normalizeName } from '../data/exercises';
import { getLanguage, tr } from '../i18n';

export const GYM_LOCATION_INTRO_VERSION = 1;
export const isMachineExercise = (name, db) => db.find(ex => normalizeName(ex.name) === normalizeName(name))?.equipmentType === 'machine';
export const locationKey = workout => workout?.gymLocation?.id || 'unlocated';
const hasDoneSets = (workout, name) => workout.exercises?.some(ex => normalizeName(ex.name) === normalizeName(name) && ex.sets?.some(s => s.done));
// Machines are compared within the current city. Until that city has completed sets
// for the exercise (or while the city is unknown), fall back to the generic history,
// so PRs and prefilled loads start from the best known data instead of from zero.
export function machineHistory(history, name, db, workout) {
  if (!workout?.machineLocationScoped || !isMachineExercise(name, db)) return history;
  if (!workout.gymLocation) return history;
  const local = history.filter(previous => locationKey(previous) === locationKey(workout));
  return local.some(previous => hasDoneSets(previous, name)) ? local : history;
}
export const gymLabel = (location, aliases = {}) => location ? aliases[location.id] || location.name : tr('Località non disponibile');

export function cityFromGeocode(data) {
  const name = String(data.city || data.locality || '').trim();
  if (!name || !data.countryCode) throw new Error(tr('Comune non riconosciuto.'));
  const region = String(data.principalSubdivisionCode || data.principalSubdivision || '');
  return { id: [data.countryCode, region, name].map(normalizeName).join(':'), name, region, country: data.countryCode };
}

// Only live device coordinates are sent to the client-side geocoding service.
// No IP fallback, coordinate persistence, background tracking or watchPosition.
let pending;
export function detectGymCity() {
  if (pending) return pending;
  pending = (async () => {
    if (!navigator.geolocation) throw new Error(tr('Posizione non supportata su questo dispositivo.'));
    const coords = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
      position => resolve(position.coords),
      error => reject(new Error(error.code === 1 ? tr('Accesso alla posizione negato. Puoi continuare senza località.') : tr('Posizione non disponibile. Riprova quando hai segnale.'))),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 },
    ));
    const query = new URLSearchParams({ latitude: coords.latitude.toFixed(5), longitude: coords.longitude.toFixed(5), localityLanguage: getLanguage() });
    const response = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?${query}`, { signal: AbortSignal.timeout(8000), credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error(tr('Impossibile riconoscere il comune. Riprova più tardi.'));
    return cityFromGeocode(await response.json());
  })().finally(() => { pending = null; });
  return pending;
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function workoutDateKey(time) {
  if (time == null || time === '') return null;
  const d = new Date(time);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function sanitizeGymLocation(location) {
  if (!location?.id || !location?.name) return null;
  const name = String(location.name).trim().slice(0, 80);
  if (!name) return null;
  return {
    id: String(location.id),
    name,
    region: String(location.region || ''),
    country: String(location.country || ''),
  };
}

export function manualGymLocation(rawName) {
  const name = String(rawName || '').trim().slice(0, 80);
  const slug = normalizeName(name);
  if (!slug) return null;
  return { id: `manual:${slug}`, name, region: '', country: '' };
}

export function knownGymLocations(history = [], aliases = {}) {
  const map = new Map();
  for (const w of history) {
    const loc = sanitizeGymLocation(w?.gymLocation);
    if (!loc) continue;
    const key = workoutDateKey(w.startTime);
    const existing = map.get(loc.id);
    if (!existing) {
      map.set(loc.id, {
        location: loc,
        label: gymLabel(loc, aliases),
        count: 1,
        firstDate: key,
        lastDate: key,
      });
    } else {
      existing.count += 1;
      if (key) {
        if (!existing.firstDate || key < existing.firstDate) existing.firstDate = key;
        if (!existing.lastDate || key > existing.lastDate) existing.lastDate = key;
      }
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function resolveManualGymLocation(rawName, known = []) {
  const slug = normalizeName(String(rawName || '').trim());
  if (!slug) return null;
  const match = known.find(
    item => normalizeName(item.location.name) === slug || normalizeName(item.label) === slug
  );
  if (match) return match.location;
  return manualGymLocation(rawName);
}

export function historyDateBounds(history = []) {
  let firstDate = null;
  let lastDate = null;
  for (const w of history) {
    const key = workoutDateKey(w?.startTime);
    if (!key) continue;
    if (!firstDate || key < firstDate) firstDate = key;
    if (!lastDate || key > lastDate) lastDate = key;
  }
  return { firstDate, lastDate };
}

export function unlocatedSummary(history = []) {
  let count = 0;
  let firstDate = null;
  let lastDate = null;
  for (const w of history) {
    if (w?.gymLocation?.id) continue;
    count += 1;
    const key = workoutDateKey(w?.startTime);
    if (key) {
      if (!firstDate || key < firstDate) firstDate = key;
      if (!lastDate || key > lastDate) lastDate = key;
    }
  }
  return { count, total: history.length, firstDate, lastDate };
}

export function workoutsInDateRange(history = [], fromDate, toDate, { onlyUnlocated = true } = {}) {
  if (!DATE_KEY_RE.test(String(fromDate || '')) || !DATE_KEY_RE.test(String(toDate || '')) || fromDate > toDate) {
    return { valid: false, matched: [], skippedLocated: 0 };
  }
  const matched = [];
  let skippedLocated = 0;
  for (const w of history) {
    const key = workoutDateKey(w?.startTime);
    if (!key || key < fromDate || key > toDate) continue;
    if (onlyUnlocated && w?.gymLocation?.id) {
      skippedLocated += 1;
      continue;
    }
    matched.push(w);
  }
  return { valid: true, matched, skippedLocated };
}

export function applyGymLocationToHistory(history = [], fromDate, toDate, location, { onlyUnlocated = true } = {}) {
  const { valid, matched } = workoutsInDateRange(history, fromDate, toDate, { onlyUnlocated });
  if (!valid || matched.length === 0) {
    return { history, updatedCount: 0, previous: [] };
  }
  const nextLocation = location === null ? null : sanitizeGymLocation(location);
  if (location !== null && !nextLocation) {
    return { history, updatedCount: 0, previous: [] };
  }
  const matchedSet = new Set(matched);
  const previous = [];
  const nextHistory = history.map((w, index) => {
    if (!matchedSet.has(w)) return w;
    previous.push({
      id: w.id,
      index,
      gymLocation: w.gymLocation ? sanitizeGymLocation(w.gymLocation) : null,
    });
    if (nextLocation) return { ...w, gymLocation: nextLocation };
    const { gymLocation: _DROP, ...rest } = w;
    return rest;
  });
  return { history: nextHistory, updatedCount: previous.length, previous };
}

export function restoreGymLocationsInHistory(history = [], previous = []) {
  if (!previous?.length) return history;
  const byId = new Map();
  const byIndex = new Map();
  for (const entry of previous) {
    if (entry.id != null) byId.set(entry.id, entry.gymLocation);
    if (Number.isInteger(entry.index)) byIndex.set(entry.index, entry.gymLocation);
  }
  return history.map((w, index) => {
    let hasMatch = false;
    let prevLoc = null;
    if (w?.id != null && byId.has(w.id)) {
      hasMatch = true;
      prevLoc = byId.get(w.id);
    } else if (byIndex.has(index)) {
      hasMatch = true;
      prevLoc = byIndex.get(index);
    }
    if (!hasMatch) return w;
    if (prevLoc) return { ...w, gymLocation: prevLoc };
    const { gymLocation: _DROP, ...rest } = w;
    return rest;
  });
}
