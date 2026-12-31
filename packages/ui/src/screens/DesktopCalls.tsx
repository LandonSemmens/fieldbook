/**
 * Calls on the PC. The day sheet is the screen: he clicks a row and writes, like
 * his paper one, and Enter puts them on it. Around it is only what he picked
 * (Settings, Call screen): what to say when they push back and the Record
 * button to begin with. Everything works from the keyboard (see useQuickKeys).
 */
import { formatDay, type ISODate } from '@fieldbook/core/dates';
import { OUTCOME_KEYS } from '@fieldbook/core/tries';
import { type Dispatch, type ReactNode, type RefObject, type SetStateAction, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { type CallGroup, CallLists, nextToDial, useCallGroups } from '../calls/CallLists';
import { DayTabs } from '../calls/DayTabs';
import { HoursPanel } from '../calls/HoursPanel';
import { CallStatus, focusBox, Pushback, Script } from '../calls/Line';
import { LiveSheet } from '../calls/LiveSheet';
import { NoticeLine } from '../calls/NoticeLine';
import { AgreedOffer } from '../review/AgreedOffer';
import { RecordButton } from '../review/RecordButton';
import { daysToPrint, usePrintDays } from '../calls/printing';
import '../calls/simple.css';
import { type Desk, useLine } from '../calls/useLine';
import { Button } from '../components/Button';
import { Icon } from '../components/icons';
import type { Stat } from '../components/StatsBar';
import type { AppData } from '../data';
import { useSettings } from '../settings';
import { CallPieces } from './SettingsGroups';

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
  const pieces = useSettings().settings.callScreen;
  useEffect(() => {
    if (startLead) desk.startLead(startLead);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startLead]);
  const { groups, view } = useCallGroups(data, now, desk);
  const print = usePrintDays(data, now);
  const page = useRef<HTMLDivElement>(null);
  const said = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const wide = useWide(main, TWO_SHEETS);
  const pressing = useQuickKeys(desk, page);
  const [open, setOpen] = useState<'list' | 'pieces' | null>(null);
  /** The day whose hours are open. */
  const [hours, setHours] = useState<ISODate | null>(null);
  const onHours = useCallback((day: ISODate) => setHours((was) => (was === day ? null : day)), []);
  const closeHours = useCallback(() => setHours(null), []);
  const [fixing, setFixing] = useState<string | null>(null);
  const close = useCallback(() => setOpen(null), []);
  // Marked the last one: the next person is one press away.
  const next = useMemo(() => (pieces.list ? nextToDial(groups, data, now) : null), [pieces.list, groups, data, now]);
  const waiting = groups.reduce((n, g) => n + (g.id === 'later' || g.id === 'beyond' ? 0 : g.rows.length), 0);

  // The row was just sent off: the keyboard goes to what happened, so Undo is one Tab away and the next letter starts someone new.
  const { notice, empty } = desk;
  useEffect(() => {
    const at = document.activeElement;
    if (notice && empty && (!at || at === document.body || at.classList.contains('fb-live__in'))) said.current?.focus();
  }, [notice, empty]);

  const latest = useRef(data);
  latest.current = data;
  const onPrint = () => {
    // Whoever he is still writing down is on the paper too.
    let ok = false;
    flushSync(() => void (ok = desk.leaveRow()));
    if (ok) print(daysToPrint(latest.current, desk.days, desk.day, desk.today));
  };
  const shown = wide ? (desk.days.slice(0, 2).includes(desk.day) ? desk.days.slice(0, 2) : [desk.days[0]!, desk.day]) : [desk.day];

  return (
    <>
      {top(<NoticeLine desk={desk} ref={said} />, view.stats)}
      <div className="fb-desk" ref={page}>
        <main className="fb-desk__main" ref={main}>
          <AgreedOffer data={data} now={now} update={update} />
          <div className="fb-l__bar">
            {pieces.list ? (
              <Button aria-expanded={open === 'list'} onClick={() => setOpen(open === 'list' ? null : 'list')}>
                Call list <span className="fb-mono">{waiting}</span>
              </Button>
            ) : null}
            <DayTabs desk={desk} both={wide} />
            <span className="fb-l__gap" />
            <Button aria-expanded={open === 'pieces'} onClick={() => setOpen(open === 'pieces' ? null : 'pieces')}>
              What shows here
            </Button>
            <Button onClick={onPrint}>
              <Icon name="print" size={18} />
              Print
            </Button>
            {pieces.record ? <RecordButton /> : null}
          </div>
          <CallStatus
            desk={desk}
            data={data}
            pressing={pressing}
            fixing={fixing}
            onPerson={onPerson}
            next={
              next ? (
                <button type="button" className="fb-l__link" onClick={next.r.open}>
                  Next: {next.r.name}
                </button>
              ) : null
            }
          />
          {pieces.script || pieces.pushback ? (
            <div className="fb-l__help">
              {pieces.script ? <Script desk={desk} onScripts={onScripts} /> : null}
              {pieces.pushback ? <Pushback desk={desk} /> : null}
            </div>
          ) : null}
          <div className="fb-desk__sheets">
            {shown.map((d) => (
              <LiveSheet key={d} day={d} desk={desk} data={data} now={now} onFixing={setFixing} onPerson={onPerson} onHours={onHours} hoursOpen={hours === d} />
            ))}
          </div>
        </main>
        {open === 'list' ? <Drawer groups={groups} onClose={close} /> : null}
        {open === 'pieces' ? (
          <Over className="fb-desk__pop" title="What shows here" onClose={close}>
            <CallPieces />
          </Over>
        ) : null}
        {hours ? (
          <Over key={hours} className="fb-desk__pop" title={`Hours for ${formatDay(hours)}`} onClose={closeHours}>
            <HoursPanel day={hours} desk={desk} onClose={closeHours} />
          </Over>
        ) : null}
      </div>
    </>
  );
}

