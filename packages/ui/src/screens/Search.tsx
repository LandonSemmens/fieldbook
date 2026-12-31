/**
 * One search box for everything: people by name or number, pages, and
 * settings. Ctrl+K (or /) opens it on the PC, the magnifier on the phone.
 */
import { createContext, type KeyboardEvent, type ReactNode, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { CallLink } from '../calls/CallLink';
import { findPeople } from '../calls/person';
import '../calls/simple.css';
import { Icon, type IconName } from '../components/icons';
import { type AppData, leadsView } from '../data';
import './search.css';
import { PAGE_WORDS, type SettingsPageId } from './settingsList';

export interface SearchPage {
  id: string;
  label: string;
  /** Other words that should find it. */
  words?: string;
  icon: IconName;
  open: () => void;
}

/** Opens the search box. Null where there is none. */
export const SearchContext = createContext<(() => void) | null>(null);

/** The words he may use for a group of settings besides its name. */
const GROUP_ALSO: Record<SettingsPageId, string> = {
  schedule: 'days hours slots seats booking call clinic',
  messages: 'ottn virt wording template',
  look: 'dark light theme text size color style paper clean navy bright sun',
  menus: 'tabs order first opens',
  driving: 'google apple waze map directions start',
  printed: 'why name paper blank rows',
  confirm: 'texts confirm message tomorrow remind thank you first draft shortcut',
  recording: 'record florida consent',
  rebuttals: 'objections pushback listen ai gemini key say',
  history: 'called before forget numbers',
  callScreen: 'calls sheet pushback record script call list buttons',
  goals: 'scoreboard target presets booked presentations referrals dials signed',
  outcomes: 'closed no show buttons',
  lists: 'columns numbers stats',
  reminders: 'notifications alarm check-in morning',
  hours: 'early late guard before after',
};

export function settingsPages(open: (g: SettingsPageId) => void): SearchPage[] {
  return (Object.keys(PAGE_WORDS) as SettingsPageId[]).map((g) => ({ id: `set-${g}`, label: PAGE_WORDS[g].title, words: `settings ${GROUP_ALSO[g]} ${PAGE_WORDS[g].line}`, icon: 'settings', open: () => open(g) }));
}

export function SearchButton({ phone = false }: { phone?: boolean }) {
  const open = useContext(SearchContext);
  if (!open) return null;
  return phone ? (
    <button type="button" className="fb-search-open fb-search-open--phone" aria-label="Search" onClick={open}>
      <Icon name="search" />
    </button>
  ) : (
    <button type="button" className="fb-search-open" onClick={open}>
      <Icon name="search" size={16} />
      Search <kbd>Ctrl K</kbd>
    </button>
  );
}

/** Opens and closes the box, and listens for Ctrl+K. */
export function SearchHost({ data, now, pages, onPerson, layout, children }: { data: AppData; now: Date; pages: () => readonly SearchPage[]; onPerson: (leadId: string) => void; layout: 'phone' | 'desktop'; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const show = useRef(() => setOpen(true)).current;
  useEffect(() => {
    if (layout === 'phone') return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [layout]);
  return (
    <SearchContext.Provider value={show}>
      {children}
      {open ? <SearchBox data={data} now={now} pages={pages()} onPerson={onPerson} onClose={() => setOpen(false)} layout={layout} /> : null}
    </SearchContext.Provider>
  );
}

interface Hit {
  key: string;
  icon: IconName;
  name: string;
  sub: string;
  phone?: string | null;
  open: () => void;
}

function SearchBox({ data, now, pages, onPerson, onClose, layout }: { data: AppData; now: Date; pages: readonly SearchPage[]; onPerson: (leadId: string) => void; onClose: () => void; layout: 'phone' | 'desktop' }) {
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  // Back to where he was when it closes.
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => from?.focus?.();
  }, []);
  const stateOf = useMemo(() => new Map(leadsView(data, now).all.map((r) => [r.id, r])), [data, now]);
  const hits = useMemo((): Hit[] => {
    const q = text.trim().toLowerCase();
    const people = findPeople(data, text, 6).map((l): Hit => {
      const r = stateOf.get(l.id);
      return { key: l.id, icon: 'leads', name: l.name, sub: [r?.state, l.phone, l.address].filter(Boolean).join(', '), phone: l.do_not_call || l.do_not_contact ? null : l.phone, open: () => onPerson(l.id) };
    });
    /** Every word he typed begins a word of the page's name or its other words. */
    const has = (p: SearchPage) => {
      const words = `${p.label} ${p.words ?? ''}`.toLowerCase().split(/[\s,.]+/);
      return q.split(/\s+/).every((t) => words.some((w) => w.startsWith(t)));
    };
    const found = q ? pages.filter(has) : pages.filter((p) => !p.id.startsWith('set-'));
    found.sort((a, b) => Number(b.label.toLowerCase().startsWith(q)) - Number(a.label.toLowerCase().startsWith(q)));
    return [...people, ...found.slice(0, q ? 8 : 20).map((p): Hit => ({ key: p.id, icon: p.icon, name: p.label, sub: p.id.startsWith('set-') ? 'Settings' : '', open: p.open }))];
  }, [text, data, pages, onPerson, stateOf]);
  const on = Math.min(at, hits.length - 1);
  useEffect(() => {
    list.current?.children[on]?.scrollIntoView?.({ block: 'nearest' });
  }, [on]);

  const go = (h: Hit) => {
    onClose();
    h.open();
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return e.preventDefault(), onClose();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAt(Math.max(0, Math.min(hits.length - 1, on + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter' && e.target === box.current && hits[on]) {
      e.preventDefault();
      go(hits[on]!);
    }
  };
  return (
    <div className={`fb-search fb-search--${layout}`} role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="fb-search__card" role="dialog" aria-modal="true" aria-label="Search" onKeyDown={keys}>
        <div className="fb-search__top">
          <Icon name="search" />
          <input
            ref={box}
            className="fb-search__box"
            type="search"
            value={text}
            onChange={(e) => (setText(e.target.value), setAt(0))}
            placeholder="A person, a number, a page or a setting"
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-activedescendant={hits[on] ? `${id}-${on}` : undefined}
            aria-label="Search"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="fb-l__link" onClick={onClose}>
            Close
          </button>
        </div>
        {hits.length ? (
          <ul className="fb-search__list" id={`${id}-list`} role="listbox" aria-label="Results" ref={list}>
            {hits.map((h, i) => (
              <li key={h.key} id={`${id}-${i}`} role="option" aria-selected={i === on} className="fb-search__hit" onClick={() => go(h)} onMouseMove={() => i !== on && setAt(i)}>
                <Icon name={h.icon} />
                <span className="fb-search__words">
                  <b>{h.name}</b>
                  {h.sub ? <span className="fb-muted">{h.sub}</span> : null}
                </span>
                {h.phone ? (
                  <span className="fb-who__call" onClick={(e) => (e.stopPropagation(), onClose())}>
                    <CallLink leadId={h.key} name={h.name} phone={h.phone} />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="fb-search__none">Nothing called “{text.trim()}”.</p>
        )}
      </div>
    </div>
  );
}

