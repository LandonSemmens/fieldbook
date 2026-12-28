/** A fourth set: everyday wording, the way it comes out on a phone. Written after the last change to the rules and used to report them. */
export const PUSHBACK4: [string, string][] = [
  ['I’d love to but I just don’t have the time.', 'time'], ['We stay pretty busy around here.', 'time'], ['I work a lot, so I don’t know when I could.', 'time'], ['I’ve got so much going on right now.', 'time'], ['My week is packed.', 'time'],
  ['I don’t want to spend a bunch of money.', 'money'], ['I’m not trying to spend nothing extra.', 'money'], ['I don’t think we can afford it.', 'money'], ['We’re on a budget.', 'money'], ['It’s probably more than I can pay.', 'money'],
  ['I don’t think I’m interested.', 'no'], ['No thanks, I’m good.', 'no'], ['I don’t really want to do that.', 'no'], ['I’m not wanting to do anything like that.', 'no'], ['We’re okay for right now.', 'no|think'],
  ['I’d have to think on it.', 'think'], ['I want to think about it before I say yes.', 'think'], ['Can I let you know?', 'think'], ['I’ll get back with you.', 'think'], ['Not right this second.', 'think|badtime'],
  ['I’ll have to ask my wife.', 'spouse'], ['Let me talk to him and see.', 'spouse'], ['I need to see what my husband says.', 'spouse'], ['My wife takes care of the insurance stuff.', 'spouse'],
  ['I have insurance already.', 'covered'], ['I get life insurance through my job.', 'covered'], ['We already got a policy.', 'covered'], ['I’m good on insurance.', 'covered|no'], ['I’ve got Globe already.', 'covered'],
  ['Is this somebody trying to sell something?', 'sell'], ['What’s this gonna cost?', 'sell|money'], ['So it’s free? What’s the catch?', 'sell'], ['Where are you calling from?', 'who'], ['Who did you say you were?', 'who'], ['I thought this was a scam.', 'who'],
  ['Can you send me something in the mail?', 'send'], ['Is there a way you can email me that?', 'send'], ['Can I call you back in a little bit?', 'badtime'], ['I’m at work, can you call later?', 'badtime'], ['It’s not a good time right now.', 'badtime'],
  ['Can we do it on the phone?', 'meet'], ['I don’t like people coming to my house.', 'meet'], ['How long will it take?', 'howlong'], ['That day won’t work.', 'day'], ['I can’t do either one of those.', 'day'], ['I don’t need it.', 'need'], ['I don’t think I need any more insurance.', 'need|covered|no'],
  ['I’ve got health issues so I probably can’t get it.', 'health'], ['He never told me about it.', 'surprise'], ['My dad just died.', 'hardtime'], ['Please stop calling this number.', 'stop'], ['Take me off the list please.', 'stop'], ['I don’t know about that.', 'other'], ['I’m not so sure.', 'other'],
];
export const FINE4: string[] = [
  'Yes, I did get your message.', 'No, I haven’t talked to her today.', 'I’m at home right now.', 'We’re home most evenings.', 'I’m off weekends.', 'He doesn’t get home till seven.', 'My wife does hair.', 'She keeps the grandkids during the day.', 'I don’t work on Fridays.', 'I’m not working right now, I’m on maternity leave.',
  'Seven would be great.', 'Can we do six?', 'What about Saturday?', 'Do you have anything earlier?', 'That should be fine.', 'I think that’ll work.', 'I’ll be here all day.', 'Just knock on the side door.', 'No gate code, you can drive right up.', 'It’s not hard to find.',
  'No, I never got one of those.', 'I don’t think he has one.', 'No, I don’t have a policy.', 'I didn’t know that was free.', 'I don’t have a pen, hold on.', 'What does the will kit do?', 'Is it for my kids?', 'I’ve got three kids.', 'No, that’s all I needed.', 'Okay, thank you, bye.',
];
