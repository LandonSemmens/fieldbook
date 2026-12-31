/**
 * The groups of Settings. Each one is a few controls with a line of plain words under them.
 * A choice (a switch, a step, a pick) saves at once. Typing saves when he stops or leaves the box.
 * Something that has to be right as a whole (the time slots) saves with its own button.
 * "Put back the usual" is at the bottom of every group and asks twice.
 */
import { fillText } from '@fieldbook/core/confirm';
import { STYLE_NAMES } from '@fieldbook/core/texts';
import { addDays, formatTime, fromMinutes, toISODate, toMinutes } from '@fieldbook/core/dates';
import { RECORDING_RULES } from '@fieldbook/core/recording';
import { applyChanges, revertChanges } from '@fieldbook/core/apply';
import { clearNumber, rememberedNumbers } from '@fieldbook/core/called-before';
import { SureButton } from '../components/Sure';
import { buildMessage, checkTemplate, DEFAULT_TEMPLATES, MESSAGE_FIELDS, templateFor } from '@fieldbook/core/messages';
import { emptyChanges, RuleError } from '@fieldbook/core/booking';
import { TEXT_STYLES, VISIT_OUTCOMES, type VisitOutcome } from '@fieldbook/core/schema';
import {
  CALL_PIECES,
  type CallPiece,
  type LookStyle,
  OPENS_BY_TIME,
  type TextBody,
  DEFAULT_SETTINGS,
  type ExtraOutcome,
  FORGET_CHOICES,
  type GroupId,
  groupProblem,
  OUTCOME_NAMES,
  outcomeName,
  type Settings,
} from '@fieldbook/core/settings';
import { type SlotRange, slotsForDay } from '@fieldbook/core/slots';
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { Choices } from '../components/Choices';
import { Icon } from '../components/icons';
import { Segments } from '../components/Segments';
import { Stepper } from '../components/Stepper';
import { SwitchRow } from '../components/Switch';
import { setTheme, useTheme } from '../theme';
import { type AppData, makeCtx } from '../data';
import type { LiveData } from '../live';
import { AiLine, RebuttalLines } from '../calls/RebuttalEditor';
import { DESKTOP_SECTIONS, PHONE_TABS } from '../sections';
import { useSettings } from '../settings';
import { hoursOf, PAGE_WORDS, type SettingsPageId } from './settingsList';

export interface GroupProps {
  data: AppData;
  now: Date;
  live: Pick<LiveData, 'update' | 'now'>;
  layout: 'phone' | 'desktop';
}

// ---------------------------------------------------------------- the small parts

/** One thing to set: its name, a line of what it does, then the control. */
function Setting({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="fb-settings__section">
      <div className="fb-settings__head">{title}</div>
      {hint ? <p className="fb-settings__hint fb-muted">{hint}</p> : null}
      {children}
    </section>
  );
}

/** Saves a group and keeps the sentence when it can't. */
function useGroup<G extends GroupId>(group: G) {
  const { settings, save } = useSettings();
  const [problem, setProblem] = useState<string | null>(null);
  const put = (patch: Partial<Settings[G]>) => {
    try {
      save(group, { ...settings[group], ...patch });
      setProblem(null);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'That can’t be saved.');
    }
  };
  return { value: settings[group], put, problem, setProblem };
}

const Problem = ({ text }: { text: string | null }) => (text ? <p className="fb-settings__problem" role="alert">{text}</p> : null);

/** A line of typing. Saves 0.6 seconds after he stops, and when he leaves the box. */
function TextSetting({
  label,
  value,
  onCommit,
  placeholder,
  multiline = false,
  rows = 3,
  mono = false,
  max = 200,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
  mono?: boolean;
  max?: number;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef({ draft, onCommit });
  latest.current = { draft, onCommit };
  // A change from somewhere else (another device) shows, unless he is in the middle of typing.
  useEffect(() => {
    if (!dirty.current) setDraft(value);
  }, [value]);
  const flush = () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    latest.current.onCommit(latest.current.draft);
  };
  // Leaving the page counts as leaving the box.
  useEffect(() => flush, []);
  const change = (v: string) => {
    dirty.current = true;
    setDraft(v);
    latest.current = { ...latest.current, draft: v };
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  };
  const common = {
    id,
    className: `fb-field${mono ? ' fb-mono' : ''}`,
    value: draft,
    placeholder,
    maxLength: max,
    autoComplete: 'off',
    onBlur: flush,
    style: { minHeight: 'var(--fb-target)' } as const,
  };
  return (
    <div>
      <label className="fb-field-label" htmlFor={id}>
        {label}
      </label>
      {multiline ? <textarea {...common} rows={rows} onChange={(e) => change(e.target.value)} /> : <input {...common} onChange={(e) => change(e.target.value)} />}
    </div>
  );
}

/** Asks twice, so a slip of the thumb doesn't throw away a group of settings. */
function ResetGroup({ group, onReset }: { group: SettingsPageId; onReset: () => void }) {
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 5000);
    return () => clearTimeout(t);
  }, [sure]);
  return (
    <div className="fb-settings__reset">
      <Button
        variant={sure ? 'late' : 'secondary'}
        onClick={() => {
          if (!sure) return setSure(true);
          onReset();
          setSure(false);
          setDone(true);
        }}
      >
        <Icon name="undo" size={16} />
        {sure ? 'Tap again to put it back' : `Put back the usual ${PAGE_WORDS[group].title.toLowerCase()}`}
      </Button>
      <span className="fb-muted fb-small" role="status">
        {done ? 'Back to the usual.' : 'Everything on this page goes back to how Fieldbook started.'}
      </span>
    </div>
  );
}

function Group({ group, onReset, children }: { group: SettingsPageId; onReset: () => void; children: ReactNode }) {
  return (
    <div className="fb-settings__group">
      <div className="fb-card" style={{ paddingTop: 0, paddingBottom: 0 }}>
        {children}
      </div>
      <ResetGroup group={group} onReset={onReset} />
    </div>
  );
}

const minutesWords = (n: number) => `${n} min`;

// ---------------------------------------------------------------- Schedule

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

