import { useDeferredValue, useMemo, useState } from 'react';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { type AppData, type CheckinCard, type LeadsView, leadsView, peopleView } from '../data';
import { BookPerson, cardMatches, Duplicates, HiddenPeople, YearButtons } from '../knocking/LeadsPieces';
import { type Group, GroupChips, PeopleGroups } from '../knocking/PeopleGroups';
import { KnockStatus } from '../knocking/Status';
import { useKnockWork } from '../knocking/work';
import type { LiveData } from '../live';
import { PhoneScreen } from './PhoneScreen';

export function PhoneLeads({ data, now, live, onOpen, startOn = 'all' }: { data: AppData; now: Date; live: Pick<LiveData, 'apply' | 'update'>; onOpen: (leadId: string) => void; startOn?: 'all' | 'year' }) {
  const [show, setShow] = useState<Group>(startOn);
  const [find, setFind] = useState('');
  /** Someone being booked from the 1-year list. */
  const [booking, setBooking] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const query = useDeferredValue(find);
  const view = useMemo(() => leadsView(data, now), [data, now]);
  const people = useMemo(() => peopleView(data, now), [data, now]);
  const work = useKnockWork(data, now, live);
  const pick = (g: Group) => (setShow(g), setSaid(null), work.clear());

  const lead = booking ? data.leads.find((l) => l.id === booking) : undefined;
  if (lead)
    return (
      <PhoneScreen title={`Book ${lead.name}`} sub={lead.address ?? lead.phone ?? ''} pill={null} onBack={() => setBooking(null)} backLabel="People">
        <BookPerson
          lead={lead}
          data={data}
          now={now}
          work={work}
          layout="phone"
          onDone={(text) => {
            setBooking(null);
            setSaid(text);
          }}
        />
      </PhoneScreen>
    );

  return (
    <PhoneScreen title="People" sub="By where they stand">
      <label className="fb-leads__find">
        <span className="fb-line__icon" aria-hidden="true">
          <Icon name="leads" />
        </span>
        <input type="search" className="fb-field" aria-label="Find someone" placeholder="Name, street, apartment or phone" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} />
      </label>
      <GroupChips view={people} value={show} onChange={pick} />
      {said ? (
        <div className="fb-said" role="status">
          {said}
        </div>
      ) : null}
      {show === 'year' ? (
        <OneYear view={view} query={query} data={data} now={now} work={work} onBook={setBooking} onOpen={onOpen} />
      ) : (
        <>
          <PeopleGroups view={people} group={show} query={query} data={data} now={now} work={work} layout="phone" onGroup={pick} onBook={setBooking} onOpen={onOpen} />
          {show === 'all' && !query.trim() ? <Duplicates data={data} now={now} work={work} /> : null}
          {show === 'all' && !query.trim() ? <HiddenPeople rows={view.hidden} data={data} now={now} work={work} onOpen={onOpen} /> : null}
          <KnockStatus work={work} />
        </>
      )}
    </PhoneScreen>
  );
}

function OneYear({ view, query, data, now, work, onBook, onOpen }: { view: LeadsView; query: string; data: AppData; now: Date; work: ReturnType<typeof useKnockWork>; onBook: (leadId: string) => void; onOpen: (leadId: string) => void }) {
  const due = view.due.filter((c) => cardMatches(c, query));
  const soon = view.soon.filter((c) => cardMatches(c, query));
  return (
    <>
      <div className="fb-label" style={{ marginTop: 4 }}>
        A year since you met
      </div>
      {due.map((d) => (
        <YearCard key={d.id} d={d} data={data} now={now} work={work} onBook={onBook} onOpen={onOpen} />
      ))}
      {due.length === 0 ? <p className="fb-muted">{query.trim() ? 'Nobody matches that.' : 'Nobody today.'}</p> : null}
      <KnockStatus work={work} />
      <div className="fb-label" style={{ marginTop: 4 }}>
        Next 30 days
      </div>
      <div>
        {soon.map((s) => (
          <button type="button" className="fb-line" key={s.id} onClick={() => onOpen(s.id)} aria-label={`Open ${s.name}`}>
            <span className="fb-line__main">
              <span className="fb-menu__label">{s.name}</span>
              <span className="fb-muted fb-line__sub">{s.has}</span>
            </span>
            <span className="fb-mono" style={{ fontSize: 'calc(15px * var(--fb-text))' }}>
              {s.on}
            </span>
          </button>
        ))}
        {soon.length === 0 ? <p className="fb-muted">Nobody in the next 30 days.</p> : null}
      </div>
    </>
  );
}

function YearCard({ d, data, now, work, onBook, onOpen }: { d: CheckinCard; data: AppData; now: Date; work: ReturnType<typeof useKnockWork>; onBook: (leadId: string) => void; onOpen: (leadId: string) => void }) {
  return (
    <section className="fb-card fb-stack" aria-label={d.name}>
      <div className="fb-phone__between" style={{ alignItems: 'flex-start', gap: 10 }}>
        <span>
          <button type="button" className="fb-namelink fb-title" onClick={() => onOpen(d.id)} aria-label={`Open ${d.name}`}>
            {d.name}
          </button>
          <span className="fb-muted fb-line__sub">{d.has}</span>
        </span>
        <span style={{ textAlign: 'right' }}>
          <Chip tone="check">{d.isToday ? 'Today' : '1 year'}</Chip>
          <span className="fb-muted" style={{ display: 'block', fontSize: 'calc(13px * var(--fb-text))', marginTop: 4 }}>
            Met {d.met}
          </span>
        </span>
      </div>
      {d.ask ? (
        <div className="fb-ask">
          <b>Ask about</b> {d.ask}
        </div>
      ) : null}
      <YearButtons card={d} data={data} now={now} work={work} onBook={onBook} />
    </section>
  );
}
