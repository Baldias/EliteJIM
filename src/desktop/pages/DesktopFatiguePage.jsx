import React, { useMemo, useState } from 'react';
import Model from 'react-body-highlighter';
import { getAllExercises } from '../../data/exercises';
import { computeMuscleFatigue, FATIGUE_MUSCLES, readiness, READINESS } from '../../utils/muscleFatigue';
import { resolveUserGender } from '../../utils/splits';
import { useDesktopAccent, useDesktopState } from '../useDesktopState';
import InfoTip from '../components/InfoTip';
import { locale, tr } from '../../i18n';

const formatReady = (hours) => {
  if (hours <= 0) return tr('Pronto');
  if (hours < 24) return `~${hours}h`;
  return `~${Math.round((hours / 24) * 2) / 2}g`;
};

export default function DesktopFatiguePage() {
  const state = useDesktopState();
  const accent = useDesktopAccent();
  const [now] = useState(() => Date.now());
  const [selectedMuscle, setSelectedMuscle] = useState(null);

  const db = useMemo(
    () => getAllExercises(state.customExercises, state.exerciseOverrides),
    [state.customExercises, state.exerciseOverrides],
  );

  const gender = resolveUserGender(state);
  const { visible, tired, modelData, readySuggestions } = useMemo(() => {
    const all = computeMuscleFatigue(state.history, db, now, { gender }).filter(m => FATIGUE_MUSCLES[m.muscle]);
    const fatigued = all.filter(m => readiness(m.fatigue) > 0);
    const data = fatigued.map(m => ({ name: m.muscle, muscles: [m.muscle], frequency: readiness(m.fatigue) }));
    const tiredSet = new Set(fatigued.filter(m => readiness(m.fatigue) === 2).map(m => m.muscle));
    const readyList = Object.entries(FATIGUE_MUSCLES)
      .filter(([key]) => !tiredSet.has(key))
      .slice(0, 6)
      .map(([, label]) => label);
    return { visible: all, tired: fatigued, modelData: data, readySuggestions: readyList };
  }, [db, gender, now, state.history]);

  const handleMuscleClick = ({ muscle }) => {
    const key = muscle === 'left-soleus' || muscle === 'right-soleus' ? 'calves' : muscle;
    if (FATIGUE_MUSCLES[key]) setSelectedMuscle(key);
  };

  // Monochrome + active accent highlights for body map
  const mapColors = ['#6E6E73', accent.color];

  return (
    <div className="dj-page">
      <div className="dj-page-header">
        <div className="dj-page-title-row">
          <h1 className="dj-page-title">{tr('Fatica & Recupero')}</h1>
          <InfoTip
            title={tr('Modello Fatica 96h')}
            text={tr('Stima la fatica residua di ogni distretto in base alle serie dirette (+50% assistenti) delle ultime 96 ore. Sotto 25% = pronto, 25–50% = volume ridotto, >50% = meglio aspettare.')}
          />
        </div>
        <div className="dj-controls-row" style={{ fontSize: '0.76rem', color: 'var(--dj-muted)', gap: 14 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span className="dj-dot" /> {tr('Pronto')}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span className="dj-dot is-white" /> {tr('Quasi')}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span className="dj-dot is-accent" /> {tr('Attendi')}</span>
        </div>
      </div>

      <div className="dj-bento-2">
        <div className="dj-card">
          <div className="dj-card-head">
            <h2 className="dj-card-title">{tr('Mappa Muscolare')}</h2>
            {selectedMuscle && <span className="dj-tag">{FATIGUE_MUSCLES[selectedMuscle]}</span>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, placeItems: 'center', padding: '10px 0' }}>
            <div style={{ width: '100%', maxWidth: 205 }}>
              <div style={{ textAlign: 'center', fontSize: '0.68rem', color: 'var(--dj-dim)', marginBottom: 6, fontWeight: 700, textTransform: 'uppercase' }}>{tr('Fronte')}</div>
              <Model data={modelData} highlightedColors={mapColors} bodyColor="#1F1F22" type="anterior" onClick={handleMuscleClick} style={{ width: '100%' }} />
            </div>
            <div style={{ width: '100%', maxWidth: 205 }}>
              <div style={{ textAlign: 'center', fontSize: '0.68rem', color: 'var(--dj-dim)', marginBottom: 6, fontWeight: 700, textTransform: 'uppercase' }}>{tr('Retro')}</div>
              <Model data={modelData} highlightedColors={mapColors} bodyColor="#1F1F22" type="posterior" onClick={handleMuscleClick} style={{ width: '100%' }} />
            </div>
          </div>

          <div style={{ padding: '10px 12px', borderRadius: 8, background: '#050505', border: '1px solid #181818', fontSize: '0.8rem' }}>
            <span style={{ color: 'var(--dj-text)', fontWeight: 650 }}>{tr('Pronti oggi')}: </span>
            <span style={{ color: 'var(--dj-muted)' }}>{readySuggestions.join(' · ')}</span>
          </div>
        </div>

        <div className="dj-card">
          <div className="dj-card-head">
            <h2 className="dj-card-title">{tr('Recupero per Distretto')}</h2>
            <span className="dj-page-datum">{tired.length} {tr('in recupero')}</span>
          </div>
          {visible.length === 0 ? (
            <div className="dj-empty">{tr('Nessuna seduta nelle ultime 96 ore.')}</div>
          ) : (
            <div className="dj-table-wrap">
              <table className="dj-table">
                <thead>
                  <tr>
                    <th>{tr('Muscolo')}</th>
                    <th>{tr('Fatica')}</th>
                    <th>{tr('Serie 96h')}</th>
                    <th>{tr('Ultimo')}</th>
                    <th>{tr('Stato')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map(m => {
                    const lvl = readiness(m.fatigue);
                    const pct = Math.round(m.fatigue * 100);
                    const dot = lvl === 2 ? 'is-accent' : lvl === 1 ? 'is-white' : '';
                    return (
                      <tr
                        key={m.muscle}
                        className={`is-clickable ${selectedMuscle === m.muscle ? 'is-selected' : ''}`}
                        onClick={() => setSelectedMuscle(m.muscle)}
                      >
                        <td style={{ fontWeight: 600 }}>{FATIGUE_MUSCLES[m.muscle] || m.muscle}</td>
                        <td style={{ width: 120 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div className="dj-progress-track" style={{ flex: 1 }}>
                              <div className="dj-progress-fill" style={{ width: `${pct}%`, background: lvl === 2 ? accent.color : '#F5F5F5' }} />
                            </div>
                            <span style={{ fontSize: '0.75rem', width: 32 }}>{pct}%</span>
                          </div>
                        </td>
                        <td>{m.sets}</td>
                        <td style={{ color: 'var(--dj-muted)' }}>{new Date(m.lastAt).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                        <td>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.76rem' }}>
                            <span className={`dj-dot ${dot}`} />
                            <span>{formatReady(m.readyInHours)} · {READINESS[lvl].label}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
