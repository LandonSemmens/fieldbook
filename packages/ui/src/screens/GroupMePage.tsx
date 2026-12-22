import type { AppData } from '../data';
import { useGroupMeCopy } from '../groupme';
import { MessageMaker } from './MessageMaker';

/** The messages for the team's GroupMe chat. Call scripts have their own page. */
export function GroupMePage({ data, now }: { data: AppData; now: Date }) {
  const { opens } = useGroupMeCopy();
  return (
    <div className="fb-stack">
      <p className="fb-muted fb-groupme__intro">
        {opens ? 'Copy writes the message and opens GroupMe. You paste it and send it.' : 'Copy writes the message. Paste it into GroupMe and send it yourself.'} Fieldbook never sends anything.
      </p>
      <MessageMaker templates={data.message_templates} now={now} />
    </div>
  );
}