function Hours({ title, hint, ranges, onChange }: { title: string; hint: string; ranges: SlotRange[]; onChange: (r: SlotRange[]) => void }) {
  const [from, setFrom] = useState('12:00');
  const [to, setTo] = useState('20:00');
  const set = (i: number, patch: Partial<SlotRange>) => onChange(ranges.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const add = () => {
    const last = ranges.at(-1);
    const start = last ? last.end : '12:00';
    const end = fromMinutes(Math.min(toMinutes(start) + 60, 23 * 60 + 59));
    onChange([...ranges, { start, end }]);
  };
  const hourly = () => {
    const out: SlotRange[] = [];
    for (let m = toMinutes(from); m + 60 <= toMinutes(to); m += 60) out.push({ start: fromMinutes(m), end: fromMinutes(m + 60) });
    if (out.length) onChange(out);
  };
  return (
    <Setting title={title} hint={hint}>
      <div className="fb-hours">
        {ranges.length === 0 ? <p className="fb-muted fb-small">No slots. Nobody can be booked on these days.</p> : null}
        {ranges.map((r, i) => (
          <div className="fb-hours__row" key={i}>
            <input className="fb-field" type="time" aria-label={`${title}, slot ${i + 1} starts`} value={r.start} onChange={(e) => e.target.value && set(i, { start: e.target.value })} />
            <span className="fb-hours__to">to</span>
            <input className="fb-field" type="time" aria-label={`${title}, slot ${i + 1} ends`} value={r.end} onChange={(e) => e.target.value && set(i, { end: e.target.value })} />
            <Button className="fb-btn--square" aria-label={`Take out slot ${i + 1}`} onClick={() => onChange(ranges.filter((_, j) => j !== i))}>
              <Icon name="minus" strokeWidth={2.2} />
            </Button>
          </div>
        ))}
        <Button variant="dashed" onClick={add}>
          <Icon name="plus" size={16} /> Add a slot
        </Button>
        <div className="fb-hours__row">
          <input className="fb-field" type="time" aria-label="Make slots from" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
          <span className="fb-hours__to">to</span>
          <input className="fb-field" type="time" aria-label="Make slots until" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />
          <Button onClick={hourly}>1-hour slots</Button>
        </div>
      </div>
    </Setting>
  );
}

function ScheduleGroup() {
  const { value, put, problem, setProblem } = useGroup('schedule');
  const { reset } = useSettings();
  const [weekday, setWeekday] = useState(value.weekday);
  const [weekend, setWeekend] = useState(value.weekend);
  // Saved slots from elsewhere (another device, or Put back the usual) show here.
  useEffect(() => {
    setWeekday(value.weekday);
    setWeekend(value.weekend);
  }, [value.weekday, value.weekend]);
  const changed = JSON.stringify([weekday, weekend]) !== JSON.stringify([value.weekday, value.weekend]);
  const draftProblem = useMemo(() => groupProblem('schedule', { ...value, weekday, weekend }), [value, weekday, weekend]);
  const toggle = (d: number) => {
    const has = value.days.includes(d);
    if (has && value.days.length === 1) return setProblem('Keep at least one day you book on.');
    put({ days: has ? value.days.filter((x) => x !== d) : [...value.days, d].sort() });
  };
  return (
    <Group group="schedule" onReset={() => (reset('schedule'), setProblem(null))}>
      <Setting title="Days you book" hint="The booking board shows these days, and only these are picked for “next”.">
        <div className="fb-weekdays" role="group" aria-label="Days you book">
          {DAY_ORDER.map((d) => (
            <button key={d} type="button" className="fb-choice" aria-pressed={value.days.includes(d)} onClick={() => toggle(d)}>
              {DAY_NAMES[d]}
            </button>
          ))}
        </div>
      </Setting>
      <Setting title="People per slot" hint="How many people you will book into the same time slot. These are the seats on the board.">
        <Stepper name="people per slot" value={value.seats} min={1} max={6} onChange={(n) => put({ seats: n })} words={(n) => `${n} ${n === 1 ? 'seat' : 'seats'}`} />
      </Setting>
      <Setting title="Usual visit length" hint="Used for the day list and the drive plan when a visit doesn’t say how long.">
        <Stepper name="visit length" value={value.visitMinutes} min={15} max={180} step={5} words={minutesWords} onChange={(n) => put({ visitMinutes: n })} />
      </Setting>
      <Hours title="Monday to Friday slots" hint="Your time slots on weekdays. Set when each slot starts and ends. A slot that starts at 4 and ends at 5 shows as 4–5 on the board." ranges={weekday} onChange={setWeekday} />
      <Hours title="Saturday and Sunday slots" hint="Your time slots on weekends." ranges={weekend} onChange={setWeekend} />
      <div className="fb-settings__section">
        <p className="fb-settings__hint fb-muted">People already booked stay exactly where they are, even if their time is no longer one of your slots.</p>
        <Problem text={draftProblem && changed ? draftProblem : problem} />
        <div className="fb-settings__actions">
          <Button variant="action" disabled={!changed || Boolean(draftProblem)} onClick={() => put({ weekday, weekend })}>
            Save slots
          </Button>
          {changed ? (
            <Button onClick={() => (setWeekday(value.weekday), setWeekend(value.weekend))}>Don’t change them</Button>
          ) : null}
        </div>
      </div>
    </Group>
  );
}

// ---------------------------------------------------------------- GroupMe messages

const FIELD_WORDS: Record<(typeof MESSAGE_FIELDS)[number], string> = {
  slot: 'the time slot, like 4-5',
  virt: 'your short word for a virtual',
  adp: 'accidental death policies',
  dc: 'discount cards',
  wk: 'will kits',
  refs: 'referrals',
  bb: 'the amount',
  day: 'the day to call back',
  ottn: 'your short word for ottn',
};

function TemplateEditor({ outcome, data, now, live }: { outcome: VisitOutcome; data: AppData; now: Date; live: GroupProps['live'] }) {
  const { settings, schedule } = useSettings();
  const body = templateFor(outcome, data.message_templates);
  const usual = DEFAULT_TEMPLATES[outcome];
  const [problem, setProblem] = useState<string | null>(null);
  const today = toISODate(now);
  const sample = slotsForDay(today, schedule)[1] ?? slotsForDay(today, schedule)[0] ?? null;
  const preview = buildMessage(
    {
      outcome,
      slot: sample ? { day: today, key: sample.start } : null,
      schedule,
      ottn: settings.messages.ottn !== 'never',
      words: { virt: settings.messages.virtWord, ottn: settings.messages.ottnWord },
      adp: 1,
      dc: 1,
      wk: 0,
      refs: 5,
      bb: 13.15,
      callbackDay: toISODate(new Date(now.getTime() + 2 * 86_400_000)),
    },
    body,
  );
  const write = (text: string) => {
    try {
      const clean = checkTemplate(text);
      live.update((d) => {
        const mine = d.message_templates.find((t) => t.outcome === outcome);
        const iso = live.now().toISOString();
        if (mine) return { ...d, message_templates: d.message_templates.map((t) => (t.id === mine.id ? { ...t, body: clean, updated_at: iso } : t)) };
        const ctx = makeCtx(d, live.now());
        return { ...d, message_templates: [...d.message_templates, { id: ctx.newId(), owner_id: d.ownerId, created_at: iso, updated_at: iso, outcome, body: clean }] };
      });
      setProblem(null);
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      setProblem(e.message);
    }
  };
  return (
    <div className="fb-stack" style={{ gap: 6 }}>
      <TextSetting label={outcomeName(settings.outcomes, outcome)} value={body} onCommit={write} multiline rows={Math.max(3, body.split('\n').length)} mono max={400} />
      <Problem text={problem} />
      <div className="fb-message" aria-label={`${outcomeName(settings.outcomes, outcome)}, as it will read`}>
        {preview || 'Nothing: every line is left out.'}
      </div>
      {body !== usual ? (
        <Button onClick={() => write(usual)} style={{ alignSelf: 'flex-start' }}>
          Use the usual wording
        </Button>
      ) : null}
    </div>
  );
}

function MessagesGroup({ data, now, live }: GroupProps) {
  const { value, put, problem } = useGroup('messages');
  const { reset } = useSettings();
  return (
    <Group
      group="messages"
      onReset={() => {
        reset('messages');
        // His own wording goes too: it is part of this page.
        live.update((d) => ({ ...d, message_templates: [] }));
      }}
    >
      <Setting title="GroupMe page" hint="The message to copy always comes up right after a visit. The page has the other messages too.">
        <SwitchRow label="Show the GroupMe page" hint={value.page ? 'On' : 'Off'} on={value.page} onChange={(page) => put({ page })} />
      </Setting>
      <Setting title="ottn on the message" hint="ottn is added on its own line. Pick whether you want to be asked each time.">
        <Segments
          label="ottn"
          value={value.ottn}
          onChange={(ottn) => put({ ottn })}
          options={[
            { id: 'ask', label: 'Ask me' },
            { id: 'always', label: 'Always' },
            { id: 'never', label: 'Never' },
          ]}
        />
      </Setting>
      <Setting title="Your short words" hint="What a virtual and ottn are called in your messages. One word each.">
        <TextSetting label="Virtual" value={value.virtWord} onCommit={(v) => put({ virtWord: v.trim() })} max={20} />
        <TextSetting label="ottn" value={value.ottnWord} onCommit={(v) => put({ ottnWord: v.trim() })} max={20} />
        <Problem text={problem} />
      </Setting>
      <Setting
        title="The words of each message"
        hint={
          <>
            One line of the message per line here. Move a line to move it in the message. A line is left out when what it needs is empty. Fields:{' '}
            {MESSAGE_FIELDS.map((f) => `{${f}}`).join(' ')}
          </>
        }
      >
        <details>
          <summary className="fb-small fb-muted" style={{ minHeight: 'var(--fb-target)', display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
            What each field means
          </summary>
          <ul className="fb-small fb-muted" style={{ margin: 0, paddingLeft: 18 }}>
            {MESSAGE_FIELDS.map((f) => (
              <li key={f}>
                <span className="fb-mono">{`{${f}}`}</span> is {FIELD_WORDS[f]}
              </li>
            ))}
          </ul>
        </details>
        {VISIT_OUTCOMES.map((o) => (
          <TemplateEditor key={o} outcome={o} data={data} now={now} live={live} />
        ))}
      </Setting>
    </Group>
  );
}

// ---------------------------------------------------------------- Reminders

function RemindersGroup() {
  const { value, put } = useGroup('reminders');
  return (
    <Group group="reminders" onReset={() => put({ ...DEFAULT_SETTINGS.reminders, ...hoursOf(value) })}>
      <Setting title="How early" hint="A reminder this long before, and one at the time for a virtual. With 0 you only get the one at the time.">
        <Stepper name="minutes before" value={value.minutes} min={0} max={120} step={5} words={(n) => (n === 0 ? 'At the time' : `${n} min before`)} onChange={(n) => put({ minutes: n })} />
      </Setting>
      <Setting title="What to remind you about">
        <SwitchRow label="Virtual calls" hint={value.virtuals ? 'You get a reminder.' : 'No reminder.'} on={value.virtuals} onChange={(virtuals) => put({ virtuals })} />
        <SwitchRow label="Visits" hint={value.visits ? 'You get a reminder before each booked visit.' : 'No reminder.'} on={value.visits} onChange={(visits) => put({ visits })} />
        <SwitchRow label="Callbacks with a time" hint={value.callbacks ? 'You get a reminder before a callback that has a time.' : 'No reminder.'} on={value.callbacks} onChange={(callbacks) => put({ callbacks })} />
        <p className="fb-settings__hint fb-muted">On the iPhone the app sets these each time you open it. On the PC they come while Fieldbook is open.</p>
      </Setting>
      <Setting title="Morning briefing" hint="One line at the top of Today before you start: how many stops, callbacks, virtual calls, forms and check-ins the day holds. It is also sent as a reminder at the time you pick.">
        <SwitchRow label="Show it and remind me" hint={value.briefing ? 'On.' : 'Off. Nothing shows and no reminder comes.'} on={value.briefing} onChange={(briefing) => put({ briefing })} />
        {value.briefing ? <input className="fb-field" type="time" aria-label="Morning briefing time" value={value.briefingAt} onChange={(e) => e.target.value && put({ briefingAt: e.target.value })} /> : null}
      </Setting>
      <Setting title="1-year check-ins" hint="Someone comes up for a check-in a year after you met. Pick how many days before that day they should already show.">
        <Stepper name="days early" value={value.checkinDays} min={0} max={60} words={(n) => (n === 0 ? 'On the day' : `${n} ${n === 1 ? 'day' : 'days'} early`)} onChange={(n) => put({ checkinDays: n })} />
      </Setting>
    </Group>
  );
}

// ---------------------------------------------------------------- Calling hours

function HoursGroup() {
  const { value, put } = useGroup('reminders');
  return (
    <Group group="hours" onReset={() => put(hoursOf(DEFAULT_SETTINGS.reminders))}>
      <Setting title="Calling hours" hint="A call before or after these times asks “Call anyway?” first. At any other time Call just calls.">
        <SwitchRow label="Check before an early or late call" hint={value.guard ? 'On.' : 'Off. Call always just calls.'} on={value.guard} onChange={(guard) => put({ guard })} />
        {value.guard ? (
          <div className="fb-hours__row">
            <input className="fb-field" type="time" aria-label="Don’t call before" value={value.noCallBefore} onChange={(e) => e.target.value && e.target.value < value.noCallAfter && put({ noCallBefore: e.target.value })} />
            <span className="fb-hours__to">to</span>
            <input className="fb-field" type="time" aria-label="Don’t call after" value={value.noCallAfter} onChange={(e) => e.target.value && e.target.value > value.noCallBefore && put({ noCallAfter: e.target.value })} />
          </div>
        ) : null}
      </Setting>
    </Group>
  );
}

// ---------------------------------------------------------------- Look

const STYLE_CHOICES: { id: LookStyle; label: string }[] = [
  { id: 'paper', label: 'Paper' },
  { id: 'clean', label: 'Clean' },
  { id: 'navy', label: 'Navy' },
  { id: 'sun', label: 'Bright sun' },
];

function LookGroup({ layout }: { layout: 'phone' | 'desktop' }) {
  const { value, put } = useGroup('look');
  const { reset } = useSettings();
  const theme = useTheme();
  return (
    <Group group="look" onReset={() => reset('look')}>
      <Setting title="Style" hint="Paper is the usual one. Clean and Bright sun show while the app is light.">
        <Choices label="Style" value={value.style} onChange={(style) => put({ style })} options={STYLE_CHOICES} />
      </Setting>
      <Setting title="Light or dark" hint={`${value.style === 'navy' ? 'Navy is always dark, so this waits until you pick another style. ' : ''}Light is easier to read in the sun. Printed sheets are always black on white. This is kept on this ${layout === 'phone' ? 'phone' : 'PC'} only.`}>
        <Segments
          label="Light or dark"
          value={theme}
          onChange={setTheme}
          options={[
            { id: 'light', label: 'Light' },
            { id: 'dark', label: 'Dark' },
            { id: 'system', label: `Match my ${layout === 'phone' ? 'phone' : 'PC'}` },
          ]}
        />
      </Setting>
      <Setting title="Text size" hint="Everything on screen gets bigger or smaller. The printed sheet stays the same.">
        <Choices
          label="Text size"
          value={value.textSize}
          onChange={(textSize) => put({ textSize })}
          options={[
            { id: 'small', label: 'Small' },
            { id: 'normal', label: 'Usual' },
            { id: 'large', label: 'Large' },
            { id: 'larger', label: 'Larger' },
          ]}
        />
      </Setting>
      <Setting title="Color" hint="The color of links, the main button and what is selected. Red, green and yellow always keep their meaning.">
        <Choices
          label="Color"
          value={value.accent}
          onChange={(accent) => put({ accent })}
          options={[
            { id: 'blue', label: 'Blue', dot: 'blue' },
            { id: 'teal', label: 'Teal', dot: 'teal' },
            { id: 'purple', label: 'Purple', dot: 'purple' },
            { id: 'graphite', label: 'Graphite', dot: 'graphite' },
          ]}
        />
      </Setting>
      <Setting title="How close the lists sit" hint="Roomy is easier to tap. Compact fits more on the screen, and keeps a finger-sized target on the phone.">
        <Segments
          label="List spacing"
          value={value.density}
          onChange={(density) => put({ density })}
          options={[
            { id: 'roomy', label: 'Roomy' },
            { id: 'compact', label: 'Compact' },
          ]}
        />
      </Setting>
    </Group>
  );
}

// ---------------------------------------------------------------- Menus

interface MenuList {
  title: string;
  hint: string;
  order: string[];
  hidden: string[];
  first: string;
  names: ReadonlyMap<string, string>;
  /** Never hidden. */
  always?: string;
  /** Not in the list: its own switch is off. */
  without?: string;
  onOrder: (order: string[]) => void;
  onHidden: (hidden: string[]) => void;
  onFirst: (first: string) => void;
}

function MenuEditor({ m }: { m: MenuList }) {
  const id = useId();
  const move = (i: number, by: -1 | 1) => {
    const [a, b] = [rows[i], rows[i + by]];
    if (!a || !b) return;
    m.onOrder(m.order.map((x) => (x === a ? b : x === b ? a : x)));
  };
  const rows = m.order.filter((x) => x !== m.without);
  const shown = rows.filter((x) => !m.hidden.includes(x));
  return (
    <Setting title={m.title} hint={m.hint}>
      <div>
        {rows.map((tab, i) => {
          const off = m.hidden.includes(tab);
          const name = m.names.get(tab) ?? tab;
          return (
            <div className={`fb-menurow${off ? ' fb-menurow--off' : ''}`} key={tab}>
              <span className="fb-menurow__name">{name}</span>
              <Button className="fb-btn--square" aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                <span style={{ display: 'flex', transform: 'rotate(90deg)' }}><Icon name="back" strokeWidth={2} /></span>
              </Button>
              <Button className="fb-btn--square" aria-label={`Move ${name} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                <span style={{ display: 'flex', transform: 'rotate(-90deg)' }}><Icon name="back" strokeWidth={2} /></span>
              </Button>
              {tab === m.always ? (
                <span className="fb-muted fb-small" style={{ width: 52, textAlign: 'center' }}>Always</span>
              ) : (
                <button
                  type="button"
                  role="switch"
                  className="fb-switch"
                  aria-checked={!off}
                  aria-label={`Show ${name}`}
                  disabled={!off && shown.length <= 1}
                  onClick={() => m.onHidden(off ? m.hidden.filter((x) => x !== tab) : [...m.hidden, tab])}
                >
                  <span className="fb-switch__track">
                    <span className="fb-switch__knob" />
                  </span>
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div>
        <label className="fb-field-label" htmlFor={id}>
          Opens first
        </label>
        <select id={id} className="fb-field" style={{ minHeight: 'var(--fb-target)' }} value={m.first} onChange={(e) => m.onFirst(e.target.value)}>
          <option value={OPENS_BY_TIME}>Whichever I need right then</option>
          {shown.map((tab) => (
            <option key={tab} value={tab}>
              {m.names.get(tab) ?? tab}
            </option>
          ))}
        </select>
      </div>
    </Setting>
  );
}

const PHONE_NAMES = new Map<string, string>(PHONE_TABS.map((t) => [t.id, t.label]));
const DESKTOP_NAMES = new Map<string, string>(DESKTOP_SECTIONS.map((s) => [s.id, s.label]));

function MenusGroup() {
  const { value, put } = useGroup('menus');
  const { reset, settings } = useSettings();
  return (
    <Group group="menus" onReset={() => reset('menus')}>
      <MenuEditor
        m={{
          title: 'On the phone',
          hint: 'The tabs along the bottom. More is always last.',
          order: value.phoneOrder,
          hidden: value.phoneHidden,
          first: value.phoneFirst,
          names: PHONE_NAMES,
          onOrder: (phoneOrder) => put({ phoneOrder }),
          onHidden: (phoneHidden) => put({ phoneHidden }),
          onFirst: (phoneFirst) => put({ phoneFirst }),
        }}
      />
      <MenuEditor
        m={{
          title: 'On the PC',
          hint: 'The menu down the left side. What you turn off is in More.',
          order: value.desktopOrder,
          hidden: value.desktopHidden,
          first: value.desktopFirst,
          names: DESKTOP_NAMES,
          without: settings.messages.page ? undefined : 'groupme',
          // One of the two has to stay, to get back here.
          always: value.desktopHidden.includes('more') ? 'settings' : value.desktopHidden.includes('settings') ? 'more' : undefined,
          onOrder: (desktopOrder) => put({ desktopOrder }),
          onHidden: (desktopHidden) => put({ desktopHidden }),
          onFirst: (desktopFirst) => put({ desktopFirst }),
        }}
      />
      {value.phoneFirst === OPENS_BY_TIME || value.desktopFirst === OPENS_BY_TIME ? (
        <Setting title="When you sit down to call" hint="Fieldbook opens on Calls then, and on Today when a visit is near.">
          <div className="fb-chips" role="group" aria-label="Days you call">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((name, d) => {
              const on = value.calling.days.includes(d);
              return (
                <Button key={name} variant={on ? 'primary' : 'secondary'} aria-pressed={on} onClick={() => put({ calling: { ...value.calling, days: on ? value.calling.days.filter((x) => x !== d) : [...value.calling.days, d].sort() } })}>
                  {name}
                </Button>
              );
            })}
          </div>
          <div className="fb-row">
            {(['start', 'end'] as const).map((k) => (
              <input key={k} type="time" className="fb-field" aria-label={k === 'start' ? 'From' : 'Until'} value={value.calling[k]} onChange={(e) => e.target.value && put({ calling: { ...value.calling, [k]: e.target.value } })} />
            ))}
          </div>
        </Setting>
      ) : null}
    </Group>
  );
}

// ---------------------------------------------------------------- Lists and stats

const COLUMN_WORDS: [string, string, string][] = [
  ['phone', 'Phone number', 'In your people list on the PC.'],
  ['where', 'Where', 'Their address (phone and PC).'],
  ['status', 'Why they are in that group', 'Like “Tomorrow, 5:00” or “Met Nov 18, nothing set” (phone and PC).'],
  ['has', 'What they have', 'In the 1 year table on the PC.'],
  ['ask', 'Ask about', 'In the 1 year table on the PC.'],
];
const STAT_WORDS: [string, string, string][] = [
  ['dials', 'Dials', 'How many calls you made today.'],
  ['talked', 'Talked', 'How many of them you talked to.'],
  ['booked', 'Booked', 'How many you booked today.'],
];

function ListsGroup() {
  const { value, put } = useGroup('lists');
  const { reset } = useSettings();
  const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  return (
    <Group group="lists" onReset={() => reset('lists')}>
      <Setting title="Columns in your people lists" hint="The name is always there.">
        {COLUMN_WORDS.map(([id, label, hint]) => (
          <SwitchRow key={id} label={label} hint={hint} on={value.leadColumns.includes(id)} onChange={() => put({ leadColumns: flip(value.leadColumns, id) })} />
        ))}
      </Setting>
      <Setting title="Numbers at the top of Calls">
        {STAT_WORDS.map(([id, label, hint]) => (
          <SwitchRow key={id} label={label} hint={hint} on={value.stats.includes(id)} onChange={() => put({ stats: flip(value.stats, id) })} />
        ))}
      </Setting>
    </Group>
  );
}

// ---------------------------------------------------------------- Outcomes

function OutcomesGroup() {
  const { value, put, problem, setProblem } = useGroup('outcomes');
  const { reset } = useSettings();
  const setName = (o: VisitOutcome, name: string) => {
    const names = { ...value.names };
    if (name.trim() && name.trim() !== OUTCOME_NAMES[o]) names[o] = name.trim();
    else delete names[o];
    put({ names });
  };
  const flipHidden = (o: VisitOutcome) => put({ hidden: value.hidden.includes(o) ? value.hidden.filter((x) => x !== o) : [...value.hidden, o] });
  const setExtra = (id: string, patch: Partial<ExtraOutcome>) => put({ extra: value.extra.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  return (
    <Group group="outcomes" onReset={() => (reset('outcomes'), setProblem(null))}>
      <Setting title="The buttons" hint="Rename a button, or hide the ones you never use. Closed is the message with the counts; the rest are the short ones.">
        {VISIT_OUTCOMES.map((o) => (
          <div key={o} className="fb-settings__row">
            <TextSetting label={`${OUTCOME_NAMES[o]}`} value={outcomeName(value, o)} placeholder={OUTCOME_NAMES[o]} onCommit={(v) => setName(o, v)} max={30} />
            <button
              type="button"
              role="switch"
              className="fb-switch"
              aria-checked={!value.hidden.includes(o)}
              aria-label={`Show ${outcomeName(value, o)}`}
              onClick={() => flipHidden(o)}
            >
              <span className="fb-switch__track">
                <span className="fb-switch__knob" />
              </span>
            </button>
          </div>
        ))}
        <Problem text={problem} />
      </Setting>
      <Setting title="Buttons you add" hint="Your own short message. Use the same fields as the others, like {slot} and {ottn}. It shows with the other messages on the GroupMe page.">
        {value.extra.map((e) => (
          <div key={e.id} className="fb-stack" style={{ borderBottom: '1px solid var(--fb-rule)', paddingBottom: 12 }}>
            <TextSetting label="Button name" value={e.label} onCommit={(v) => v.trim() && setExtra(e.id, { label: v.trim() })} max={30} />
            <TextSetting label="Message" value={e.body} onCommit={(v) => v.trim() && setExtra(e.id, { body: v })} multiline rows={3} mono max={400} />
            <Button style={{ alignSelf: 'flex-start' }} onClick={() => put({ extra: value.extra.filter((x) => x.id !== e.id) })}>
              Take this button out
            </Button>
          </div>
        ))}
        {value.extra.length < 6 ? (
          <Button variant="dashed" onClick={() => put({ extra: [...value.extra, { id: crypto.randomUUID(), label: 'New button', body: '{slot} sent info\n{ottn}' }] })}>
            <Icon name="plus" size={16} /> Add a button
          </Button>
        ) : (
          <p className="fb-muted fb-small">Six is the most.</p>
        )}
      </Setting>
    </Group>
  );
}

// ---------------------------------------------------------------- Driving

function DrivingGroup() {
  const { value, put } = useGroup('driving');
  const { reset } = useSettings();
  const [where, setWhere] = useState<string | null>(null);
  const locate = () => {
    if (!('geolocation' in navigator)) return setWhere('This device can’t say where it is.');
    setWhere('Finding you…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        put({ startLat: Math.round(p.coords.latitude * 1e4) / 1e4, startLng: Math.round(p.coords.longitude * 1e4) / 1e4 });
        setWhere('Saved where you are right now.');
      },
      () => setWhere('It didn’t work. Allow location for Fieldbook and try again.'),
      { timeout: 10_000 },
    );
  };
  const hasPoint = value.startLat !== null && value.startLng !== null;
  return (
    <Group group="driving" onReset={() => (reset('driving'), setWhere(null))}>
      <Setting title="Map app for Directions" hint="Directions on a person opens this one.">
        <Segments
          label="Map app"
          value={value.mapApp}
          onChange={(mapApp) => put({ mapApp })}
          options={[
            { id: 'google', label: 'Google' },
            { id: 'apple', label: 'Apple' },
            { id: 'waze', label: 'Waze' },
          ]}
        />
      </Setting>
      <Setting title="Where your day starts" hint="With the city and state, so Fieldbook can find it and your other addresses. Directions on a person’s page start here.">
        <TextSetting label="Starting address" value={value.startAddress} placeholder="12 Oak St, Mobile, AL" onCommit={(v) => put({ startAddress: v.trim(), ...(v.trim() === value.startAddress ? {} : { startLat: null, startLng: null }) })} max={200} />
      </Setting>
      <Setting title="Drive times from your start" hint="So the day’s drive times begin from the right place, Fieldbook needs a point on the map. This takes it from where this device is right now, only when you tap. Do it where your day starts.">
        <div className="fb-settings__actions">
          <Button onClick={locate}>Use where I am now</Button>
          {hasPoint ? <Button onClick={() => (put({ startLat: null, startLng: null }), setWhere('Cleared.'))}>Clear it</Button> : null}
        </div>
        <p className="fb-settings__hint fb-muted" role="status">
          {where ?? (hasPoint ? 'A start point is saved.' : 'None saved. The first drive of the day isn’t counted.')}
        </p>
      </Setting>
      <Setting title="Extra time between stops" hint="Added to every drive in your day list, for parking, walking up, or a slower car.">
        <Stepper name="extra minutes" value={value.extraMinutes} min={0} max={30} step={1} words={(n) => (n === 0 ? 'None' : `+${n} min`)} onChange={(n) => put({ extraMinutes: n })} />
      </Setting>
    </Group>
  );
}

// ---------------------------------------------------------------- Printed sheet

function PrintedGroup() {
  const { value, put } = useGroup('printed');
  const { reset } = useSettings();
  return (
    <Group group="printed" onReset={() => reset('printed')}>
      <Setting title="Your name" hint="Printed at the top of the day sheet. Left empty, it’s the name on your You page.">
        <TextSetting label="Name" value={value.name} onCommit={(v) => put({ name: v.trim() })} max={60} />
      </Setting>
      <Setting title="Your why" hint="A line printed at the top of the sheet to read before you start.">
        <TextSetting label="Your why" value={value.why} onCommit={(v) => put({ why: v.trim() })} max={200} />
      </Setting>
      <Setting title="Blank rows in each slot" hint="Space to write in people who aren’t booked yet.">
        <Stepper name="blank rows" value={value.blankRows} min={1} max={6} words={(n) => `${n} ${n === 1 ? 'row' : 'rows'}`} onChange={(n) => put({ blankRows: n })} />
      </Setting>
    </Group>
  );
}

// ---------------------------------------------------------------- Texts

const BODY_WORDS: Record<TextBody, { title: string; sample: 'before' | 'thanks' | 'draft' }> = {
  reschedule: { title: 'Reminder: can reschedule', sample: 'before' },
  confirm: { title: 'Reminder: asks them to confirm', sample: 'before' },
  remind: { title: 'Reminder: just reminds', sample: 'before' },
  thanks: { title: 'Thank you', sample: 'thanks' },
  draftSoon: { title: 'First draft coming up', sample: 'draft' },
  draftDay: { title: 'First draft today', sample: 'draft' },
};
const REMINDER_KINDS = TEXT_STYLES.map((id) => ({ id, label: STYLE_NAMES[id] }));

function ConfirmGroup({ now }: GroupProps) {
  const { value, put } = useGroup('confirm');
  const { reset, me } = useSettings();
  const today = toISODate(now);
  const sample = { name: 'Dana Whitfield', me, day: addDays(today, 1), relative: 'tomorrow', time: '5:30 pm', address: '14 Elm St', virtual: false };
  const show = (b: TextBody) => {
    const draft = BODY_WORDS[b].sample === 'draft';
    return fillText(value.words[b], draft ? { ...sample, day: b === 'draftDay' ? today : addDays(today, value.draftDays), relative: b === 'draftDay' ? 'today' : `in ${value.draftDays} days` } : sample);
  };
  return (
    <Group group="confirm" onReset={() => reset('confirm')}>
      <Setting title="The day before a visit" hint="People marked Do not call or Do not contact never get a text.">
        <SwitchRow label="Remind them" hint="In the evening" on={value.on} onChange={(on) => put({ on })} />
        {value.on ? <Segments label="The usual one, the day before" options={REMINDER_KINDS} value={value.before} onChange={(before) => put({ before })} /> : null}
      </Setting>
      <Setting title="The day of a visit">
        <SwitchRow label="Remind them" hint="In the morning" on={value.dayOf} onChange={(dayOf) => put({ dayOf })} />
        {value.dayOf ? <Segments label="The usual one, the day of" options={REMINDER_KINDS} value={value.of} onChange={(of) => put({ of })} /> : null}
      </Setting>
      <Setting title="After you close them">
        <SwitchRow label="Thank them that night" hint="Everyone you closed that day" on={value.thanks} onChange={(thanks) => put({ thanks })} />
        <SwitchRow label="Tell them about the first draft" hint="When you put in the date" on={value.draft} onChange={(draft) => put({ draft })} />
        {value.draft ? <Stepper name="days ahead" value={value.draftDays} min={0} max={14} words={(n) => (n === 0 ? 'Only on the day' : `${n} ${n === 1 ? 'day' : 'days'} before, and on the day`)} onChange={(draftDays) => put({ draftDays })} /> : null}
      </Setting>
      <Setting title="Tell you when they’re ready">
        <SwitchRow label="Alerts" hint="One in the evening and one in the morning, only when there are texts" on={value.alerts} onChange={(alerts) => put({ alerts })} />
        {value.alerts ? (
          <div className="fb-row">
            <label>
              <span className="fb-field-label">Evening</span>
              <input type="time" className="fb-field" value={value.eveningAt} onChange={(e) => e.target.value && put({ eveningAt: e.target.value })} />
            </label>
            <label>
              <span className="fb-field-label">Morning</span>
              <input type="time" className="fb-field" value={value.morningAt} onChange={(e) => e.target.value && put({ morningAt: e.target.value })} />
            </label>
          </div>
        ) : null}
      </Setting>
      {(Object.keys(BODY_WORDS) as TextBody[]).map((b) => (
        <Setting key={b} title={BODY_WORDS[b].title}>
          <TextSetting label={BODY_WORDS[b].title} value={value.words[b]} onCommit={(v) => put({ words: { ...value.words, [b]: v } })} multiline rows={3} max={400} />
          <p className="fb-settings__hint">Shows as: {show(b)}</p>
        </Setting>
      ))}
      <p className="fb-settings__hint" style={{ paddingBottom: 12 }}>You can use {'{first}'}, {'{me}'}, {'{visit}'}, {'{when}'}, {'{day}'}, {'{time}'} and {'{address}'}. On a virtual, {'{visit}'} says call and the address is left out.</p>
    </Group>
  );
}

// ---------------------------------------------------------------- Weekly goals

function GoalsGroup() {
  const { value, put } = useGroup('goals');
  const { reset } = useSettings();
  return (
    <Group group="goals" onReset={() => reset('goals')}>
      <Setting title="What shows">
        <SwitchRow label="Your numbers on each page" hint="Dials, talked and booked today" on={value.numbers} onChange={(numbers) => put({ numbers })} />
        <SwitchRow label="Best times" hint="A page under More: which days and times end in a sale" on={value.best} onChange={(best) => put({ best })} />
      </Setting>
      <Setting title="Weekly goals" hint="Monday to Sunday. What is left shows at the bottom of Today, and on Numbers and goals. Only you see them, not your admin or your team. Set one to 0 to leave it out.">
        <SwitchRow label="Have goals" hint={value.on ? 'On' : 'Off'} on={value.on} onChange={(on) => put({ on })} />
      </Setting>
      {value.on ? (
        <>
          <Setting title="Booked" hint="Your presets, from calls and from doors.">
            <Stepper name="booked a week" value={value.booked} min={0} max={300} onChange={(booked) => put({ booked })} />
          </Setting>
          <Setting title="Presentations" hint="People you met, at their house or on a virtual.">
            <Stepper name="presentations a week" value={value.met} min={0} max={300} onChange={(met) => put({ met })} />
          </Setting>
          <Setting title="Referrals">
            <Stepper name="referrals a week" value={value.refs} min={0} max={1000} step={5} onChange={(refs) => put({ refs })} />
          </Setting>
          <Setting title="Dials">
            <Stepper name="dials a week" value={value.dials} min={0} max={2000} step={10} onChange={(dials) => put({ dials })} />
          </Setting>
          <Setting title="Signed">
            <Stepper name="signed a week" value={value.signed} min={0} max={200} onChange={(signed) => put({ signed })} />
          </Setting>
        </>
      ) : null}
    </Group>
  );
}

// ---------------------------------------------------------------- Call screen

export const PIECE_WORDS: Record<CallPiece, { label: string; hint: string }> = {
  pushback: { label: 'Pushback buttons', hint: 'One tap for what to say when they push back' },
  record: { label: 'Record button', hint: 'On your PC. Nothing is recorded until you press it' },
  script: { label: 'Your script', hint: 'One line at a time, above the sheet' },
  list: { label: 'Call list button', hint: 'Who to call next' },
};

/** The same switches here and under "What shows here" on Calls. */
export function CallPieces() {
  const { value, put } = useGroup('callScreen');
  return CALL_PIECES.map((p) => <SwitchRow key={p} label={PIECE_WORDS[p].label} hint={PIECE_WORDS[p].hint} on={value[p]} onChange={(on) => put({ [p]: on })} />);
}

function CallScreenGroup() {
  const { reset } = useSettings();
  return (
    <Group group="callScreen" onReset={() => reset('callScreen')}>
      <Setting title="Around the day sheet" hint="The sheet is always there. Pick what goes with it. On the PC these are also under What shows here, on Calls.">
        <CallPieces />
      </Setting>
    </Group>
  );
}

// ---------------------------------------------------------------- Call recording

function RecordingGroup() {
  const { value, put } = useGroup('recording');
  const { reset } = useSettings();
  return (
    <Group group="recording" onReset={() => reset('recording')}>
      <Setting title="Recording" hint="Press Record on Calls to record that one call. It happens on your Windows PC, with Call Review.">
        <SwitchRow
          label="Record every call by itself"
          hint={value.auto ? 'On. Every call you start in Fieldbook is recorded.' : 'Off. Nothing is recorded until you press Record, and Call Review won’t start one by itself.'}
          on={value.auto}
          onChange={(auto) => put({ auto })}
        />
      </Setting>
      <Setting title="Ask first">
        <p className="fb-settings__hint">{RECORDING_RULES}</p>
        <p className="fb-settings__hint">A recording is never hidden. The Recording light stays on the whole time.</p>
      </Setting>
    </Group>
  );
}

// ---------------------------------------------------------------- Rebuttals

function RebuttalsGroup() {
  const { value, put } = useGroup('rebuttals');
  const { reset } = useSettings();
  return (
    <Group group="rebuttals" onReset={() => reset('rebuttals')}>
      <Setting title="While you’re on a call" hint="On your Windows PC, while a call is being recorded. Your PC writes down what they say as they say it, and none of it is saved.">
        <SwitchRow label="Show me what to say when they push back" hint={value.listen ? 'On. The line comes up by itself.' : 'Off. You can still tap one on the Calls page.'} on={value.listen} onChange={(listen) => put({ listen })} />
      </Setting>
      <Setting title="AI line">
        <AiLine />
      </Setting>
      <Setting title="Your lines" hint="Tap one to put it in your own words.">
        <RebuttalLines />
      </Setting>
    </Group>
  );
}

// ---------------------------------------------------------------- Numbers you called

const FORGET_WORDS: Record<number, string> = { 3: '3 months', 6: '6 months', 12: '1 year', 0: 'Never' };

function HistoryGroup({ data, now, live }: GroupProps) {
  const { value, put } = useGroup('history');
  const { settings } = useSettings();
  const kept = useMemo(() => rememberedNumbers(data.call_attempts), [data.call_attempts]);
  const [last, setLast] = useState<{ text: string; undo: () => void } | null>(null);
  const clear = (number: string) => {
    const changes = emptyChanges();
    changes.update.call_attempts.push(...clearNumber(data.call_attempts, number, makeCtx(data, now)));
    const before = data;
    live.update((d) => applyChanges(d, changes));
    setLast({ text: `Cleared ${number.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3')}.`, undo: () => (live.update((d) => revertChanges(d, changes, before)), setLast(null)) });
  };
  return (
    <Group group="history" onReset={() => put({ forgetMonths: DEFAULT_SETTINGS.history.forgetMonths })}>
      <Setting title="Forget people who never booked" hint="After this long, a call to someone who never booked loses its number, name and note. The call still counts as a dial. A Do not call mark is never forgotten.">
        <Segments label="Forget after" options={FORGET_CHOICES.map((m) => ({ id: String(m), label: FORGET_WORDS[m]! }))} value={String(settings.history.forgetMonths)} onChange={(v) => put({ forgetMonths: Number(v) })} />
      </Setting>
      <Setting title="Numbers Fieldbook remembers" hint="Only you see these. Clearing one removes the name and note you typed for people who never booked. Saved people and the dial count are not touched.">
        {kept.length === 0 ? <p className="fb-muted">None yet. A number you call and don’t save shows up here.</p> : null}
        {kept.slice(0, 50).map((k) => (
          <div key={k.number} className="fb-line" style={{ minHeight: 56 }}>
            <span className="fb-line__main">
              <span className="fb-line__name fb-mono">{k.number.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3')}</span>
              <span className="fb-muted fb-line__sub">
                {k.name ? `${k.name}, ` : ''}
                {k.calls} {k.calls === 1 ? 'call' : 'calls'}
              </span>
            </span>
            <SureButton sure="Tap again to clear" onSure={() => clear(k.number)}>
              Clear
            </SureButton>
          </div>
        ))}
        {kept.length > 50 ? <p className="fb-muted fb-small">Showing the newest 50 of {kept.length}.</p> : null}
        {last ? (
          <p role="status" className="fb-said">
            {last.text} <button type="button" className="fb-namelink" onClick={last.undo}>Undo</button>
          </p>
        ) : null}
      </Setting>
    </Group>
  );
}

// ---------------------------------------------------------------- the one export

export function SettingsGroup({ group, ...ctx }: GroupProps & { group: SettingsPageId }) {
  switch (group) {
    case 'schedule':
      return <ScheduleGroup />;
    case 'messages':
      return <MessagesGroup {...ctx} />;
    case 'reminders':
      return <RemindersGroup />;
    case 'hours':
      return <HoursGroup />;
    case 'look':
      return <LookGroup layout={ctx.layout} />;
    case 'menus':
      return <MenusGroup />;
    case 'lists':
      return <ListsGroup />;
    case 'outcomes':
      return <OutcomesGroup />;
    case 'driving':
      return <DrivingGroup />;
    case 'printed':
      return <PrintedGroup />;
    case 'confirm':
      return <ConfirmGroup {...ctx} />;
    case 'goals':
      return <GoalsGroup />;
    case 'callScreen':
      return <CallScreenGroup />;
    case 'recording':
      return <RecordingGroup />;
    case 'rebuttals':
      return <RebuttalsGroup />;
    case 'history':
      return <HistoryGroup {...ctx} />;
  }
}
