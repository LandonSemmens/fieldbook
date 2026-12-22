import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import './lab.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { score } from './bench';
import { Lab } from './Lab';

if (await window.lab.scoreOnly()) {
  try {
    await score();
  } catch (e) {
    window.lab.say(`failed: ${e instanceof Error ? e.message.slice(0, 200) : 'unknown'}`);
  }
  window.lab.done();
} else {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Lab />
    </StrictMode>,
  );
}
