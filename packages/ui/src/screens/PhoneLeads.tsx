import type { ChangeSet } from '@fieldbook/core/booking';
import { checkinLater } from '@fieldbook/core/checkin';
import { addDays, toISODate } from '@fieldbook/core/dates';
import { useDeferredValue, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Segments } from '../components/Segments';
import { type AppData, type CheckinCard, type LeadsView, leadsView, makeCtx } from '../data';
import { useSettings } from '../settings';
import { PhoneScreen } from './PhoneScreen';

type Show = 'all' | 'clients' | 'year';
/** How far Later pushes a check-in. */
const LATER_DAYS = 14;

export function PhoneLeads({ data, now, apply, onOpen, startOn = 'all' }: { data: AppData; now: Date; apply: (c: ChangeSet) => void; onOpen: (leadId: string) => void; startOn?: 'all' | 'year' }) {
  const [show, setShow] = useState<Show>(startOn);
  const [find, setFind] = useState('');
  const query = useDeferredValue(find.trim().toLowerCase());
  const view = useMemo(() => leadsView(data, now), [data, now]);

  const later = (id: string) => {
    const ctx = makeCtx(data, now);
    apply(checkinLater({ id }, addDays(toISODate(now), LATER_DAYS), ctx));
  };

  return (
    <PhoneScreen title="Leads" sub="Booked, met, signed">
      <Segments
        label="Show"
        value={show}
        onChange={setShow}
        options={[
          { id: 'all', label: 'All' },
          { id: 'clients', label: 'Clients' },
          { id: 'year', label: `1 year (${view.due.length})` },
        ]}
      />
      {show === 'year' ? (
        <OneYear view={view} onLater={later} onOpen={onOpen} />
      ) : (
        <>
          <input type="search" className="fb-field" aria-label="Find someone" placeholder="Name, address or phone" value={find} onChange={(e) => setFind(e.target.value)} />
          <People view={view} clientsOnly={show === 'clients'} query={query} onOpen={onOpen} />
        </>
      )}
    </PhoneScreen>
  );
}

function People({ view, clientsOnly, query, onOpen }: { view: LeadsView; clientsOnly: boolean; query: string; onOpen: (leadId: string) => void }) {
  const { leadColumns } = useSettings().settings.lists;
  const rows = view.all.filter((p) => (!clientsOnly || p.client) && (!query || `${p.name} ${p.sub} ${p.phone ?? ''}`.toLowerCase().includes(query)));
  if (rows.length === 0) return <p className="fb-muted">Nobody matches that.</p>;
  return (
    <div>
      {rows.map((p) => (
        <button type="button" className="fb-line" style={{ minHeight: 62 }} key={p.id} onClick={() => onOpen(p.id)} aria-label={`Open ${p.name}`}>
          <span className="fb-line__main">
            <span className="fb-line__name">{p.name}</span>
            <span className="fb-muted fb-line__sub">
              {p.doNotCall ? <b className="fb-late">Do not call</b> : null}
              {p.doNotCall && p.sub && leadColumns.includes('where') ? ' · ' : null}
              {leadColumns.includes('where') ? p.sub : null}
            </span>
          </span>
          {leadColumns.includes('status') ? <Chip tone={p.tone}>{p.state}</Chip> : null}
        </button>
      ))}
    </div>
  );
}

function OneYear({ view, onLater, onOpen }: { view: LeadsView; onLater: (id: string) => void; onOpen: (leadId: string) => void }) {
  return (
    <>
      <div className="fb-label" style={{ marginTop: 4 }}>
        A year since you met
      </div>
      {view.due.map((d) => (
        <YearCard key={d.id} d={d} onLater={onLater} onOpen={onOpen} />
      ))}
      {view.due.length === 0 ? <p className="fb-muted">Nobody today.</p> : null}
      <div className="fb-label" style={{ marginTop: 4 }}>
        Next 30 days
      </div>
      <div>
        {view.soon.map((s) => (
          <div className="fb-line" key={s.id}>
            <span className="fb-line__main">
              <span className="fb-menu__label">{s.name}</span>
              <span className="fb-muted fb-line__sub">{s.has}</span>
            </span>
            <span className="fb-mono" style={{ fontSize: 'calc(15px * var(--fb-text))' }}>
              {s.on}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

function YearCard({ d, onLater, onOpen }: { d: CheckinCard; onLater: (id: string) => void; onOpen: (leadId: string) => void }) {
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
      <div className="fb-row">
        {d.doNotCall ? (
          <Button disabled>Do not call</Button>
        ) : (
          <a className="fb-btn fb-btn--action" style={{ minHeight: 44 }} href={`tel:${d.phone}`}>
            Call
          </a>
        )}
        <Button disabled>Book</Button>
        <Button onClick={() => onLater(d.id)} aria-label={`Later, in ${LATER_DAYS} days`}>
          Later
        </Button>
      </div>
    </section>
  );
}
