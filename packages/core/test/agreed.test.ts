import { describe, expect, it } from 'vitest';
import { agreedNote, agreedOn, plainTimes, saveAgreed } from '../src/agreed';
import type { SyncLine } from '../src/review';

const THU = '2026-12-24';
/** "Y: ..." is him, "T: ..." is them. */
const call = (...lines: string[]): SyncLine[] => lines.map((l, i) => ({ t: i * 5, who: l[0] === 'Y' ? 'you' : 'them', text: l.slice(3) }));
const got = (...lines: string[]) => {
  const a = agreedOn(call(...lines), THU);
  return a && `${a.kind} ${a.day}${a.time ? ` ${a.time}` : ''}`;
};

describe('what was agreed on a call', () => {
  it('reads times the way people say them', () => {
    expect(plainTimes('Half past five, a quarter to six, five thirty or 7 fifteen p.m.')).toBe('5:30, 5:45, 5:30 or 7:15 pm');
    expect(plainTimes('It takes thirty minutes')).toBe('it takes thirty minutes');
  });
  it.each<[string, string, string[]]>([
    ['they ask to be called', 'callback 2026-12-29 17:00', ['Y: Is now a good time?', 'T: Not really. Can you call me back Tuesday after five?', 'Y: Sure, I can do that.']],
    ['call back, no time', 'callback 2026-12-28', ['T: I need to talk to my husband first. Call me back Monday.', 'Y: Okay, Monday it is.']],
    ['he says he will call', 'callback 2026-12-29 10:00', ['Y: How about I give you a call Tuesday morning around 10?', 'T: That works.']],
    ['tomorrow', 'callback 2026-12-25 14:00', ['T: Try me again tomorrow at 2.', 'Y: Will do.']],
    ['two times, they pick one', 'visit 2026-12-31 17:30', ['Y: Would five thirty or seven on Thursday work better for you and your husband?', 'T: Five thirty. He’s home by five.', 'Y: Perfect.']],
    ['a day, then a time', 'visit 2026-12-26 11:00', ['Y: Could I come by Saturday?', 'T: Saturday is fine.', 'Y: What time is good, 11 or 2?', 'T: Let’s do 11.', 'Y: See you then.']],
    ['they change the day', 'visit 2026-12-29 18:00', ['Y: Can I stop by Monday at 6?', 'T: Monday won’t work, I’m at church.', 'Y: How about Tuesday at 6?', 'T: Yeah that’s fine.']],
    ['they change the time', 'visit 2026-12-28 19:00', ['Y: I can see you Monday at 5.', 'T: Could we do 7 instead?', 'Y: Sure, 7 works.']],
    ['he sums it up at the end', 'visit 2026-12-30 16:30', ['Y: So I’ll see you Wednesday at 4:30 at the house.', 'T: Alright, bye now.']],
    ['a date', 'visit 2027-01-05 18:00', ['Y: The visit would be January 5th at 6.', 'T: Okay sounds good.']],
    ['in two weeks', 'callback 2027-01-07', ['T: Call me in two weeks.', 'Y: Okay.']],
    ['over video', 'virtual 2026-12-29 18:00', ['Y: We can meet over Zoom Tuesday at 6 if that works for you.', 'T: Yes, that works.']],
    ['a visit first, a callback at the end', 'callback 2026-12-28 12:00', ['Y: Can I come by Saturday at 10?', 'T: I can’t Saturday.', 'Y: No problem.', 'T: Give me a call Monday at noon.', 'Y: Will do.']],
    ['messy talk', 'visit 2026-12-29 17:30', ['Y: Okay so um, I’m gonna be in your area Tuesday, would around 5:30 be good for y’all?', 'T: Let me see. Yeah, I think that’d be alright. Yeah that works.', 'Y: Alright, I’ve got you down for Tuesday at 5:30.', 'T: Okay.', 'Y: And that’s 4210 Magnolia Court?', 'T: Yes sir.']],
    ['a small time question after it', 'visit 2026-12-29 18:00', ['Y: So Tuesday at 6 works for you?', 'T: Yes.', 'Y: It takes about 30 minutes.', 'T: That’s fine.', 'Y: Is your husband home by 6?', 'T: He gets home around 5.']],
    ['they name the time first', 'visit 2026-12-28 15:00', ['T: Monday around three would be good for me.', 'Y: Three o’clock Monday, sounds good. See you then.']],
    ['the evening', 'callback 2026-12-28 19:30', ['T: Try calling me Monday evening about 7:30.', 'Y: Yes ma’am.']],
    ['the Saturday slot', 'visit 2026-12-26 09:00', ['Y: I can come by Saturday morning at 9.', 'T: That’ll work.']],
  ])('%s', (_, want, lines) => expect(got(...lines)).toBe(want));

  it.each<[string, string[]]>([
    ['nothing agreed', ['Y: Do you have a few minutes?', 'T: No thank you, take me off your list.']],
    ['offered and never answered', ['Y: Would Tuesday at 5 or Wednesday at 6 work for you?', 'T: I’ll have to look at my calendar.', 'Y: No problem.', 'T: Bye.']],
    ['turned down', ['Y: Can I come by Tuesday at 6?', 'T: No, that won’t work.', 'Y: Okay, thanks anyway.']],
    ['numbers that are not times', ['Y: It covers 10 thousand at 45 dollars.', 'T: Okay.', 'T: I have 3 kids and 2 dogs.', 'Y: Great.']],
    ['a phone number', ['T: Call me at 251-555-0138.', 'Y: Okay, thanks.']],
    ['a habit', ['T: He works every Tuesday until 6.', 'Y: Okay.']],
    ['the past', ['T: Somebody called me last Tuesday at 5.', 'Y: Okay.']],
    ['a visit with no time', ['Y: Can I come by Tuesday?', 'T: Yes, that’s fine.', 'Y: Okay bye.']],
    ['both still open', ['Y: Is Tuesday or Wednesday better for you to meet?', 'T: Either one.', 'Y: Morning or evening?', 'T: I’ll let you know.']],
    ['someone else’s plan', ['T: My daughter has softball Tuesday at 5.', 'Y: Oh okay, that’s great.', 'T: Yeah.']],
    ['a date of birth', ['Y: What’s your date of birth?', 'T: March 3rd, 1980.', 'Y: Okay, great.']],
    ['nothing at all', []],
  ])('offers nothing: %s', (_, lines) => expect(got(...lines)).toBe(null));

  it('says when it heard it on words it was not sure of', () => {
    const c = call('T: Call me Tuesday at 5.', 'Y: Okay.');
    c[0]!.unsure = [[8, 15]];
    expect(agreedOn(c, THU)).toMatchObject({ unsure: true, t: 0, quote: 'Call me Tuesday at 5.' });
  });
  it('never keeps health in the note', () => {
    expect(agreedNote({ quote: 'Call me Tuesday after five.' })).toBe('On the call: “Call me Tuesday after five.”');
    expect(agreedNote({ quote: 'Call me Tuesday, I have chemo Monday.' })).toBe('');
  });
});
