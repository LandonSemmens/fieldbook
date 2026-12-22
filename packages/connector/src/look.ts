/** The tools that only look. */
import { callbackList } from '@fieldbook/core/callbacks';
import { checkinList } from '@fieldbook/core/checkin';
import { addDays, endOfWeek, formatDay, startOfWeek } from '@fieldbook/core/dates';
import { normalizePhone } from '@fieldbook/core/duplicates';
import { isClient } from '@fieldbook/core/forms';
import { placeProgress, progressText, searchPlaces, tryAgainList } from '@fieldbook/core/knock';
import type { Lead, Place } from '@fieldbook/core/schema';
import { SHEET_PROMPT } from '@fieldbook/core/sheet/paste';
import { holdsSeat, nextBookingDays, seatGrid } from '@fieldbook/core/slots';
import { dayStats } from '@fieldbook/core/stats';
import { totalsBetween } from '@fieldbook/core/totals';
import { type Call, dayOk, type ToolResult } from './call';
import { showBooking, showCallback, showDoor, showFullLead, showLead, showSale, showVisit, when } from './show';
import type { Photo } from './store';

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Every word they typed starts a word in the name or address, or the digits are in the phone. */
function fits(l: { name?: string | null; phone?: string | null; address?: string | null }, search: string): boolean {
  const digits = search.replace(/\D/g, '');
  if (digits.length >= 4 && /^[\d\s().+-]+$/.test(search)) return (normalizePhone(l.phone) ?? '').includes(digits.length === 11 ? digits.slice(1) : digits);
  const have = plain(`${l.name ?? ''} ${l.address ?? ''}`).split(' ');
  return plain(search)
    .split(' ')
    .every((w) => have.some((h) => h.startsWith(w)));
}

type PersonRow = { name?: string | null; phone?: string | null; address?: string | null } & Record<string, unknown>;

export async function findPeople(call: Call, a: { search?: string; list?: string; limit?: number }): Promise<ToolResult> {
  const leads = await call.read('leads');
  const byId = new Map(leads.map((l) => [l.id, l]));
  const list = a.list ?? 'everyone';
  let rows: PersonRow[];
  if (list === 'callbacks') {
    const { due, later } = callbackList(await call.read('callbacks', { is: { status: 'open' } }), call.now);
    rows = [...due.map((d) => ({ c: d.callback, state: d.state as string })), ...later.map((c) => ({ c, state: 'later this week' }))].flatMap(({ c, state }) => {
      const l = byId.get(c.lead_id);
      return l && !l.archived_at ? [{ ...showLead(l), callback: { day: c.due_date, time: c.due_time, state, note: c.note } }] : [];
    });
  } else if (list === 'one_year') {
    const { due, soon } = checkinList(leads, call.today);
    rows = [...due.map((r) => ({ ...showLead(r.lead), checkIn: r.date, state: 'due' })), ...soon.map((r) => ({ ...showLead(r.lead), checkIn: r.date, state: 'in the next 30 days' }))];
  } else if (list === 'try_again') {
    const [doors, appointments, callbacks] = await Promise.all([call.read('doors'), call.read('appointments'), call.read('callbacks', { is: { status: 'open' } })]);
    rows = tryAgainList({ doors, appointments, callbacks, leads }).map((t) => ({
      person_id: t.leadId,
      door_id: t.from === 'door' ? t.id : undefined,
      name: t.name,
      address: t.address,
      how: t.how,
      since: t.since,
    }));
  } else {
    const sales = list === 'clients' ? await call.read('sales') : [];
    rows = leads
      .filter((l: Lead) => (list === 'hidden' ? l.archived_at : !l.archived_at) && (list !== 'clients' || isClient(l.id, sales)))
      .sort((x, y) => x.name.localeCompare(y.name))
      .map(showLead);
  }
  if (a.search?.trim()) rows = rows.filter((r) => fits(r, a.search!));
  const most = a.limit ?? 50;
  return { say: rows.length ? `${rows.length} found${rows.length > most ? `, showing ${most}` : ''}.` : 'Nobody found.', data: rows.length ? rows.slice(0, most) : undefined };
}

