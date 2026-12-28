/**
 * What to say when someone pushes back on a call.
 *
 * `hear` sorts what was said into a kind of pushback with plain rules, and `linesFor` gives the lines for it: the
 * agent's own, or the ones here. The words come from a speech model over a phone line, so the rules look for the
 * idea ("no" near "time") and not for exact sentences. When someone is agreeing, nothing is pushback.
 *
 * Pure: no clock, no storage. The PC feeds it live words; on the phone the agent taps a kind.
 */

export const REBUTTAL_KINDS = [
  'stop', 'hardtime', 'whyspouse', 'howlong', 'who', 'surprise', 'sell', 'send', 'badtime', 'spouse', 'covered', 'health', 'money', 'day', 'time', 'think', 'meet', 'need', 'no', 'other',
] as const;
export type RebuttalKind = (typeof REBUTTAL_KINDS)[number];

interface Usual {
  /** On the button, and at the top of the card. */
  label: string;
  /** What he sees in the editor: when this comes up. */
  when: string;
  lines: string[];
}

const ASK = 'Would {day} at {time1} or {time2} be better?';

/** The usual lines. {sponsor} lines are used only when there is a sponsor, so nobody is made up. */
export const USUAL: Record<RebuttalKind, Usual> = {
  time: {
    label: 'No time',
    when: 'They’re busy, or don’t know if they have time.',
    lines: [`I get it, everybody’s busy. That’s why I keep it quick. ${ASK}`, 'We’ll work around you. Are you usually home more in the evenings, or on Saturday?'],
  },
  money: {
    label: 'Money',
    when: 'They can’t afford it, or don’t want to spend anything.',
    lines: [
      `I hear you, and you don’t have to buy anything. I just want to go over your no-cost benefits and answer your questions. ${ASK}`,
      `That makes sense, money’s tight for a lot of people. If you like something, we’ll look at what fits. If not, that’s okay too. ${ASK}`,
    ],
  },
  no: {
    label: 'Not interested',
    when: 'A plain “not interested” or “no thanks.”',
    lines: [`That’s okay, you still get the no-cost benefits. It doesn’t take long, and most people like how short it is. ${ASK}`, 'I understand. Is it the time, the money, or just not something you want to look at right now?'],
  },
  think: {
    label: 'Think about it',
    when: 'They want to think, pray on it, or get back to you.',
    lines: [`Sure, and there’s nothing to decide on the phone. I’ll show you how it works so you have something to think about. ${ASK}`, 'I get it. What part do you want to think over? I may be able to answer it right now.'],
  },
  spouse: {
    label: 'Ask spouse',
    when: 'They have to talk to someone else first.',
    lines: ['Perfect, I’d rather talk to both of you anyway, so you can both ask questions. What time are you both usually home?', 'Makes sense. Let’s pencil in {day} at {time1}, and if that doesn’t work for them, call me and we’ll move it.'],
  },
  covered: {
    label: 'Has insurance',
    when: 'They already have a policy, or have it through work.',
    lines: [
      `That’s good, I’m glad you have something. I’m not asking you to drop it. I’ll go over what you have and set up your no-cost benefits. ${ASK}`,
      `A lot of people have it through work. The thing to know is what happens to it if you ever leave that job. We can look at that together. ${ASK}`,
    ],
  },
  sell: {
    label: 'What’s the catch',
    when: 'They think it’s a sales pitch, or ask how it’s free.',
    lines: [
      `Fair question. I’m an agent, so I’ll show you what’s out there if you want to see it, but you don’t have to buy anything. ${ASK}`,
      `Instead of spending that money on commercials, our company puts it toward these no-cost benefits. ${ASK}`,
    ],
  },
  who: {
    label: 'Who is this',
    when: 'They don’t know you, or think it’s a scam.',
    lines: ['Fair to ask. I’m {me}, a licensed life insurance agent. {sponsor} gave me your name and number.', 'Fair to ask. I’m {me}, a licensed life insurance agent. You’re welcome to look me up before we meet.'],
  },
  send: {
    label: 'Just send it',
    when: 'They want it mailed, emailed or texted.',
    lines: [`I wish I could, that’d make my job easier. But I have to go over it with you to set up your beneficiaries. It’s quick. ${ASK}`, `I can bring all of it with me and answer your questions while we look at it. ${ASK}`],
  },
  badtime: {
    label: 'Bad time now',
    when: 'They’re driving, at work, or ask you to call back.',
    lines: ['No problem, I won’t hold you. When’s better for me to call you back, later today or tomorrow?', 'I’ll be quick then. What time should I call you back?'],
  },
  meet: {
    label: 'Don’t come over',
    when: 'They don’t want a visit, or want to do it by phone.',
    lines: ['That’s fine. We can do it by video if you’d rather. Which is easier for you, video or me stopping by?', 'I understand. We can meet somewhere else, or do it by video. What works for you?'],
  },
  howlong: {
    label: 'How long',
    when: 'They ask how long it takes.',
    lines: [`It doesn’t take long. I’ve got a lot of people to get to that day, so quicker is better for me too. ${ASK}`, `It mostly depends on how many questions you have. I keep it short. ${ASK}`],
  },
  day: {
    label: 'Wrong day',
    when: 'The day or time you offered doesn’t work.',
    lines: ['No problem. What’s better for you, earlier in the week or later?', 'Okay, what time are you usually home?'],
  },
  need: {
    label: 'Don’t need it',
    when: 'Too young, too old, no kids, or don’t believe in it.',
    lines: [`I hear that a lot. The best time to look at it is before you need it. ${ASK}`, 'I understand. If something happened tomorrow, who would take care of everything?'],
  },
  health: {
    label: 'Health',
    when: 'They worry their health will keep them from getting it.',
    lines: [`That’s okay, you don’t have to go over any of that on the phone. I can’t promise anything, but it’s worth a look. ${ASK}`, `I understand. We’ll see what’s out there when I’m with you, and you still get the no-cost benefits. ${ASK}`],
  },
  surprise: {
    label: 'Nobody told me',
    when: 'They didn’t know you’d be calling.',
    lines: [`No worries. {sponsor} wanted to make sure you got the same no-cost benefits, so I told them I’d call you. ${ASK}`, `No worries, it’s nothing bad. I’m calling to set up your no-cost benefits. ${ASK}`],
  },
  whyspouse: {
    label: 'Why both of us',
    when: 'They ask why their spouse has to be there.',
    lines: ['They ask me to talk to both of you, so you can both ask questions and both know how it works if something happens. What time are you both home?'],
  },
  other: {
    label: 'Something else',
    when: 'They’re holding back, and it isn’t clear why.',
    lines: ['Sounds like something’s holding you back, and that’s okay. What is it?', `That’s okay. How about I just show you, and then you can decide? ${ASK}`],
  },
  hardtime: {
    label: 'Hard time',
    when: 'A death, a hospital, or something serious. No pitch here.',
    lines: ['I’m so sorry to hear that. Don’t worry about any of this right now. Would it be okay if I checked on you in a few weeks?'],
  },
  stop: {
    label: 'Stop calling',
    when: 'They ask you not to call again. No rebuttal here.',
    lines: ['I understand. I’ll take you off my list right now. Take care.'],
  },
};

