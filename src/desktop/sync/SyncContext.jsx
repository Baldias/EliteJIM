import React, { useCallback, useEffect, useRef, useState } from 'react';
import { IS_DEMO } from '../../demo/demoMode';
import { useStore } from '../../store/useStore';
import { SyncContext } from './syncState';
import {
  clearSavedHandle,
  hydrateStoreFromBackup,
  isDirectoryPickerSupported,
  isFileSystemAccessSupported,
  loadSavedHandle,
  parseUploadedBackupFile,
  pickBackupDirectory,
  pickBackupFile,
  queryHandlePermission,
  readHandleFile,
  requestHandlePermission,
  saveCurrentStoreToHandle,
  saveHandleRecord,
} from './icloudSync';

const FOCUS_CHECK_THROTTLE_MS = 4000;

export function SyncProvider({ children }) {
  const fsSupported = isFileSystemAccessSupported();
  const dirSupported = isDirectoryPickerSupported();

  const [status, setStatus] = useState(() => {
    if (IS_DEMO) return 'demo';
    return fsSupported ? 'idle' : 'unsupported';
  });
  const [source, setSource] = useState(null);
  const [error, setError] = useState(null);
  const [deltaNotice, setDeltaNotice] = useState(null);
  const [hasUnsavedDesktopEdits, setHasUnsavedDesktopEdits] = useState(false);

  const recordRef = useRef(null);
  const lastFocusCheckRef = useRef(0);
  const syncingRef = useRef(false);

  const applyReadResult = useCallback(async (record, result, { silentIfSame = false } = {}) => {
    if (silentIfSame && record?.lastModified && result.lastModified <= record.lastModified) {
      return false;
    }
    const prevWorkouts = useStore.getState().history?.length || 0;
    await hydrateStoreFromBackup(result.normalized);
    const nextWorkouts = result.workoutCount || 0;
    const nextRecord = {
      handle: record.handle,
      kind: record.kind,
      name: record.name,
      fileName: result.fileName,
      lastModified: result.lastModified,
      lastSyncedAt: Date.now(),
      workoutCount: nextWorkouts,
    };
    recordRef.current = nextRecord;
    await saveHandleRecord(nextRecord).catch(() => {});
    setSource({
      kind: nextRecord.kind,
      name: nextRecord.name,
      fileName: nextRecord.fileName,
      lastModified: nextRecord.lastModified,
      lastSyncedAt: nextRecord.lastSyncedAt,
      workoutCount: nextRecord.workoutCount,
    });
    setStatus('synced');
    setError(null);
    setHasUnsavedDesktopEdits(false);
    if (nextWorkouts !== prevWorkouts || !silentIfSame) {
      setDeltaNotice({
        workoutsDelta: nextWorkouts - prevWorkouts,
        syncedAt: Date.now(),
        fileName: result.fileName,
      });
    }
    return true;
  }, []);

  const syncFromRecord = useCallback(async (record, { askPermission = false, silentIfSame = false } = {}) => {
    if (IS_DEMO || !record?.handle || syncingRef.current) return false;
    syncingRef.current = true;
    if (!silentIfSame) setStatus('syncing');
    try {
      let perm = await queryHandlePermission(record.handle, 'read');
      if (perm !== 'granted') {
        if (!askPermission) {
          setStatus('needs_permission');
          return false;
        }
        perm = await requestHandlePermission(record.handle, 'read');
        if (perm !== 'granted') {
          setStatus('needs_permission');
          return false;
        }
      }
      const result = await readHandleFile(record);
      return await applyReadResult(record, result, { silentIfSame });
    } catch (err) {
      setError(err?.message || 'Errore sincronizzazione iCloud');
      setStatus(recordRef.current ? 'error' : 'unlinked');
      return false;
    } finally {
      syncingRef.current = false;
    }
  }, [applyReadResult]);

  // Initial load from IndexedDB handle on desktop startup
  useEffect(() => {
    if (IS_DEMO || !fsSupported) return;
    let cancelled = false;
    (async () => {
      const saved = await loadSavedHandle();
      if (cancelled) return;
      if (!saved?.handle) {
        setStatus('unlinked');
        return;
      }
      recordRef.current = saved;
      setSource({
        kind: saved.kind,
        name: saved.name,
        fileName: saved.fileName || saved.name,
        lastModified: saved.lastModified || null,
        lastSyncedAt: saved.lastSyncedAt || null,
        workoutCount: saved.workoutCount ?? null,
      });
      await syncFromRecord(saved, { askPermission: false, silentIfSame: false });
    })();
    return () => { cancelled = true; };
  }, [fsSupported, syncFromRecord]);

  // Auto-check iCloud file when desktop window regains focus
  useEffect(() => {
    if (IS_DEMO || !fsSupported) return;
    const checkOnFocus = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastFocusCheckRef.current < FOCUS_CHECK_THROTTLE_MS) return;
      lastFocusCheckRef.current = now;
      if (recordRef.current && !hasUnsavedDesktopEdits) {
        syncFromRecord(recordRef.current, { askPermission: false, silentIfSame: true });
      }
    };
    window.addEventListener('focus', checkOnFocus);
    document.addEventListener('visibilitychange', checkOnFocus);
    return () => {
      window.removeEventListener('focus', checkOnFocus);
      document.removeEventListener('visibilitychange', checkOnFocus);
    };
  }, [fsSupported, hasUnsavedDesktopEdits, syncFromRecord]);

  const linkFile = useCallback(async () => {
    setError(null);
    try {
      const picked = await pickBackupFile();
      const record = { ...picked, lastModified: 0 };
      recordRef.current = record;
      await syncFromRecord(record, { askPermission: true, silentIfSame: false });
      return true;
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'Impossibile collegare il file');
      }
      return false;
    }
  }, [syncFromRecord]);

  const linkDirectory = useCallback(async () => {
    setError(null);
    try {
      const picked = await pickBackupDirectory();
      const record = { ...picked, lastModified: 0 };
      recordRef.current = record;
      await syncFromRecord(record, { askPermission: true, silentIfSame: false });
      return true;
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'Impossibile collegare la cartella');
      }
      return false;
    }
  }, [syncFromRecord]);

  const syncNow = useCallback(async ({ askPermission = true } = {}) => {
    if (!recordRef.current) return false;
    return await syncFromRecord(recordRef.current, { askPermission, silentIfSame: false });
  }, [syncFromRecord]);

  const saveToIcloud = useCallback(async () => {
    if (IS_DEMO || !recordRef.current) return false;
    setStatus('syncing');
    setError(null);
    try {
      const savedMeta = await saveCurrentStoreToHandle(recordRef.current);
      const nextRecord = {
        ...recordRef.current,
        fileName: savedMeta.fileName,
        lastModified: savedMeta.lastModified,
        lastSyncedAt: Date.now(),
        workoutCount: savedMeta.workoutCount,
      };
      recordRef.current = nextRecord;
      await saveHandleRecord(nextRecord).catch(() => {});
      setSource({
        kind: nextRecord.kind,
        name: nextRecord.name,
        fileName: nextRecord.fileName,
        lastModified: nextRecord.lastModified,
        lastSyncedAt: nextRecord.lastSyncedAt,
        workoutCount: nextRecord.workoutCount,
      });
      setHasUnsavedDesktopEdits(false);
      setStatus('synced');
      setDeltaNotice({ workoutsDelta: 0, syncedAt: Date.now(), fileName: savedMeta.fileName, saved: true });
      return true;
    } catch (err) {
      setError(err?.message || 'Errore salvataggio su iCloud');
      setStatus('error');
      return false;
    }
  }, []);

  const unlinkSource = useCallback(async () => {
    await clearSavedHandle();
    recordRef.current = null;
    setSource(null);
    setError(null);
    setDeltaNotice(null);
    setHasUnsavedDesktopEdits(false);
    setStatus(IS_DEMO ? 'demo' : (fsSupported ? 'unlinked' : 'unsupported'));
  }, [fsSupported]);

  const importFileFallback = useCallback(async (file) => {
    setError(null);
    setStatus('syncing');
    try {
      const result = await parseUploadedBackupFile(file);
      const prevWorkouts = useStore.getState().history?.length || 0;
      await hydrateStoreFromBackup(result.normalized);
      setSource({
        kind: 'manual',
        name: result.fileName,
        fileName: result.fileName,
        lastModified: result.lastModified,
        lastSyncedAt: Date.now(),
        workoutCount: result.workoutCount,
      });
      setHasUnsavedDesktopEdits(false);
      setStatus('synced');
      setDeltaNotice({
        workoutsDelta: result.workoutCount - prevWorkouts,
        syncedAt: Date.now(),
        fileName: result.fileName,
      });
      return true;
    } catch (err) {
      setError(err?.message || 'Errore lettura file');
      setStatus(fsSupported ? 'unlinked' : 'unsupported');
      return false;
    }
  }, [fsSupported]);

  const dismissDeltaNotice = useCallback(() => setDeltaNotice(null), []);
  const markDesktopDirty = useCallback(() => setHasUnsavedDesktopEdits(true), []);

  return (
    <SyncContext.Provider
      value={{
        status,
        source,
        error,
        deltaNotice,
        hasUnsavedDesktopEdits,
        fsSupported,
        dirSupported,
        isDemo: IS_DEMO,
        linkFile,
        linkDirectory,
        syncNow,
        saveToIcloud,
        unlinkSource,
        importFileFallback,
        dismissDeltaNotice,
        markDesktopDirty,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}
