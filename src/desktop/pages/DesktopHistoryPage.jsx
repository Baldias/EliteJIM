import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MapPin, Save, Search } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { gymLabel } from '../../utils/gymLocation';
import { getSessionNote, withSessionNote } from '../../utils/sessionNote';
import { useDesktopAccent, useDesktopState } from '../useDesktopState';
import { useDesktopSync } from '../sync/syncState';
import { buildAnnualHeatmap } from '../analytics/scienceMetrics';
import { locale, tr } from '../../i18n';

export default function DesktopHistoryPage() {
  const state = useDesktopState();
  const accent = useDesktopAccent();
  const updateHistoryWorkout = useStore(s => s.updateHistoryWorkout);
  const { markDesktopDirty } = useDesktopSync();
  const [searchParams] = useSearchParams();
  const requestedWorkout = searchParams.get('workout') || '';

  const [now] = useState(() => Date.now());
  const [query, setQuery] = useState('');
  const [heatMetric, setHeatMetric] = useState('sets');
  const [selectedId, setSelectedId] = useState(requestedWorkout);
  const [noteDraft, setNoteDraft] = useState(null);

  const heatmap = useMemo(() => buildAnnualHeatmap(state.history, { now, days: 365 }), [now, state.history]);

  const sortedWorkouts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...state.history]
      .sort((a, b) => Number(b.startTime) - Number(a.startTime))
      .filter(w => {
        if (!q) return true;
        if ((w.name || '').toLowerCase().includes(q)) return true;
        return (w.exercises || []).some(e => (e.name || '').toLowerCase().includes(q));
      });
  }, [query, state.history]);

  const selected = useMemo(
    () => sortedWorkouts.find(w => String(w.id) === String(selectedId)) || sortedWorkouts[0] || null,
    [selectedId, sortedWorkouts],
  );

  const maxHeat = useMemo(() => Math.max(1, ...heatmap.map(c => c[heatMetric] || 0)), [heatMetric, heatmap]);

  const weeks = useMemo(() => {
    const map = new Map();
    for (const c of heatmap) {
      if (!map.has(c.weekIndex)) map.set(c.weekIndex, []);
      map.get(c.weekIndex).push(c);
    }
    return [...map.values()];
  }, [heatmap]);

  const activeNote = selected ? getSessionNote(selected) : '';
  const currentDraft = noteDraft && noteDraft.id === selected?.id ? noteDraft.text : activeNote;

  const saveNote = () => {
    if (!selected) return;
    const updated = withSessionNote(selected, currentDraft);
    updateHistoryWorkout(selected.id, { sessionNote: updated.sessionNote || '' });
    markDesktopDirty();
    setNoteDraft(null);
  };

  return (
    <div className="dj-page">
      <div className="dj-page-header">
        <div className="dj-page-title-row">
          <h1 className="dj-page-title">{tr('Cronologia')}</h1>
          <span className="dj-page-datum">{state.history.length} {tr('sedute')}</span>
        </div>
        <div className="dj-tabs">
          {[
            { id: 'sets', label: tr('Serie') },
            { id: 'tonnage', label: tr('Tonnellaggio') },
            { id: 'prCount', label: 'PR' },
            { id: 'durationMin', label: tr('Durata') },
          ].map(m => (
            <button key={m.id} type="button" className={`dj-tab ${heatMetric === m.id ? 'is-active' : ''}`} onClick={() => setHeatMetric(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className="dj-card">
        <div className="dj-card-head">
          <h2 className="dj-card-title">{tr('Attività 365 giorni')}</h2>
        </div>
        <div style={{ overflowX: 'auto', paddingBottom: 4 }}>
          <div style={{ display: 'flex', gap: 3, minWidth: 740 }}>
            {weeks.map((week, wi) => (
              <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {week.map(cell => {
                  const val = cell[heatMetric] || 0;
                  const ratio = val > 0 ? Math.max(0.26, Math.min(1, val / maxHeat)) : 0;
                  const bg = val > 0 ? `rgba(${accent.rgb}, ${ratio})` : '#111111';
                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      title={`${cell.dateKey}: ${cell.workouts} sedute · ${cell.sets} serie · ${cell.tonnage} kg · ${cell.prCount} PR`}
                      onClick={() => { if (cell.workoutIds[0]) setSelectedId(cell.workoutIds[0]); }}
                      style={{
                        width: 11,
                        height: 11,
                        borderRadius: 2.5,
                        background: bg,
                        border: 'none',
                        padding: 0,
                        cursor: cell.workouts > 0 ? 'pointer' : 'default',
                      }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="dj-split-pane">
        <div className="dj-card" style={{ padding: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 8, background: '#000', border: '1px solid #1C1C1C' }}>
            <Search size={13} style={{ color: 'var(--dj-dim)' }} />
            <input
              className="dj-cmd-input"
              style={{ fontSize: '0.8rem' }}
              placeholder={tr('Cerca seduta o esercizio…')}
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </div>
          <div className="dj-list" style={{ maxHeight: '54vh' }}>
            {sortedWorkouts.map(w => {
              const sets = (w.exercises || []).reduce((s, e) => s + (e.sets || []).filter(x => x.done && !x.isWarmup).length, 0);
              return (
                <button
                  key={w.id}
                  type="button"
                  className={`dj-list-item ${String(selected?.id) === String(w.id) ? 'is-active' : ''}`}
                  onClick={() => setSelectedId(w.id)}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.82rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {w.name || tr('Allenamento')}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--dj-dim)' }}>
                      {new Date(w.startTime).toLocaleDateString(locale(), { weekday: 'short', day: '2-digit', month: 'short', year: '2-digit' })}
                    </div>
                  </div>
                  <span className="dj-tabular" style={{ fontSize: '0.74rem', color: 'var(--dj-dim)' }}>{sets}s</span>
                </button>
              );
            })}
          </div>
        </div>

        {!selected ? (
          <div className="dj-card dj-empty">{tr('Seleziona una seduta.')}</div>
        ) : (
          <div className="dj-card">
            <div className="dj-card-head">
              <div>
                <h2 className="dj-card-title" style={{ fontSize: '1.1rem' }}>{selected.name || tr('Allenamento')}</h2>
                <div className="dj-kpi-hint" style={{ marginTop: 4 }}>
                  <span>{new Date(selected.startTime).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
                  {selected.gymLocation && (
                    <span className="dj-tag">
                      <MapPin size={11} />
                      <span>{gymLabel(selected.gymLocation, state.gymLocationAliases)}</span>
                    </span>
                  )}
                </div>
              </div>
              <span className="dj-tag">
                {Math.max(0, Math.round((Number(selected.endTime) - Number(selected.startTime)) / 60000 || 0))} min
              </span>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="dj-input"
                style={{ flex: 1 }}
                placeholder={tr('Nota della sessione…')}
                value={currentDraft}
                onChange={e => setNoteDraft({ id: selected.id, text: e.target.value })}
              />
              {currentDraft !== activeNote && (
                <button type="button" className="dj-btn is-primary is-sm" onClick={saveNote}>
                  <Save size={12} />
                  <span>{tr('Applica')}</span>
                </button>
              )}
            </div>

            <div className="dj-row-list">
              {(selected.exercises || []).map((ex, idx) => (
                <div key={ex.id || idx} style={{ padding: '12px 0', borderBottom: '1px solid #161616' }}>
                  <div style={{ fontWeight: 650, fontSize: '0.86rem', marginBottom: 8 }}>{idx + 1}. {ex.name}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {(ex.sets || []).filter(s => s.done).map((s, si) => (
                      <span key={s.id || si} className="dj-tag" style={{ color: s.isWarmup ? 'var(--dj-dim)' : s.isDropset ? accent.color : 'var(--dj-text)' }}>
                        {s.isWarmup ? 'Risc. ' : s.isDropset ? 'Drop ' : s.isRestPause ? 'RP ' : ''}
                        {Number(s.kg) > 0 ? `${s.kg}kg × ${s.reps}` : `${s.reps} reps`}
                        {s.rir === 0 || s.rir === 1 ? ` · R${s.rir}` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
