import { Button } from '../components/Button';
import { useReview } from './desk';

/** Asked before a recording starts in Florida, where everyone on the call has to agree first. Nothing is recorded until he says yes. */
export function RecordAsk() {
  const { prompt, answerPrompt } = useReview();
  if (!prompt) return null;
  const first = prompt.who.name.trim().split(/\s+/)[0];
  return (
    <section className="fb-rv__ask fb-rv__ask--florida" role="alertdialog" aria-label="Record this call?" aria-describedby="rv-ask-body">
      <b>{prompt.warning.title}</b>
      <span id="rv-ask-body">{`${prompt.warning.body} Ask ${first || 'them'}, then start recording only if they agree.`}</span>
      <span className="fb-row">
        <Button variant="action" onClick={() => void answerPrompt(true)}>
          {`${first || 'They'} agreed, start recording`}
        </Button>
        <Button onClick={() => void answerPrompt(false)}>Don’t record</Button>
      </span>
    </section>
  );
}