/** The call list, over the left of the sheet. Picking somebody closes it. */
function Drawer({ groups, onClose }: { groups: readonly CallGroup[]; onClose: () => void }) {
  const picking = useMemo(() => groups.map((g): CallGroup => ({ ...g, rows: g.rows.map((r) => ({ ...r, open: () => (onClose(), r.open()) })) })), [groups, onClose]);
  return (
    <Over className="fb-desk__drawer" title="Call list" onClose={onClose}>
      <CallLists groups={picking} />
    </Over>
  );
}

/** Something over the sheet for a moment. Escape or a click outside puts it away, and the keyboard goes back to where it was. */
function Over({ className, title, onClose, children }: { className: string; title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const from = document.activeElement;
    box.current?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      // Its own button closes it by itself.
      if (e.target instanceof Element && !box.current?.contains(e.target) && !e.target.closest('[aria-expanded="true"]')) onClose();
    };
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      if (from instanceof HTMLElement && (!document.activeElement || document.activeElement === document.body)) from.focus({ preventScroll: true });
    };
  }, [onClose]);
  return (
    <div ref={box} className={className} role="dialog" aria-labelledby={id} tabIndex={-1} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onClose())}>
      <div className="fb-desk__overtop">
        <h2 id={id}>{title}</h2>
        <button type="button" className="fb-l__link" onClick={onClose}>
          Close
        </button>
      </div>
      {children}
    </div>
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
 * With no box open, typing just works, on the first open row of the day in
 * front. Nobody on the line: a letter starts their name, a digit their phone
 * number. Somebody on it: 1 to 5 ends the call, anything else goes in the Time
 * box. Ctrl+Z takes back what he just did.
 */
function useQuickKeys(desk: Desk, page: RefObject<HTMLDivElement | null>): string | null {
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
      const d = latest.current;
      // Somebody already on the line keeps their place: only the row is new.
      if (!d.to) flushSync(() => void d.startFirst());
      // The letters are in the box before the next key can come.
      flushSync(() => (field === 'time' ? latest.current.typeTime(text) : latest.current.set(field, latest.current.line[field] + text)));
      focusBox(page.current, field);
      if (field === 'time') (document.activeElement as HTMLInputElement | null)?.setSelectionRange?.(text.length, text.length);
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
      if (d.nobody) return type(/[\d(+]/.test(e.key) ? 'phone' : 'name', e.key);
      const before = held?.key ?? '';
      drop();
      const k = before ? undefined : OUTCOME_KEYS.find((o) => o.key === e.key);
      if (d.line.mode === 'callback') return;
      if (!k || d.person.doNotCall) return type('time', before + e.key);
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
  }, [page]);
  return pressing;
}
