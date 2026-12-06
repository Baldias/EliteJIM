import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_EXERCISE_RANGE, resolveDefaultRange } from '../src/utils/progressRange';
import { gymLabel } from '../src/utils/gymLocation';
import { bindChartScrub } from '../src/hooks/useChartScrub';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('resolveDefaultRange', () => {
  const now = new Date('2026-12-05T12:00:00Z').getTime();
  const monthsAgo = (m) => {
    const d = new Date(now);
    d.setMonth(d.getMonth() - m);
    return d.getTime();
  };

  it('defaults to 3m when sessions are empty or recent', () => {
    expect(resolveDefaultRange([], now)).toBe(DEFAULT_EXERCISE_RANGE);
    expect(resolveDefaultRange([{ time: monthsAgo(1) }], now)).toBe('3m');
  });

  it('expands to 6m, 1y, or max when all sessions are older than 3m', () => {
    expect(resolveDefaultRange([{ time: monthsAgo(4) }], now)).toBe('6m');
    expect(resolveDefaultRange([{ time: monthsAgo(8) }], now)).toBe('1y');
    expect(resolveDefaultRange([{ time: monthsAgo(15) }], now)).toBe('max');
  });
});

describe('gymLabel null-safety', () => {
  it('handles null or undefined aliases without throwing', () => {
    const loc = { id: 'it:mi:milano', name: 'Milano' };
    expect(gymLabel(loc, null)).toBe('Milano');
    expect(gymLabel(loc, undefined)).toBe('Milano');
    expect(gymLabel(loc, { 'it:mi:milano': 'Virgin Active' })).toBe('Virgin Active');
    expect(gymLabel(null, null)).toBe('Località non disponibile');
  });
});

describe('bindChartScrub', () => {
  function createMockChart(dots) {
    const listeners = new Map();
    const nodes = dots.map(({ time, x }) => ({
      getAttribute: (attr) => (attr === 'data-time' ? String(time) : null),
      getBoundingClientRect: () => ({ left: x - 5, width: 10 }),
    }));
    const el = {
      querySelectorAll: () => nodes,
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: (type) => listeners.delete(type),
    };
    const emit = (type, event) => listeners.get(type)?.({ type, cancelable: true, preventDefault: vi.fn(), ...event });
    return { el, emit };
  }

  it('scrubs nearest dot on horizontal drag and prevents page scroll', () => {
    const rafQueue = [];
    vi.stubGlobal('requestAnimationFrame', (cb) => { rafQueue.push(cb); return rafQueue.length; });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const picked = [];
    const { el, emit } = createMockChart([{ time: 1000, x: 50 }, { time: 2000, x: 150 }, { time: 3000, x: 250 }]);
    const cleanup = bindChartScrub(el, () => (t) => picked.push(t));

    emit('touchstart', { touches: [{ clientX: 52, clientY: 100 }] });
    const prevent = vi.fn();
    emit('touchmove', { touches: [{ clientX: 145, clientY: 102 }], preventDefault: prevent });
    expect(prevent).toHaveBeenCalledTimes(1);
    while (rafQueue.length) rafQueue.shift()();
    expect(picked).toEqual([2000]);

    emit('touchmove', { touches: [{ clientX: 248, clientY: 103 }], preventDefault: prevent });
    while (rafQueue.length) rafQueue.shift()();
    expect(picked).toEqual([2000, 3000]);

    emit('touchend', { touches: [] });
    cleanup();
  });

  it('leaves vertical drags to page scrolling without picking or preventing default', () => {
    vi.stubGlobal('requestAnimationFrame', vi.fn());
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const picked = [];
    const { el, emit } = createMockChart([{ time: 1000, x: 50 }, { time: 2000, x: 150 }]);
    const cleanup = bindChartScrub(el, () => (t) => picked.push(t));

    emit('touchstart', { touches: [{ clientX: 150, clientY: 100 }] });
    const prevent = vi.fn();
    emit('touchmove', { touches: [{ clientX: 151, clientY: 130 }], preventDefault: prevent });
    emit('touchmove', { touches: [{ clientX: 250, clientY: 140 }], preventDefault: prevent });
    emit('touchend', { touches: [] });

    expect(prevent).not.toHaveBeenCalled();
    expect(picked).toEqual([]);
    cleanup();
  });

  it('selects nearest dot on clean single-finger tap', () => {
    vi.stubGlobal('requestAnimationFrame', vi.fn());
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const picked = [];
    const { el, emit } = createMockChart([{ time: 1000, x: 50 }, { time: 2000, x: 150 }]);
    const cleanup = bindChartScrub(el, () => (t) => picked.push(t));

    emit('touchstart', { touches: [{ clientX: 142, clientY: 100 }] });
    emit('touchend', { touches: [] });

    expect(picked).toEqual([2000]);
    cleanup();
  });

  it('ignores multi-touch pinch gestures and stray lift taps', () => {
    vi.stubGlobal('requestAnimationFrame', vi.fn());
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const picked = [];
    const { el, emit } = createMockChart([{ time: 1000, x: 50 }, { time: 2000, x: 150 }]);
    const cleanup = bindChartScrub(el, () => (t) => picked.push(t));

    emit('touchstart', { touches: [{ clientX: 50, clientY: 100 }] });
    emit('touchstart', { touches: [{ clientX: 50, clientY: 100 }, { clientX: 200, clientY: 100 }] });
    emit('touchmove', { touches: [{ clientX: 80, clientY: 100 }] });
    emit('touchend', { touches: [{ clientX: 200, clientY: 100 }] });
    emit('touchend', { touches: [] });

    expect(picked).toEqual([]);
    cleanup();
  });
});
