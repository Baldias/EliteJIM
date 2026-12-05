import { describe, expect, it } from 'vitest';
import {
  buildCustomDesktopReport,
  buildExecutiveReport,
  executiveReportToMarkdown,
  reportToCsv,
  reportToMarkdown,
} from '../src/desktop/report/customReportBuilder';

const DAY = 86400000;
const NOW = new Date('2026-12-01T12:00:00Z').getTime();

describe('desktop customReportBuilder', () => {
  const state = {
    bodyweight: 78,
    userXP: 1200,
    history: [
      {
        id: 'w1',
        name: 'Spinta',
        startTime: NOW - 35 * DAY,
        endTime: NOW - 35 * DAY + 3600000,
        sessionNote: 'Ottimo focus',
        exercises: [{
          id: 'e1',
          name: 'Panca Piana Bilanciere',
          sets: [
            { id: 's1', kg: '80', reps: '8', done: true, rir: 1 },
            { id: 's2', kg: '80', reps: '8', done: true, rir: 0 },
          ],
        }],
      },
      {
        id: 'w2',
        name: 'Spinta',
        startTime: NOW - 20 * DAY,
        endTime: NOW - 20 * DAY + 3600000,
        exercises: [{
          id: 'e2',
          name: 'Panca Piana Bilanciere',
          sets: [{ id: 's1', kg: '82.5', reps: '8', done: true, rir: 1 }],
        }],
      },
      {
        id: 'w3',
        name: 'Spinta',
        startTime: NOW - 5 * DAY,
        endTime: NOW - 5 * DAY + 3600000,
        exercises: [{
          id: 'e3',
          name: 'Panca Piana Bilanciere',
          sets: [{ id: 's1', kg: '85', reps: '8', done: true, rir: 1 }],
        }],
      },
    ],
  };

  it('builds modular report sections respecting selected modules', () => {
    const report = buildCustomDesktopReport(state, {
      title: 'Check Mensile',
      periodDays: 90,
      sections: ['kpi', 'forecasts', 'exercises', 'notes'],
    }, { now: NOW });

    expect(report.kpi.workouts).toBe(3);
    expect(report.diagnostics).toBeNull();
    expect(report.science).toBeNull();
    expect(report.forecasts.exercises.length).toBe(1);
    expect(report.exercises[0].deltaPct).toBeGreaterThan(0);
    expect(report.notes.length).toBe(1);
  });

  it('exports valid CSV and Markdown output', () => {
    const report = buildCustomDesktopReport(state, { periodDays: 90 }, { now: NOW });
    const csv = reportToCsv(report);
    const md = reportToMarkdown(report);

    expect(csv).toContain('Panca Piana Bilanciere');
    expect(csv.split('\n').length).toBeGreaterThan(3);
    expect(md).toContain('# Report Atleta EliteJIM');
    expect(md).toContain('Previsioni Mensili sui Carichi');
  });

  it('builds executive presentation report excluding sparse/new exercises and surfacing gaps + action plan', () => {
    const execState = {
      bodyweight: 78,
      history: [
        {
          id: 'e1',
          name: 'Upper',
          startTime: NOW - 65 * DAY,
          endTime: NOW - 65 * DAY + 3600000,
          exercises: [
            { id: 'x1', name: 'Panca Piana Bilanciere', sets: [{ id: 's1', kg: '80', reps: '8', done: true }] },
            { id: 'x2', name: 'Curl Bilanciere', sets: [{ id: 's1', kg: '35', reps: '10', done: true }] },
          ],
        },
        {
          id: 'e2',
          name: 'Upper',
          startTime: NOW - 45 * DAY,
          endTime: NOW - 45 * DAY + 3600000,
          exercises: [
            { id: 'x1', name: 'Panca Piana Bilanciere', sets: [{ id: 's1', kg: '82.5', reps: '8', done: true }] },
            { id: 'x2', name: 'Curl Bilanciere', sets: [{ id: 's1', kg: '35', reps: '10', done: true }] },
          ],
        },
        {
          id: 'e3',
          name: 'Upper',
          startTime: NOW - 25 * DAY,
          endTime: NOW - 25 * DAY + 3600000,
          exercises: [
            { id: 'x1', name: 'Panca Piana Bilanciere', sets: [{ id: 's1', kg: '85', reps: '8', done: true }] },
            { id: 'x2', name: 'Curl Bilanciere', sets: [{ id: 's1', kg: '35', reps: '10', done: true }] },
          ],
        },
        {
          id: 'e4',
          name: 'Upper',
          startTime: NOW - 3 * DAY,
          endTime: NOW - 3 * DAY + 3600000,
          exercises: [
            { id: 'x1', name: 'Panca Piana Bilanciere', sets: [{ id: 's1', kg: '87.5', reps: '8', done: true }] },
            { id: 'x2', name: 'Curl Bilanciere', sets: [{ id: 's1', kg: '35', reps: '10', done: true }] },
            // Brand new exercise with only 1 entry: MUST be excluded
            { id: 'x3', name: 'French Press Manubri', sets: [{ id: 's1', kg: '20', reps: '12', done: true }] },
          ],
        },
      ],
    };

    const exec = buildExecutiveReport(execState, { periodDays: 90, now: NOW });
    expect(exec.topProgressions.map(p => p.name)).toContain('Panca Piana Bilanciere');
    expect(exec.stallRisks.map(s => s.name)).toContain('Curl Bilanciere');
    expect(exec.topProgressions.map(p => p.name)).not.toContain('French Press Manubri');
    expect(exec.stallRisks.map(s => s.name)).not.toContain('French Press Manubri');
    expect(exec.kpi.excludedSparseCount).toBe(1);
    expect(exec.actionPlan.length).toBeGreaterThanOrEqual(2);

    const execMd = executiveReportToMarkdown(exec);
    expect(execMd).toContain('# Report EliteJIM');
    expect(execMd).toContain("## Piano d'azione");
  });

  it('ignores single off sessions in stallRisks while still catching multi-session regressions', () => {
    const mkSession = (id, daysAgo, benchKg, rowKg) => ({
      id,
      name: 'Upper',
      startTime: NOW - daysAgo * DAY,
      endTime: NOW - daysAgo * DAY + 3600000,
      exercises: [
        { id: `${id}-b`, name: 'Panca Piana Bilanciere', sets: [{ id: 's1', kg: String(benchKg), reps: '8', done: true }] },
        { id: `${id}-r`, name: 'Rematore con Bilanciere', sets: [{ id: 's1', kg: String(rowKg), reps: '8', done: true }] },
      ],
    });
    const noisyState = {
      bodyweight: 78,
      history: [
        mkSession('n1', 72, 80, 80),
        mkSession('n2', 54, 82.5, 80),
        mkSession('n3', 36, 85, 80),
        mkSession('n4', 18, 87.5, 72.5),
        // Bench has 1 isolated off day (76kg); Row has 2 consecutive declining days (72.5 -> 70)
        mkSession('n5', 3, 76, 70),
      ],
    };

    const exec = buildExecutiveReport(noisyState, { periodDays: 90, now: NOW });
    expect(exec.topProgressions.map(p => p.name)).toContain('Panca Piana Bilanciere');
    expect(exec.stallRisks.map(s => s.name)).not.toContain('Panca Piana Bilanciere');
    expect(exec.stallRisks.map(s => s.name)).toContain('Rematore con Bilanciere');
  });
});
