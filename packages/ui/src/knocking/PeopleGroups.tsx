/** People by where they stand: one list in groups, the same on the phone and the PC. Tap a group to see only those people. */
import { addCallbackFor } from '@fieldbook/core/calls';
import { addDays, toISODate } from '@fieldbook/core/dates';
import { leadMatches } from '@fieldbook/core/people';
import { STANDING_WORDS, type Standing, STANDINGS } from '@fieldbook/core/standing';
import type { ReactNode } from 'react';
import { CallLink } from '../calls/CallLink';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { ShowMoreButton, useShown } from '../components/ShowMore';
import { type AppData, makeCtx, type PersonRow } from '../data';
import { existingOf } from '../field/keep';
import { useSettings } from '../settings';
import './knock.css';
import type { KnockWork } from './work';

export type Group = 'all' | Standing;
/** How many of each group show before he asks for the rest. */
const FIRST = 4;

/** Everyone else has no chip: they are at the end of All, with their own Show all. */
export function GroupChips({ view, value, onChange }: { view: Record<Standing, PersonRow[]>; value: Group; onChange: (g: Group) => void }) {
  const chip = (id: Group, label: string, n?: number) => (
    <button key={id} type="button" className="fb-filter" aria-pressed={value === id} onClick={() => onChange(id)}>
      {label}
      {n === undefined ? null : <span className="fb-mono"> {n}</span>}
    </button>
  );
  return (
    <div className="fb-groups__chips" role="group" aria-label="Show">
      {chip('all', 'All')}
      {STANDINGS.filter((g) => g !== 'other' || value === 'other').map((g) => chip(g, STANDING_WORDS[g], view[g].length))}
    </div>
  );
}

export interface PeopleGroupsProps {
  view: Record<Standing, PersonRow[]>;
  group: Group;
  query: string;
  data: AppData;
  now: Date;
  work: KnockWork;
  layout: 'desktop' | 'phone';
  onGroup: (g: Group) => void;
  onBook: (leadId: string) => void;
  onOpen: (leadId: string) => void;
}

export function PeopleGroups({ view, group, query, layout, onGroup, ...rest }: PeopleGroupsProps) {
  const q = query.trim();
  const short = group === 'all' && !q;
  const groups = STANDINGS.filter((g) => group === 'all' || g === group).map((g) => ({ g, rows: q ? view[g].filter((r) => leadMatches(r.lead, q, r.sentBy ? { name: r.sentBy } : null)) : view[g] }));
  const some = groups.filter(({ rows }) => rows.length);
  if (!some.length) return <p className="fb-muted">{q ? 'Nobody matches that.' : group === 'all' ? 'Nobody yet. People you book, meet or sign show up here.' : 'Nobody here right now.'}</p>;
  return (
    <div className={`fb-groups fb-groups--${layout}`}>
      {some.map(({ g, rows }) => (
        <GroupList key={g} g={g} rows={rows} first={short ? FIRST : null} reset={`${group}|${q}`} layout={layout} onAll={() => onGroup(g)} {...rest} />
      ))}
    </div>
  );
}

function GroupList({ g, rows, first, reset, layout, data, now, work, onAll, onBook, onOpen }: { g: Standing; rows: readonly PersonRow[]; first: number | null; reset: string; onAll: () => void } & Omit<PeopleGroupsProps, 'view' | 'group' | 'query' | 'onGroup'>) {
  const { leadColumns } = useSettings().settings.lists;
  const has = (c: string) => leadColumns.includes(c);
  const { shown, more, showMore } = useShown(rows, reset);
  // One more than fits is shown, not hidden behind a button.
  const some = first !== null && rows.length > first + 1 ? rows.slice(0, first) : shown;
  const extra = (r: PersonRow): ReactNode[] => [has('where') && r.where, r.sentBy && `from ${r.sentBy}`].filter(Boolean) as ReactNode[];
  return (
    <section aria-label={STANDING_WORDS[g]}>
      <h2 className="fb-groups__title">
        {STANDING_WORDS[g]} <span className="fb-mono fb-muted">{rows.length}</span>
      </h2>
      <div className="fb-groups__rows">
        {some.map((r) => {
          const call = r.callable ? (
            <CallLink leadId={r.id} name={r.name} phone={r.phone!} className={layout === 'desktop' ? 'fb-calltel' : undefined}>
              {layout === 'desktop' ? r.phone : undefined}
            </CallLink>
          ) : null;
          return (
            <div key={r.id} className={g === 'cold' ? 'fb-groups__row fb-cold__row' : 'fb-groups__row'}>
              <button type="button" className="fb-groups__who" onClick={() => onOpen(r.id)} aria-label={`Open ${r.name}`}>
                <span className="fb-line__name">{r.name}</span>
                {has('status') ? <span className="fb-groups__why">{r.why}</span> : null}
                {layout === 'phone' && extra(r).length ? <span className="fb-muted fb-groups__sub">{extra(r).join(' · ')}</span> : null}
              </button>
              {layout === 'desktop' ? <span className="fb-muted fb-groups__sub">{extra(r).join(' · ')}</span> : null}
              {g === 'cold' ? (
                <span className="fb-groups__acts">
                  <Button onClick={() => onBook(r.id)}>Book</Button>
                  {r.callable ? (
                    <Button onClick={() => work.save(`call ${r.name} back tomorrow`, () => addCallbackFor(r.lead, { kind: 'callback', dueDate: addDays(toISODate(now), 1), dueTime: null, note: '' }, existingOf(data), makeCtx(data, now)))}>Call tomorrow</Button>
                  ) : null}
                </span>
              ) : null}
              {r.doNotCall && r.why !== 'Do not contact' ? <Chip tone="late">Do not call</Chip> : layout === 'desktop' && !has('phone') ? null : call}
            </div>
          );
        })}
      </div>
      {first !== null && some.length < rows.length && some !== shown ? (
        <button type="button" className="fb-l__link fb-groups__all" onClick={onAll}>
          Show all {rows.length}
        </button>
      ) : (
        <ShowMoreButton more={more} onMore={showMore} what="more people" />
      )}
    </section>
  );
}
