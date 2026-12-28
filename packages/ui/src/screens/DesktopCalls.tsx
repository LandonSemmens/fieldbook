/**
 * Calls on the PC. The day sheet is the screen: he types on the line while he
 * talks, Enter puts them on the sheet, and any box on the sheet can be fixed
 * where it is. Everything works from the keyboard (see useQuickKeys).
 */
import { OUTCOME_KEYS } from '@fieldbook/core/tries';
import { type Dispatch, type ReactNode, type RefObject, type SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CallLists, NextCall, nextToDial, useCallGroups } from '../calls/CallLists';
import { DayTabs } from '../calls/DayTabs';
import { focusBox, LineBar } from '../calls/Line';
import { LiveSheet } from '../calls/LiveSheet';
import { NoticeLine } from '../calls/NoticeLine';
import { AgreedOffer } from '../review/AgreedOffer';
import { daysToPrint, usePrintDays } from '../calls/printing';
import { askForNotifications } from '../calls/reminders';
import '../calls/simple.css';
import { type Desk, useLine } from '../calls/useLine';
import { Button } from '../components/Button';
import { Icon } from '../components/icons';
import { Segments } from '../components/Segments';
import type { Stat } from '../components/StatsBar';
import type { AppData } from '../data';

/** Wide enough for two sheets side by side with nothing squeezed. */
const TWO_SHEETS = 1420;

export function DesktopCalls({
  data,
  now,
  update,
  top,
  onPerson,
  onScripts,
  startLead = null,
}: {
  /** Someone he tapped Call on, on another page. */
  startLead?: string | null;
  data: AppData;
  now: Date;
  update: Dispatch<SetStateAction<AppData>>;
  /** The strip on top, with what he just did in the middle of it. */
  top: (middle: ReactNode, stats: readonly Stat[]) => ReactNode;
  onPerson: (leadId: string) => void;
  onScripts: () => void;
}) {
  const desk = useLine({ data, now, update });
  useEffect(() => {
    if (startLead) desk.startLead(startLead);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startLead]);
  const { groups, view } = useCallGroups(data, now, desk);
  // Marked the last one: the next person is one press away.
  const next = useMemo(() => nextToDial(groups, data, now), [groups, data, now]);
  const print = usePrintDays(data, now);
  const line = useRef<HTMLDivElement>(null);
  const boxes = useRef<HTMLDivElement>(null);
  const said = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const wide = useWide(main, TWO_SHEETS);
  const pressing = useQuickKeys(desk, boxes);

  // The line was just sent off: the keyboard goes to what happened, so Undo is one Tab away and the next letter starts someone new.
  const { notice, empty } = desk;
  useEffect(() => {
    const at = document.activeElement;
    if (notice && empty && (!at || at === document.body || line.current?.contains(at))) said.current?.focus();
  }, [notice, empty]);
  // Someone was put on the line from the list: the number keys work right away.
  const { leadId } = desk.line;
  useEffect(() => {
    const at = document.activeElement;
    if (leadId && !(at instanceof HTMLInputElement)) line.current?.focus({ preventScroll: true });
  }, [leadId]);

  const askName = useCallback(() => focusBox(boxes.current, 'name'), []);
  const nothing = useCallback(() => {}, []);
  const { as } = desk.line;
  const setAs = (next: 'visit' | 'virtual') => {
    desk.put({ as: next });
    if (next === 'virtual') askForNotifications();
  };
  const shown = wide ? desk.days.slice(0, 2).includes(desk.day) ? desk.days.slice(0, 2) : [desk.days[0]!, desk.day] : [desk.day];

  return (
    <>
      {top(<NoticeLine desk={desk} ref={said} />, view.stats)}
      <div className="fb-desk">
        <aside aria-label="Who to call" className="fb-desk__list">
          <CallLists groups={groups} />
        </aside>
        <main className="fb-desk__main" ref={main}>
          <AgreedOffer data={data} now={now} update={update} />
          {next && desk.empty ? (
            <div className="fb-next--row">
              <NextCall r={next.r} title={next.title} />
            </div>
          ) : null}
          <div ref={line} tabIndex={-1} style={{ outline: 'none' }}>
            <LineBar desk={desk} data={data} boxes={boxes} pressing={pressing} onScripts={onScripts} onPerson={onPerson} />
          </div>
          <div className="fb-l__bar">
            <DayTabs desk={desk} both={wide} />
            <Segments
              label="Visit or virtual"
              value={as}
              onChange={setAs}
              options={[
                { id: 'visit', label: 'Visit' },
                { id: 'virtual', label: 'Virtual' },
              ]}
            />
            {as === 'virtual' && !empty ? (
              <button type="button" className="fb-l__link" onClick={() => (desk.put({ mode: 'book', time: 'now' }), desk.enter())}>
                Start it now
              </button>
            ) : null}
            <Button variant="action" style={{ minHeight: 36, marginLeft: 'auto' }} onClick={() => print(daysToPrint(data, desk.days, desk.day, desk.today))}>
              <Icon name="print" size={18} />
              Print
            </Button>
          </div>
          <div className="fb-desk__sheets">
            {shown.map((d) => (
              <LiveSheet key={d} day={d} desk={desk} data={data} now={now} onNeedsName={askName} onSaved={nothing} onPerson={onPerson} />
            ))}
          </div>
        </main>
      </div>
    </>
  );
}