export async function getPerson(call: Call, a: { person_id: string }): Promise<ToolResult> {
  const lead = await call.person(a.person_id);
  const theirs = { is: { lead_id: lead.id } };
  const [facts, bookings, callbacks, calls, visits, sales, doors] = await Promise.all([
    call.read('facts', theirs),
    call.read('appointments', theirs),
    call.read('callbacks', theirs),
    call.read('call_attempts', theirs),
    call.read('visits', theirs),
    call.read('sales', theirs),
    call.read('doors', theirs),
  ]);
  const newest = <T extends { at: string }>(rows: T[]) => rows.sort((x, y) => y.at.localeCompare(x.at)).slice(0, 30);
  return {
    data: {
      person: showFullLead(lead),
      askAbout: facts.filter((f) => !f.undone_at).map((f) => ({ kind: f.kind, text: f.text, secondsIntoCall: f.call_at_s, call_id: f.callreview_call_id })),
      bookings: bookings
        .sort((x, y) => y.day.localeCompare(x.day))
        .slice(0, 30)
        .map((b) => showBooking(b, undefined, call.schedule)),
      callbacks: callbacks
        .sort((x, y) => y.due_date.localeCompare(x.due_date))
        .slice(0, 20)
        .map((c) => showCallback(c)),
      calls: newest(calls).map((c) => ({ at: when(c.at), outcome: c.outcome, notes: c.notes, seconds: c.duration_s, call_id: c.callreview_call_id })),
      visits: newest(visits).map(showVisit),
      sales: newest(sales).map((s) => showSale(s)),
      doors: doors.map(showDoor),
    },
  };
}

export async function getDays(call: Call, a: { from?: string; days?: number }): Promise<ToolResult> {
  const { today } = call;
  const first = a.from ? dayOk(a.from) : today;
  const days = a.from || a.days ? Array.from({ length: a.days ?? 1 }, (_, i) => addDays(first, i)) : [today, ...nextBookingDays(today, 2, call.schedule)];
  const [bookings, callbacks] = await Promise.all([call.read('appointments', { is: { day: days } }), call.read('callbacks', { is: { status: 'open', due_date: days } })]);
  const ids = [...new Set([...bookings, ...callbacks].map((r) => r.lead_id))];
  // A long list of ids makes too long a web address, so past that it reads everyone.
  const people = !ids.length ? [] : await call.read('leads', ids.length > 80 ? {} : { is: { id: ids } });
  const names = new Map(people.map((l) => [l.id, l.name]));
  return {
    say: `Today is ${formatDay(today)} (${today}).`,
    data: days.map((d) => ({
      day: d,
      weekday: formatDay(d).slice(0, 3),
      slots: seatGrid(d, bookings, [], call.schedule).map(({ slot, seats }) => ({
        slot: slot.label,
        start: slot.start,
        openSeats: seats.flatMap((s, i) => (s ? [] : [i + 1])).join(', ') || 'none',
        booked: seats.flatMap((s) => (s ? [showBooking(s, names.get(s.lead_id), call.schedule)] : [])),
      })),
      withoutASeat: bookings.filter((b) => b.day === d && !holdsSeat(b) && b.status !== 'cancelled' && b.status !== 'rescheduled').map((b) => showBooking(b, names.get(b.lead_id), call.schedule)),
      callbacks: callbacks.filter((c) => c.due_date === d).map((c) => showCallback(c, names.get(c.lead_id))),
    })),
  };
}

