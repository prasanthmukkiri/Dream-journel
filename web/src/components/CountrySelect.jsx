import React, { useEffect, useRef, useState } from 'react';
import { COUNTRIES } from '../lib/countries';

// Dark-theme country picker. Replaces the native <select>, whose OS-rendered
// dropdown ignores the app's theme (white background + light text = unreadable,
// and flaky to select on some browsers). Fully styled + searchable.
export default function CountrySelect({ value, onChange, error }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  const selected = COUNTRIES.find((c) => c.name === value);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const list = q ? COUNTRIES.filter((c) => c.name.toLowerCase().includes(q.toLowerCase())) : COUNTRIES;

  return (
    <div className={'csel' + (error ? ' input-err' : '')} ref={ref}>
      <button type="button" className="csel-btn" onClick={() => setOpen((v) => !v)} aria-haspopup="listbox" aria-expanded={open}>
        <span className={selected ? '' : 'csel-ph'}>{selected ? `${selected.flag} ${selected.name}` : 'Select your country'}</span>
        <span className="csel-caret">▾</span>
      </button>
      {open ? (
        <div className="csel-pop" role="listbox">
          <input className="csel-search" autoFocus placeholder="Search countries…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="csel-list">
            {list.map((c) => (
              <button type="button" key={c.name} role="option" aria-selected={c.name === value}
                className={'csel-item' + (c.name === value ? ' on' : '')}
                onClick={() => { onChange(c.name); setOpen(false); setQ(''); }}>
                <span className="csel-flag">{c.flag}</span>
                <span className="csel-name">{c.name}</span>
                {c.name === value ? <span className="csel-check">✓</span> : null}
              </button>
            ))}
            {list.length === 0 ? <div className="csel-empty">No match</div> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
