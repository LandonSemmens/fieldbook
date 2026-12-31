/**
 * The team, as one agent's app sees it. Everything here is asked of the
 * server while online (backend/supabase/migrations/*_team.sql), which checks
 * who is asking every time. Nothing about a teammate is ever kept on a device.
 * sync/team.ts asks the real server; demo-team.ts is a made-up one.
 */
import type { ISODate } from './dates';
import type { StarterPack } from './starter';
import type { TextsOnline } from './texts';

export interface MyTeam {
  status: 'active' | 'removed' | 'signed_out';
  role: 'admin' | 'agent';
  name: string;
  shareNumbers: boolean;
  welcomeDone: boolean;
  sharedDnc: boolean;
  doubleKnock: boolean;
  scoreboard: boolean;
  agents: number;
}
export type TeamSwitch = 'sharedDnc' | 'doubleKnock' | 'scoreboard';

export interface TeamAgent {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'agent';
  status: 'active' | 'removed';
  joined: string;
  /** Only for someone removed: how many people wait to be handed off. */
  people: number | null;
}
export interface TeamInvite {
  email: string;
  name: string;
  sent: string;
  until: string;
}
export interface HandOff {
  id: string;
  at: string;
  from: string;
  to: string;
  people: number;
  undoneAt: string | null;
  undoUntil: string;
}
export interface AdminTeam {
  agents: TeamAgent[];
  invites: TeamInvite[];
  handOffs: HandOff[];
  log: { at: string; what: string }[];
}
export interface TeamNumbers {
  /** The scoreboard is on for everyone. The admin sees the rows either way. */
  on: boolean;
  rows: { name: string; me: boolean; dials: number; booked: number; signed: number }[];
}
export interface Device {
  id: string;
  since: string;
  seen: string;
  kind: string;
  thisOne: boolean;
}
/** off: the admin turned it off, or there is nothing to match. limited: asked too often for now. */
export type Warning = { state: 'yes'; on?: ISODate } | { state: 'no' | 'off' | 'limited' };

export interface TeamApi {
  /** True for the made-up team, so screens can say so. */
  demo: boolean;
  me(): Promise<MyTeam>;
  starter(): Promise<StarterPack | null>;
  door(address: string, at?: { lat: number; lng: number } | null): Promise<Warning>;
  doNotCall(phone: string): Promise<Warning>;
  numbers(week: ISODate): Promise<TeamNumbers>;
  devices(): Promise<Device[]>;
  signOutDevice(id: string): Promise<void>;
  signOutOthers(): Promise<void>;
  texts: {
    /** Null while the account doesn't know about texts yet (its online part hasn't been updated). */
    state(): Promise<TextsOnline | null>;
    /** The whole private link for his iPhone Shortcut. Shown once: the account only keeps a fingerprint of it. */
    newLink(): Promise<string>;
    linkOff(): Promise<void>;
  };
  admin: {
    team(): Promise<AdminTeam>;
    invite(email: string, name: string): Promise<void>;
    cancelInvite(email: string): Promise<void>;
    remove(id: string): Promise<void>;
    restore(id: string): Promise<void>;
    setSwitch(which: TeamSwitch, on: boolean): Promise<void>;
    saveStarter(pack: StarterPack): Promise<void>;
    handOff(from: string, to: string): Promise<{ people: number }>;
    undoHandOff(id: string): Promise<{ people: number }>;
  };
}

/** What the admin sends the new agent, from their own phone or email. Fieldbook sends nothing. */
export function inviteMessage(name: string, email: string, address: string | null): string {
  const first = name.trim().split(/\s+/)[0] || 'there';
  return [
    `Hi ${first}, you're invited to Fieldbook, the app our team uses for calls, visits and knocking.`,
    address ? `Open ${address} on your phone or computer.` : 'I will send you the address to open.',
    `Sign in with this email: ${email}. It sends you a 6-digit code. There is no password.`,
    'While you are on the team, nobody else on it sees your clients in Fieldbook, me included. If you leave, I can pass them to another agent or take them over.',
    'The invite lasts 14 days.',
  ].join('\n\n');
}

/** "iPhone", "Windows PC" from what the device said it was. */
export function deviceKind(userAgent: string): string {
  if (/iPhone|iPad/.test(userAgent)) return /iPad/.test(userAgent) ? 'iPad' : 'iPhone';
  if (/Android/.test(userAgent)) return 'Android phone';
  if (/Windows/.test(userAgent)) return /Electron|fieldbook/i.test(userAgent) ? 'Windows PC, the Fieldbook app' : 'Windows PC, in a browser';
  if (/Macintosh|Mac OS/.test(userAgent)) return 'Mac';
  if (/CrOS/.test(userAgent)) return 'Chromebook';
  return 'Another device';
}
