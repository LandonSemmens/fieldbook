import { describe, expect, it } from 'vitest';
import { buildSeed } from '../src/seed';
import {
  type ScriptBook,
  addScript,
  addStep,
  editStep,
  addScripts,
  fillLine,
  readScripts,
  listScripts,
  moveStep,
  pickScript,
  removeScript,
  removeStep,
  renameScript,
  setScriptType,
  typesOf,
} from '../src/scripts';

const NOW = new Date(2027, 0, 11, 15, 0);
const book = (): ScriptBook => {
  const s = buildSeed('2027-01-11');
  return { scripts: s.scripts, steps: s.script_steps };
};
let n = 0;
const ctx = () => ({ ownerId: 'me', now: NOW, newId: () => `new-${++n}` });

describe('scripts are picked by lead type', () => {
  it('has the four his sheet names, then Presentation', () => {
    expect(listScripts(book()).map((v) => v.script.name)).toEqual(['Referral', 'POS', 'Callback', 'Reschedule', 'Presentation']);
  });
  it('picks by the type of person, and falls back to the first', () => {
    expect(pickScript(book(), 'pos')!.script.name).toBe('POS');
    expect(pickScript(book(), 'referral')!.script.name).toBe('Referral');
    expect(pickScript(book(), 'door')!.script.name).toBe('Referral');
    expect(pickScript({ scripts: [], steps: [] }, 'pos')).toBeNull();
  });
  it('steps come back in order', () => {
    const v = pickScript(book(), 'callback')!;
    expect(v.steps.map((s) => s.ord)).toEqual([1, 2, 3]);
  });
});

describe('script lines fill in the person', () => {
  it('uses first name and sponsor', () => {
    expect(fillLine('Hi {first}, this is {me}. {sponsor} asked me to call.', { me: 'Morgan Ellis', name: 'Dana Whitfield', sponsor: 'Marcus Lee, brother' })).toBe(
      'Hi Dana, this is Morgan. Marcus Lee asked me to call.',
    );
  });
  it('never leaves a gap or a brace when something is missing', () => {
    const out = fillLine('Hi {first}. {sponsor} sent me. Is {time1} or {time2} better?', {});
    expect(out).toContain('A friend of yours sent me');
    expect(out).toBe('Hi there. A friend of yours sent me. Is 5:30 or 7:00 better?');
    expect(out).not.toMatch(/[{}]/);
  });
});

describe('editing scripts', () => {
  it('edits a step, adds one at the end, removes and moves', () => {
    let b = book();
    const v = pickScript(b, 'pos')!;
    b = editStep(b, v.steps[1]!.id, { line: 'I need 20 minutes.' }, NOW);
    expect(pickScript(b, 'pos')!.steps[1]!.line).toBe('I need 20 minutes.');
    b = addStep(b, v.script.id, { title: 'Thanks', line: 'Thanks for your time.' }, ctx());
    expect(pickScript(b, 'pos')!.steps.map((s) => s.ord)).toEqual([1, 2, 3, 4, 5]);
    b = removeStep(b, v.steps[0]!.id, NOW);
    expect(pickScript(b, 'pos')!.steps.map((s) => [s.ord, s.title])).toEqual([
      [1, 'Review'],
      [2, 'Set the time'],
      [3, 'Confirm'],
      [4, 'Thanks'],
    ]);
    const last = pickScript(b, 'pos')!.steps[3]!;
    b = moveStep(b, last.id, -1, NOW);
    expect(pickScript(b, 'pos')!.steps.map((s) => s.title)).toEqual(['Review', 'Set the time', 'Thanks', 'Confirm']);
    expect(moveStep(b, pickScript(b, 'pos')!.steps[0]!.id, -1, NOW)).toBe(b);
  });
  it('a script keeps its last step', () => {
    let b: ScriptBook = addScript({ scripts: [], steps: [] }, 'Mine', ctx()).book;
    const only = b.steps[0]!;
    expect(removeStep(b, only.id, NOW)).toBe(b);
    b = renameScript(b, b.scripts[0]!.id, '  Short  ', NOW); // the end space stays, or he could not type a second word
    expect(b.scripts[0]!.name).toBe('Short  ');
    expect(renameScript(b, b.scripts[0]!.id, '   ', NOW)).toBe(b);
  });
  it('a lead type belongs to one script at a time', () => {
    let b = book();
    const pos = listScripts(b).find((v) => v.script.name === 'POS')!;
    b = setScriptType(b, pos.script.id, 'referral', true, NOW);
    expect(pickScript(b, 'referral')!.script.name).toBe('POS');
    expect(typesOf(listScripts(b).find((v) => v.script.name === 'Referral')!.script)).toEqual([]);
    b = setScriptType(b, pos.script.id, 'referral', false, NOW);
    expect(typesOf(listScripts(b).find((v) => v.script.name === 'POS')!.script)).toEqual(['pos']);
  });
  it('the last script cannot be removed', () => {
    const one = addScript({ scripts: [], steps: [] }, 'Only', ctx()).book;
    expect(removeScript(one, one.scripts[0]!.id)).toBe(one);
    const b = book();
    expect(removeScript(b, b.scripts[0]!.id).scripts).toHaveLength(4);
  });
});

describe('pasting whole scripts', () => {
  const text = `# Referral calls\r\nFor: referral, door\r\n\r\nIntro: Hi {first}, this is {me}.\r\nHow are you?\r\n\r\nIs {time1} or {time2} better?\r\n\r\n# Renewals\nFor: renewals\nHey {first}! Your policy came up.\n\nNote (ask twice): Any dogs?`;
  it('reads names, who each is for, and a step for each paragraph', () => {
    expect(readScripts(text)).toEqual([
      { name: 'Referral calls', types: ['referral', 'door'], steps: [{ title: 'Intro', line: 'Hi {first}, this is {me}. How are you?' }, { title: 'Is or better', line: 'Is {time1} or {time2} better?' }] },
      { name: 'Renewals', types: ['pos'], steps: [{ title: 'Hey Your policy came', line: 'Hey {first}! Your policy came up.' }, { title: 'Note (ask twice)', line: 'Any dogs?' }] },
    ]);
    expect(readScripts('Hello there.\n\nBye.')).toMatchObject([{ name: 'My script', types: [], steps: [{}, {}] }]);
    expect(readScripts('  \n# Only a name\n')).toEqual([]);
  });
  it('adds them, picks them for those people, and leaves his others in place', () => {
    const was = { scripts: [{ id: 'old', owner_id: 'me', created_at: '', updated_at: '', name: 'Referral', lead_types: 'referral,callback', sort: 1 }], steps: [] };
    let n = 0;
    const r = addScripts(was, readScripts(text), { ownerId: 'me', now: new Date('2026-12-28T10:00:00'), newId: () => `n${++n}` });
    expect(r.book.scripts.map((s) => [s.name, s.lead_types, s.sort])).toEqual([['Referral', 'callback', 1], ['Referral calls', 'referral,door', 2], ['Renewals', 'pos', 3]]);
    expect(pickScript(r.book, 'referral')!.steps.map((s) => s.ord)).toEqual([1, 2]);
    expect(was.scripts[0]!.lead_types).toBe('referral,callback');
  });
});