function useWide(box: RefObject<HTMLElement | null>, from: number): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(([e]) => setWide(e!.contentRect.width >= from));
    o.observe(el);
    return () => o.disconnect();
  }, [box, from]);
  return wide;
}

const typingIn = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);

/** How long a lone 1 to 5 waits, in case it is the start of a time like 5:30. */
const WAIT = 350;

/**
 * With no box open, typing just works. Nobody on the line: a letter starts
 * their name, a digit their phone number. Somebody on it: 1 to 5 ends the call,
 * anything else goes in the Time box. Ctrl+Z takes back what he just did.
 */
function useQuickKeys(desk: Desk, boxes: RefObject<HTMLDivElement | null>): string | null {
  const latest = useRef(desk);
  latest.current = desk;
  const [pressing, setPressing] = useState<string | null>(null);
  useEffect(() => {
    let held: { key: string; timer: ReturnType<typeof setTimeout> } | null = null;
    const drop = () => {
      if (held) clearTimeout(held.timer);
      held = null;
      setPressing(null);
    };
    const type = (field: 'time' | 'name' | 'phone', text: string) => {
      const { line, set } = latest.current;
      // The letters are in the box before the next key can come.
      flushSync(() => set(field, line[field] + text));
      focusBox(boxes.current, field);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || typingIn(e.target)) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const d = latest.current;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && d.notice?.undo) {
        e.preventDefault();
        return d.notice.undo();
      }
      if (e.key === 'Enter' && !(e.target instanceof Element && e.target.closest('button, a, [role="grid"]'))) {
        e.preventDefault();
        return void d.enter();
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === ' ') return;
      e.preventDefault();
      if (d.empty) return type(/[\d(+]/.test(e.key) ? 'phone' : 'name', e.key);
      const before = held?.key ?? '';
      drop();
      const k = before ? undefined : OUTCOME_KEYS.find((o) => o.key === e.key);
      if (!k || d.person.doNotCall || d.line.mode === 'callback') return type('time', before + e.key);
      setPressing(k.key);
      held = {
        key: k.key,
        timer: setTimeout(() => {
          drop();
          latest.current.outcome(k);
        }, WAIT),
      };
    };
    const onPaste = (e: ClipboardEvent) => {
      if (typingIn(e.target)) return;
      const text = e.clipboardData?.getData('text').trim().split('\n')[0] ?? '';
      if (!text) return;
      e.preventDefault();
      type(text.replace(/\D/g, '').length >= 7 && !/[a-z]{3}/i.test(text) ? 'phone' : 'name', text);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
      drop();
    };
  }, [boxes]);
  return pressing;
}
