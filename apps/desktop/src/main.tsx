import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { toISODate } from '@fieldbook/core/dates';
import { buildSeed } from '@fieldbook/core/seed';
import { DesktopApp } from '@fieldbook/ui/screens/DesktopApp';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// Phase 2: fictional demo data only. The local PowerSync database replaces it once sync is set up.
const now = new Date();
const data = buildSeed(toISODate(now));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DesktopApp data={data} now={now} />
  </StrictMode>,
);
