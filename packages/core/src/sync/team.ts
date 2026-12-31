/** The team, asked of the real server. Every call is one function in the team migration, which checks the caller. */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { StarterPack } from '../starter';
import { type AdminTeam, deviceKind, type MyTeam, type TeamApi, type TeamNumbers, type TeamSwitch, type Warning } from '../team';

const SWITCH: Record<TeamSwitch, string> = { sharedDnc: 'shared_dnc', doubleKnock: 'double_knock', scoreboard: 'scoreboard' };

export function supabaseTeam(supabase: SupabaseClient, address = ''): TeamApi {
  async function ask<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await supabase.rpc(fn, args);
    if (!error) return data as T;
    // The server's own sentences are written to be read. Anything else is the network or a fault.
    if (/^PT4/.test(error.code ?? '')) throw new Error(error.message);
    // A code means the server answered, so it isn't the signal.
    if (error.code) throw new Error('That didn’t go through, and it isn’t your signal. Nothing was changed. Tell Claude what you pressed.');
    throw new Error('That needs a signal, and it didn’t go through. Nothing was changed. Try again in a moment.');
  }
  return {
    demo: false,
    async me() {
      const r = await ask<Record<string, unknown>>('my_team');
      return {
        status: r.status as MyTeam['status'],
        role: r.role === 'admin' ? 'admin' : 'agent',
        name: String(r.name ?? ''),
        shareNumbers: r.share_numbers === true,
        welcomeDone: r.welcome_done === true,
        sharedDnc: r.shared_dnc === true,
        doubleKnock: r.double_knock === true,
        scoreboard: r.scoreboard === true,
        agents: Number(r.agents ?? 0),
      };
    },
    starter: () => ask<StarterPack | null>('get_starter'),
    door: (address, at) => ask<Warning>('team_door', { p_address: address, p_lat: at?.lat ?? null, p_lng: at?.lng ?? null }),
    doNotCall: (phone) => ask<Warning>('team_dnc', { p_phone: phone }),
    numbers: (week) => ask<TeamNumbers>('team_numbers', { p_week: week }),
    async devices() {
      const rows = await ask<{ id: string; since: string; seen: string; agent: string; this_one: boolean }[]>('my_devices');
      return rows.map((d) => ({ id: d.id, since: d.since, seen: d.seen, kind: deviceKind(d.agent), thisOne: d.this_one }));
    },
    async signOutDevice(id) {
      await ask('sign_out_device', { p_id: id });
    },
    async signOutOthers() {
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      if (error) throw new Error('That didn’t go through, so the other devices are still signed in. Try again.');
    },
    texts: {
      async state() {
        const { data, error } = await supabase.rpc('texts_link');
        if (error) {
          // Not there yet: the online part hasn't been updated. Anything else is the network.
          if (/^(PGRST202|42883)$/.test(error.code ?? '')) return null;
          throw new Error(error.message);
        }
        const r = data as { made: string | null; used: string | null };
        return { linkMade: r.made, linkUsed: r.used };
      },
      newLink: async () => `${address.replace(/\/$/, '')}/functions/v1/texts?k=${await ask<string>('texts_link_new')}`,
      linkOff: () => ask('texts_link_off'),
    },
    admin: {
      async team() {
        const r = await ask<{ agents: AdminTeam['agents']; invites: AdminTeam['invites']; handoffs: { id: string; at: string; from: string; to: string; people: number; undone_at: string | null; undo_until: string }[]; log: AdminTeam['log'] }>('admin_team');
        return {
          agents: r.agents,
          invites: r.invites,
          handOffs: r.handoffs.map((h) => ({ id: h.id, at: h.at, from: h.from, to: h.to, people: h.people, undoneAt: h.undone_at, undoUntil: h.undo_until })),
          log: r.log,
        };
      },
      invite: (email, name) => ask('invite_agent', { p_email: email, p_name: name }),
      cancelInvite: (email) => ask('cancel_invite', { p_email: email }),
      remove: (id) => ask('remove_agent', { p_agent: id }),
      restore: (id) => ask('restore_agent', { p_agent: id }),
      setSwitch: (which, on) => ask('set_team_switch', { p_name: SWITCH[which], p_on: on }),
      saveStarter: (pack) => ask('save_starter', { p_body: pack }),
      handOff: (from, to) => ask('hand_off', { p_from: from, p_to: to }),
      undoHandOff: (id) => ask('undo_hand_off', { p_id: id }),
    },
  };
}
