import React, { useState } from 'react';
import { ChevronRight, Pin, Trash2, Zap } from 'lucide-react';
import { useStore } from '../store/useStore';
import { Sheet } from '../pages/monitoring/Sheet';
import { tr } from '../i18n';

const EMPTY_ARRAY = [];

export function MobilePinnedStrip() {
  const desktopPins = useStore(s => s.desktopPins) || EMPTY_ARRAY;
  const removeDesktopPin = useStore(s => s.removeDesktopPin);
  const [sheetOpen, setSheetOpen] = useState(false);

  if (!desktopPins.length) return null;

  const activePin = desktopPins[0];
  const extraCount = desktopPins.length - 1;

  const handleRemove = (id) => {
    const remaining = desktopPins.length - 1;
    removeDesktopPin(id);
    if (remaining <= 0) setSheetOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className="home-pinned-strip"
        onClick={() => setSheetOpen(true)}
        aria-label={`${tr('Pinned')}: ${activePin.title}`}
      >
        <span className="home-pinned-badge">
          <Pin size={11} />
          <span>{tr('Pinned')}</span>
        </span>
        <span className="home-pinned-title">{activePin.title}</span>
        {activePin.value && <span className="home-pinned-val">{activePin.value}</span>}
        {extraCount > 0 && <span className="home-pinned-more">+{extraCount}</span>}
        <ChevronRight size={15} className="home-pinned-chevron" />
      </button>

      {sheetOpen && (
        <Sheet title={tr('Pinned')} onClose={() => setSheetOpen(false)}>
          <div className="home-pinned-sheet-list">
            {desktopPins.map(pin => (
              <article key={pin.id} className="home-pinned-card">
                <div className="home-pinned-card-head">
                  <span className="home-pinned-cat">{pin.categoryLabel}</span>
                  <div className="home-pinned-card-right">
                    {pin.value && <span className="home-pinned-val">{pin.value}</span>}
                    <button
                      type="button"
                      className="ej-icon-btn ej-icon-btn--danger home-pinned-remove"
                      onClick={() => handleRemove(pin.id)}
                      title={tr('Rimuovi Pin')}
                      aria-label={tr('Rimuovi Pin')}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <h3 className="home-pinned-card-title">{pin.title}</h3>
                {pin.detail && <p className="home-pinned-card-detail">{pin.detail}</p>}

                {Array.isArray(pin.metrics) && pin.metrics.length > 0 && (
                  <div className="home-diag-metrics">
                    {pin.metrics.slice(0, 2).map(m => (
                      <div key={m.label} className="home-diag-metric">
                        <span>{m.label}</span>
                        <strong>{m.value}</strong>
                      </div>
                    ))}
                  </div>
                )}

                {pin.action && (
                  <div className="home-diag-action">
                    <Zap size={14} />
                    <span>
                      <strong>{tr('Azione')}: </strong>
                      {pin.action}
                    </span>
                  </div>
                )}
              </article>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
