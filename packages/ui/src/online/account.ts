/**
 * Who is signed in on this device, and their own copy of their rows. One of
 * these runs per open app, outside React, so nothing is opened twice.
 *
 *  - The device remembers whose copy it holds. That copy opens with no signal,
 *    without asking the server anything.
 *  - It only ever holds one person's rows. Somebody else signing in, signing
 *    out, being taken off the team and a lost phone all erase it first.
 *  - Made-up people never come near this: it only runs once the real
 *    addresses are set, and it starts empty.
 */
import { patientFetch, type PublicConfig } from '@fieldbook/core/sync/auth';
import { SupabaseConnector } from '@fieldbook/core/sync/connector';
import { RowStore } from '@fieldbook/core/sync/store';
import { supabaseTeam } from '@fieldbook/core/sync/team';
import type { MyTeam, TeamApi } from '@fieldbook/core/team';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DeviceBridge } from '../device';
import { setSheetStore } from '../sheet/useSheets';
import { beforeErase, finishErase, takeSaid } from './erase';
import { openDatabase } from './open';
import { SyncedSheets } from './sheets';

const KEY = 'fieldbook.account';
/** Set the first time the "taken off the team" page is shown, so the next opening erases without asking again. */
const GONE = 'fieldbook.gone';
export interface Account {
  id: string;
  email: string;
}

export type AccountState =
  | { at: 'opening' }
  | { at: 'signin'; said: string | null; /** Whose changes are still here, waiting for them to sign in again. */ waiting?: { email: string; changes: number } }
  | { at: 'other'; was: Account; now: Account; changes: number }
  | { at: 'first'; account: Account; offline: boolean }
  | { at: 'in'; account: Account; store: RowStore; team: TeamApi }
  | { at: 'gone'; changes: number }
  | { at: 'trouble'; words: string };

const readAccount = (): Account | null => {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Account | null;
    return a?.id ? a : null;
  } catch {
    return null;
  }
};
/**
 * A phone drops the connection every time the app leaves the screen. It is picked up again the moment the app is back,
 * and only counts as offline once it has been gone this long with the app open.
 */
const PATIENCE = 15_000;
/** How soon it tries again, and how long one try may take. The library's own 5 and 30 seconds leave a phone waiting. */
const TRIES = { retryDelayMs: 2000, connectTimeoutMs: 10_000 };
/** Still nothing after this long: the try itself is stuck, so it starts over. */
const STUCK = 20_000;
const SESSION = /^sb-.*-auth-token/;

export class AccountController {
  readonly supabase: SupabaseClient;
  private state: AccountState = { at: 'opening' };
  private watchers = new Set<() => void>();
  private store: RowStore | null = null;
  private sheets: SyncedSheets | null = null;
  private team: TeamApi | null = null;
  private leaving = false;
  private starting: Promise<void>;

