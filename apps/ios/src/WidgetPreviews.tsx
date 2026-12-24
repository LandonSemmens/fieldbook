/**
 * A picture of each widget with what it would show right now, and where to add
 * it. The real ones are drawn by the iPhone (ios/App/FieldbookWidgets); these
 * follow the same words and order.
 */
import { Icon, type IconName } from '@fieldbook/ui/components/icons';
import type { WidgetDay, WidgetSnapshot, WidgetStop } from '@fieldbook/ui/widgets/snapshot';
import type { ReactNode } from 'react';

const clock = (at: number) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/ [AP]M$/, '');
const weekday = (at: number) => new Date(at).toLocaleDateString('en-US', { weekday: 'short' });
const first = (name: string) => name.split(' ')[0]!;
const start = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const tally = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

const KIND = { visit: 'Visit', virtual: 'Virtual', cod: 'COD form', opai: 'OPAI form', gap: 'Doors to try' } as const;
const STATE: Partial<Record<WidgetStop['state'], string>> = { done: 'Done', no_show: 'No show', tried: 'Tried', unmarked: 'How did it go?', now: 'Now' };

const title = (s: WidgetStop) => s.name || KIND[s.kind];
const detail = (s: WidgetStop) => (s.kind === 'visit' || s.kind === 'gap' || !s.name ? s.place : KIND[s.kind]);
const time = (s: WidgetStop) => (s.startsAt === null ? 'Any time' : `${s.timed ? '' : '~'}${clock(s.startsAt)}`);
const isLeft = (s: WidgetStop, now: number) => s.kind !== 'gap' && s.state === 'ahead' && (s.startsAt === null || s.startsAt > now);

interface View {
  s: WidgetSnapshot;
  now: number;
  today: WidgetDay;
  left: WidgetStop[];
  next: { stop: WidgetStop; day: WidgetDay } | null;
  signedUntil: number | null;
}
function viewOf(s: WidgetSnapshot, now: number, signedUntil: number | null): View {
  let next: View['next'] = null;
  for (const day of s.days) {
    const stop = day.stops.find((x) => isLeft(x, now) && x.kind !== 'virtual');
    if (stop) {
      next = { stop, day };
      break;
    }
  }
  const today = s.days[0]!;
  return { s, now, today, left: today.stops.filter((x) => isLeft(x, now)), next, signedUntil };
}
const dayWord = (at: number, now: number) => {
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : weekday(at);
};
function leave({ next, now }: View): string {
  if (!next) return '';
  if (next.day.start > now) return start(dayWord(next.day.start, now));
  if (next.stop.leaveAt === null) return 'Today';
  return next.stop.leaveAt <= now ? 'Leave now' : `Leave ${clock(next.stop.leaveAt)}`;
}

// ------------------------------------------------------------------ the parts

const Head = ({ icon, children }: { icon: IconName; children: ReactNode }) => (
  <span className="wp-head">
    <Icon name={icon} size={14} />
    {children}
  </span>
);
const Big = ({ children }: { children: ReactNode }) => <span className="wp-big">{children}</span>;
const Foot = ({ children, tone }: { children: ReactNode; tone?: 'late' | 'plain' }) => <span className={`wp-foot${tone ? ` wp-foot--${tone}` : ''}`}>{children}</span>;
const Pair = ({ label, value }: { label: string; value: ReactNode }) => (
  <span className="wp-pair">
    <span>{label}</span>
    <b>{value}</b>
  </span>
);
const Nothing = ({ title: t, sub }: { title: string; sub: string }) => (
  <span className="wp-end">
    <b>{t}</b>
    <span className="wp-sub">{sub}</span>
  </span>
);
const Row = ({ stop }: { stop: WidgetStop }) => (
  <span className="wp-row">
    <b className="wp-time">{time(stop)}</b>
    <b className="wp-cut">{title(stop)}</b>
    <span className="wp-sub wp-cut wp-row__end">{STATE[stop.state] ?? detail(stop)}</span>
  </span>
);

// ---------------------------------------------------------------- the widgets

interface Preview {
  name: string;
  draw: (v: View) => ReactNode;
}