export async function findDoors(call: Call, a: { search?: string; place_id?: string }): Promise<ToolResult> {
  const [places, doors] = await Promise.all([call.read('places'), call.read('doors', a.place_id ? { is: { place_id: a.place_id } } : {})]);
  const showPlace = (p: Place) => ({
    place_id: p.id,
    kind: p.kind,
    name: p.name,
    address: p.address,
    buildings: p.buildings,
    progress: progressText(placeProgress(doors.filter((d) => d.place_id === p.id))),
  });
  if (a.place_id) return { data: { place: showPlace(await call.one('places', a.place_id, 'place')), doors: doors.map(showDoor) } };
  const open = places.filter((p) => !p.archived_at);
  if (!a.search?.trim()) return { data: open.map(showPlace) };
  const hits = searchPlaces(a.search, open, doors);
  if (!hits.length) return { say: 'No street, complex or door like that.' };
  const byId = new Map(doors.map((d) => [d.id, d]));
  return {
    data: hits.map((h) => {
      if (h.doorId) return showDoor(byId.get(h.doorId)!);
      if (h.kind === 'house') return { place_id: h.placeId, number: h.unit, address: h.title, result: 'not on the list yet' };
      return showPlace(open.find((p) => p.id === h.placeId)!);
    }),
  };
}

const MOST_DAYS = 62;

export async function getSales(call: Call, a: { from?: string; to?: string }): Promise<ToolResult> {
  const from = a.from ? dayOk(a.from) : startOfWeek(call.today);
  const to = a.to ? dayOk(a.to) : a.from ? call.today : endOfWeek(call.today);
  // Stored times are in UTC, so look a day wider on both sides and let the totals sort out his own day.
  const span = { from: { at: addDays(from, -1) }, to: { at: addDays(to, 2) } };
  const [sales, visits, calls] = await Promise.all([call.read('sales', span), call.read('visits', span), call.read('call_attempts', span)]);
  const inside = sales.filter((s) => {
    const t = totalsBetween([s], [], from, to);
    return t.closed + t.codSigned + t.opaiSigned > 0;
  });
  const names = new Map((inside.length ? await call.read('leads') : []).map((l) => [l.id, l.name]));
  const days: string[] = [];
  for (let d = from; d <= to && days.length < MOST_DAYS; d = addDays(d, 1)) days.push(d);
  return {
    data: {
      from,
      to,
      total: totalsBetween(sales, visits, from, to),
      days: days.map((d) => ({ day: d, ...totalsBetween(sales, visits, d, d), ...dayStats(calls, d) })).filter((d) => d.met || d.closed || d.codSigned || d.opaiSigned || d.dials),
      sales: inside.map((s) => showSale(s, names.get(s.lead_id))),
    },
  };
}

export async function getScripts(call: Call): Promise<ToolResult> {
  const [scripts, steps] = await Promise.all([call.read('scripts'), call.read('script_steps')]);
  return {
    data: scripts
      .sort((x, y) => x.sort - y.sort)
      .map((s) => ({
        name: s.name,
        usedFor: s.lead_types,
        steps: steps
          .filter((t) => t.script_id === s.id)
          .sort((x, y) => x.ord - y.ord)
          .map((t) => ({ title: t.title, line: t.line })),
      })),
  };
}

/** Photos are big, so a few at a time. */
const SHEETS_AT_ONCE = 3;

export async function getNewSheets(call: Call): Promise<ToolResult> {
  const waiting = (await call.read('source_docs', { is: { status: 'to_read' } })).sort((x, y) => x.created_at.localeCompare(y.created_at));
  const photos: { label: string; photo: Photo }[] = [];
  let elsewhere = 0;
  for (const doc of waiting) {
    if (photos.length >= SHEETS_AT_ONCE) break;
    const photo = await call.store.photo(doc.id, doc.storage_path);
    if (photo) photos.push({ label: `sheet_id ${doc.id}, added ${when(doc.created_at)}:`, photo });
    else elsewhere++;
  }
  const cant = elsewhere
    ? ` ${elsewhere} waiting ${elsewhere === 1 ? 'photo is' : 'photos are'} only on the phone or PC that took ${elsewhere === 1 ? 'it' : 'them'}. A photo can also be attached here in the chat. Then send the reading back with save_sheet_reading without a sheet_id.`
    : '';
  if (!photos.length) return { say: `No sheet photos to read here.${cant}` };
  return {
    say: `${photos.length} of ${waiting.length} waiting.${cant} For each photo, follow these directions, but instead of answering with a code block call save_sheet_reading with its sheet_id, sheetDate and rows:\n\n${SHEET_PROMPT}`,
    photos,
  };
}
