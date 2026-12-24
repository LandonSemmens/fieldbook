import { Button } from '../components/Button';
import { useReview } from './desk';

/**
 * Asked before a recording starts, when it must be: in Florida everyone on the call has to agree first, and when he
 * has chosen to start recording by hand. Nothing is recorded until he says yes.
 */
export function RecordAsk() {
  const { prompt, answerPrompt } = useReview();
  if (!prompt) return null;
  const first = prompt.lead.name.split(/\s+/)[0];
  return (
    <section className={prompt.warning ? 'fb-rv__ask fb-rv__ask--florida' : 'fb-rv__ask'} role="alertdialog" aria-label="Record this call?" aria-describedby="rv-ask-body">
      <b>{prompt.warning ? prompt.warning.title : `Record this call with ${first}?`}</b>
      <span id="rv-ask-body">{prompt.warning ? `${prompt.warning.body} Ask ${first}, then start recording only if they agree.` : 'The Recording light stays on the whole time.'}</span>
      <span className="fb-row">
        <Button variant="action" onClick={() => void answerPrompt(true)}>
          {prompt.warning ? `${first} agreed, start recording` : 'Start recording'}
        </Button>
        <Button onClick={() => void answerPrompt(false)}>Don’t record</Button>
      </span>
    </section>
  );
}