const SMALL: Preview[] = [
  {
    name: 'Next stop',
    draw: (v) => (
      <>
        <Head icon="car">Next stop</Head>
        {v.next ? (
          <>
            <Big>{time(v.next.stop)}</Big>
            <b className="wp-cut">{title(v.next.stop)}</b>
            <span className="wp-sub wp-cut">{detail(v.next.stop)}</span>
            <Foot>{leave(v)}</Foot>
          </>
        ) : (
          <Nothing title="Nothing booked" sub="for the next few days" />
        )}
      </>
    ),
  },
  {
    name: 'Callbacks due',
    draw: ({ s, today: { callbacks: c } }) => (
      <>
        <Head icon="calls">Callbacks</Head>
        <Big>{c.count}</Big>
        <span className="wp-sub">due today</span>
        <span className="wp-end">
          {!c.count ? (
            <Foot tone="plain">All caught up</Foot>
          ) : s.private ? (
            <Foot tone={c.overdue ? 'late' : 'plain'}>{c.overdue ? `${c.overdue} overdue` : 'None overdue'}</Foot>
          ) : (
            c.rows.slice(0, 2).map((r, i) => <Pair key={i} label={first(r.name)} value={r.overdue ? <span className="wp-late">overdue</span> : r.at ? clock(r.at) : 'any time'} />)
          )}
        </span>
      </>
    ),
  },
  {
    name: 'Virtual calls',
    draw: ({ s, now }) => {
      const v = s.virtuals.find((x) => x.endsAt > now);
      return (
        <>
          <Head icon="phone">Virtual</Head>
          {v ? (
            <>
              <Big>{clock(v.startsAt)}</Big>
              <b className="wp-cut">{v.name || 'Presentation'}</b>
              <span className="wp-sub">
                {v.startsAt <= now ? 'Started' : start(dayWord(v.startsAt, now))}, {v.minutes} min
              </span>
              <Foot>{v.canCall ? 'Tap to call' : 'Tap to open'}</Foot>
            </>
          ) : (
            <Nothing title="None booked" sub="Tap to schedule one" />
          )}
        </>
      );
    },
  },
  {
    name: 'Knocking today',
    draw: ({ s: { today: t } }) => (
      <>
        <Head icon="knock">Doors</Head>
        <Big>{t.doors}</Big>
        <span className="wp-sub">knocked today</span>
        <span className="wp-end">
          <Pair label="Talked" value={t.doorsTalked} />
          <Pair label="Booked" value={t.doorsBooked} />
        </span>
      </>
    ),
  },
  {
    name: '1-year check-ins',
    draw: ({ today: { checkins: c } }) => (
      <>
        <Head icon="day">1 year</Head>
        <Big>{c.count}</Big>
        <span className="wp-sub">to check in with</span>
        <span className="wp-end">
          {c.names.slice(0, 2).map((n, i) => (
            <b key={i} className="wp-cut">
              {n}
            </b>
          ))}
        </span>
      </>
    ),
  },
  {
    name: 'Call Clinic numbers',
    draw: ({ s: { today: t } }) => (
      <>
        <Head icon="calls">Calls today</Head>
        <span className="wp-spread">
          <Pair label="Dials" value={t.dials} />
          <Pair label="Talked" value={t.talked} />
          <Pair label="Booked" value={t.booked} />
        </span>
      </>
    ),
  },
  {
    name: 'Forms to sign',
    draw: ({ s: { forms }, now, today }) => {
      const f = forms.rows[0];
      return (
        <>
          <Head icon="sign">To sign</Head>
          <Big>{forms.count}</Big>
          <span className="wp-sub">{forms.count === 1 ? 'form waiting' : 'forms waiting'}</span>
          {f ? (
            <span className="wp-end">
              {f.name ? <b className="wp-cut">{f.name}</b> : null}
              <span className="wp-sub">
                {f.kind === 'cod' ? 'COD' : 'OPAI'}, {f.day < today.start ? `from ${weekday(f.day)}` : `${f.at ? `${clock(f.at)} ` : ''}${dayWord(f.day, now)}`}
              </span>
            </span>
          ) : null}
        </>
      );
    },
  },
  {
    name: 'SideStore days left',
    draw: ({ signedUntil, now }) => {
      const days = signedUntil && signedUntil > now ? Math.round((new Date(signedUntil).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000) : null;
      return (
        <>
          <Head icon="sync">Refresh</Head>
          {days === null ? (
            <Nothing title="Check SideStore" sub={signedUntil ? 'Refreshed already? Say so on this page.' : 'The iPhone app counts the days.'} />
          ) : (
            <>
              <Big>{days || 'Today'}</Big>
              <span className="wp-sub">{days === 0 ? 'is the last day' : days === 1 ? 'day left' : 'days left'}</span>
              <Foot tone={days <= 1 ? 'late' : undefined}>Refresh by {days === 0 ? clock(signedUntil!) : weekday(signedUntil!)}</Foot>
            </>
          )}
        </>
      );
    },
  },
];

const nextWords = (v: View) => (v.next ? `Next is ${dayWord(v.next.day.start, v.now)}, ${time(v.next.stop)}.` : 'Nothing booked for the next few days.');

const MEDIUM: Preview[] = [
  {
    name: 'Next three stops',
    draw: (v) => (
      <>
        <Head icon="field">Today, {v.left.length} left</Head>
        {v.left.length ? (
          <span className="wp-spread">
            {v.left.slice(0, 3).map((x) => (
              <Row key={x.id} stop={x} />
            ))}
          </span>
        ) : (
          <Nothing title="Nothing left today" sub={nextWords(v)} />
        )}
      </>
    ),
  },
  {
    name: 'Quick buttons',
    draw: () => (
      <span className="wp-quick">
        {(
          [
            ['check', 'Closed'],
            ['knock', 'Knock'],
            ['calls', 'New call'],
            ['car', 'Start route'],
          ] as const
        ).map(([icon, label]) => (
          <span key={label}>
            <Icon name={icon} size={18} />
            {label}
          </span>
        ))}
      </span>
    ),
  },
  {
    name: 'What you signed today',
    draw: ({ s }) => (
      <>
        <Head icon="sign">Signed today</Head>
        <span className="wp-five">
          {(['adp', 'dc', 'wk', 'refs', 'bb'] as const).map((k) => (
            <span key={k}>
              <b>{tally(s.today[k])}</b>
              <span className="wp-sub">{k}</span>
            </span>
          ))}
        </span>
        <span className="wp-sub wp-end">
          {s.week.closed} closed this week, {s.week.closedLastWeek} last week
        </span>
      </>
    ),
  },
  {
    name: 'Before you knock',
    draw: ({ s, next }) => {
      const x = next?.stop;
      const notes = x ? [x.ask[0] && `Ask about: ${x.ask[0]}`, x.ask[1], x.sponsor && `Sponsor: ${x.sponsor}`, x.lookFor && `Look for: ${x.lookFor}`].filter(Boolean) : [];
      return (
        <>
          <Head icon="knock">{x ? `Before ${x.name ? first(x.name) : 'the next stop'}, ${time(x)}` : 'Before you knock'}</Head>
          {!x ? (
            <Nothing title="Nothing booked" sub="What you know about the next person shows here." />
          ) : s.private ? (
            <Nothing title="Notes are hidden" sub="Open Fieldbook to read them. The widget keeps nothing about a person." />
          ) : notes.length ? (
            <span className="wp-spread">
              {notes.map((n, i) => (
                <span key={i} className="wp-cut" style={i ? undefined : { fontWeight: 600 }}>
                  {n}
                </span>
              ))}
            </span>
          ) : (
            <Nothing title={title(x)} sub="Nothing written down about them yet." />
          )}
        </>
      );
    },
  },
];

const FITS = 8;
const LARGE: Preview[] = [
  {
    name: 'Whole day',
    draw: (v) => {
      const { stops } = v.today;
      let skip = 0;
      while (stops.length - skip > FITS && ['done', 'no_show', 'tried'].includes(stops[skip]!.state)) skip++;
      const shown = stops.slice(skip, skip + FITS);
      return (
        <>
          <Head icon="day">{new Date(v.now).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</Head>
          {shown.length ? (
            <span className="wp-lines">
              {shown.map((x) => (
                <Row key={x.id} stop={x} />
              ))}
            </span>
          ) : (
            <Nothing title="Nothing booked today" sub={nextWords(v)} />
          )}
          {shown.length < stops.length ? <span className="wp-sub wp-end">{stops.length - shown.length} more in Fieldbook</span> : null}
        </>
      );
    },
  },
  {
    name: 'Your week',
    draw: ({ s: { week }, now }) => (
      <>
        <Head icon="review">This week</Head>
        <table className="wp-week">
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Met</th>
              <th scope="col">Closed</th>
              <th scope="col">bb</th>
            </tr>
          </thead>
          <tbody>
            {week.days
              .filter((d) => d.day <= now)
              .map((d) => (
                <tr key={d.day}>
                  <th scope="row">{weekday(d.day)}</th>
                  <td>{d.met}</td>
                  <td>{d.closed}</td>
                  <td>{tally(d.bb)}</td>
                </tr>
              ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{week.met}</td>
              <td>{week.closed}</td>
              <td>{tally(week.bb)}</td>
            </tr>
          </tfoot>
        </table>
        <Foot>
          Booked ahead: {plural(week.visitsAhead, 'visit')}, {week.virtualsAhead} virtual
        </Foot>
      </>
    ),
  },
];

const ROUND: Preview[] = [
  { name: 'Stops left', draw: ({ left }) => <Round n={left.length} word="stops" /> },
  { name: 'Callbacks', draw: ({ today }) => <Round n={today.callbacks.count} word="calls" /> },
];
const Round = ({ n, word }: { n: number; word: string }) => (
  <>
    <b>{n}</b>
    <span>{word}</span>
  </>
);
const LINES: Preview[] = [
  {
    name: 'Next stop',
    draw: (v) =>
      v.next ? (
        <>
          <b className="wp-cut">
            {time(v.next.stop)} {title(v.next.stop)}
          </b>
          {detail(v.next.stop) ? <span className="wp-cut">{detail(v.next.stop)}</span> : null}
          <span>{leave(v)}</span>
        </>
      ) : (
        <>
          <b>Nothing booked</b>
          <span>for the next few days</span>
        </>
      ),
  },
  {
    name: 'Next virtual',
    draw: ({ s, now }) => {
      const v = s.virtuals.find((x) => x.endsAt > now);
      return v ? (
        <>
          <b className="wp-cut">
            {clock(v.startsAt)} {v.name || 'Virtual'}
          </b>
          <span>
            {v.startsAt <= now ? 'Started' : start(dayWord(v.startsAt, now))}, {v.minutes} min
          </span>
        </>
      ) : (
        <>
          <b>No virtuals</b>
          <span>None booked</span>
        </>
      );
    },
  },
  {
    name: 'Knocking',
    draw: ({ s: { today: t } }) => (
      <>
        <b>{plural(t.doors, 'door')}</b>
        <span>
          {t.doorsTalked} talked, {t.doorsBooked} booked
        </span>
      </>
    ),
  },
  {
    name: 'One line, over the clock',
    draw: (v) => <span className="wp-cut">{v.next ? `${leave(v) === 'Today' ? time(v.next.stop) : v.next.day.start > v.now ? `${leave(v)} ${time(v.next.stop)}` : leave(v)}, ${v.next.stop.name ? first(v.next.stop.name) : KIND[v.next.stop.kind]}` : 'Nothing booked'}</span>,
  },
];
const CONTROLS = [
  ['knock', 'Start knocking'],
  ['calls', 'New call'],
  ['copy', 'Copy last message'],
  ['car', 'Start route'],
] as const satisfies readonly (readonly [IconName, string])[];

/** Counted, so the page can't promise a number that isn't there. */
export const WIDGET_COUNT = SMALL.length + MEDIUM.length + LARGE.length + ROUND.length + LINES.length + CONTROLS.length;

function Group({ list, view, size }: { list: readonly Preview[]; view: View; size: 'small' | 'medium' | 'large' | 'round' | 'line' }) {
  return (
    <div className={`wp-group wp-group--${size}`}>
      {list.map((p) => (
        <figure key={p.name} className="wp-item">
          <div className={`wp wp--${size}`}>{p.draw(view)}</div>
          <figcaption>{p.name}</figcaption>
        </figure>
      ))}
    </div>
  );
}

export default function WidgetPreviews({ snapshot, now, signedUntil }: { snapshot: WidgetSnapshot; now: number; signedUntil: number | null }) {
  const view = viewOf(snapshot, now, signedUntil);
  return (
    <>
      <div className="fb-label">Home Screen</div>
      <p className="fb-muted fb-phone__small wp-how">Hold an empty spot on the Home Screen, tap Edit, then Add Widget, and pick Fieldbook. Tap a widget to open the screen it is about.</p>
      <Group list={SMALL} view={view} size="small" />
      <Group list={MEDIUM} view={view} size="medium" />
      <Group list={LARGE} view={view} size="large" />
      <div className="fb-label">Lock Screen</div>
      <p className="fb-muted fb-phone__small wp-how">Hold the Lock Screen, tap Customize, then Lock Screen. Tap the row under the clock for the first five, or the date over it for the one line.</p>
      <div className="wp-lock">
        <Group list={ROUND} view={view} size="round" />
        <Group list={LINES} view={view} size="line" />
      </div>
      <div className="fb-label">Control Center and Action button</div>
      <p className="fb-muted fb-phone__small wp-how">Swipe down from the top right, tap +, then Add a Control, and search for Fieldbook. For the Action button: iPhone Settings, Action Button, Controls. These need iOS 18 or newer.</p>
      <div className="wp-controls">
        {CONTROLS.map(([icon, label]) => (
          <div key={label}>
            <span>
              <Icon name={icon} size={24} />
            </span>
            {label}
          </div>
        ))}
      </div>
    </>
  );
}
