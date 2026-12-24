/** Putting a recording on a person: a search of his people, one tap. Used when a recording has no name yet. */
import type { Lead } from '@fieldbook/core/schema';
import { useMemo, useState } from 'react';

export function PersonPicker({ leads, onPick, label = 'Who was this?' }: { leads: readonly Pick<Lead, 'id' | 'name' | 'phone' | 'archived_at'>[]; onPick: (lead: Pick<Lead, 'id' | 'name' | 'phone'>) => void; label?: string }) {
  const [q, setQ] = useState('');
  const found = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const digits = s.replace(/\D/g, '');
    return leads.filter((l) => !l.archived_at && (l.name.toLowerCase().includes(s) || (digits.length >= 3 && (l.phone ?? '').replace(/\D/g, '').includes(digits)))).slice(0, 6);
  }, [leads, q]);
  return (
    <div className="fb-rv__picker">
      <label className="fb-field-label" htmlFor="rv-person">
        {label}
      </label>
      <input id="rv-person" className="fb-field" type="search" placeholder="Start typing a name or number" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      {found.length ? (
        <ul className="fb-rv__picks">
          {found.map((l) => (
            <li key={l.id}>
              <button type="button" className="fb-rv__pick" onClick={() => (onPick(l), setQ(''))}>
                <span>{l.name}</span>
                {l.phone ? <span className="fb-mono fb-muted">{l.phone}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : q.trim() ? (
        <p className="fb-muted fb-small" style={{ margin: 0 }}>
          No one with that name or number.
        </p>
      ) : null}
    </div>
  );
}
