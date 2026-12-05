import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/useStore';
import { normalizeBackupPayload } from '../src/utils/backup';
import { runAthleteDiagnostics } from '../src/desktop/analytics/diagnostics';

const DAY = 86400000;
const NOW = new Date('2026-12-01T12:00:00Z').getTime();

describe('desktop <-> mobile communication bridge (desktopPins & diagnostics)', () => {
  beforeEach(() => {
    useStore.setState({ desktopPins: [] });
  });

  it('adds quick notes, toggles desktop pins, removes individual pins, and enforces cap of 12', () => {
    const store = useStore.getState();
    store.addDesktopNotePin({ title: '   ', detail: 'ignored' });
    expect(useStore.getState().desktopPins).toEqual([]);

    store.addDesktopNotePin({ title: 'Panca: fermo 1s', detail: 'Tieni scapole addotte' });
    expect(useStore.getState().desktopPins.length).toBe(1);
    expect(useStore.getState().desktopPins[0].categoryLabel).toBe('Promemoria');

    store.toggleDesktopPin({
      id: 'sci:readiness',
      kind: 'science',
      categoryLabel: 'Science Lab',
      title: 'Prontezza Deload',
      value: '78/100',
      detail: 'Carico ottimale',
    });
    expect(useStore.getState().desktopPins.length).toBe(2);
    expect(useStore.getState().desktopPins[0].id).toBe('sci:readiness');

    // Re-toggling same id removes it
    store.toggleDesktopPin({ id: 'sci:readiness', title: 'Prontezza Deload' });
    expect(useStore.getState().desktopPins.length).toBe(1);

    // Enforce cap at 12
    for (let i = 0; i < 15; i++) {
      store.toggleDesktopPin({ id: `pin-${i}`, title: `Pin ${i}` });
    }
    expect(useStore.getState().desktopPins.length).toBe(12);

    store.removeDesktopPin('pin-14');
    expect(useStore.getState().desktopPins.some(p => p.id === 'pin-14')).toBe(false);
  });

  it('preserves desktopPins cleanly across iCloud JSON backup normalization', () => {
    const samplePins = [
      { id: 'diag:imb-push-pull', kind: 'diagnostic', categoryLabel: 'Squilibrio', title: 'Squilibrio Spinta/Tirata', detail: 'Aggiungi 3 serie', action: 'Inserisci Pulley', pinnedAt: NOW },
    ];
    const normalized = normalizeBackupPayload({
      state: { history: [], templates: [], desktopPins: samplePins },
      version: 0,
    });
    expect(normalized.state.desktopPins).toEqual(samplePins);

    const legacyNormalized = normalizeBackupPayload({ history: [], templates: [] });
    expect(legacyNormalized.state.desktopPins).toEqual([]);
  });

  it('returns top-3 prioritized issues plus concrete actions for Mobile Home Cosa non va', () => {
    const history = [
      {
        id: 'h1',
        name: 'Spinta',
        startTime: NOW - 40 * DAY,
        endTime: NOW - 40 * DAY + 3600000,
        exercises: [{ id: 'e1', name: 'Panca Piana Bilanciere', sets: Array.from({ length: 12 }, (_, i) => ({ id: `1-${i}`, kg: '80', reps: '8', done: true })) }],
      },
      {
        id: 'h2',
        name: 'Spinta',
        startTime: NOW - 26 * DAY,
        endTime: NOW - 26 * DAY + 3600000,
        exercises: [{ id: 'e2', name: 'Panca Piana Bilanciere', sets: Array.from({ length: 6 }, (_, i) => ({ id: `2-${i}`, kg: '80', reps: '8', done: true })) }],
      },
      {
        id: 'h3',
        name: 'Spinta',
        startTime: NOW - 13 * DAY,
        endTime: NOW - 13 * DAY + 3600000,
        exercises: [{ id: 'e3', name: 'Panca Piana Bilanciere', sets: Array.from({ length: 12 }, (_, i) => ({ id: `3-${i}`, kg: '80', reps: '8', done: true })) }],
      },
      {
        id: 'h4',
        name: 'Spinta',
        startTime: NOW - 3 * DAY,
        endTime: NOW - 3 * DAY + 3600000,
        exercises: [{ id: 'e4', name: 'Panca Piana Bilanciere', sets: Array.from({ length: 6 }, (_, i) => ({ id: `4-${i}`, kg: '80', reps: '8', done: true })) }],
      },
    ];
    const diag = runAthleteDiagnostics({ history }, { now: NOW });
    expect(diag.alerts.length).toBeGreaterThanOrEqual(3);
    expect(diag.alerts.every(a => typeof a.action === 'string' && a.action.length > 0)).toBe(true);
  });
});
