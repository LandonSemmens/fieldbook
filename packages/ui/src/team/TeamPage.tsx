import { paceOf, paceWords } from '@fieldbook/core/pace';
import { addDays, formatDay, startOfWeek, toISODate } from '@fieldbook/core/dates';
import { GOAL_WORDS, type GoalId, type GoalWeek, goalWeek, myWeek } from '@fieldbook/core/totals';
import type { TeamNumbers } from '@fieldbook/core/team';
import { useEffect, useMemo, useState } from 'react';
import { Segments } from '../components/Segments';
import { SwitchRow } from '../components/Switch';
import { useSettings } from '../settings';
import { useTeam, withProfile } from './context';
import type { PageProps } from './pages';

const KINDS = [
  ['dials', 'Dials'],
  ['booked', 'Booked'],
  ['signed', 'Signed'],
] as const;

/** His week and goals, which only he sees, and the scoreboard for those who chose to be on it. */
export default function TeamPage({ data, now, live }: PageProps) {
  const { api } = useTeam();
  const { settings, me } = useSettings();
  const [back, setBack] = useState<'0' | '1'>('0');
  const week = addDays(startOfWeek(toISODate(now)), back === '1' ? -7 : 0);
  const mine = useMemo(() => myWeek(data.call_attempts, data.sales, week), [data.call_attempts, data.sales, week]);
  const week5 = useMemo(() => goalWeek(data, week), [data, week]);
  const [team, setTeam] = useState<{ week: string; n: TeamNumbers } | null>(null);
  const [lost, setLost] = useState(false);
  const sharing = data.profiles[0]?.share_numbers === 1;
  useEffect(() => {
    if (!api) return;
    let on = true;
    setLost(false);
    api.numbers(week).then(
      (n) => on && setTeam({ week, n }),
      () => on && setLost(true),
    );
    return () => void (on = false);
  }, [api, week]);
  const n = team?.week === week ? team.n : null;
  // His own row comes from this device, so it is right even before it syncs, and goes the moment he turns sharing off.
  const rows = n ? [...n.rows.filter((r) => !r.me), ...(sharing ? [{ name: me || 'You', me: true, ...mine }] : [])].sort((a, b) => b.signed - a.signed || b.booked - a.booked || a.name.localeCompare(b.name)) : [];
  const goals = settings.goals;
  const isAdmin = data.profiles[0]?.role === 'admin';
  return (
    <div className="fb-team">
      <Segments
        label="Week"
        value={back}
        onChange={setBack}
        options={[
          { id: '0', label: 'This week' },
          { id: '1', label: 'Last week' },
        ]}
      />
      <section className="fb-team__part" aria-label="Your week">
        <h2>Your week, from {formatDay(week)}</h2>
        <table className="fb-counts">
          <tbody>
            {GOAL_WORDS.map(([id, label]) => (
              <tr key={id}>
                <th scope="row">{label}</th>
                <td>
                  {week5[id]}
                  {goals.on && goals[id] ? <span className="fb-muted"> of {goals[id]}</span> : null}
                </td>
                {goals.on ? <td className="fb-muted">{goals[id] ? toGo(week5, goals[id], id) : ''}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
        {goals.on && back === '0' ? <p style={{ margin: 0 }}>{paceWords(paceOf(data.call_attempts, data.sales, goals, now, settings.schedule.days, week5.booked - mine.booked))}</p> : null}
        <p className="fb-muted fb-small">{goals.on ? 'Your goals. Only you see them. Change them in Settings, Goals and numbers.' : 'Want a goal for the week? Turn it on in Settings, Goals and numbers.'}</p>
      </section>
      <section className="fb-team__part" aria-label="Scoreboard">
        <h2>Scoreboard</h2>
        <SwitchRow
          label="Share my numbers"
          hint={sharing ? 'On. Your team sees your name and these three counts.' : 'Off. Nobody sees your counts, and you are not on the scoreboard.'}
          on={sharing}
          onChange={(on) => live.update((d) => withProfile(d, { share_numbers: on ? 1 : 0 }, live.now()))}
        />
        {lost ? <p role="status">The scoreboard needs a signal. Your own week above is up to date.</p> : null}
        {n && !n.on ? <p className="fb-muted">{isAdmin ? 'The scoreboard is off for the team. You still see the agents who share.' : 'The admin has the scoreboard turned off.'}</p> : null}
        {n && (n.on || isAdmin) ? (
          rows.length ? (
            <table className="fb-counts">
              <thead>
                <tr>
                  <th scope="col">Agent</th>
                  {KINDS.map(([id, label]) => (
                    <th key={id} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.name}-${i}`}>
                    <th scope="row">
                      {r.name}
                      {r.me ? <span className="fb-muted"> (you)</span> : null}
                    </th>
                    {KINDS.map(([id]) => (
                      <td key={id}>{r[id]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="fb-muted">Nobody is sharing yet. Turn yours on and you are the first.</p>
          )
        ) : null}
      </section>
    </div>
  );
}

const toGo = (mine: GoalWeek, goal: number, id: GoalId) => (mine[id] >= goal ? 'Goal met' : `${goal - mine[id]} to go`);
