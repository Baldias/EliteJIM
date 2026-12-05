import React, { useEffect, useRef, useState } from 'react';

export default function InfoTip({ title, text, align = 'left' }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span className="dj-info-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`dj-info-btn ${open ? 'is-open' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(v => !v);
        }}
        aria-label={title || 'Info'}
        aria-expanded={open}
      >
        ?
      </button>
      {open && (
        <div
          className={`dj-info-popover ${align === 'right' ? 'is-right' : ''}`}
          role="dialog"
          onClick={e => e.stopPropagation()}
        >
          {title && <div className="dj-info-title">{title}</div>}
          <div className="dj-info-body">{text}</div>
        </div>
      )}
    </span>
  );
}
