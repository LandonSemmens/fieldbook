/**
 * Looking after the places he knocks, after they are saved: taking one off the
 * list and bringing it back, adding and removing buildings, adding and
 * removing apartments or houses. Nothing is deleted. A removed door or place
 * keeps its history, "Don't knock" still follows its address, and putting the
 * same number back brings the old door back. Each rule gives a change set, so
 * Undo takes it out again.
 */
import { type ChangeSet, type Ctx, emptyChanges, RuleError } from './booking';
import { doorKey, liveDoors } from './knock';
import { addApartments, parseBuildings } from './lookup';
import type { Door, Place } from './schema';

/** The buildings of a complex, in the order he wrote them. */
export const buildingsOf = (place: Pick<Place, 'buildings'>): string[] => (place.buildings ? place.buildings.split(',').filter(Boolean) : []);

/** Off his list: it stops showing in Knock and search. The doors stay, so Don't knock still holds. */
export function takeOffList(place: Pick<Place, 'id' | 'archived_at'>, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  if (place.archived_at) return changes;
  changes.update.places.push({ id: place.id, patch: { archived_at: ctx.now.toISOString(), updated_at: ctx.now.toISOString() } });
  return changes;
}

export function bringBack(place: Pick<Place, 'id' | 'archived_at'>, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  if (!place.archived_at) return changes;
  changes.update.places.push({ id: place.id, patch: { archived_at: null, updated_at: ctx.now.toISOString() } });
  return changes;
}

/**
 * Adds buildings to a complex ("D" or "D-F"), with the apartment numbers on
 * them if he gives some. A building he took off earlier comes back with its
 * apartments and what he knew about them.
 */
export function addBuildings(place: Pick<Place, 'id' | 'kind' | 'name' | 'address' | 'buildings'>, text: string, units: string, doors: readonly Door[], ctx: Ctx): { changes: ChangeSet; added: string[] } {
  if (place.kind !== 'complex') throw new RuleError('Only an apartment complex has buildings.');
  const wanted = parseBuildings(text);
  if (!wanted.length) throw new RuleError('Add a building, like D or D-F.');
  const have = buildingsOf(place);
  const fresh = wanted.filter((b) => !have.includes(b));
  if (!fresh.length) throw new RuleError(`${wanted.length === 1 ? `Building ${wanted[0]} is` : 'Those buildings are'} already here.`);
  if (have.length + fresh.length > 26) throw new RuleError('Up to 26 buildings.');
  const changes = emptyChanges();
  const iso = ctx.now.toISOString();
  // Apartments added before any building was named stay as they are, under "Main" (buildingChoices).
  changes.update.places.push({ id: place.id, patch: { buildings: [...have, ...fresh].join(','), updated_at: iso } });
  let known = [...doors];
  for (const b of fresh) {
    for (const d of doors) if (d.place_id === place.id && d.building === b && d.removed_at) changes.update.doors.push({ id: d.id, patch: { removed_at: null, updated_at: iso } });
    if (!units.trim()) continue;
    const r = addApartments(place, units, b, known, ctx);
    for (const row of r.changes.insert.doors) {
      changes.insert.doors.push(row);
      known = [...known, row as Door];
    }
    for (const u of r.changes.update.doors) if (!changes.update.doors.some((x) => x.id === u.id)) changes.update.doors.push(u);
  }
  return { changes, added: fresh };
}

/** Takes a building off the complex, with its apartments. How many were knocked is for the screen to say first. */
export function removeBuilding(place: Pick<Place, 'id' | 'buildings'>, building: string, doors: readonly Door[], ctx: Ctx): ChangeSet {
  const have = buildingsOf(place);
  if (!have.includes(building)) throw new RuleError(`There is no building ${building}.`);
  const changes = emptyChanges();
  const iso = ctx.now.toISOString();
  changes.update.places.push({ id: place.id, patch: { buildings: have.filter((b) => b !== building).join(',') || null, updated_at: iso } });
  for (const d of liveDoors(doors)) if (d.place_id === place.id && d.building === building) changes.update.doors.push({ id: d.id, patch: { removed_at: iso, updated_at: iso } });
  return changes;
}

/** How many apartments are in a building, and how many of them he has knocked. */
export function buildingCount(place: Pick<Place, 'id'>, building: string | null, doors: readonly Pick<Door, 'place_id' | 'building' | 'status' | 'removed_at'>[]): { total: number; knocked: number } {
  let total = 0;
  let knocked = 0;
  for (const d of doors) {
    if (d.place_id !== place.id || d.building !== building || d.removed_at) continue;
    total++;
    if (d.status !== 'open') knocked++;
  }
  return { total, knocked };
}

/**
 * The buildings to choose between, in order. Apartments added before any
 * building was named have no building: they are "Main" (null) and come first.
 */
export function buildingChoices(place: Pick<Place, 'id' | 'buildings'>, doors: readonly Pick<Door, 'place_id' | 'building' | 'removed_at'>[]): (string | null)[] {
  const named = buildingsOf(place);
  const main = !named.length || doors.some((d) => d.place_id === place.id && d.building === null && !d.removed_at);
  return main ? [null, ...named] : named;
}

/** Takes one apartment or house off the list. */
export function removeDoor(door: Pick<Door, 'id' | 'removed_at'>, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  if (door.removed_at) return changes;
  changes.update.doors.push({ id: door.id, patch: { removed_at: ctx.now.toISOString(), updated_at: ctx.now.toISOString() } });
  return changes;
}

export function restoreDoor(door: Pick<Door, 'id' | 'removed_at'>, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  if (!door.removed_at) return changes;
  changes.update.doors.push({ id: door.id, patch: { removed_at: null, updated_at: ctx.now.toISOString() } });
  return changes;
}

/** What he sees under a place he took off: the houses and apartments still in it. */
export function offListSummary(places: readonly Place[], doors: readonly Pick<Door, 'place_id' | 'removed_at'>[]): { place: Place; doors: number }[] {
  return places.filter((p) => p.archived_at).map((place) => ({ place, doors: doors.filter((d) => d.place_id === place.id && !d.removed_at).length }));
}

/** Two doors that are the same address (so one Don't knock covers both). */
export const sameDoor = (a: Pick<Door, 'address'>, b: Pick<Door, 'address'>): boolean => doorKey(a.address) === doorKey(b.address);
