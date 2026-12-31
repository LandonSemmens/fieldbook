/**
 * A made-up team, so every team screen can be looked at before the accounts
 * exist. Fictional names, example.com addresses, 251-555-01xx numbers. It keeps
 * its changes in memory and answers with the same rules as the real server.
 */
import { addDays, type ISODate } from './dates';
import type { Lead, Profile } from './schema';
import { buildSeed, DEMO_OWNER_ID, type SeedData } from './seed';
import { packFrom, type StarterPack } from './starter';
import type { TextsOnline } from './texts';
import type { AdminTeam, Device, MyTeam, TeamAgent, TeamApi, TeamNumbers, Warning } from './team';

export const DEMO_VIEWS = ['admin', 'agent', 'new'] as const;
/** Who to look as: the admin, an ordinary agent, or someone on their first day. */
export type DemoView = (typeof DEMO_VIEWS)[number];
export const demoView = (v: string | null | undefined): DemoView => (DEMO_VIEWS as readonly string[]).includes(v ?? '') ? (v as DemoView) : 'admin';

const AGENT_ID = '00000000-0000-4000-8000-000000000002';
const NEW_ID = '00000000-0000-4000-8000-000000000003';
const WHO: Record<DemoView, { id: string; name: string }> = {
  admin: { id: DEMO_OWNER_ID, name: 'Morgan Ellis' },
  agent: { id: AGENT_ID, name: 'Nia Brooks' },
  new: { id: NEW_ID, name: 'Tess Lowe' },
};

// The other agent's people have other names: nobody on the team ever sees someone else's.
const FIRST = ['Imani', 'Garrett', 'Lucia', 'Dwight', 'Paige', 'Malik', 'Joanne', 'Curtis', 'Yolanda', 'Pete', 'Simone', 'Russell'];
const LAST = ['Harmon', 'Sutter', 'Delgado', 'Pickett', 'Vaughn', 'Mercer', 'Abbott', 'Lyles', 'Coker', 'Dunn', 'Weller', 'Finley', 'Ochoa'];
const otherName = (i: number) => `${FIRST[i % FIRST.length]} ${LAST[(i * 5 + 3) % LAST.length]}`;

function profile(view: DemoView, today: ISODate): Profile {
  const at = `${today}T12:00:00.000Z`;
  const { id, name } = WHO[view];
  return { id: id.replace(/^0{8}/, '5eed0020'), owner_id: id, created_at: at, updated_at: at, name, role: view === 'admin' ? 'admin' : 'agent', status: 'active', share_numbers: 0, welcome_done_at: view === 'new' ? null : at, removed_at: null };
}

export function demoData(view: DemoView, today: ISODate): SeedData {
  const seed = buildSeed(today, WHO[view].id);
  const mine = { ...seed, profiles: [profile(view, today)] };
  if (view === 'admin') return mine;
  if (view === 'new')
    return {
      ...mine, leads: [], callbacks: [], appointments: [], call_attempts: [], route_days: [], route_stops: [], scripts: [], script_steps: [], visits: [], sales: [], facts: [], places: [], doors: [],
      message_templates: [], settings: [], source_docs: [], ai_changes: [], call_reviews: [], texts: [],
    };
  const leads: Lead[] = seed.leads.map((l, i) => ({ ...l, name: otherName(i), sponsor_text: l.sponsor_text ? `${otherName(i + 7)}, a friend` : null, notes: null, spot_it: null }));
  const names = new Map(leads.map((l) => [l.id, l.name]));
  return { ...mine, leads, doors: seed.doors.map((d) => ({ ...d, name: d.lead_id ? (names.get(d.lead_id) ?? null) : null })), facts: [], ai_changes: [], call_reviews: [], texts: [] };
}

const pause = () => new Promise<void>((r) => setTimeout(r, 150));
const wait = async <T>(v: T): Promise<T> => (await pause(), structuredClone(v));

