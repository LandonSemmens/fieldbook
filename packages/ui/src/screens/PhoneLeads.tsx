import type { LeadSort } from '@fieldbook/core/people';
import { useDeferredValue, useMemo, useState } from 'react';
import { CallLink } from '../calls/CallLink';
import { Chip } from '../components/Chip';
import { ShowMoreButton, useShown } from '../components/ShowMore';
import { Icon } from '../components/icons';
import { Segments } from '../components/Segments';
import { type AppData, type CheckinCard, type LeadsView, leadsView } from '../data';
import { BookPerson, cardMatches, Duplicates, filterLeads, GoingCold, HiddenPeople, SortChips, YearButtons } from '../knocking/LeadsPieces';
import { KnockStatus } from '../knocking/Status';
import { useKnockWork } from '../knocking/work';
import type { LiveData } from '../live';
import { useSettings } from '../settings';
import { PhoneScreen } from './PhoneScreen';

type Show = 'all' | 'clients' | 'year';

export function PhoneLeads({ data, now, live, onOpen, startOn = 'all' }: { data: AppData; now: Date; live: Pick<LiveData, 'apply' | 'update'>; onOpen: (leadId: string) => void; startOn?: 'all' | 'year' }) {
  const [show, setShow] = useState<Show>(startOn);
  const [find, setFind] = useState('');
  const [sort, setSort] = useState<LeadSort>('name');
  /** Someone being booked from the 1-year list. */
  const [booking, setBooking] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const query = useDeferredValue(find);
  const view = useMemo(() => leadsView(data, now), [data, now]);
  const work = useKnockWork(data, now, live);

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
    <PhoneScreen title="People" sub="Booked, met, signed">
      <label className="fb-leads__find">
        <span className="fb-line__icon" aria-hidden="true">
          <Icon name="leads" />
        </span>
        <input type="search" className="fb-field" aria-label="Find someone" placeholder="Name, street, apartment or phone" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} />
      </label>
      <Segments
        label="Show"
        value={show}
        onChange={(s) => (setShow(s), setSaid(null), work.clear())}
        options={[
          { id: 'all', label: 'All' },
          { id: 'clients', label: 'Clients' },
          { id: 'year', label: `1 year (${view.due.length})` },
        ]}
      />
      {said ? (
        <div className="fb-said" role="status">
          {said}
        </div>
      ) : null}
      {show === 'year' ? (
        <OneYear view={view} query={query} data={data} now={now} work={work} onBook={setBooking} onOpen={onOpen} />
      ) : (
        <>
          {show === 'all' && !query.trim() ? <GoingCold data={data} now={now} work={work} onBook={setBooking} onOpen={onOpen} /> : null}
          <SortChips value={sort} onChange={setSort} />
          {show === 'all' && !query.trim() ? <Duplicates data={data} now={now} work={work} /> : null}
          <People view={view} clientsOnly={show === 'clients'} query={query} sort={sort} onOpen={onOpen} />
          {show === 'all' && !query.trim() ? <HiddenPeople rows={view.hidden} data={data} now={now} work={work} onOpen={onOpen} /> : null}
          <KnockStatus work={work} />
        </>
      )}
    </PhoneScreen>
  );
}

function People({ view, clientsOnly, query, sort, onOpen }: { view: LeadsView; clientsOnly: boolean; query: string; sort: LeadSort; onOpen: (leadId: string) => void }) {
  const { leadColumns } = useSettings().settings.lists;
  const found = useMemo(() => filterLeads(view.all, query, clientsOnly, sort), [view.all, query, clientsOnly, sort]);
  const { shown: rows, more, showMore } = useShown(found, `${query}|${clientsOnly}|${sort}`);
  if (found.length === 0) return <p className="fb-muted">{query.trim() ? 'Nobody matches that.' : clientsOnly ? 'No clients yet.' : 'Nobody yet. People you book, meet or sign show up here.'}</p>;
  return (
    <div>
      {rows.map((p) => (
        <div className="fb-callrow" key={p.id}>
        <button type="button" className="fb-line" style={{ minHeight: 62 }} onClick={() => onOpen(p.id)} aria-label={`Open ${p.name}`}>
          <span className="fb-line__main">
            <span className="fb-line__name">{p.name}</span>
            <span className="fb-muted fb-line__sub">
              {p.doNotCall ? <b className="fb-late">Do not call</b> : null}
              {p.doNotCall && p.sub && leadColumns.includes('where') ? ' · ' : null}
              {leadColumns.includes('where') ? p.sub : null}
              {p.sentBy ? `${p.sub && leadColumns.includes('where') ? ' · ' : ''}from ${p.sentBy}` : null}
            </span>
          </span>
          {leadColumns.includes('status') ? <Chip tone={p.tone}>{p.state}</Chip> : null}
        </button>
        {p.phone && !p.doNotCall && !p.lead.do_not_contact ? <CallLink leadId={p.id} name={p.name} phone={p.phone} /> : <span className="fb-who__call" />}
        </div>
      ))}
      <ShowMoreButton more={more} onMore={showMore} what="more people" />
    </div>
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
