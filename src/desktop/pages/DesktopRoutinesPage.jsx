import React, { useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { getAllExercises, normalizeName } from '../../data/exercises';
import { useDesktopState } from '../useDesktopState';
import { useDesktopSync } from '../sync/syncState';
import { tr } from '../../i18n';

export default function DesktopRoutinesPage() {
  const state = useDesktopState();
  const updateTemplate = useStore(s => s.updateTemplate);
  const { markDesktopDirty } = useDesktopSync();

  const [selectedId, setSelectedId] = useState(() => state.templates[0]?.id || '');
  const [draft, setDraft] = useState(null);

  const db = useMemo(
    () => getAllExercises(state.customExercises, state.exerciseOverrides),
    [state.customExercises, state.exerciseOverrides],
  );
  const catalog = useMemo(() => new Map(db.map(e => [normalizeName(e.name), e])), [db]);

  const activeTemplate = useMemo(
    () => state.templates.find(t => String(t.id) === String(selectedId)) || state.templates[0] || null,
    [selectedId, state.templates],
  );

  const current = draft && String(draft.id) === String(activeTemplate?.id) ? draft : activeTemplate;

  const muscleSummary = useMemo(() => {
    if (!current) return [];
    const counts = {};
    for (const ex of current.exercises || []) {
      const cat = catalog.get(normalizeName(ex.name))?.category || 'Altro';
      counts[cat] = (counts[cat] || 0) + (Number(ex.setsCount) || 0);
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [catalog, current]);

  const updateExerciseField = (idx, field, value) => {
    if (!current) return;
    const nextExercises = (current.exercises || []).map((ex, i) => (i === idx ? { ...ex, [field]: value } : ex));
    setDraft({ ...current, exercises: nextExercises });
  };

  const commitDraft = () => {
    if (!draft) return;
    updateTemplate(draft);
    markDesktopDirty();
    setDraft(null);
  };

  return (
    <div className="dj-page">
      <div className="dj-page-header">
        <div className="dj-page-title-row">
          <h1 className="dj-page-title">{tr('Schede')}</h1>
          <span className="dj-page-datum">{state.templates.length}</span>
        </div>
        {draft && (
          <button type="button" className="dj-btn is-primary is-sm" onClick={commitDraft}>
            <Save size={13} />
            <span>{tr('Applica')}</span>
          </button>
        )}
      </div>

      <div className="dj-split-pane">
        <div className="dj-card" style={{ padding: 10 }}>
          <div className="dj-list">
            {state.templates.map(tpl => {
              const totalSets = (tpl.exercises || []).reduce((s, e) => s + (Number(e.setsCount) || 0), 0);
              return (
                <button
                  key={tpl.id}
                  type="button"
                  className={`dj-list-item ${String(activeTemplate?.id) === String(tpl.id) ? 'is-active' : ''}`}
                  onClick={() => { setSelectedId(tpl.id); setDraft(null); }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>{tpl.name}</div>
                    <div className="dj-tabular" style={{ fontSize: '0.73rem', color: 'var(--dj-dim)' }}>
                      {(tpl.exercises || []).length} ex · {totalSets} {tr('serie')}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {!current ? (
          <div className="dj-card dj-empty">{tr('Nessuna scheda disponibile.')}</div>
        ) : (
          <div className="dj-card">
            <div className="dj-card-head">
              <input
                className="dj-input"
                style={{ fontSize: '1rem', fontWeight: 700, width: 'min(360px, 100%)' }}
                value={current.name || ''}
                onChange={e => setDraft({ ...current, name: e.target.value })}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {muscleSummary.map(([m, count]) => (
                  <span key={m} className="dj-tag">{m} {count}</span>
                ))}
              </div>
            </div>

            <div className="dj-table-wrap">
              <table className="dj-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{tr('Esercizio')}</th>
                    <th>{tr('Serie')}</th>
                    <th>Reps</th>
                    <th>{tr('Recupero (s)')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(current.exercises || []).map((ex, idx) => (
                    <tr key={`${ex.name}-${idx}`}>
                      <td style={{ color: 'var(--dj-dim)' }}>{idx + 1}</td>
                      <td style={{ fontWeight: 600 }}>{ex.name}</td>
                      <td>
                        <input
                          type="number"
                          min="1"
                          max="15"
                          className="dj-input"
                          style={{ width: 64 }}
                          value={ex.setsCount ?? 3}
                          onChange={e => updateExerciseField(idx, 'setsCount', Math.max(1, parseInt(e.target.value, 10) || 1))}
                        />
                      </td>
                      <td>
                        <input
                          className="dj-input"
                          style={{ width: 88 }}
                          value={ex.targetReps ?? ''}
                          onChange={e => updateExerciseField(idx, 'targetReps', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="15"
                          className="dj-input"
                          style={{ width: 76 }}
                          value={ex.restTime ?? 90}
                          onChange={e => updateExerciseField(idx, 'restTime', Math.max(0, parseInt(e.target.value, 10) || 0))}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