  constructor(
    private readonly config: PublicConfig,
    private readonly device: DeviceBridge,
  ) {
    this.supabase = createClient(config.supabaseUrl, config.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }, global: { fetch: patientFetch } });
    this.starting = this.start().catch((e: unknown) => this.stuck(e));
  }

  subscribe = (watcher: () => void): (() => void) => {
    this.watchers.add(watcher);
    return () => void this.watchers.delete(watcher);
  };
  get = (): AccountState => this.state;
  private set(state: AccountState) {
    this.state = state;
    // Their unsent work may stay for them, but not their clients on the Lock Screen.
    if (state.at === 'signin' || state.at === 'other' || state.at === 'gone') this.device.hide?.();
    this.watchers.forEach((w) => w());
  }
  private stuck(e: unknown) {
    console.error('Fieldbook could not open its database', e instanceof Error ? e.name : e);
    this.set({ at: 'trouble', words: 'Fieldbook couldn’t open its storage on this device. Close every Fieldbook window and open it again. If it keeps happening, make sure the device isn’t full and this isn’t a private window.' });
  }

  private async start() {
    await finishErase();
    this.supabase.auth.onAuthStateChange((event) => {
      // The sign-in ended by itself: signed out from another device, most likely. Waits a turn, as supabase-js asks.
      if (event === 'SIGNED_OUT' && !this.leaving) setTimeout(() => void this.sessionEnded());
    });
    const account = readAccount();
    if (localStorage.getItem(GONE)) return this.device.forget({ said: GONE_SAID });
    if (!account) return this.set({ at: 'signin', said: takeSaid() });
    await this.open(account);
  }

  /** After the emailed code was right. */
  async signedIn(): Promise<void> {
    const { data } = await this.supabase.auth.getUser();
    const user = data.user;
    if (!user) throw new Error('That didn’t go through. Try the code again.');
    const now = { id: user.id, email: user.email ?? '' };
    const was = readAccount();
    if (was && was.id !== now.id) {
      if (!this.store) await this.open(was, false);
      return this.set({ at: 'other', was, now, changes: await this.counted() });
    }
    localStorage.setItem(KEY, JSON.stringify(now));
    if (this.store) {
      await this.connect();
      return this.enter(now);
    }
    this.set({ at: 'opening' });
    await this.open(now).catch((e: unknown) => this.stuck(e));
  }

  /** The new person said yes: the last one's copy goes, and this one's sign-in stays. */
  async takeOver(now: Account): Promise<void> {
    this.leaving = true;
    await this.device.forget({ keep: (k) => SESSION.test(k), put: { [KEY]: JSON.stringify(now) } });
  }
  async neverMind(): Promise<void> {
    this.leaving = true;
    await this.supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    location.reload();
  }

  private async open(account: Account, connect = true): Promise<void> {
    const db = await openDatabase(account.id);
    const store = new RowStore(db, account.id, PATIENCE);
    await store.open();
    this.store = store;
    this.connector = new SupabaseConnector(this.supabase, this.config.powersyncUrl, { onWait: (r) => store.waits(r) });
    this.db = db;
    beforeErase(async () => {
      this.leaving = true;
      store.close();
      await db.disconnectAndClear();
      await db.close();
    });
    this.sheets = new SyncedSheets(store, this.supabase);
    setSheetStore(this.sheets);
    beforeErase(() => this.sheets!.close());
    if (!connect) return;
    await this.connect();
    // A copy with their own profile in it has been here before. It opens at once, signal or not.
    if (store.all().profiles.length) return this.enter(account);
    this.set({ at: 'first', account, offline: false });
    const stop = [store.onRows(look), store.subscribe(look)];
    const slow = setTimeout(() => this.state.at === 'first' && !db.currentStatus.connected && this.set({ at: 'first', account, offline: true }), 8000);
    const self = this;
    let asked = false;
    function look() {
      if (self.state.at !== 'first') return;
      if (store.all().profiles.length) {
        stop.forEach((s) => s());
        clearTimeout(slow);
        void self.enter(account);
      } else if (self.state.offline && db.currentStatus.connected) self.set({ at: 'first', account, offline: false });
      // It came down empty: not on the team, or taken off it.
      if (db.currentStatus.hasSynced && !store.all().profiles.length && !asked) {
        asked = true;
        void self.watchedTeam().me().catch(() => (asked = false));
      }
    }
    look();
  }
  private db: Awaited<ReturnType<typeof openDatabase>> | null = null;
  private connector: SupabaseConnector | null = null;
  private connect = async () => {
    this.stay();
    void this.db!.connect(this.connector!, TRIES).catch(() => {});
  };
  private staying = false;
  /** Keeps the connection up while the app is on screen. Once: it watches for as long as the app is open. */
  private stay() {
    if (this.staying) return;
    this.staying = true;
    let since = Date.now();
    const up = () => this.db!.currentStatus.connected;
    const again = () => {
      since = Date.now();
      // A signed-out or erased copy must not start talking again.
      if (this.leaving || ['signin', 'other', 'gone', 'trouble'].includes(this.state.at)) return;
      if (navigator.onLine !== false) void this.connect();
    };
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      this.store?.woke();
      if (!up()) return again();
      // It can look connected for a moment after a sleep, until the phone notices the line is dead.
      since = Date.now();
      setTimeout(() => !up() && !this.db!.currentStatus.connecting && again(), 1500);
    };
    document.addEventListener('visibilitychange', back);
    globalThis.addEventListener('online', back);
    globalThis.addEventListener('offline', () => this.store?.look());
    setInterval(() => {
      if (up() || document.visibilityState !== 'visible') since = Date.now();
      else if (Date.now() - since > STUCK) again();
    }, 5000);
  }

  private asking: ReturnType<typeof setInterval> | null = null;
  private enter(account: Account) {
    this.set({ at: 'in', account, store: this.store!, team: this.watchedTeam() });
    if (this.asking) return;
    // Asked from here and not from a screen: a lost phone sits at its PIN, with no screens made.
    const ask = () => void (this.leaving || this.watchedTeam().me().catch(() => {}));
    ask();
    this.asking = setInterval(ask, 5 * 60_000);
    globalThis.addEventListener('online', ask);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && ask());
  }

  /** The team, with an ear on the answer: it is how a device hears it was signed out or its owner taken off the team. */
  private watchedTeam(): TeamApi {
    if (this.team) return this.team;
    const api = supabaseTeam(this.supabase, this.config.supabaseUrl);
    return (this.team = { ...api, me: async () => this.heard(await api.me()) });
  }
  private heard(me: MyTeam): MyTeam {
    if (me.status === 'removed') void this.removed();
    // Signed out from another device on purpose, which is what he does about a lost phone. Nothing waits.
    if (me.status === 'signed_out') void this.leave('This device was signed out from another one, so Fieldbook took everything off it. Sign in to get it back.');
    return me;
  }

  waiting(): number {
    return (this.store?.status().waiting ?? 0) + (this.store?.status().notes.filter((n) => n.kind === 'refused').length ?? 0) + (this.sheets?.waiting() ?? 0);
  }

  /** Counted fresh, before anything is erased for good. */
  private async counted(): Promise<number> {
    await Promise.all([this.store?.count(), this.sheets?.count()]);
    return this.waiting();
  }

  private async removed() {
    if (this.leaving || this.state.at === 'gone') return;
    const changes = await this.counted();
    if (!changes) return void this.leave(GONE_SAID);
    localStorage.setItem(GONE, '1');
    this.set({ at: 'gone', changes });
  }
  eraseGone = () => this.leave(GONE_SAID);

  private async sessionEnded() {
    // It can end the moment the app opens, before what is waiting has been counted.
    await this.starting;
    // 'trouble': the storage didn't open, so nobody knows what is in it. It stays.
    if (this.leaving || ['signin', 'other', 'trouble'].includes(this.state.at)) return;
    const account = readAccount();
    const changes = await this.counted();
    // Everything here is also in the account, so there is no reason to leave it lying around.
    if (!account || !changes) return this.leave('Your sign-in on this device ended, so Fieldbook took everything off it. Sign in to get it back.');
    await this.db?.disconnect().catch(() => {});
    this.set({ at: 'signin', said: null, waiting: { email: account.email, changes } });
  }

  private async leave(said: string) {
    if (this.leaving) return;
    this.leaving = true;
    await this.supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    await this.device.forget({ said });
  }
  signOut = () => this.leave('You’re signed out, and nothing of yours is left on this device.');
  /** On the sign-in page, for someone who won't be signing in as the last person again. */
  startOver = () => this.leave('This device is empty now.');
}

const GONE_SAID = 'Your access is turned off, and Fieldbook took everything off this device. If that is a mistake, ask your admin to let you back in.';
