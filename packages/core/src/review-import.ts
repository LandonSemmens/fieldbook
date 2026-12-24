/**
 * Bringing his old Call Review's follow-ups and contacts into Fieldbook, once, when he starts it himself.
 *  - a follow-up becomes a callback for the person on its call;
 *  - a contact becomes a lead (source "call"), unless that person is already in Fieldbook (same phone, or same name).
 * `previewImport` changes nothing: he sees every row and what will happen, and unticks what he does not want.
 * `runImport` returns a change set; `undoImport` hides what it added (leads are hidden, callbacks cancelled), so it is
 * undoable after the app is closed too, and nothing is ever deleted.
 */
import { type ChangeSet, type Ctx, emptyChanges, stamp } from './booking';
import { addDays, isISODate, type ISODate, weekday } from './dates';
import { findDuplicates, normalizePhone } from './duplicates';
import type { Lead } from './schema';

export interface OldFollowup {
  id: string;
  text: string;
  /** YYYY-MM-DD or empty. */
  due: string;
  done: boolean;
  call: string;
  /** The contact name on that call. */
  who: string;
}
export interface OldContact {
  name: string;
  phone: string;
  notes: string;
  calls: number;
  last: string;
  sold: boolean;
}

export interface ContactRow {
  contact: OldContact;
  key: string;
  /** Already in Fieldbook: skipped. */
  duplicateOf: string | null;
  /** Ticked to start with: he has talked to them, or something is waiting on them. */
  suggested: boolean;
}
export interface FollowupRow {
  followup: OldFollowup;
  /** Why it can't come over, or null when it can. */
  skip: string | null;
  /** The day it will be due. */
  due: ISODate | null;
  /** The person it will be for: an old contact name. */
  person: string | null;
}
export interface ImportPreview {
  contacts: ContactRow[];
  followups: FollowupRow[];
}

/** The next day he works, after `day`. He takes Sunday off by default, so a callback is never set for one. */
function nextWorkday(day: ISODate): ISODate {
  let d = addDays(day, 1);
  if (weekday(d) === 0) d = addDays(d, 1);
  return d;
}

export function previewImport(
  old: { followups: readonly OldFollowup[]; contacts: readonly OldContact[] },
  leads: readonly Pick<Lead, 'id' | 'name' | 'phone' | 'address'>[],
  today: ISODate,
): ImportPreview {
  const withTask = new Set(old.followups.filter((f) => !f.done).map((f) => f.who.trim().toLowerCase()));
  const contacts = old.contacts
    .filter((c) => c.name.trim())
    .map((c): ContactRow => {
      const dup = findDuplicates({ name: c.name, phone: c.phone || null, address: null }, leads).find((m) => m.level === 'same' || m.level === 'likely');
      return {
        contact: c,
        key: c.name.trim().toLowerCase(),
        duplicateOf: dup?.lead.name ?? null,
        suggested: !dup && (c.sold || c.calls > 0 || withTask.has(c.name.trim().toLowerCase())),
      };
    });
  const known = new Set(contacts.map((c) => c.key));
  const followups = old.followups
    .filter((f) => !f.done)
    .map((f): FollowupRow => {
      const who = f.who.trim();
      const skip = !who ? 'It is not on a call with a name' : !known.has(who.toLowerCase()) ? 'Its person is not in the contact list' : null;
      return { followup: f, skip, person: who || null, due: f.due && isISODate(f.due) ? f.due : nextWorkday(today) };
    });
  return { contacts, followups };
}

export interface ImportChoice {
  /** Contact keys ticked. */
  contacts: ReadonlySet<string>;
  /** Follow-up ids ticked. */
  followups: ReadonlySet<string>;
}

export interface ImportRun {
  changes: ChangeSet;
  leads: number;
  callbacks: number;
}

export function runImport(preview: ImportPreview, choice: ImportChoice, leads: readonly Pick<Lead, 'id' | 'name' | 'phone' | 'address'>[], ctx: Ctx): ImportRun {
  const changes = emptyChanges();
  const ids = new Map<string, string>();
  for (const l of leads) ids.set(l.name.trim().toLowerCase(), l.id);
  for (const row of preview.contacts) {
    if (row.duplicateOf) {
      const have = leads.find((l) => l.name === row.duplicateOf);
      if (have) ids.set(row.key, have.id);
      continue;
    }
    if (!choice.contacts.has(row.key)) continue;
    const id = ctx.newId();
    ids.set(row.key, id);
    changes.insert.leads.push({
      id,
      ...stamp(ctx),
      name: row.contact.name.trim(),
      phone: normalizePhone(row.contact.phone) ? row.contact.phone.trim() : null,
      notes: row.contact.notes.trim() || null,
      lead_type: 'callback',
      source: 'call',
      do_not_contact: 0,
    });
  }
  let callbacks = 0;
  for (const row of preview.followups) {
    if (row.skip || !row.person || !row.due || !choice.followups.has(row.followup.id)) continue;
    const lead = ids.get(row.person.toLowerCase());
    if (!lead) continue;
    changes.insert.callbacks.push({ id: ctx.newId(), ...stamp(ctx), lead_id: lead, due_date: row.due, due_time: null, status: 'open', note: row.followup.text.trim().slice(0, 300) || null });
    callbacks++;
  }
  return { changes, leads: changes.insert.leads.length, callbacks };
}

/** Takes it all back: what the import added is hidden or cancelled. Leaves anything he changed on them since. */
export function undoImport(added: { leadIds: readonly string[]; callbackIds: readonly string[] }, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  const iso = ctx.now.toISOString();
  for (const id of added.leadIds) changes.update.leads.push({ id, patch: { archived_at: iso, updated_at: iso } });
  for (const id of added.callbackIds) changes.update.callbacks.push({ id, patch: { status: 'cancelled', closed_at: iso, updated_at: iso } });
  return changes;
}

export const importedIds = (run: ImportRun) => ({ leadIds: run.changes.insert.leads.map((l) => l.id), callbackIds: run.changes.insert.callbacks.map((c) => c.id) });
