import React from 'react';
import { Pin } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { useDesktopSync } from '../sync/syncState';
import { tr } from '../../i18n';

/**
 * Toggle button to pin a Desktop-only metric, alert, or action to the top of Mobile Home.
 */
export default function PinToMobileButton({ pin, compact = false, label = null }) {
  const desktopPins = useStore(s => s.desktopPins || []);
  const toggleDesktopPin = useStore(s => s.toggleDesktopPin);
  const { markDesktopDirty } = useDesktopSync();

  if (!pin?.id) return null;
  const isPinned = desktopPins.some(p => p.id === pin.id);

  const handleClick = (e) => {
    e.stopPropagation();
    toggleDesktopPin(pin);
    markDesktopDirty();
  };

  return (
    <button
      type="button"
      className={`dj-btn is-sm ${isPinned ? 'is-primary' : ''}`}
      style={compact ? { padding: '5px 8px' } : undefined}
      onClick={handleClick}
      aria-pressed={isPinned}
      title={isPinned ? tr('Rimuovi dai Pinned mobile') : tr('Pinna in Home Mobile')}
    >
      <Pin size={12} style={isPinned ? { transform: 'rotate(20deg)' } : undefined} />
      {!compact && <span>{label || (isPinned ? tr('Pinnato') : tr('Pinna'))}</span>}
    </button>
  );
}