/** After the third clear no. */
export const GOODBYE = 'I understand, no hard feelings. If anything changes, you’ve got my number. Have a good one.';
/** The kinds with a button, in the order they come up most. */
export const BUTTONS: readonly RebuttalKind[] = ['time', 'money', 'no', 'think', 'spouse', 'covered', 'sell', 'who', 'send', 'badtime', 'meet', 'howlong', 'day', 'need', 'health', 'surprise', 'whyspouse', 'other', 'hardtime', 'stop'];
/** Never sent to an AI, whatever was said. */
export const PRIVATE_KINDS: ReadonlySet<RebuttalKind> = new Set(['stop', 'hardtime', 'health']);
const REFUSALS: ReadonlySet<RebuttalKind> = new Set(['no', 'need']);

// ---------------------------------------------------------------- what he changed

export interface RebuttalSettings {
  /** Show a line by itself while a call is recorded on this agent's PC. */
  listen: boolean;
  /** His own lines, for the kinds he changed. */
  lines: Partial<Record<RebuttalKind, string[]>>;
  /** Things people say to him that should bring up a kind. */
  heard: Partial<Record<RebuttalKind, string[]>>;
}
export const DEFAULT_REBUTTALS: RebuttalSettings = { listen: true, lines: {}, heard: {} };

/** The lines for a kind. Ones that need a sponsor are left out when there isn't one. */
export function linesFor(kind: RebuttalKind, s: Pick<RebuttalSettings, 'lines'>, hasSponsor: boolean): string[] {
  const all = s.lines[kind]?.filter((l) => l.trim()) ?? [];
  const from = all.length ? all : USUAL[kind].lines;
  const fit = hasSponsor ? from : from.filter((l) => !l.includes('{sponsor}'));
  return fit.length ? fit : USUAL[kind].lines.filter((l) => !l.includes('{sponsor}'));
}

// ---------------------------------------------------------------- understanding

