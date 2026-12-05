import { normalizeBackupPayload } from '../../utils/backup';
import { getAppStorage, IS_DEMO, STORAGE_KEY } from '../../demo/demoMode';
import { useStore } from '../../store/useStore';
import { tr } from '../../i18n';

const DB_NAME = 'elitejim-desktop-sync';
const DB_VERSION = 1;
const STORE_NAME = 'handles';
const PRIMARY_KEY = 'primary';

export function isFileSystemAccessSupported(win = typeof window !== 'undefined' ? window : null) {
  return Boolean(win && typeof win.showOpenFilePicker === 'function');
}

export function isDirectoryPickerSupported(win = typeof window !== 'undefined' ? window : null) {
  return Boolean(win && typeof win.showDirectoryPicker === 'function');
}

export function isValidEliteJimBackup(parsed) {
  return Boolean(parsed && typeof parsed === 'object' && (parsed.state || parsed.history || parsed.templates));
}

function openSyncDb(idb = typeof indexedDB !== 'undefined' ? indexedDB : null) {
  if (!idb) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const req = idb.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadSavedHandle(idb) {
  try {
    const db = await openSyncDb(idb);
    if (!db) return null;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(PRIMARY_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveHandleRecord(record, idb) {
  const db = await openSyncDb(idb);
  if (!db) return false;
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).put(record, PRIMARY_KEY);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

export async function clearSavedHandle(idb) {
  try {
    const db = await openSyncDb(idb);
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(PRIMARY_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore cleanup errors
  }
}

export async function queryHandlePermission(handle, mode = 'read') {
  if (!handle || typeof handle.queryPermission !== 'function') return 'prompt';
  try {
    return await handle.queryPermission({ mode });
  } catch {
    return 'prompt';
  }
}

export async function requestHandlePermission(handle, mode = 'read') {
  if (!handle || typeof handle.requestPermission !== 'function') return 'denied';
  try {
    return await handle.requestPermission({ mode });
  } catch {
    return 'denied';
  }
}

export async function pickBackupFile(win = window) {
  if (!isFileSystemAccessSupported(win)) {
    throw new Error(tr('Questo browser non supporta il collegamento diretto ai file iCloud. Usa la selezione manuale o trascina il file.'));
  }
  const [fileHandle] = await win.showOpenFilePicker({
    multiple: false,
    types: [
      {
        description: 'EliteJIM Backup JSON',
        accept: { 'application/json': ['.json'] },
      },
    ],
  });
  return {
    handle: fileHandle,
    kind: 'file',
    name: fileHandle.name,
  };
}

export async function pickBackupDirectory(win = window) {
  if (!isDirectoryPickerSupported(win)) {
    throw new Error(tr('Questo browser non supporta il collegamento alle cartelle iCloud.'));
  }
  const dirHandle = await win.showDirectoryPicker({ mode: 'read' });
  return {
    handle: dirHandle,
    kind: 'directory',
    name: dirHandle.name,
  };
}

export async function pickNewestBackupInDirectory(dirHandle) {
  const candidates = [];
  for await (const entry of dirHandle.values()) {
    if (entry.kind !== 'file') continue;
    const lower = entry.name.toLowerCase();
    if (!lower.endsWith('.json')) continue;
    try {
      const file = await entry.getFile();
      candidates.push({ fileHandle: entry, file, isEliteName: /elitejim/i.test(lower) });
    } catch {
      // skip unreadable file
    }
  }
  if (!candidates.length) {
    throw new Error(tr('Nessun file di backup .json trovato nella cartella selezionata.'));
  }
  candidates.sort((a, b) => {
    if (a.isEliteName !== b.isEliteName) return a.isEliteName ? -1 : 1;
    return (b.file.lastModified || 0) - (a.file.lastModified || 0);
  });

  for (const cand of candidates) {
    try {
      const text = await cand.file.text();
      const parsed = JSON.parse(text);
      if (isValidEliteJimBackup(parsed)) {
        return {
          fileHandle: cand.fileHandle,
          file: cand.file,
          parsed,
        };
      }
    } catch {
      // keep trying older candidates if newest json is invalid
    }
  }
  throw new Error(tr('Nessun backup EliteJIM valido trovato nella cartella selezionata.'));
}

export async function readHandleFile(record) {
  if (!record?.handle) throw new Error(tr('Nessuna sorgente iCloud collegata.'));

  let fileHandle = record.handle;
  let file;
  let parsed;

  if (record.kind === 'directory') {
    const picked = await pickNewestBackupInDirectory(record.handle);
    fileHandle = picked.fileHandle;
    file = picked.file;
    parsed = picked.parsed;
  } else {
    file = await record.handle.getFile();
    const text = await file.text();
    parsed = JSON.parse(text);
    if (!isValidEliteJimBackup(parsed)) {
      throw new Error(tr('Il file selezionato non è un backup valido di EliteJIM.'));
    }
  }

  const normalized = normalizeBackupPayload(parsed);
  const workoutCount = normalized.state?.history?.length || 0;

  return {
    normalized,
    fileHandle,
    fileName: file.name || record.name || 'EliteJIM_Backup.json',
    lastModified: file.lastModified || Date.now(),
    fileSize: file.size || 0,
    workoutCount,
  };
}

export async function parseUploadedBackupFile(file) {
  if (!file) throw new Error(tr('Nessun file selezionato.'));
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (!isValidEliteJimBackup(parsed)) {
    throw new Error(tr('Il file selezionato non sembra essere un backup valido di EliteJIM.'));
  }
  const normalized = normalizeBackupPayload(parsed);
  return {
    normalized,
    fileName: file.name || 'EliteJIM_Backup.json',
    lastModified: file.lastModified || Date.now(),
    fileSize: file.size || 0,
    workoutCount: normalized.state?.history?.length || 0,
  };
}

export async function hydrateStoreFromBackup(
  normalized,
  {
    storage = getAppStorage(),
    storageKey = STORAGE_KEY,
    rehydrate = () => useStore.persist?.rehydrate?.(),
    isDemo = IS_DEMO,
  } = {},
) {
  if (isDemo) return false;
  const payload = normalizeBackupPayload(normalized);
  storage.setItem(storageKey, JSON.stringify(payload));
  if (typeof rehydrate === 'function') {
    await rehydrate();
  }
  return true;
}

export function buildSerializableBackupPayload(
  {
    storage = getAppStorage(),
    storageKey = STORAGE_KEY,
    storeState = useStore.getState(),
  } = {},
) {
  const raw = storage.getItem(storageKey);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (isValidEliteJimBackup(parsed)) {
        const normalized = normalizeBackupPayload(parsed);
        return {
          ...normalized,
          state: {
            ...normalized.state,
            lastBackupDate: Date.now(),
          },
        };
      }
    } catch {
      // fall through to live store snapshot
    }
  }
  return normalizeBackupPayload({
    state: {
      ...storeState,
      lastBackupDate: Date.now(),
    },
    version: 0,
  });
}

export async function saveCurrentStoreToHandle(record, deps = {}) {
  if (!record?.handle) {
    throw new Error(tr('Nessuna sorgente iCloud collegata.'));
  }
  const perm = await requestHandlePermission(record.handle, 'readwrite');
  if (perm !== 'granted') {
    throw new Error(tr('Permesso di scrittura negato per il file iCloud.'));
  }

  let targetFileHandle = record.handle;
  if (record.kind === 'directory') {
    let targetName = record.fileName || 'EliteJIM_Backup.json';
    try {
      const newest = await pickNewestBackupInDirectory(record.handle);
      if (newest?.fileHandle) targetFileHandle = newest.fileHandle;
      if (newest?.file?.name) targetName = newest.file.name;
    } catch {
      targetFileHandle = await record.handle.getFileHandle(targetName, { create: true });
    }
  }

  const payload = buildSerializableBackupPayload(deps);
  const serialized = JSON.stringify(payload, null, 2);
  const writable = await targetFileHandle.createWritable();
  await writable.write(serialized);
  await writable.close();

  let updatedLastModified = Date.now();
  try {
    const file = await targetFileHandle.getFile();
    updatedLastModified = file.lastModified || updatedLastModified;
  } catch {
    // ignore metadata read failure
  }

  if (typeof deps.onSaved === 'function') deps.onSaved();
  else useStore.getState().recordBackupExported?.();

  return {
    fileName: targetFileHandle.name || record.fileName || 'EliteJIM_Backup.json',
    lastModified: updatedLastModified,
    workoutCount: payload.state?.history?.length || 0,
  };
}
