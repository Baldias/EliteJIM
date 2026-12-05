import { describe, expect, it, vi } from 'vitest';
import {
  buildSerializableBackupPayload,
  hydrateStoreFromBackup,
  isFileSystemAccessSupported,
  isValidEliteJimBackup,
  pickNewestBackupInDirectory,
  readHandleFile,
} from '../src/desktop/sync/icloudSync';

describe('desktop icloudSync', () => {
  it('detects File System Access API capability safely', () => {
    expect(isFileSystemAccessSupported({})).toBe(false);
    expect(isFileSystemAccessSupported({ showOpenFilePicker: () => {} })).toBe(true);
  });

  it('validates EliteJIM backup structures', () => {
    expect(isValidEliteJimBackup(null)).toBe(false);
    expect(isValidEliteJimBackup({ foo: 'bar' })).toBe(false);
    expect(isValidEliteJimBackup({ state: { history: [] } })).toBe(true);
    expect(isValidEliteJimBackup({ history: [], templates: [] })).toBe(true);
  });

  it('picks the newest valid EliteJIM backup inside an iCloud directory', async () => {
    const oldPayload = JSON.stringify({ state: { history: [{ id: '1' }] }, version: 0 });
    const newPayload = JSON.stringify({ state: { history: [{ id: '1' }, { id: '2' }] }, version: 0 });

    const dirHandle = {
      async *values() {
        yield { kind: 'file', name: 'notes.txt', getFile: async () => ({ lastModified: 9999, text: async () => 'hi' }) };
        yield { kind: 'file', name: 'EliteJIM_Backup.json', getFile: async () => ({ name: 'EliteJIM_Backup.json', lastModified: 1000, text: async () => oldPayload }) };
        yield { kind: 'file', name: 'EliteJIM_Backup 2.json', getFile: async () => ({ name: 'EliteJIM_Backup 2.json', lastModified: 5000, text: async () => newPayload }) };
      },
    };

    const picked = await pickNewestBackupInDirectory(dirHandle);
    expect(picked.file.name).toBe('EliteJIM_Backup 2.json');
    expect(picked.parsed.state.history.length).toBe(2);
  });

  it('reads single file handle and normalizes payload', async () => {
    const raw = JSON.stringify({ state: { history: [{ id: 'w1', startTime: 1000 }], templates: [] }, version: 0 });
    const record = {
      kind: 'file',
      name: 'EliteJIM_Backup.json',
      handle: {
        getFile: async () => ({ name: 'EliteJIM_Backup.json', lastModified: 4200, size: raw.length, text: async () => raw }),
      },
    };
    const res = await readHandleFile(record);
    expect(res.fileName).toBe('EliteJIM_Backup.json');
    expect(res.workoutCount).toBe(1);
    expect(res.normalized.state.scienceState).toBeTruthy();
  });

  it('hydrates storage and triggers Zustand rehydrate without modifying demo mode', async () => {
    const mem = new Map();
    const fakeStorage = {
      getItem: k => mem.get(k) ?? null,
      setItem: (k, v) => mem.set(k, v),
    };
    const rehydrate = vi.fn(async () => {});

    const demoSkip = await hydrateStoreFromBackup({ state: { history: [] } }, { storage: fakeStorage, storageKey: 'k', rehydrate, isDemo: true });
    expect(demoSkip).toBe(false);
    expect(rehydrate).not.toHaveBeenCalled();

    const ok = await hydrateStoreFromBackup({ state: { history: [{ id: 'x' }] } }, { storage: fakeStorage, storageKey: 'k', rehydrate, isDemo: false });
    expect(ok).toBe(true);
    expect(rehydrate).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mem.get('k')).state.history.length).toBe(1);

    const serialized = buildSerializableBackupPayload({ storage: fakeStorage, storageKey: 'k', storeState: {} });
    expect(serialized.state.lastBackupDate).toBeTypeOf('number');
  });
});