const SHORT: [RegExp, string][] = [
  [/\b(can)(?:'t|not)\b/g, 'can not'],
  [/\bcant\b/g, 'can not'],
  [/\bwon't\b/g, 'will not'],
  [/\bain't\b/g, 'am not'],
  [/\b(do|does|did|is|are|was|were|has|have|had|would|could|should)n'?t\b/g, '$1 not'],
  [/\bi'?m\b/g, 'i am'],
  [/\b(you|we|they)'re\b/g, '$1 are'],
  [/\b(i|you|we|they)'ve\b/g, '$1 have'],
  [/\b(i|you|we|they|he|she|it)'ll\b/g, '$1 will'],
  [/\b(i|you|we|they|he|she|it|that)'d\b/g, '$1 would'],
  [/\b(he|she|it|that|what|who|there|where|when|how|money|everything|nothing|schedule|time|this)'s\b/g, '$1 is'],
  [/\b(how|where|who|what|why)'d\b/g, '$1 did'],
  [/\by'?all\b/g, 'you all'],
  [/\bgonna\b/g, 'going to'],
  [/\bgotta\b/g, 'got to'],
  [/\bwanna\b/g, 'want to'],
  [/\bgimme\b/g, 'give me'],
  [/\bdunno\b/g, 'do not know'],
  [/\bkinda\b/g, 'kind of'],
  [/\bcause\b/g, 'because'],
  [/\b(now|then|here|nobody|somebody|everybody|friday|monday|tuesday|wednesday|thursday|saturday|sunday|tomorrow|husband|wife|house|work|insurance)'s\b/g, '$1 is'],
];
const FILLER = /\b(?:um+|uh+|er|ah|oh|hm+|well|honestly|just|really|actually|basically|i mean|(?<!let )you know(?! (?:how|what|if|when|where|who|that|the|my|her|him))|you see|kind of|sort of|like i said|to be honest(?: with you)?|sir|ma'am|man|buddy|sweetie|honey|even|probably|definitely|truly|quite|all that|at all)\b(?! know)/g;

/** Small words out, "don't" as "do not", sentences parted by a dot. */
export function plain(text: string): string {
  let t = ` ${text.toLowerCase().replace(/[’‘`]/g, "'").replace(/[“”"]/g, ' ')} `;
  for (const [from, to] of SHORT) t = t.replace(from, to);
  return t
    .replace(/[.?!;]+/g, ' . ')
    .replace(/[^a-z0-9.' ]+/g, ' ')
    .replace(FILLER, ' ')
    .replace(/'/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Up to n words of the same sentence.
const gap = (n: number) => `(?: [a-z0-9]+){0,${n}} `;
const NOT = '(?:not|no|never|nothing|hardly|barely|without|zero)';
const SPOUSE = '(?:wife|husband|spouse|better half|old man|old lady|fiancee?|girlfriend|boyfriend|partner|mom|mother|mama|dad|father|daddy|son|daughter|kids|children|family|brother|sister)';
const DAYS = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|tonight|today|weekend|this week|next week|that day|that time|evenings?|mornings?|afternoons?)';
const r = (...parts: string[]) => new RegExp(parts.map((p) => `(?:${p})`).join('|'));

interface Rule {
  yes: RegExp;
  /** Said along with it, this means it is something else. */
  but?: RegExp;
  /** Counts even when the rest sounds like agreeing. */
  always?: true;
}

const RULES: Record<Exclude<RebuttalKind, 'other'>, Rule> = {
  stop: {
    always: true,
    yes: r(
      '\\b(?:scratch|cross|scrub|erase) (?:me|my (?:name|number)|us)\\b|\\b(?:call|calling) me (?:one more time|again)\\b.*\\b(?:report|reporting|sue|lawyer|police|block)|\\breport(?:ing)? you\\b',
      `\\b(?:take|get|remove|delete)${gap(2)}(?:off|from)\\b(?!${gap(2)}(?:work|school))(?: of)?${gap(3)}(?:list|lists|call|calls|calling|system|database|record|records)\\b`,
      '\\btake (?:me|us|my name|my number|this number) off\\b',
      '\\b(?:remove|delete) (?:me|us|my (?:name|number|info|information)|this number)\\b',
      '\\b(?:stop|quit) (?:calling|bothering|harassing|contacting|blowing)\\b',
      '\\b(?:do|you) not call (?:me|us|here|this (?:number|phone|house)|my (?:phone|house|number|cell))\\b(?! (?:before|after|until|till|at|on|during|today|tomorrow|tonight|right))',
      '\\b(?:do not|never) (?:ever )?(?:call|contact|bother)(?: me| us| here| this number)?(?: back)? (?:again|anymore|any more|no more|ever)\\b',
      '\\bdo not call list\\b',
      '\\blose (?:my|this) number\\b',
      '\\b(?:leave (?:me|us) alone)\\b',
    ),
  },
  hardtime: {
    always: true,
    yes: r(
      '\\b(?:passed away|passed on|passed last|passed (?:this|yesterday|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday))\\b',
      `\\b${SPOUSE}${gap(2)}(?:died|passed|dying)\\b`,
      '\\b(?:lost|buried|burying|bury) my\\b(?! (?:job|phone|keys|mind|wallet|license|insurance|train|place|paperwork|policy|card))',
      '\\b(?:funeral|hospice|icu|intensive care)\\b(?! (?:costs?|expenses?|insurance|policy|plan|coverage|is|paid|already|all))',
      '\\b(?:in|at|to|from|out of) the (?:hospital|emergency room|er)\\b',
      '\\b(?:death in the family|family emergency)\\b',
    ),
    but: /\b(?:work|works|working|job|shift|nurse) (?:in|at) the hospital\b|\bpay for (?:my|a|the) funeral\b|\b(?:years|long time) ago\b/,
  },
  whyspouse: {
    yes: r(
      `\\bwithout my ${SPOUSE}\\b(?=.*$)(?<=\\b(?:meet|come|do|just|you) .*)`,`\\bwhy${gap(5)}(?:${SPOUSE}|both|he|she) .*\\b(?:there|here|home|present|both)\\b`, `\\b(?:do|does|will|is|are)(?: not)? (?:my )?(?:${SPOUSE}|he|she|we both|both of us)${gap(2)}(?:have|need|got) to be (?:there|here|home|present)\\b`, '\\bwhy (?:do|does) (?:it|you|we)? ?(?:need|have to be|want)? ?both\\b'),
  },
  howlong: {
    yes: r(
      '\\bhow many minutes\\b|\\b(?:here|there) (?:for )?(?:two|three|four|five|a couple|a few|all) (?:hours|day|night)\\b',
      '\\bhow long (?:is|does|will|would|do|are|you think)\\b(?! (?:you been|have|it been|ago))',
      '\\bhow (?:much|many) (?:time|minutes|hours?)\\b(?! have you)',
      '\\b(?:is|will) (?:this|it|that)(?: going to)? (?:be|take) (?:a )?(?:long|all day|forever|a while)\\b',
      '\\bhow long\\b\\s*(?:\\.|$)',
    ),
    but: /\bhow long (?:is|are|will) (?:it|the|that|this) (?:good|policy|coverage|last)|\bhow long (?:have|has|did|ago|you been)\b/,
  },
  who: {
    always: true,
    yes: r(
      '\\b(?:shady|sketchy|fishy)\\b|\\b(?:do you have|are you) (?:a license|licensed)\\b|\\bgave you (?:this|my) (?:number|name)\\b|\\bnumbers? i do not (?:know|recognize)\\b',
      '\\bsupposed to know (?:you|who)\\b|\\bhow do i know\\b|\\bdo i know you\\b|\\bnot (?:falling for|trust)\\b|\\bwhat is this (?:about|for|regarding|in regards)\\b|\\bwhy are you calling\\b|\\bnot giving you\\b',
      '\\bwho (?:is|am i) (?:this|calling|speaking|talking to|speaking to|speaking with|it)\\b',
      '\\bwho (?:are|is) (?:you|you all|this)\\b(?! (?:calling for|looking for|trying to))',
      '\\bwho (?:did you say|you say|you with|do you work|are you with)\\b',
      '\\b(?:who|what company|what organization|where) (?:are |did you say )?you(?: say)?(?: you)?(?: are)?(?: calling)? (?:with|from)\\b',
      `\\b(?:how|where)${gap(3)}(?:get|got|find|found|have)${gap(1)}(?:number|name|info|information)\\b`,
      '\\bwho gave you\\b',
      '\\b(?:scam|scams|scammer|scamming|fraud|robocall|telemarketer|telemarketing|spam)\\b',
      '\\b(?:is|are) (?:this|you|it|that) (?:legit|legitimate|real|a real person|for real|a robot|a recording)\\b',
      '\\b(?:do|did) not (?:know|recognize|recognise) (?:you|who you|who this|this number|the number|your number)\\b',
      '\\bnever heard of (?:you|it|that|them|the company|your company|globe|liberty)\\b',
      '\\bdo not (?:give|talk|do business)\\b.*\\b(?:over the phone|strangers|on the phone|people i do not know)\\b',
    ),
  },
  surprise: {
    yes: r(
      '\\b(?:was|were) not told\\b',
      '\\b(?:said|told me|mentioned) nothing\\b|\\bwhat (?:kit|benefits|policy) (?:is that|are you talking about)\\b|\\bnever heard (?:about|of) (?:this|that|it)\\b|\\bi am not sure what (?:this|you)\\b|\\bwrong (?:person|number|house)\\b',
      `\\b(?:he|she|they|nobody|no one|${SPOUSE}|friend)${gap(2)}(?:not|never) (?:tell|told|say|said|mention|mentioned)(?: (?:me|us|anything|nothing|it|that|about))`,
      '\\b(?:nobody|no one|never) (?:told|said|mentioned)(?: (?:me|us|anything|nothing|it))',
      '\\bfirst (?:i have|i|time i have|time i)? ?(?:heard|hearing)(?: of| about)?\\b',
      '\\b(?:he|she|they)(?: had no business| should not have)\\b',
      '\\bi (?:did|do) not (?:ask|sign up|request|fill)\\b(?! (?:you|her|him|out yet))|\\bi do not (?:remember|recall) (?:asking|signing|filling|requesting|that|this|any|doing)\\b',
      '\\bi never (?:asked|signed up|requested|filled)\\b',
      '\\b(?:was not|were not) expecting\\b',
    ),
    // The will he asks policy owners about: "No, I never filled it out."
    but: /\bi (?:never filled|did not fill) (?:it|that one|mine|the will) out\b/,
  },
  sell: {
    yes: r(
      '\\bin it for you\\b|\\b(?:insurance|sales) pitch\\b',
      '\\bwhat (?:are|is) (?:you|you all|this)(?: all)? (?:selling|pushing)\\b|\\b(?:sales|salesman|salesmen|salespeople)\\b|\\b(?:nothing|anything) (?:to buy|for free)\\b|\\bdo i have to (?:buy|pay|sign)\\b|\\b(?:free|no cost) (?:for real|really)\\b',
      `\\b(?:sell|selling)\\b(?! my)${gap(3)}(?:me|us|something|anything|insurance|policy|this)\\b`,
      '\\b(?:is|are) (?:this|you|it|that)(?: all)?(?: another| a| some)? (?:sales|selling)\\b',
      '\\bsales ?(?:call|pitch|man|person|thing|people)\\b',
      '\\b(?:what is|where is|there is(?: always)?|is there|whats|gotta be|got to be|must be) (?:the|a|some) (?:catch|hook|gimmick)\\b',
      '\\b(?:catch|gimmick)\\b\\s*(?:\\.|$)',
      '\\bnothing(?: in (?:life|this world))? is(?: ever)? free\\b|\\bnothing free\\b|\\b(?:is|are) not free\\b|\\bnothing comes free\\b',
      `\\bhow (?:is|are|can)${gap(3)}(?:free|no cost)\\b`,
      '\\b(?:too good to be true|strings attached|hidden fees?|fine print)\\b',
      '\\bwhat (?:is it|does it|does this|is this|is that)(?: all)?(?: going to)? cost\\b|\\bhow much (?:is|does|will|would|are)\\b(?! (?:time|longer))',
      '\\bwhat do you (?:get|want) (?:out of|from)\\b',
      '\\b(?:do|does) not want (?:to be sold|a sales|no sales)\\b',
    ),
  },
  send: {
    yes: r(
      '\\b(?:drop|put|stick|leave|throw) (?:it|something|that|one|some|them|the \\w+) (?:in|at|on) (?:the|my) (?:mail ?box|mail|door|porch)\\b|\\bonline\\b(?! (?:friend|class|school|job))|\\bjust drop (?:it|them) off\\b',
      `\\b(?:mail|email|e mail|text|send|shoot|fax)${gap(3)}(?:me|us|it|that|something|information|info|stuff|link|brochure|paperwork|over|to me|out)\\b`,
      '\\b(?:in the mail|by mail|through the mail|by email|through email)\\b',
      '\\b(?:is there|do you (?:all )?have|got) (?:a|any) (?:website|web site|brochure|pamphlet|link)\\b',
      '\\blook (?:it|you|this|that) up (?:online|myself)\\b|\\bdo (?:it|this|that) online\\b|\\bgo online\\b',
    ),
    but: /\bdo you need my email\b|\b(?:text|call|email|send)(?: it| that| a text| me| the)* (?:address|when you|before you|if you|reminder|your number|the day|to remind)|\bi will (?:text|send|email)\b|\bgot (?:something|a letter|your letter) in the mail\b|\bwill you (?:text|send) me a (?:reminder|confirmation)\b/,
  },
  badtime: {
    yes: r(
      '\\bputting (?:the|my) (?:baby|kids|son|daughter)\\b|\\bdrive (?:thru|through)\\b',
      '\\b(?:now|right now|today) is not (?:a )?(?:good|great|the best|the time|ideal)\\b|\\bcall you(?: right)? back\\b|\\bwith (?:a|my) (?:customer|client|patient|boss)\\b|\\bmy boss is\\b|\\bwaiting on (?:a|another) call\\b|\\bmy phone is (?:about to die|dying|dead)\\b|\\b(?:make it|be) quick\\b|\\bmake it fast\\b|\\bonly (?:got|have) a (?:minute|second|sec)\\b|\\bi was (?:asleep|sleeping|taking a nap)\\b|\\byou woke me\\b',
      '\\b(?:call|try|catch|reach|hit)(?: me| us)?(?: back)? (?:later|another|tomorrow|next|some other|in (?:a|an|the|about|like|\\d|two|three|five|ten|twenty|thirty)|after|around|this (?:afternoon|evening)|tonight|on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|monday|tuesday|wednesday|thursday|friday|saturday)\\b',
      '\\b(?:can|could|would) (?:you|i|we)(?: maybe| please)?(?: just)? call (?:me |us |you |u )?(?:back|later|another)\\b',
      '\\b(?:call me|let me call you|i will call you|i can call you|give me a call) back\\b|\\bgive me a (?:call|ring) (?:back|later|tomorrow|next)\\b',
      `\\b${NOT} (?:be )?(?:a |the )?(?:good|great|best|right) (?:time|moment)\\b`,
      '\\b(?:bad|terrible|wrong|rough) (?:time|moment)\\b',
      '\\b(?:caught|catching|got) me (?:at|in|right|while|on|when)\\b',
      '\\bi am (?:at work|at my job|on the clock|on my (?:break|lunch)|in (?:a|the) (?:meeting|store|car|middle|class|drive|checkout|line|shower|bathroom)|driving|cooking|eating|working right now|with (?:a|some)|at (?:the|a) (?:store|doctor|dentist|gym|ball|game|bank)|about to|fixing to|getting ready|headed|heading|on my way|on the other line|picking up)\\b',
      '\\b(?:can|could) not (?:talk|chat|speak)\\b',
      '\\b(?:in the middle of|on the other line|got to (?:go|run|get off)(?! (?:it|this|that))|have to (?:go|run|get off)(?! (?:it|this|that))|let me go|let you go)\\b',
      '\\bat work right now\\b',
    ),
    but: /\b(?:is this|is it|not) a bad time\b(?! right)|\bin the middle of (?:the )?(?:week|month|day|town)\b/,
  },
  spouse: {
    yes: r(
      '\\bwithout (?:him|her)\\b|\\bwears the pants\\b',
      `\\b(?:leave|left)${gap(4)}(?:to|with) (?:my ${SPOUSE}|him|her)\\b`,
      `\\b(?:run|bounce|throw|pass) (?:it|this|that) (?:by|off|past)\\b`,
      `\\b(?:he|she|${SPOUSE}) (?:is the one|does all|deals? with|handles?|takes? care of (?:it|that|all|our|my|the (?:bills|insurance|money|paperwork))|pays?|keeps up)\\b`,
      `\\b${SPOUSE} (?:is|will|would) (?:never |not )(?:going to )?(?:go|like|let|agree|want|sign|do|be okay|be for)\\b(?! (?:be )?(?:home|here|there|mind))`,
      `\\b(?:me and|and) my ${SPOUSE} (?:talk|discuss|decide|make|do|have to|need to|would)\\b|\\bnot my (?:decision|call|department)\\b`,
      `\\b(?:talk|talking|ask|asking|check|checking|speak|speaking|discuss|discussing|run|see|get with|consult|consulting|go over|clear|decide|look|sit down|bring)\\b${gap(5)}(?:my|the|both) ?(?:${SPOUSE}|boss)\\b`,
      `\\b(?:talk|check|speak|get|sit down) (?:it over |this over |about it )?(?:to|with) (?:him|her|them)\\b`,
      '\\bask (?:him|her)\\b|\\brun it by (?:him|her|them)\\b',
      `\\b(?:my|the) ${SPOUSE}${gap(1)}(?:handles?|takes? care|does (?:all|that|the|it|our|my|everything)|deals?|pays?|makes? (?:the|all|those|our)|decides?|controls?|manages?|keeps up)\\b(?! (?:of the (?:kids|grandkids|baby|house)|of (?:her|his)))`,
      `\\b(?:my|the) ${SPOUSE}${gap(2)}(?:not (?:like|want|go for|let|agree|be happy|interested)|kill me|have to (?:decide|agree|approve|okay|be))\\b`,
      `\\b(?:up to|decision|depends on|see what|know what)${gap(2)}(?:my ${SPOUSE}|him|her|(?:he|she) (?:says|thinks|wants))\\b`,
      '\\bwe (?:make|talk about|discuss|decide)(?: all)?(?: our| these| those)? (?:decisions|things|that|it|everything)? ?together\\b',
    ),
    but: /\bjust me and my\b|\bsee my (?:son|daughter|mom|mother|kids|family|brother|sister)\b|\bbring my\b/,
  },
  covered: {
    yes: r(
      '\\b(?:have|got|had)(?: got)? (?:globe|liberty|a globe policy)\\b',
      '\\bwith the same (?:company|people|guy|agent)\\b|\\btook care of(?: that| it)? already\\b|\\bfuneral (?:is |already |all )?(?:paid|prepaid|taken care)\\b|\\bset (?:on insurance|us up|me up)\\b',
      `\\b(?:gives?|give) (?:us|me)${gap(2)}(?:policy|insurance|coverage)\\b`,
      '\\b(?:we have|i have)(?: always)? had (?:insurance|coverage|a policy|life insurance|ours|mine)\\b|\\b(?:got|has|have) (?:us|me|me and the kids|all of us) (?:on|covered|insured)\\b|\\bi am on (?:his|hers|her|my husband is|my wife is)\\b|\\bthey do (?:life )?insurance\\b|\\bmy (?:insurance|agent|guy)\\b',
      '\\b(?:have|got) (?:an|a|my own|my) (?:insurance )?(?:agent|guy|insurance man|insurance lady|aaa)\\b|\\bhappy with (?:what|my|the)\\b',
      `\\b(?:already|currently)${gap(1)}(?:have|got|had|has|with|covered|insured|signed up|taken care|set up|carry|carrying|pay|paying)\\b(?! (?:plans|something (?:going|planned|to do)|an appointment|a doctor|talked|spoke|told|somebody (?:coming|there)))`,
      '\\bhave(?: one| some| it| that| insurance| coverage| a policy| life insurance)?(?: already| through| with)(?: my| the| work| a| state| usaa| another| globe)?\\b(?! (?:the|my) (?:kids|dog|family|wife|husband))',
      '\\b(?:got|have|carry|bought|pay for|own)(?: a| an| my| some| our| plenty of| enough| good| own| a good| full| two| three| the| my own){0,3} (?:life|burial|term|whole life|final expense|insurance|policy|policies|coverage)\\b',
      '\\bthrough (?:my |the |his |her )?(?:\\w+ )?(?:job|work|employer|union|company|va|military)\\b',
      '\\b(?:have|got|get|have got)(?: it| some| one| that| insurance| life insurance| coverage| benefits){1,2} (?:at|from|with) (?:my |the )?(?:job|work|employer|union|company|va)\\b',
      '\\b(?:i am|we are)(?: all)?(?: pretty| already)? (?:covered|insured|set|squared away|taken care of|good on (?:insurance|that|coverage))\\b',
      '\\b(?:job|work|employer|company|union) (?:gives?|provides?|covers?|offers?|pays? for|has|have|takes? care)\\b',
      '\\bcovered (?:already|up)\\b|\\b(?:got|have|has) (?:that|it|all) (?:covered|handled|taken care of|squared away)\\b',
      '\\b(?:state farm|usaa|geico|allstate|primerica|new york life|aflac|colonial penn|mutual of omaha|northwestern mutual|farm bureau|prudential|metlife)\\b',
    ),
    but: new RegExp(`\\b${NOT}${gap(2)}(?:have|got|had|carry)?${gap(1)}(?:insurance|coverage|policy|covered|insured|anything|life insurance)\\b|\\bdo not have (?:any|a|it|that|one|life|no)\\b|\\bhave to (?:do|go)\\b|\\b(?:problem|problems|issues?|trouble|busy|off|home|get off) (?:at|from|with|through) (?:my |the )?(?:work|job|company)\\b|\\b(?:should|do|did|does) i (?:need to )?have\\b|\\bused to have\\b|\\bi am (?:set|good) for\\b|\\b(?:lost|cancelled|canceled) (?:my|it|the)\\b`),
  },
  health: {
    yes: r(
      '\\b(?:bypass|open heart|stents?|pacemaker|chemo)\\b',
      '\\bnobody is? ?(?:going to|will|would) (?:cover|insure|take|touch|approve) me\\b|\\b(?:with|because of|on account of) my (?:heart|sugar|kidneys?|lungs?|back|health|condition|blood pressure|weight|age|medicine)\\b|\\bcould not get (?:any|it|one|insurance|coverage|approved)\\b|\\bi (?:have|had|got) (?:a )?(?:bad heart|heart surgery|surgery|bypass|kidney|lupus|seizures)\\b|\\bi (?:smoke|take a lot of (?:medicine|medication|pills))\\b',
      '\\b(?:turned|turn|shot) (?:me |us )?down\\b|\\bgot (?:turned down|denied|declined)\\b|\\bdenied (?:me|before|already)\\b|\\bbeen (?:denied|declined|turned down)\\b',
      `\\b(?:will|would|can|could|do|may|might) not${gap(2)}(?:qualify|get approved|be approved|be eligible|cover me|insure me|take me|accept me)\\b`,
      '\\b(?:pre ?existing|health (?:problems?|issues?|conditions?)|bad health|poor health|too sick|not healthy|disabled|on disability)\\b',
      '\\b(?:diabetes|diabetic|cancer|copd|dialysis|heart (?:attack|problems?|condition|disease|failure)|stroke|high blood pressure)\\b',
      '\\b(?:nobody|no one|they) (?:will|would)(?: not)? (?:insure|cover|take) me\\b',
    ),
  },
  money: {
    yes: r(
      '\\bon a budget\\b|\\bmore than (?:i|we) can (?:pay|afford|do)\\b|\\bstretched\\b|\\bcheck to check\\b|\\bnot want to pay\\b|\\bout of (?:my|our) pocket\\b|\\btimes are (?:hard|tough|tight)\\b|\\b(?:cut|shut) off\\b|\\bhit me with the (?:price|bill)\\b',
      '\\b(?:save|saving) (?:some |our |my |up )?(?:money|up)\\b|\\b(?:cut|cutting) (?:back|down|out)\\b',
      '\\bnot (?:trying|looking|going|wanting|about) to (?:pay|spend|buy|add|get another)\\b|\\b(?:one|a) check (?:a|once a) month\\b|\\bcheck once a month\\b',
      '\\bis there (?:a|any) (?:charge|cost|fee)\\b|\\bpay day\\b|\\b(?:rent|bills|groceries|gas|everything) (?:is |are |just )?(?:went|gone|going|so|too) (?:up|high)\\b|\\bdebt\\b|\\bin the hole\\b|\\bmake ends meet\\b',
      `\\b(?:can|could|will) not${gap(3)}(?:afford|pay|swing|spend|budget)\\b`,
      `\\b${NOT}${gap(5)}(?:money|cash|funds|budget|afford|extra|spend|spending|bill|bills|payment|payments)\\b(?! (?:problem|issue))`,
      `\\b(?:money|cash|funds|budget|finances|things|financially)${gap(4)}(?:tight|short|low|rough|funny|limited|thin|bad|problem|issue|slow|strapped)\\b`,
      '\\b(?:broke|strapped|fixed income|paycheck to paycheck|barely (?:making|getting|paying|make|get)|behind on|laid off|lost my job|out of work|unemployed|not working right now(?!(?: \\.)? i am on)|social security check)\\b',
      '\\b(?:too|so|pretty|very) (?:expensive|high|much money|pricey|costly)\\b|\\bcosts? too much\\b|\\btoo much (?:money|for me|a month)\\b|\\bcan not do (?:another|no more|any more) (?:bill|payment)s?\\b',
      '\\bif (?:it|this|that) costs?\\b|\\bcosts? (?:anything|any money|money)\\b|\\banother (?:bill|payment)\\b|\\benough bills\\b|\\b(?:too many|so many|a lot of) bills\\b',
      '\\b(?:afford|affording)\\b(?!.*\\bcan afford\\b)',
      '\\b(?:is|this) (?:going to |will )?cost me\\b|\\bout of my (?:budget|price range)\\b',
    ),
    but: /\b(?:working|work) again\b|\bback (?:to|at) work\b|\bbeen wanting\b|\b(?:money|cost|price) (?:is|was) not (?:a |an |the |my )?(?:problem|issue|thing)\b|\bnot (?:about|worried about) (?:the )?money\b|\bi can afford\b|\bnot broke\b/,
  },
  time: {
    yes: r(
      '\\bplate is\\b|\\btoo much (?:on me|on us|going)\\b|\\bsun ?up to sun ?down\\b|\\bnot have (?:an|one|a whole|half an) hour\\b|\\bhard for (?:me|us) to (?:sit|meet|get|find|do|commit)\\b',
      '\\bi (?:stay|am always|live) (?:on the road|gone|busy|working|on the go)\\b|\\bi (?:drive|haul) (?:a )?(?:truck|trucks|over the road)\\b',
      `\\b(?:hard|tough|difficult)${gap(3)}(?:hours|schedule|shifts?|shift work|catch me|get off|time)\\b`,
      '\\b(?:hours|shifts?) (?:are|is) (?:all over|crazy|long|different|weird|bad)\\b|\\bnot (?:in|around|home) (?:much|a lot|often)\\b|\\b(?:swing|double|night) shifts?\\b',
      `\\b${NOT}${gap(7)}(?:time|spare time|a minute|free time|bandwidth)\\b(?! (?:to be|is|will|soon|ago|i (?:saw|talked)|sharing))`,
      '\\b(?:busy|swamped|slammed|booked|hectic|crazy busy|tied up|overwhelmed|on the go|stretched thin|running around|snowed under)\\b',
      '\\b(?:schedule|week|month|life|work|things|everything|day|days) (?:is|are|has been|have been|been|gets|get)(?: so| pretty| too| all| real| super| absolutely)? (?:crazy|full|packed|insane|nuts|tight|hectic|wild|a mess|all over|rough|jammed|unpredictable)\\b',
      '\\bi work (?:all|every|nights?|two jobs|three jobs|doubles?|a lot|long|six|seven|twelve|over ?time|so much|late|crazy|too much|offshore|out of town|weekends)\\b',
      '\\b(?:got|have) (?:a lot|so much|too much|way too much|a million things|lots|plenty) (?:going on|on my plate|to do|happening)\\b|\\b(?:on my plate|lot going on)\\b',
      '\\b(?:am|are|will|we|i)(?: be)? (?:not|never|hardly|barely)(?: be| ever| hardly| usually)? ?home\\b(?! (?:till|until|yet|right now))|\\b(?:do not|not|never) (?:have|got|get)(?: ever| hardly| usually)? ?(?:a day off|any days off|a free)\\b',
      '\\b(?:am|be|going) (?:going )?out of town\\b|\\b(?:always|constantly) (?:working|gone|on the road|at work)\\b',
      '\\b(?:take|takes|taking|waste|wasting) (?:up )?(?:too much|a lot of|all|my|your)(?: of)?(?: my)? time\\b',
      '\\bwhen (?:would|will) i (?:have|find|get) (?:the )?time\\b|\\b(?:find|finding|make|making) (?:the )?time\\b',
    ),
    but: /\bnot (?:too |that |so |very |real )?(?:busy|tied up)\b|\b(?:bad|good|what|which) time\b|\bany time\b|\banytime\b|\b(?:last|first|next|long|every|one) time\b(?! i have)|\bno time (?:like|soon)\b|\b(?<!if )(?:i|we) (?:do )?have (?:plenty of|some|the) time\b|\bon time\b/,
  },
  day: {
    yes: r(
      `\\b${DAYS} i have(?: got)?\\b|\\b${DAYS} are (?:rough|bad|hard|tough|busy|crazy|out)\\b|\\bgone (?:that|this|the|all) (?:whole )?(?:week|weekend|day|month)\\b`,
      `\\b${DAYS} is (?:bad|no good|terrible|rough|out|tough|full|packed|booked|busy|my)\\b|\\bnot (?:good|free|off|available|home|open)${gap(2)}${DAYS}\\b|\\bthat is (?:too (?:late|early|soon))\\b|\\btoo (?:late|early|soon) (?:for|in)\\b`,
      `\\b(?:can|could|will|would|does|do|is|am|are|have) not${gap(3)}${DAYS}\\b`,
      `\\b${DAYS}${gap(2)}(?:(?:is|will|does|do|would|are) not(?: be| going to)? ?(?:good|work|happen|a good|any good|great|be good|home|available|here)?|no good|out|bad)\\b`,
      '\\b(?:that|those|neither|none|either) (?:of (?:those|them) )?(?:one |times? |days? )?(?:will|does|do|would|is|are) ?(?:not )?(?:work|good|be good)\\b',
      `\\bnot${gap(1)}${DAYS}\\b`,
      '\\b(?:can|could) not (?:make it|do that|meet|do then|make that|do either|do any of those)\\b',
      `\\b(?:i|we)(?: have)?(?: got)? (?:church|practice|a game|plans|an appointment|a doctors? appointment|class|something)${gap(2)}${DAYS}\\b`,
    ),
    but: new RegExp(`\\b(?:time|money|minute)\\b(?<!that time)|\\b(?:nothing|not (?:doing|got) (?:anything|nothing|much)|do not have (?:anything|nothing|plans)|not (?:work|working|busy))${gap(3)}${DAYS}\\b|\\bnot (?:sure|heard|talked|seen)\\b`),
  },
  think: {
    yes: r(
      '\\blet (?:you|ya) know\\b(?! (?:when|if (?:i|he|she|we) (?:am|are|is) (?:here|home)))|\\bnot right this\\b|\\bquick decisions?\\b|\\bmy options\\b|\\bother (?:companies|options|quotes)\\b|\\bafter (?:tax season|the summer|summer|i get)\\b|\\bi will have to see\\b',
      '\\b(?:days?|weeks?|minute|time|while|night) to (?:think|decide|consider|look|figure)\\b|\\b(?:rush|rushing|jump|jumping|hurry|rushed|pressured) (?:into|in|on)?\\b|\\bcheck back\\b|\\b(?:shop|shopping|look|looking|compare) around\\b|\\bif i (?:decide|change my mind|want)\\b|\\bdecide later\\b|\\bone day\\b|\\b(?:couple|few) (?:of )?months\\b|\\bmaybe (?:some ?time|some other|next|another)\\b',
      '\\b(?:think|thinking|sleep|pray|praying|mull|chew) (?:about|on|over) (?:it|this|that|all)\\b|\\b(?:think|talk|mull) (?:it|this|that) (?:over|through)\\b',
      '\\bto think about\\b|\\bpray (?:about|on|over)\\b|\\b(?:look|looking) (?:into|over) (?:it|this|that|some)\\b|\\bread (?:up on|about|over) (?:it|this|that|some)\\b',
      '\\bget back (?:to|with|at) (?:you|u|ya)\\b',
      '\\b(?:let|have) (?:me|us)(?: got to| need to| have to)?(?: go)? (?:think|see|look|consider|research|do some|read|pray|sleep)\\b',
      '\\b(?:do|doing) (?:my|some|a little)(?: own)? (?:research|homework)\\b|\\bresearch (?:it|this|you)\\b',
      '\\b(?:need|want|take|have)(?: some| a little| a few| more){0,2} (?:time to|days to|to) (?:think|decide|consider|process|look into|figure)\\b',
      '\\b(?:not ready|hold off|wait a while|wait until|wait till|down the road|some other time|another time|maybe later|not right now|not at this time|not today|in the future|after the (?:holidays|first of the year|new year)|next (?:month|year))\\b',
      '\\b(?:i will|i would|we will) let you know\\b|\\bi will (?:call|reach out to|holler at) you (?:if|when)\\b',
      '\\b(?:have|got|need) to think\\b|\\bon the fence\\b|\\bnot (?:make|making)(?: a| any| no| big| quick| those| these){0,2} decisions?\\b|\\bon the spot\\b|\\bsnap decisions?\\b',
    ),
    but: /\bi was thinking about (?:calling|getting|you)|\bi (?:have been|been) (?:thinking|looking|needing)\b|\blooking forward\b/,
  },
  meet: {
    yes: r(
      '\\bnot do in ?home\\b|\\bin home (?:visits?|appointments?)\\b|\\b(?:explain|tell me|say) (?:it|that|about it)? ?now\\b|\\b(?:meet|meeting) in public\\b',
      '\\bnot comfortable (?:with|having|letting) (?:somebody|someone|anybody|anyone|people|you|strangers|that|a stranger)\\b|\\b(?:do we|i|we)(?: do not)? (?:have|want|need|like) (?:to )?(?:meet|people coming|company|visitors)(?: in person| up)?\\b|\\bvideo (?:call|chat)\\b|\\b(?:facetime|zoom)\\b',
      `\\b(?:do|can|could|handle|go over|talk about|discuss|explain|tell)${gap(4)}(?:over|on) the phone\\b`,
      '\\b(?:over|on) the phone (?:instead|now|is fine|works|right now)\\b',
      `\\b(?:not|no|nobody|no one|never)${gap(5)}(?:in my house|in my home|to my house|to my home|come over|coming over|come out|coming out|come by|coming by|come here|visitors|strangers|company|people over|at my house)\\b`,
      '\\b(?:do|does|why do) (?:you|we|it|somebody|someone) (?:have|need|got) to (?:come|meet|be in person|sit down|be face)\\b|\\bhave to (?:meet|be) in person\\b',
      '\\byou (?:are|got to|have to|want to|trying to)(?: going to)? come (?:to|out|over|by|in)(?: my| here| to)?\\b',
      '\\b(?:my|the) house is (?:a mess|a wreck|dirty|not clean|under)\\b',
      '\\bwhy can (?:not )?(?:we|you|i)(?: not)?\\b.*\\bphone\\b|\\bmeet (?:somewhere|you somewhere) else\\b',
    ),
  },
  need: {
    yes: r(
      '\\bi am (?:only )?(?:twenty|thirty|nineteen|eighteen)(?: \\w+)?\\b\\s*(?:\\.|$)|\\bhealthy as\\b|\\bin (?:good|great|perfect) (?:health|shape)\\b|\\binsurance is (?:a |all )?(?:waste|scam|joke|useless|gambling)\\b',
      '\\bnot (?:planning|going|fixing|trying|about)(?: to| on)? (?:die|dying|go anywhere|going anywhere|kick)\\b|\\bi am (?:\\d\\d|(?:twenty|thirty|seventy|eighty|ninety)(?: \\w+)?) years old\\b|\\bmy (?:kids|children) are (?:all )?(?:grown|gone)\\b|\\bwhen i am (?:dead|gone)\\b|\\bdo not (?:owe|have) (?:nothing|anything|anybody|nobody)(?: to leave)?\\b(?= to| .* leave)|\\bcremate|\\bjust (?:burn|bury|throw) me\\b',
      `\\b(?:do|does|did|will|would) not${gap(3)}(?:need|believe in|see (?:the|a) (?:point|need|reason)|care about|have (?:a|any) (?:need|use))\\b(?! (?:to (?:bring|be there|know|do|have|call)|directions|help with))`,
      '\\bno (?:need|use|point|reason)\\b(?! (?:to (?:call|bring|worry|apologize)))|\\bwaste of (?:money|time)\\b',
      '\\b(?:too|pretty|still|so) (?:young|old|healthy)\\b|\\bi am (?:only|just)? ?(?:\\d\\d|twenty|thirty)(?: \\w+)? years old\\b',
      '\\b(?:no|not have|without)(?: any| no| a)? (?:kids|children|dependents|family)\\b.*\\b(?:need|why|point|so|leave)\\b|\\bnobody to leave\\b|\\bnot got anybody\\b',
      '\\bwhat (?:do|would) i need\\b(?! (?:to|for you|my))|\\bwhy (?:do|would) i (?:need|want)\\b|\\bi will be dead\\b|\\bnot (?:going to )?(?:die|dying)\\b',
      '\\b(?:insurance|you all|they|those companies)(?: companies)? (?:is|are|never|do not|will not) (?:a )?(?:rip ?off|scam|crooks|pay|crooked|thieves)\\b|\\brip ?off\\b',
    ),
  },
  no: {
    yes: r(
      '\\bnot wanting to\\b|\\b(?:okay|good|fine) for (?:right )?now\\b|\\bnope\\b|\\bleave it alone\\b|\\bnot care (?:anything|nothing)? ?(?:about|for)\\b|\\bnot want any\\b',
      '\\b(?:but|so|say|say it is a|a) no\\b\\s*(?:\\.|$)|\\b(?:decline|declining)\\b|\\bnot at this (?:time|point)\\b|\\bdo not think (?:i|we) (?:want|need|will|would|am|are)\\b|\\bnot looking (?:for|to)\\b|\\bnot really (?:for|my|something)\\b|\\bi am all set\\b',
      `\\b(?:not|no|never|zero|nothing|lost)${gap(3)}(?:interested|interest)\\b`,
      '\\b(?:uninterested|no thanks|no thank you|no thank|hard pass|i will pass|going to pass|have to pass|not for (?:me|us)|not my thing|not looking for|no sale|count me out)\\b',
      '\\b(?:do|does|did) not want (?:it|this|that|any|anything|none|no|to (?:do|hear|talk|mess|meet|waste|bother|deal|get into|buy|sign|be bothered))\\b',
      '\\b(?:i am|we are) (?:good|okay|fine|alright|all right|all good|straight)\\b(?! (?:how|with (?:that|it|any|either)|to go|and you|thanks for|for))(?! \\. (?:how|and you|what))',
      '\\bnot (?:something|anything) (?:i|we)\\b|\\bi would rather not\\b|\\bnot (?:going to|gonna) (?:do|happen|work|be able|buy|sign|need)\\b|\\bi do not (?:do|mess with|fool with) (?:that|this|all|insurance|any)\\b',
      '\\b(?:do not|not going to) (?:buy|purchase|sign)(?: anything| nothing| up)?\\b',
    ),
    but: /\bi am good to (?:talk|go)|\bso i am good\b|\bnot (?:saying|that) (?:i am )?not interested\b|\bi am (?:good|fine|okay) (?:how|and)\b/,
  },
};

/** Hesitating with no reason given. Only when it is most of what they said. */
const UNSURE = r(
  '\\b(?:i )?do not know\\b(?! (?:how|what|if|when|where|who|her|him|the|my|his|your|yet what|exactly|off|why|that many|anybody))',
  '\\bnot (?:so |too |real |that )?(?:sure|certain|comfortable|convinced)\\b(?! (?:how|what|when|where|who|of the|the|exactly))',
  '\\bi do not think so\\b|\\bi guess\\b\\s*(?:\\.|$)|\\bmaybe\\b\\s*(?:\\.|$)|\\bwe will see\\b|\\bnah\\b|\\bi doubt it\\b|\\bskeptical\\b|\\bsounds fishy\\b|\\bhesitant\\b|\\bi am leery\\b',
  '\\bi do not (?:feel|like) (?:comfortable|good about|the sound|this|that)\\b|\\bi had a bad experience\\b|\\bbad experience\\b|\\bbeen burned\\b',
  '\\biffy\\b|\\bnot (?:feel|sound|seem) right\\b|\\bon the fence\\b',
  '\\bif i (?:have|got) (?:to|time)\\b\\s*(?:\\.|$)',
);

/** Like gap, but never across a "not". */
const yesGap = (n: number) => `(?: (?!not\\b|no\\b|never\\b)[a-z0-9]+){0,${n}} `;
/** "I'm not sure, maybe 2019": an answer, not a doubt. */
const ANSWER = /\b(?:\d+|years?|months?|weeks?|ago|long time|couple|few|probably|think it|it was|i think|might be|somewhere|around|about (?:a|an|\d))\b/;
/** They are going along with it. */
const AGREES = r(
  `(?<!neither )(?<!none )\\b(?:${DAYS}|\\d+(?: \\d+)?|five|six|seven|four|three|two|one|noon|that|either|any ?time|which)${yesGap(2)}(?:works|work for (?:me|us)|is (?:good|fine|great|perfect|okay|better|best|alright)|will (?:work|be (?:good|fine|great|perfect|okay|better))|would (?:work|be (?:good|fine|great|perfect|okay|better|best))|sounds (?:good|great|fine|perfect))\\b`,
  '\\b(?:sounds (?:good|great|like a plan)|see you then|i can do (?:that|it|\\d|mon|tue|wed|thu|fri|sat|six|seven|five)|we can do (?:that|it|\\d|mon|tue|wed|thu|fri|sat|six|seven|five)|lets do (?:it|that|\\d|mon|tue|wed|thu|fri|sat|six|seven|five)|come on (?:by|over|out)|i will be (?:here|home|there)|we will be (?:here|home|there)|put me down|go ahead and|count me in|i am (?:free|off|available|open)|sure thing|thats fine|that is fine|that is okay|no problem|not a problem)\\b',
);
/** Something after the agreeing that takes it back. */
const TAKES_BACK = /\b(?:but|except|only thing is|although|however)\b/;

/** Words of a phrase he added, all there and close together. */
function saidLike(t: string, phrase: string): boolean {
  const want = plain(phrase).replace(/ ?\. ?/g, ' ').trim().split(' ').filter(Boolean);
  if (!want.length) return false;
  const have = t.split(' ');
  let from = -1;
  let first = -1;
  let missed = 0;
  for (const w of want) {
    const at = have.findIndex((h, i) => i > from && h === w);
    if (at < 0) {
      // One word of a long phrase may be misheard.
      if (++missed > (want.length >= 5 ? 1 : 0)) return false;
      continue;
    }
    if (first < 0) first = at;
    from = at;
  }
  return from - first <= want.length + 3;
}

/** The kind of pushback in what they said, or null. */
export function kindOf(text: string, heard: RebuttalSettings['heard'] = {}): RebuttalKind | null {
  const t = plain(text);
  if (!t) return null;
  const hit = (k: Exclude<RebuttalKind, 'other'>) => RULES[k].yes.test(t) && !RULES[k].but?.test(t);
  // These come first whatever else was said.
  if (hit('stop')) return 'stop';
  if (hit('hardtime')) return 'hardtime';
  for (const k of REBUTTAL_KINDS) if (heard[k]?.some((p) => saidLike(t, p))) return k;
  const agrees = AGREES.test(t);
  const back = agrees ? TAKES_BACK.exec(t) : null;
  // "Tuesday works, but I don't have any money": what comes after the but is what counts.
  if (agrees && !back) return hit('who') ? 'who' : null;
  if (back) return kindOf(t.slice(back.index + back[0].length), heard);
  for (const k of REBUTTAL_KINDS) if (k !== 'other' && hit(k)) return k;
  return UNSURE.test(t) && !ANSWER.test(t) && t.split(' ').length <= 14 ? 'other' : null;
}

// ---------------------------------------------------------------- a call, as it is heard

/** What the PC wrote out. The same id again is the same stretch of talking, with more of it heard. */
export interface HeardLine {
  id: number;
  /** Seconds into the call. */
  start: number;
  end: number;
  text: string;
  /** They stopped talking. */
  done: boolean;
}

export interface Pushback {
  /** Counts up through the call. */
  n: number;
  kind: RebuttalKind;
  /** What they said, for the card. */
  said: string;
  /** How many times this kind has come up, from 0. Picks the line. */
  again: number;
  /** The third clear no: say goodbye. */
  goodbye: boolean;
  /** The stretch of talking it came from. */
  line: number;
}

export interface CallHeard {
  now: Pushback | null;
  /** The last few things they said, for a sentence that comes in two pieces. */
  recent: readonly HeardLine[];
  counts: Partial<Record<RebuttalKind, number>>;
  refusals: number;
  stopped: boolean;
}
export const NOTHING_HEARD: CallHeard = { now: null, recent: [], counts: {}, refusals: 0, stopped: false };

const HOWDY = /^(?:i am|we are) (?:good|fine|great|okay|all right|alright)(?: (?:thanks|thank you|today|and you|how about you|you))*$/;

/** They stopped and went on within this many seconds: one sentence in two pieces. */
const SAME_BREATH = 2.5;

/** Takes in one stretch of talking. The same object back means nothing changed on the card. */
export function hear(was: CallHeard, line: HeardLine, heard: RebuttalSettings['heard'] = {}): CallHeard {
  if (!line.text.trim()) return was;
  const before = was.recent.filter((l) => l.id !== line.id);
  const next: CallHeard = { ...was, recent: [...before, line].slice(-6) };
  // Once they have asked not to be called, there is nothing more to push on.
  if (was.stopped) return next;
  const last = before[before.length - 1];
  let kind = kindOf(line.text, heard);
  let said = line.text;
  // "How are you doing today?" "I'm good." Later on, the same words are a no.
  if (kind === 'no' && before.length <= 2 && HOWDY.test(plain(line.text).replace(/[ .]+/g, ' ').trim())) kind = null;
  if (last && line.start - last.end <= SAME_BREATH && (!kind || kind === 'other')) {
    const both = `${last.text.replace(/[.…]+\s*$/, '')} ${line.text}`;
    const joined = kindOf(both, heard);
    // Only what the two say together, not what the first piece already said by itself.
    if (joined && joined !== 'other' && joined !== kindOf(last.text, heard)) (kind = joined), (said = both);
  }
  if (!kind) return next;
  const now = was.now;
  const same = now !== null && now.line === line.id;
  // Still the same sentence: more words may change the kind, but never back to a vaguer one, and never count twice.
  if (same && (now.kind === kind || kind === 'other')) return next;
  // A vague "I don't know" right after a real reason keeps the real reason up.
  if (kind === 'other' && now && now.kind !== 'other' && line.start - (was.recent.find((l) => l.id === now.line)?.end ?? -99) < 12) return next;
  const counts = { ...was.counts };
  let refusals = was.refusals;
  if (same) {
    counts[now.kind] = Math.max(0, (counts[now.kind] ?? 1) - 1);
    if (REFUSALS.has(now.kind)) refusals--;
  }
  const again = counts[kind] ?? 0;
  counts[kind] = again + 1;
  if (REFUSALS.has(kind)) refusals++;
  return { ...next, counts, refusals, stopped: kind === 'stop', now: { n: (now?.n ?? 0) + 1, kind, said, again, goodbye: REFUSALS.has(kind) && refusals >= 3, line: line.id } };
}
