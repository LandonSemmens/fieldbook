/** Who to call: callbacks, virtual calls and 1-year check-ins, one tap to put them on the line. */
import { memo, useMemo } from 'react';
import { Icon } from '../components/icons';
import { ShowMoreButton, useShown } from '../components/ShowMore';
import { type AppData, callsView, leadsView } from '../data';
import './simple.css';
import type { Desk } from './useLine';

export interface ToCall {
  key: string;
  leadId: string;
  name: string;
  when: string;
  late?: boolean;
  sub: string;
  phone: string | null;
  /** Puts them on the line. */
  open: () => void;
  current: boolean;
}
export interface CallGroup {
  id: 'due' | 'virtual' | 'year' | 'later' | 'beyond';
  title: string;
  rows: ToCall[];
}

/** Everyone waiting for a call, in the order he works them. */
export function useCallGroups(data: AppData, now: Date, desk: Desk): { groups: CallGroup[]; view: ReturnType<typeof callsView> } {
  const view = useMemo(() => callsView(data, now), [data, now]);
  const year = useMemo(() => leadsView(data, now).due, [data, now]);
  const { startCallback, startLead, scripts, line } = desk;
  const groups = useMemo((): CallGroup[] => {
    const present = scripts.find((s) => /present/i.test(s.script.name))?.script.id ?? null;
    const phoneOf = (leadId: string) => view.leadsById.get(leadId)?.phone ?? null;
    const on = (leadId: string, callbackId: string | null = null) => line.leadId === leadId && line.callbackId === callbackId;
    const cb = (r: (typeof view.due)[number]): ToCall => ({
      key: r.id,
      leadId: r.leadId,
      name: r.name,
      when: r.when,
      late: r.state === 'overdue' || r.state === 'late',
      sub: r.sub,
      phone: phoneOf(r.leadId),
      open: () => startCallback(r),
      current: on(r.leadId, r.id),
    });
    const next = view.nextVirtual;
    const virtual = (id: string, leadId: string, name: string, when: string, sub: string, stop: boolean): ToCall => ({
      key: id,
      leadId,
      name,
      when,
      sub,
      phone: stop ? null : phoneOf(leadId),
      // The call itself is the presentation, so its script comes up with them.
      open: () => startLead(leadId, present ? { scriptId: present } : {}),
      current: on(leadId),
    });
    return [
      { id: 'due', title: 'Call back today', rows: view.due.map(cb) },
      {
        id: 'virtual',
        title: 'Virtual calls',
        rows: [
          ...(next ? [virtual(next.id, next.leadId, next.name, next.time, [next.doNotCall ? 'Do not call' : null, next.soon, next.ask].filter(Boolean).join(', '), next.doNotCall)] : []),
          ...view.virtuals.map((v) => virtual(v.id, v.leadId, v.name, v.when, v.sub, v.sub.startsWith('Do not call'))),
        ],
      },
      {
        id: 'year',
        title: '1-year check-ins',
        rows: year.map((c) => ({ key: c.id, leadId: c.id, name: c.name, when: '', sub: [`Met ${c.met}`, c.has].filter(Boolean).join(', '), phone: c.doNotCall ? null : c.phone, open: () => startLead(c.id), current: on(c.id) })),
      },
      { id: 'later', title: 'Later this week', rows: view.later.map(cb) },
      { id: 'beyond', title: 'After this week', rows: view.beyond.map(cb) },
    ];
  }, [view, year, startCallback, startLead, scripts, line.leadId, line.callbackId]);
  return { groups, view };
}

export function CallLists({ groups, only = false }: { groups: readonly CallGroup[]; /** Say nothing about a list with nobody on it. */ only?: boolean }) {
  return (
    <>
      {groups.map((g) =>
        g.rows.length || (g.id === 'due' && !only) ? (
          <Group key={g.id} g={g} />
        ) : null,
      )}
    </>
  );
}

function Group({ g }: { g: CallGroup }) {
  const { shown, more, showMore } = useShown(g.rows, g.rows.length);
  return (
    <section aria-label={g.title}>
      <h2 className="fb-listhead">
        {g.title} <span className="fb-mono">{g.rows.length}</span>
      </h2>
      {g.rows.length ? shown.map((r) => <WhoRow key={r.key} r={r} />) : <p className="fb-listempty">Nobody is due.</p>}
      <ShowMoreButton more={more} onMore={showMore} what="more people" />
    </section>
  );
}

const WhoRow = memo(function WhoRow({ r: { name, when, late, sub, phone, open, current } }: { r: ToCall }) {
  return (
    <div className="fb-who" data-current={current || undefined}>
      <button type="button" className="fb-who__open" aria-current={current || undefined} onClick={open}>
        <span className="fb-who__name">{name}</span>
        <span className="fb-mono fb-who__when" data-late={late || undefined}>
          {when}
        </span>
        {sub ? <span className="fb-who__sub">{sub}</span> : null}
      </button>
      {phone ? (
        <a className="fb-who__call" href={`tel:${phone}`} aria-label={`Call ${name}`} onClick={open}>
          <Icon name="calls" size={18} />
        </a>
      ) : null}
    </div>
  );
});
