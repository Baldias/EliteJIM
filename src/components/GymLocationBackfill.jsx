import { useMemo, useState } from 'react';
import { Check, MapPin, RotateCcw } from 'lucide-react';
import { useStore } from '../store/useStore';
import { Sheet } from '../pages/monitoring/Sheet';
import {
  gymLabel,
  historyDateBounds,
  knownGymLocations,
  resolveManualGymLocation,
  unlocatedSummary,
  workoutsInDateRange,
} from '../utils/gymLocation';
import { locale, tr, trc } from '../i18n';

function formatDateKey(dateKey) {
  if (!dateKey) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).replace('.', '');
}

export default function GymLocationBackfill({ onClose }) {
  const history = useStore(s => s.history);
  const aliases = useStore(s => s.gymLocationAliases);
  const assignByDateRange = useStore(s => s.assignGymLocationByDateRange);
  const restoreLocations = useStore(s => s.restoreGymLocations);

  const known = useMemo(() => knownGymLocations(history, aliases), [history, aliases]);
  const unlocated = useMemo(() => unlocatedSummary(history), [history]);
  const allBounds = useMemo(() => historyDateBounds(history), [history]);

  const [fromDate, setFromDate] = useState(() => unlocated.firstDate || allBounds.firstDate || '');
  const [toDate, setToDate] = useState(() => unlocated.lastDate || allBounds.lastDate || '');
  const [selectedId, setSelectedId] = useState(() => known[0]?.location.id || '__new__');
  const [customName, setCustomName] = useState('');
  const [onlyUnlocated, setOnlyUnlocated] = useState(true);
  const [lastBatch, setLastBatch] = useState(null);

  const effectiveSelectedId = useMemo(() => {
    if (selectedId === '__clear__') {
      return onlyUnlocated ? (known[0]?.location.id || '__new__') : '__clear__';
    }
    if (selectedId === '__new__') return '__new__';
    return known.some(k => k.location.id === selectedId)
      ? selectedId
      : (known[0]?.location.id || '__new__');
  }, [selectedId, onlyUnlocated, known]);

  const isClear = effectiveSelectedId === '__clear__';

  const resolvedLocation = useMemo(() => {
    if (isClear) return null;
    if (effectiveSelectedId === '__new__') {
      return resolveManualGymLocation(customName, known);
    }
    return known.find(k => k.location.id === effectiveSelectedId)?.location || null;
  }, [isClear, effectiveSelectedId, customName, known]);

  const preview = useMemo(
    () => workoutsInDateRange(history, fromDate, toDate, { onlyUnlocated }),
    [history, fromDate, toDate, onlyUnlocated]
  );

  const canApply = preview.valid && preview.matched.length > 0 && (isClear || Boolean(resolvedLocation));

  const showUseAllUnlocated = Boolean(
    unlocated.firstDate &&
    unlocated.lastDate &&
    (fromDate !== unlocated.firstDate || toDate !== unlocated.lastDate)
  );

  const handleOnlyUnlocatedChange = (checked) => {
    setOnlyUnlocated(checked);
    if (checked && selectedId === '__clear__') {
      setSelectedId(known[0]?.location.id || '__new__');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canApply) return;
    const targetLocation = isClear ? null : resolvedLocation;
    const res = assignByDateRange(fromDate, toDate, targetLocation, { onlyUnlocated });
    if (res.updatedCount > 0) {
      setLastBatch({
        count: res.updatedCount,
        label: isClear ? null : gymLabel(targetLocation, aliases),
        previous: res.previous,
        fromDate,
        toDate,
      });
      if (!isClear && targetLocation) {
        setSelectedId(targetLocation.id);
        setCustomName('');
      }
      if (onlyUnlocated) {
        const nextUnlocated = unlocatedSummary(useStore.getState().history);
        if (nextUnlocated.count > 0 && nextUnlocated.firstDate && nextUnlocated.lastDate) {
          setFromDate(nextUnlocated.firstDate);
          setToDate(nextUnlocated.lastDate);
        }
      }
    }
  };

  const handleUndo = () => {
    if (!lastBatch) return;
    restoreLocations(lastBatch.previous);
    setFromDate(lastBatch.fromDate);
    setToDate(lastBatch.toDate);
    setLastBatch(null);
  };

  return (
    <Sheet title={tr('Località storico')} onClose={onClose}>
      <div className="gym-backfill">
        <div className="gym-backfill-summary">
          {history.length === 0 ? (
            <p className="gym-backfill-count">{tr('Nessun allenamento nello storico.')}</p>
          ) : unlocated.count > 0 ? (
            <>
              <p className="gym-backfill-count">
                {unlocated.count === 1
                  ? tr('1 allenamento senza località su {total}', { total: unlocated.total })
                  : tr('{n} allenamenti senza località su {total}', { n: unlocated.count, total: unlocated.total })}
              </p>
              {unlocated.firstDate && unlocated.lastDate && (
                <div className="gym-backfill-span">
                  <span>{formatDateKey(unlocated.firstDate)} – {formatDateKey(unlocated.lastDate)}</span>
                  {showUseAllUnlocated && (
                    <button
                      type="button"
                      className="gym-backfill-link"
                      onClick={() => {
                        setFromDate(unlocated.firstDate);
                        setToDate(unlocated.lastDate);
                      }}
                    >
                      {tr('Usa tutto il periodo')}
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="gym-backfill-count">
              {tr('Tutti i {total} allenamenti hanno già una località.', { total: unlocated.total })}
            </p>
          )}
        </div>

        {lastBatch && (
          <div className="gym-backfill-toast" role="status">
            <span>
              {lastBatch.label
                ? tr('Aggiornati {n} allenamenti → {place}', { n: lastBatch.count, place: lastBatch.label })
                : tr('Località rimossa da {n} allenamenti', { n: lastBatch.count })}
            </span>
            <button type="button" onClick={handleUndo}>
              <RotateCcw size={13} />
              {trc('undo', 'Annulla')}
            </button>
          </div>
        )}

        {history.length > 0 && (
          <form className="gym-backfill-form" onSubmit={handleSubmit}>
            <div className="gym-backfill-dates">
              <label>
                <span>{tr('Dal')}</span>
                <input
                  type="date"
                  value={fromDate}
                  max={toDate || undefined}
                  onChange={e => setFromDate(e.target.value)}
                />
              </label>
              <label>
                <span>{tr('Al')}</span>
                <input
                  type="date"
                  value={toDate}
                  min={fromDate || undefined}
                  onChange={e => setToDate(e.target.value)}
                />
              </label>
            </div>

            <div className="gym-backfill-field">
              <label htmlFor="gym-backfill-select">{tr('Località o palestra')}</label>
              {(known.length > 0 || !onlyUnlocated) && (
                <select
                  id="gym-backfill-select"
                  value={effectiveSelectedId}
                  onChange={e => setSelectedId(e.target.value)}
                >
                  {known.map(k => (
                    <option key={k.location.id} value={k.location.id}>
                      {k.label !== k.location.name ? `${k.label} (${k.location.name})` : k.label}
                    </option>
                  ))}
                  <option value="__new__">{tr('+ Nuova località o palestra')}</option>
                  {!onlyUnlocated && <option value="__clear__">{tr('Rimuovi località')}</option>}
                </select>
              )}

              {effectiveSelectedId === '__new__' && (
                <input
                  type="text"
                  className="autocomplete-input"
                  maxLength={80}
                  aria-label={tr('Località o palestra')}
                  placeholder={tr('Es. Milano o Palestra Centrale')}
                  value={customName}
                  onChange={e => setCustomName(e.target.value)}
                />
              )}
            </div>

            <label className="gym-backfill-check">
              <input
                type="checkbox"
                checked={onlyUnlocated}
                onChange={e => handleOnlyUnlocatedChange(e.target.checked)}
              />
              <span>{tr('Solo allenamenti senza località')}</span>
            </label>

            <p className="gym-backfill-preview" role="status">
              {!preview.valid
                ? tr('Scegli un intervallo di date valido.')
                : preview.matched.length === 0
                  ? tr('Nessun allenamento da aggiornare in questo periodo.')
                  : (
                    <>
                      {preview.matched.length === 1
                        ? tr('1 allenamento verrà aggiornato')
                        : tr('{n} allenamenti verranno aggiornati', { n: preview.matched.length })}
                      {preview.skippedLocated > 0 && ` · ${tr('{n} già taggati esclusi', { n: preview.skippedLocated })}`}
                    </>
                  )}
            </p>

            <button type="submit" className="ej-btn ej-btn--primary gym-backfill-submit" disabled={!canApply}>
              <Check size={16} />
              {isClear
                ? tr('Rimuovi località ({n})', { n: preview.matched.length })
                : tr('Assegna località ({n})', { n: preview.matched.length })}
            </button>
          </form>
        )}

        {history.length > 0 && (
          <div className="gym-backfill-breakdown">
            <h4>{tr('Riepilogo storico')}</h4>
            <div className="gym-backfill-list">
              {known.map(k => (
                <div key={k.location.id} className="gym-backfill-row">
                  <span className="gym-backfill-row-name"><MapPin size={13} /> {k.label}</span>
                  <span className="gym-backfill-row-meta">
                    {k.count} · {formatDateKey(k.firstDate)} – {formatDateKey(k.lastDate)}
                  </span>
                </div>
              ))}
              {unlocated.count > 0 && (
                <button
                  type="button"
                  className="gym-backfill-row is-unlocated"
                  onClick={() => {
                    if (unlocated.firstDate && unlocated.lastDate) {
                      setFromDate(unlocated.firstDate);
                      setToDate(unlocated.lastDate);
                    }
                  }}
                >
                  <span className="gym-backfill-row-name">{tr('Senza località')}</span>
                  <span className="gym-backfill-row-meta">
                    {unlocated.count} · {formatDateKey(unlocated.firstDate)} – {formatDateKey(unlocated.lastDate)}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