export function demoTeam(view: DemoView, today: ISODate, now: () => Date = () => new Date()): TeamApi {
  const day = (n: number, time = '15:00') => new Date(`${addDays(today, n)}T${time}:00`).toISOString();
  const agent = (n: number, name: string, email: string, more: Partial<TeamAgent> = {}): TeamAgent => ({ id: `agent-${n}`, name, email, role: 'agent', status: 'active', joined: day(-60 + n * 7), people: null, ...more });
  const team: AdminTeam = {
    agents: [
      { ...agent(1, WHO.admin.name, 'morgan@example.com', { role: 'admin' }) },
      agent(2, WHO.agent.name, 'nia@example.com'),
      agent(3, 'Owen Pratt', 'owen@example.com'),
      agent(4, 'Bartholomew Featherstone-Montgomery', 'bartholomew.featherstone@example.com'),
      agent(5, 'Casey Lund', 'casey@example.com', { status: 'removed', people: 41 }),
    ],
    invites: [{ email: 'tess@example.com', name: WHO.new.name, sent: day(-2), until: day(12) }],
    handOffs: [{ id: 'hand-1', at: day(-9), from: 'Quinn Marsh', to: 'Owen Pratt', people: 18, undoneAt: null, undoUntil: day(21) }],
    log: [
      { at: day(-1, '09:12'), what: 'Removed Casey Lund' },
      { at: day(-2, '14:30'), what: `Invited ${WHO.new.name}` },
      { at: day(-9, '16:05'), what: 'Handed 18 people from Quinn Marsh to Owen Pratt' },
    ],
  };
  const me: MyTeam = { status: 'active', role: view === 'admin' ? 'admin' : 'agent', name: WHO[view].name, shareNumbers: false, welcomeDone: view !== 'new', sharedDnc: true, doubleKnock: true, scoreboard: true, agents: 4 };
  const seed = buildSeed(today);
  let pack: StarterPack = packFrom(seed, WHO.admin.name);
  let devices: Device[] = [
    { id: 'dev-1', since: day(-30), seen: now().toISOString(), kind: 'This one', thisOne: true },
    { id: 'dev-2', since: day(-12), seen: day(-1, '18:40'), kind: 'iPhone', thisOne: false },
    { id: 'dev-3', since: day(-40), seen: day(-25, '10:05'), kind: 'Windows PC, in a browser', thisOne: false },
  ];
  let texts: TextsOnline = { linkMade: day(-6), linkUsed: day(0, '08:03') };
  const said = (what: string) => void team.log.unshift({ at: now().toISOString(), what });
  const find = (id: string) => team.agents.find((a) => a.id === id)!;
  const boss = () => {
    if (me.role !== 'admin') throw new Error('Only the admin can do that.');
  };
  const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
  return {
    demo: true,
    me: () => wait(me),
    starter: () => wait(pack),
    // The two made-up matches: a door on Laurel Ln, and one phone number.
    door: async (address) => wait<Warning>(!me.doubleKnock ? { state: 'off' } : /^(414|2215)\b/.test(address.trim()) ? { state: 'yes', on: addDays(today, -19) } : { state: 'no' }),
    doNotCall: async (phone) => wait<Warning>(!me.sharedDnc ? { state: 'off' } : phone.replace(/\D/g, '').endsWith('5550199') ? { state: 'yes' } : { state: 'no' }),
    numbers: async (week) => {
      const back = Math.round((Date.parse(today) - Date.parse(week)) / 604_800_000);
      const rows: TeamNumbers['rows'] = [
        { name: 'Bartholomew Featherstone-Montgomery', me: false, dials: 88 + back * 9, booked: 9, signed: 2 },
        { name: 'Nia Brooks', me: view === 'agent', dials: 121 - back * 6, booked: 14, signed: 5 },
        { name: 'Owen Pratt', me: false, dials: 64 + back * 4, booked: 6, signed: 3 },
      ];
      return wait({ on: me.scoreboard, rows: me.scoreboard || me.role === 'admin' ? rows : [] });
    },
    devices: () => wait(devices),
    signOutDevice: async (id) => {
      await pause();
      devices = devices.filter((d) => d.thisOne || d.id !== id);
    },
    signOutOthers: async () => {
      await pause();
      devices = devices.filter((d) => d.thisOne);
    },
    texts: {
      state: () => wait(texts),
      newLink: async () => {
        await pause();
        texts = { linkMade: now().toISOString(), linkUsed: null };
        return `https://example.com/functions/v1/texts?k=${'made-up-link-'.repeat(4)}`;
      },
      linkOff: async () => {
        await pause();
        texts = { linkMade: null, linkUsed: null };
      },
    },
    admin: {
      team: async () => (boss(), wait(team)),
      invite: async (email, name) => {
        boss();
        await pause();
        const mail = email.trim().toLowerCase();
        if (team.agents.some((a) => a.email === mail)) throw new Error('That email already has an account. If they were removed, let them back in from the list.');
        team.invites = [...team.invites.filter((i) => i.email !== mail), { email: mail, name: name.trim(), sent: now().toISOString(), until: new Date(now().getTime() + 14 * 86_400_000).toISOString() }];
        said(`Invited ${name.trim()}`);
      },
      cancelInvite: async (email) => {
        boss();
        await pause();
        const gone = team.invites.find((i) => i.email === email);
        team.invites = team.invites.filter((i) => i.email !== email);
        if (gone) said(`Cancelled the invite for ${gone.name}`);
      },
      remove: async (id) => {
        boss();
        await pause();
        Object.assign(find(id), { status: 'removed', people: 27 });
        said(`Removed ${find(id).name}`);
      },
      restore: async (id) => {
        boss();
        await pause();
        Object.assign(find(id), { status: 'active', people: null });
        said(`Let ${find(id).name} back in`);
      },
      setSwitch: async (which, on) => {
        boss();
        await pause();
        me[which] = on;
        said(`${{ sharedDnc: 'Shared do-not-call list', doubleKnock: 'Double-knock warning', scoreboard: 'Scoreboard' }[which]} ${on ? 'on' : 'off'}`);
      },
      saveStarter: async (next) => {
        boss();
        await pause();
        pack = structuredClone(next);
        said('Changed the starter pack');
      },
      handOff: async (from, to) => {
        boss();
        await pause();
        const a = find(from);
        const n = a.people ?? 0;
        if (!n) throw new Error(`${a.name} has no clients to hand off.`);
        a.people = 0;
        const at = now();
        team.handOffs = [{ id: `hand-${team.handOffs.length + 1}`, at: at.toISOString(), from: a.name, to: find(to).name, people: n, undoneAt: null, undoUntil: new Date(at.getTime() + 30 * 86_400_000).toISOString() }, ...team.handOffs];
        said(`Handed ${people(n)} from ${a.name} to ${find(to).name}`);
        return { people: n };
      },
      undoHandOff: async (id) => {
        boss();
        await pause();
        const h = team.handOffs.find((x) => x.id === id)!;
        h.undoneAt = now().toISOString();
        const back = team.agents.find((a) => a.name === h.from);
        if (back) back.people = (back.people ?? 0) + h.people;
        said(`Took back a hand-off: ${people(h.people)} went back to ${h.from}`);
        return { people: h.people };
      },
    },
  };
}
