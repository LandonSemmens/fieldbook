/** People on the PC and the web: by where they stand, with search, the 1-year list with Call, Book, Later, and the people who may be the same. */
import { type ReactNode, useDeferredValue, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { type AppData, leadsView, peopleView } from '../data';
import { BookPerson, cardMatches, Duplicates, HiddenPeople, YearButtons } from '../knocking/LeadsPieces';
import { type Group, GroupChips, PeopleGroups } from '../knocking/PeopleGroups';
import { KnockStatus } from '../knocking/Status';
import { useKnockWork } from '../knocking/work';
import type { LiveData } from '../live';
import { useSettings } from '../settings';

export function DesktopLeads({ data, now, live, onOpen, header }: { data: AppData; now: Date; live: Pick<LiveData, 'apply' | 'update'>; onOpen: (leadId: string) => void; header: ReactNode }) {
  const view = useMemo(() => leadsView(data, now), [data, now]);
  const people = useMemo(() => peopleView(data, now), [data, now]);
  const { leadColumns: cols } = useSettings().settings.lists;
  const has = (c: string) => cols.includes(c);
  const [show, setShow] = useState<Group>('all');
  const [find, setFind] = useState('');
  const query = useDeferredValue(find);
  const [booking, setBooking] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const work = useKnockWork(data, now, live);
  const pick = (g: Group) => (setShow(g), setSaid(null), setBooking(null), work.clear());
  const due = view.due.filter((c) => cardMatches(c, query));
  const soon = view.soon.filter((c) => cardMatches(c, query));
  const lead = booking ? data.leads.find((l) => l.id === booking) : undefined;
  const name = (id: string, text: string) => (
    <button type="button" className="fb-namelink" onClick={() => onOpen(id)} aria-label={`Open ${text}`}>
      {text}
    </button>
  );
  return (
    <>
      {header}
      <main className="fb-desktop__content">
        <input type="search" className="fb-field" style={{ maxWidth: 420 }} aria-label="Find someone" placeholder="Name, street, apartment or phone" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} />
        <GroupChips view={people} value={show} onChange={pick} />
        {said ? (
          <div className="fb-result fb-result--ok" role="status">
            {said}
          </div>
        ) : null}
        {lead ? (
          <div className="fb-card fb-stack" style={{ maxWidth: 640 }}>
            <div className="fb-phone__between" style={{ alignItems: 'center' }}>
              <b>Book {lead.name}</b>
              <Button onClick={() => setBooking(null)}>Back</Button>
            </div>
            <BookPerson
              lead={lead}
              data={data}
              now={now}
              work={work}
              layout="desktop"
              onDone={(text) => {
                setBooking(null);
                setSaid(text);
              }}
            />
          </div>
        ) : null}
        {lead ? null : show === 'year' ? (
          <div className="fb-card" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="fb-table">
              <thead>
                <tr>
                  <th>Name</th>
                  {has('has') ? <th>Has</th> : null}
                  {has('ask') ? <th>Ask about</th> : null}
                  <th>1 year</th>
                  <th>Do it</th>
                </tr>
              </thead>
              <tbody>
                {due.map((d) => (
                  <tr key={d.id}>
                    <td style={{ fontWeight: 600 }}>
                      {name(d.id, d.name)}
                      {has('phone') ? <div className="fb-mono fb-muted fb-small">{d.phone}</div> : null}
                    </td>
                    {has('has') ? <td>{d.has}</td> : null}
                    {has('ask') ? <td>{d.ask}</td> : null}
                    <td>
                      <Chip tone="check">{d.isToday ? 'Today' : `Met ${d.met}`}</Chip>
                    </td>
                    <td style={{ minWidth: 260, paddingBlock: 6 }}>
                      <YearButtons card={d} data={data} now={now} work={work} onBook={setBooking} />
                    </td>
                  </tr>
                ))}
                {soon.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 600 }}>{name(s.id, s.name)}</td>
                    {has('has') ? <td>{s.has}</td> : null}
                    {has('ask') ? <td /> : null}
                    <td className="fb-mono">{s.on}</td>
                    <td className="fb-muted">Coming up</td>
                  </tr>
                ))}
                {due.length + soon.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="fb-muted">
                      {query.trim() ? 'Nobody matches that.' : 'Nobody in the next 30 days.'}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        ) : (
          <PeopleGroups view={people} group={show} query={query} data={data} now={now} work={work} layout="desktop" onGroup={pick} onBook={setBooking} onOpen={onOpen} />
        )}
        {show === 'all' && !query.trim() && !lead ? <Duplicates data={data} now={now} work={work} /> : null}
        {show === 'all' && !query.trim() && !lead ? <HiddenPeople rows={view.hidden} data={data} now={now} work={work} onOpen={onOpen} /> : null}
        {lead ? null : <KnockStatus work={work} />}
      </main>
    </>
  );
}
