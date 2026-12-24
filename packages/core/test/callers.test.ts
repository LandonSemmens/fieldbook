/** Who's calling: the list the iPhone gets. */
import { describe, expect, it } from 'vitest';
import { callerFile, callerList, type CallerSource, e164, NO_NAME } from '../src/callers';

const p = (phone: string | null, name: string | null, kind: CallerSource['kind'] = 'lead', more: Partial<CallerSource> = {}): CallerSource => ({ phone, name, kind, ...more });
const labels = (people: CallerSource[], names = true) => callerList(people, { names }).map((e) => e.label);

describe('the numbers', () => {
  it('any way of writing one comes out the same, with the country code', () => {
    for (const s of ['251-555-0101', '(251) 555-0101', '555-0101', '1 251 555 0101', '+12515550101']) expect(e164(s)).toBe('12515550101');
  });
  it('what can’t be a US number is left out', () => {
    for (const s of [null, '', 'IDK', '0101', '000-000-0000', '151-555-0101', '251-155-0101', '+44 20 7946 0958 1']) expect(e164(s)).toBeNull();
    expect(callerList([p('IDK', 'Ann Test')], { names: true })).toEqual([]);
  });
  it('each once, smallest first', () => {
    const list = callerList([p('850-555-0100', 'C'), p('251-555-0102', 'B'), p('(251) 555-0101', 'A'), p('251.555.0102', 'B')], { names: true });
    expect(list.map((e) => e.number)).toEqual(['12515550101', '12515550102', '18505550100']);
  });
  it('sixty thousand of them stay in order, all there, none twice', () => {
    const many = Array.from({ length: 60_000 }, (_, i) => p(`251-${200 + ((i * 7) % 60)}-${String(Math.floor(i / 60) * 7).padStart(4, '0')}`, `Person ${i}`));
    const list = callerList(many, { names: true });
    expect(list).toHaveLength(60_000);
    expect(list.findIndex((e, i) => i > 0 && Number(e.number) <= Number(list[i - 1]!.number))).toBe(-1);
  });
});

describe('the label', () => {
  it('is a name and one word', () => {
    expect(labels([p('251-555-0101', 'Ann Test', 'client'), p('251-555-0102', 'Ben Test'), p('251-555-0103', 'Cy Test', 'door'), p('251-555-0104', 'Di Test', 'called')])).toEqual(['Ann Test, Client', 'Ben Test, Lead', 'Cy Test, Door', 'Di Test, Called before']);
  });
  it('do not call and do not contact come before what they are', () => {
    expect(labels([p('251-555-0101', 'Ann Test', 'client', { doNotCall: true })])).toEqual(['Ann Test, Do not call']);
    expect(labels([p('251-555-0101', 'Ann Test', 'client', { doNotCall: true, doNotContact: true })])).toEqual(['Ann Test, Do not contact']);
  });
  it('a shared number names both, the client first, and more than two are counted', () => {
    const two = [p('251-555-0101', 'Ben Test', 'door'), p('251-555-0101', 'Ann Test', 'client')];
    expect(labels(two)).toEqual(['Ann Test or Ben Test, Client']);
    expect(labels([...two, p('251-555-0101', 'Cy Test')])).toEqual(['Ann Test + 2 others, Client']);
    expect(labels([p('251-555-0101', 'Ann Test'), p('251-555-0101', 'ann test', 'door')])).toEqual(['Ann Test, Lead']);
  });
  it('a note after the name stays home, and nothing breaks the file', () => {
    expect(labels([p('251-555-0101', 'Ann Test (gate code 12)')])).toEqual(['Ann Test, Lead']);
    expect(labels([p('251-555-0101', 'Ann\t\nTest')])).toEqual(['Ann Test, Lead']);
    expect(labels([p('251-555-0101', null)])).toEqual([`${NO_NAME}, Lead`]);
    expect([...labels([p('251-555-0101', 'A'.repeat(90))])[0]!].length).toBeLessThan(60);
  });
  it('kept back, it says nothing else at all', () => {
    expect(labels([p('251-555-0101', 'Ann Test', 'client', { doNotCall: true })], false)).toEqual([NO_NAME]);
  });
});

describe('the file', () => {
  it('has a stamp that changes only when the list does', () => {
    const list = callerList([p('251-555-0101', 'Ann Test'), p('251-555-0102', 'Ben Test')], { names: true });
    const a = callerFile(list);
    expect(a.text).toBe(`v1\t${a.stamp}\n12515550101\tAnn Test, Lead\n12515550102\tBen Test, Lead\n`);
    expect(callerFile([...list]).stamp).toBe(a.stamp);
    expect(callerFile(list.slice(1)).stamp).not.toBe(a.stamp);
    expect(callerFile([]).text).toMatch(/^v1\t0-\w+\n$/);
  });
});
