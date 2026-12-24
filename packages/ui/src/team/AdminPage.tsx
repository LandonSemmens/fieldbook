import { formatDay, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import type { AdminTeam, TeamAgent, TeamApi, TeamSwitch } from '@fieldbook/core/team';
import { inviteMessage } from '@fieldbook/core/team';
import { useCallback, useEffect, useId, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Segments } from '../components/Segments';
import { SureButton } from '../components/Sure';
import { SwitchRow } from '../components/Switch';
import { copyText } from '../screens/OtherMessages';
import { useRun, useTeam } from './context';
import type { PageProps } from './pages';
import { StarterEditor } from './StarterEditor';

const day = (iso: string) => formatDay(toISODate(parseTimestamp(iso)));
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
const first = (name: string) => name.split(' ')[0];

type Tab = 'agents' | 'rules' | 'history';
type Run = ReturnType<typeof useRun>['run'];
interface Part {
  team: AdminTeam;
  api: TeamApi;
  busy: boolean;
  /** Does it, then reads the list again. */
  act: (work: () => Promise<unknown>, done?: string) => void;
}

export default function AdminPage(props: PageProps) {
  const { api, refresh } = useTeam();
  const [team, setTeam] = useState<AdminTeam | null>(null);
  const [tab, setTab] = useState<Tab>('agents');
  const [starter, setStarter] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const { busy, problem, run } = useRun();
  const load = useCallback(async () => setTeam(await api!.admin.team()), [api]);
  useEffect(() => void (api && run(load)), [api, run, load]);
  if (!api) return null;
  const act: Part['act'] = (work, done) =>
    void run(async () => {
      setSaid(null);
      await work();
      await load();
      refresh();
      if (done) setSaid(done);
    });
  if (starter) return <StarterEditor {...props} api={api} onDone={(text) => (setStarter(false), setSaid(text), void run(load))} />;
  const part = team ? { team, api, busy, act } : null;
  return (
    <div className="fb-team">
      <Segments<Tab>
        label="Admin page"
        value={tab}
        onChange={(t) => (setTab(t), setSaid(null))}
        options={[
          { id: 'agents', label: 'Agents' },
          { id: 'rules', label: 'Team rules' },
          { id: 'history', label: 'History' },
        ]}
      />
      {problem ? (
        <div className="fb-team__part">
          <p className="fb-settings__problem" role="alert">
            {problem}
          </p>
          {team ? null : (
            <Button style={{ alignSelf: 'flex-start' }} onClick={() => void run(load)}>
              Try again
            </Button>
          )}
        </div>
      ) : null}
      <p role="status" style={{ fontWeight: 600 }}>
        {said}
      </p>
      {part === null ? (
        problem ? null : <p className="fb-muted">Getting the team…</p>
      ) : tab === 'agents' ? (
        <Agents {...part} />
      ) : tab === 'rules' ? (
        <Rules {...part} run={run} onStarter={() => (setSaid(null), setStarter(true))} />
      ) : (
        <History {...part} now={props.now} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- agents

function Agents({ team, api, busy, act }: Part) {
  const here = team.agents.filter((a) => a.status === 'active');
  const gone = team.agents.filter((a) => a.status === 'removed');
  return (
    <>
      <InviteForm team={team} api={api} busy={busy} act={act} />
      <section className="fb-team__part" aria-label="On the team">
        <h2>On the team ({here.length})</h2>
        <div>
          {here.map((a) => (
            <AgentRow key={a.id} agent={a}>
              {a.role === 'admin' ? null : (
                <div>
                  <SureButton sure={`Tap again to remove ${first(a.name)}`} disabled={busy} onSure={() => act(() => api.admin.remove(a.id), `${a.name} is removed and can’t get in. Their clients are kept, waiting for you to hand them off.`)}>
                    Remove
                  </SureButton>
                </div>
              )}
            </AgentRow>
          ))}
        </div>
        {here.length === 1 ? <p className="fb-muted">Only you so far. Invite someone above.</p> : null}
      </section>
      {gone.length ? (
        <section className="fb-team__part" aria-label="Removed">
          <h2>Removed ({gone.length})</h2>
          <p>They can’t sign in. Nothing of theirs is deleted until you decide, and you only see how many clients there are. You see who they are only if you take them over yourself.</p>
          <div>
            {gone.map((a) => (
              <Gone key={a.id} agent={a} team={team} api={api} busy={busy} act={act} />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

function AgentRow({ agent: a, children }: { agent: TeamAgent; children?: React.ReactNode }) {
  return (
    <div className="fb-team__row">
      <div className="fb-team__top">
        <span className="fb-team__name">{a.name}</span>
        {a.role === 'admin' ? <Chip tone="interest">Admin, you</Chip> : null}
      </div>
      <span className="fb-muted fb-team__line">
        {a.email}. Joined {day(a.joined)}
      </span>
      {children}
    </div>
  );
}

function Gone({ agent: a, team, api, busy, act }: Part & { agent: TeamAgent }) {
  const [to, setTo] = useState('');
  const id = useId();
  // Other agents first. The admin last: that is the one choice that shows the admin who they are.
  const choices = team.agents.filter((x) => x.status === 'active').sort((x, y) => Number(x.role === 'admin') - Number(y.role === 'admin'));
  const target = choices.find((x) => x.id === to);
  const mine = target?.role === 'admin';
  return (
    <AgentRow agent={a}>
      <span>{a.people ? `${people(a.people)} waiting to be handed off` : 'No clients waiting'}</span>
      {a.people && choices.length ? (
        <div className="fb-team__part">
          <label className="fb-field-label" htmlFor={id}>
            Hand them to
          </label>
          <select id={id} className="fb-field" style={{ minHeight: 'var(--fb-target)' }} value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Pick an agent</option>
            {choices.map((x) => (
              <option key={x.id} value={x.id}>
                {x.role === 'admin' ? `Me, ${x.name}` : x.name}
              </option>
            ))}
          </select>
          {mine ? <p>They become your clients. You will see their names, numbers and notes, and so will any AI app you let in.</p> : null}
        </div>
      ) : null}
      <div className="fb-team__buttons">
        {target ? (
          <SureButton
            key={target.id}
            variant="primary"
            sure={`Tap again: ${people(a.people!)} to ${mine ? 'you' : first(target.name)}`}
            disabled={busy}
            onSure={() => act(() => api.admin.handOff(a.id, target.id), `${people(a.people!)} went from ${a.name} to ${mine ? 'you' : target.name}. You can take it back for 30 days, in History.`)}
          >
            {mine ? 'Take over' : 'Hand off'} {people(a.people!)}
          </SureButton>
        ) : null}
        <SureButton sure={`Tap again to let ${first(a.name)} in`} disabled={busy} onSure={() => act(() => api.admin.restore(a.id), `${a.name} can sign in again.`)}>
          Let back in
        </SureButton>
      </div>
    </AgentRow>
  );
}

const ADDRESS = 'fieldbook.invite.address';

function InviteForm({ team, api, busy, act }: Part) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState(() => localStorage.getItem(ADDRESS) ?? '');
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const id = useId();
  const field = { className: 'fb-field', style: { minHeight: 'var(--fb-target)' }, autoComplete: 'off' } as const;
  const ok = name.trim() && /^\S+@\S+\.\S+$/.test(email.trim());
  const web = address.trim() || null;
  return (
    <section className="fb-team__part" aria-label="Invite someone">
      <h2>Invite someone</h2>
      <p>Only people you invite here can make an account. Fieldbook doesn’t email them: you send them the message it writes.</p>
      <form
        className="fb-team__part"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          const who = email.trim().toLowerCase();
          act(async () => {
            await api.admin.invite(who, name.trim());
            setOpen(who);
            setName('');
            setEmail('');
          }, `${name.trim()} is invited. Send them the message below.`);
        }}
      >
        <div className="fb-two">
          <div>
            <label className="fb-field-label" htmlFor={`${id}n`}>
              Name
            </label>
            <input id={`${id}n`} {...field} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="fb-field-label" htmlFor={`${id}e`}>
              Email
            </label>
            <input id={`${id}e`} {...field} type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </div>
        <Button type="submit" variant="primary" style={{ alignSelf: 'flex-start' }} disabled={!ok || busy}>
          Invite
        </Button>
      </form>
      {team.invites.length ? (
        <div>
          <div className="fb-label">Waiting to join</div>
          {team.invites.map((i) => {
            const text = inviteMessage(i.name, i.email, web);
            return (
              <div key={i.email} className="fb-team__row">
                <div className="fb-team__top">
                  <span className="fb-team__name">{i.name}</span>
                  <Chip tone="note">Good until {day(i.until)}</Chip>
                </div>
                <span className="fb-muted fb-team__line">{i.email}</span>
                {open === i.email ? (
                  <>
                    <div>
                      <label className="fb-field-label" htmlFor={`${id}w`}>
                        Address of your team’s web version
                      </label>
                      <input
                        id={`${id}w`}
                        {...field}
                        inputMode="url"
                        placeholder="https://"
                        value={address}
                        onChange={(e) => {
                          setAddress(e.target.value);
                          localStorage.setItem(ADDRESS, e.target.value.trim());
                        }}
                      />
                    </div>
                    <p className="fb-team__box">{text}</p>
                    <div className="fb-team__buttons">
                      <Button variant="action" onClick={() => void copyText(text).then((done) => setCopied(done ? 'Copied. Paste it in a text or an email.' : 'Couldn’t copy. Select the words above and copy them.'))}>
                        Copy message
                      </Button>
                      <a className="fb-btn" href={`mailto:${i.email}?subject=${encodeURIComponent('Your Fieldbook invite')}&body=${encodeURIComponent(text)}`}>
                        Open in email
                      </a>
                    </div>
                    <span className="fb-muted fb-small" role="status">
                      {copied}
                    </span>
                  </>
                ) : null}
                <div className="fb-team__buttons">
                  <Button aria-expanded={open === i.email} onClick={() => (setCopied(null), setOpen(open === i.email ? null : i.email))}>
                    {open === i.email ? 'Hide message' : 'Show message'}
                  </Button>
                  <SureButton sure="Tap again to cancel it" disabled={busy} onSure={() => act(() => api.admin.cancelInvite(i.email), `The invite for ${i.name} is cancelled.`)}>
                    Cancel invite
                  </SureButton>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------- rules

const SWITCHES: [TeamSwitch, string, string, string][] = [
  ['sharedDnc', 'Shared do-not-call list', 'On. When someone is about to call a number a teammate marked Do not call, they are told to stop. Nobody sees whose list it is on.', 'Off. Each agent only has their own list.'],
  ['doubleKnock', 'Double-knock warning', 'On. At a door a teammate worked, agents see the date and nothing else.', 'Off. Agents aren’t told a teammate was there.'],
  ['scoreboard', 'Scoreboard', 'On. Agents who choose to share see each other’s dials, booked and signed.', 'Off. Nobody sees a scoreboard. You still see the numbers of agents who share.'],
];

function Rules({ api, busy, act, onStarter }: Part & { run: Run; onStarter: () => void }) {
  const { me } = useTeam();
  return (
    <>
      <section className="fb-team__part" aria-label="Shared between agents">
        <h2>Shared between agents</h2>
        <p>None of these show a client, a phone number, an address or an agent’s name.</p>
        {SWITCHES.map(([id, label, on, off]) => {
          const is = me?.[id] ?? false;
          return <SwitchRow key={id} label={label} hint={is ? on : off} on={is} disabled={busy || !me} onChange={(next) => act(() => api.admin.setSwitch(id, next))} />;
        })}
      </section>
      <section className="fb-team__part" aria-label="Starter pack">
        <h2>Starter pack</h2>
        <p>What a new agent begins with: call scripts, GroupMe wording and the week’s schedule. They get their own copy, so changing it here never changes what someone already has.</p>
        <div>
          <Button onClick={onStarter}>Edit the starter pack</Button>
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- history

function History({ team, api, busy, act, now }: Part & { now: Date }) {
  return (
    <>
      <section className="fb-team__part" aria-label="Hand-offs">
        <h2>Hand-offs</h2>
        {team.handOffs.length ? null : <p className="fb-muted">None yet. When someone leaves, their clients are handed off from the Agents tab.</p>}
        <div>
          {team.handOffs.map((h) => {
            const open = !h.undoneAt && parseTimestamp(h.undoUntil) > now;
            return (
              <div key={h.id} className="fb-team__row">
                <div className="fb-team__top">
                  <span className="fb-team__name">
                    {people(h.people)}, {h.from} to {h.to}
                  </span>
                  <span className="fb-muted">{day(h.at)}</span>
                </div>
                <span className="fb-muted">{h.undoneAt ? `Taken back ${day(h.undoneAt)}` : open ? `Can be taken back until ${day(h.undoUntil)}. Anything ${first(h.to)} added about them goes back too.` : 'Too old to take back'}</span>
                {open ? (
                  <div>
                    <SureButton sure="Tap again to take it back" disabled={busy} onSure={() => act(() => api.admin.undoHandOff(h.id), `${people(h.people)} went back to ${h.from}.`)}>
                      Take it back
                    </SureButton>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
      <section className="fb-team__part" aria-label="What you did">
        <h2>What you did</h2>
        {team.log.length ? null : <p className="fb-muted">Nothing yet.</p>}
        <div>
          {team.log.map((l, i) => (
            <div key={`${l.at}-${i}`} className="fb-team__row">
              <div className="fb-team__top">
                <span className="fb-team__line">{l.what}</span>
                <span className="fb-muted">{day(l.at)}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
