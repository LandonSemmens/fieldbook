/**
 * ChatGPT sees whatever he pastes into it, and its default setting lets OpenAI
 * learn from chats. Fieldbook says so once, in plain words, the first time he
 * picks it, and gives the exact place to turn it off.
 */
import { useState } from 'react';
import { Button } from '../components/Button';
import type { Assistant } from './bridge';

const KEY = 'fieldbook.chatgpt.told';

export const CHATGPT_WARNING = 'In ChatGPT, turn off “Improve the model for everyone” first: Settings, then Data controls. Otherwise your clients’ details can be used to train it.';

/** True once he has said he did it. Plain browser storage: nothing about it leaves the device. */
export const chatGptTold = (store: Pick<Storage, 'getItem'> = localStorage) => store.getItem(KEY) === '1';

export function ChatGptNotice({ app }: { app: Assistant | null }) {
  const [told, setTold] = useState(chatGptTold);
  if (app !== 'chatgpt' || told) return null;
  return (
    <div className="fb-result fb-result--note fb-chatgpt" role="note">
      <strong>One thing before you use ChatGPT.</strong>
      <p>{CHATGPT_WARNING}</p>
      <Button
        onClick={() => {
          localStorage.setItem(KEY, '1');
          setTold(true);
        }}
      >
        I turned it off
      </Button>
    </div>
  );
}
