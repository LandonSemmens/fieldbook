/** Leads on the PC and the web: a table he can search and sort, the 1-year list with Call, Book, Later, and the people who may be the same. */
import type { LeadSort } from '@fieldbook/core/people';
import { type ReactNode, useDeferredValue, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { CallLink } from '../calls/CallLink';
import { Icon } from '../components/icons';
import { Chip } from '../components/Chip';
import { Segments } from '../components/Segments';
import { ShowMoreButton, useShown } from '../components/ShowMore';
import { type AppData, leadsView } from '../data';
import { BookPerson, cardMatches, Duplicates, filterLeads, GoingCold, HiddenPeople, SortChips, YearButtons } from '../knocking/LeadsPieces';
import { KnockStatus } from '../knocking/Status';
import { useKnockWork } from '../knocking/work';
import type { LiveData } from '../live';
import { useSettings } from '../settings';

export function DesktopLeads({ data, now, live, onOpen, header }: { data: AppData; now: Date; live: Pick<LiveData, 'apply' | 'update'>; onOpen: (leadId: string) => void; header: ReactNode }) {
  const view = useMemo(() => leadsView(data, now), [data, now]);
  const { leadColumns: cols } = useSettings().settings.lists;
  const has = (c: string) => cols.includes(c);
  const [show, setShow] = useState<'all' | 'clients' | 'year'>('all');
  const [find, setFind] = useState('');
  const query = useDeferredValue(find);
  const [sort, setSort] = useState<LeadSort>('name');
  const [booking, setBooking] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const work = useKnockWork(data, now, live);
  const found = useMemo(() => filterLeads(view.all, query, show === 'clients', sort), [view.all, query, show, sort]);
  const { shown: rows, more, showMore } = useShown(found, `${query}|${show}|${sort}`);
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
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
          <div style={{ width: 340 }}>
            <Segments
              label="Show"
              value={show}
              onChange={(s) => (setShow(s), setSaid(null), setBooking(null), work.clear())}
              options={[
                { id: 'all', label: 'All' },
                { id: 'clients', label: 'Clients' },
                { id: 'year', label: `1 year (${view.due.length})` },
              ]}
            />
          </div>
          <input type="search" className="fb-field" style={{ width: 360 }} aria-label="Find someone" placeholder="Name, street, apartment or phone" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} />
          {show === 'year' ? null : <SortChips value={sort} onChange={setSort} />}
        </div>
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
        {show === 'all' && !query.trim() && !lead ? <GoingCold data={data} now={now} work={work} onBook={setBooking} onOpen={onOpen} /> : null}
        {show === 'all' && !query.trim() && !lead ? <Duplicates data={data} now={now} work={work} /> : null}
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
                    <td style={{ minWidth: 260 }}>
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
          <div className="fb-card" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="fb-table">
              <thead>
                <tr>
                  <th>Name</th>
                  {has('phone') ? <th>Phone</th> : null}
                  {has('where') ? <th>Where</th> : null}
                  <th>Sent by</th>
                  {has('status') ? <th>Status</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 600 }}>{name(r.id, r.name)}</td>
                    {has('phone') ? (
                      <td className="fb-mono">
                        {r.phone && !r.doNotCall && !r.lead.do_not_contact ? (
                          <CallLink leadId={r.id} name={r.name} phone={r.phone} className="fb-calltel">
                            <Icon name="calls" size={16} />
                            {r.phone}
                          </CallLink>
                        ) : (
                          r.phone
                        )}{' '}
                        {r.doNotCall ? <Chip tone="late">Do not call</Chip> : null}
                      </td>
                    ) : null}
                    {has('where') ? <td className="fb-muted">{r.sub}</td> : null}
                    <td className="fb-muted">{r.sentBy ?? ''}</td>
                    {has('status') ? (
                      <td>
                        <Chip tone={r.tone}>{r.state}</Chip>
                      </td>
                    ) : null}
                  </tr>
                ))}
                {found.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="fb-muted">
                      {query.trim() ? 'Nobody matches that.' : 'Nobody yet.'}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
        {lead || show === 'year' ? null : <ShowMoreButton more={more} onMore={showMore} what="more people" />}
        {show === 'all' && !query.trim() && !lead ? <HiddenPeople rows={view.hidden} data={data} now={now} work={work} onOpen={onOpen} /> : null}
        {lead ? null : <KnockStatus work={work} />}
      </main>
    </>
  );
}
