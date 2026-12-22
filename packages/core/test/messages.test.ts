import { describe, expect, it } from 'vitest';
import { buildMessage, checkTemplate, DEFAULT_TEMPLATES, formatBb, slotShort, templateFor } from '../src/messages';
import { VISIT_OUTCOMES } from '../src/schema';

const THU = '2027-01-14';
const slot = { day: THU, key: '16:00' };

describe('Closed', () => {
  it('matches the example in PLAN.md', () => {
    expect(buildMessage({ outcome: 'closed', adp: 1, dc: 1, refs: 5, bb: 13.15, ottn: true })).toBe('1 adp\n1 dc\n5 refs\n13.15 bb\nottn');
  });

  it('puts every line in his order', () => {
    expect(buildMessage({ outcome: 'closed', slot, virtual: true, adp: 2, dc: 1, wk: 1, refs: 1, bb: 50, ottn: true })).toBe(
      '4-5\nvirt\n2 adp\n1 dc\n1 wk\n1 ref\n50 bb\nottn',
    );
  });

  it('says when the referrals are on paper', () => {
    const refs = (n: number, body?: string) => buildMessage({ outcome: 'closed', refs: n, paper: true, bb: 5 }, body);
    expect([refs(250), refs(1), refs(0)]).toEqual(['250 paper referrals\n5 bb', '1 paper referral\n5 bb', '5 bb']);
    expect(refs(3, '{refs} referrals')).toBe('3 paper referrals');
  });

  it('leaves zeros out, down to nothing', () => {
    expect(buildMessage({ outcome: 'closed', adp: 0, dc: 0, wk: 0, refs: 0, bb: null })).toBe('');
  });
});

describe('the other outcomes', () => {
  it.each([
    [{ outcome: 'no_show', slot, ottn: true }, '4-5 ns\nottn'],
    [{ outcome: 'no_show' }, 'ns'],
    [{ outcome: 'thinking', slot, callbackDay: '2027-01-21', ottn: true }, '4-5\ncb Thu\nottn'],
    [{ outcome: 'reschedule', slot, ottn: true }, '4-5 rescheduled\nottn'],
    [{ outcome: 'cod_signed', bb: 50 }, 'COD signed\n+50bb'],
    [{ outcome: 'cod_signed' }, 'COD signed'],
    [{ outcome: 'opai_signed', bb: 5.44 }, 'Opai signed\n5.44 bb'],
  ] as const)('%o', (input, text) => {
    expect(buildMessage(input)).toBe(text);
  });
});

describe('his own wording', () => {
  it('uses the saved template, else the built-in', () => {
    const saved = [{ outcome: 'closed' as const, body: '{bb} bb!\n{refs} referrals' }];
    expect(buildMessage({ outcome: 'closed', bb: 13.15, refs: 1, adp: 4 }, templateFor('closed', saved))).toBe('13.15 bb!\n1 referral');
    expect(templateFor('no_show', saved)).toBe(DEFAULT_TEMPLATES.no_show);
  });

  it('catches a typo before it is saved', () => {
    expect(() => checkTemplate('{adps} adp')).toThrow("{adps} isn't one of the fields");
    expect(() => checkTemplate('{adp adp')).toThrow('missing its other half');
    expect(() => checkTemplate('  ')).toThrow('at least one line');
    for (const o of VISIT_OUTCOMES) expect(checkTemplate(DEFAULT_TEMPLATES[o])).toBe(DEFAULT_TEMPLATES[o]);
  });
});

describe('small pieces', () => {
  it('writes slots like he types them', () => {
    expect(slotShort(THU, '12:00')).toBe('12-3');
    expect(slotShort(THU, '20:00')).toBe('8-9');
    expect(slotShort('2027-01-16', '11:00')).toBe('11-12');
    expect(slotShort(THU, '09:00')).toBe('9-10');
    expect(slotShort('2027-01-17', '12:00')).toBe('12-1');
    expect(slotShort(THU, '13:00')).toBe('');
  });

  it('writes bb with cents only when there are some', () => {
    expect([13.15, 13.5, 50, 0, null].map(formatBb)).toEqual(['13.15', '13.50', '50', '', '']);
  });
});
