/** More > About the web version: what it can't do, said plainly, and how to put it on a home screen. */
import { InstallSteps } from '@fieldbook/ui/team/Walkthrough';

const CANT: [string, string][] = [
  ['Reminders when it’s closed', 'They only show while Fieldbook is open. Closed, or with the phone locked, nothing rings.'],
  ['Widgets, the live card and the Dynamic Island', 'Those are only in the iPhone app.'],
  ['Backups by itself', 'Save a copy yourself in Backup and spreadsheet. The Windows app does it every night, and the iPhone app each day you open it.'],
  ['Face ID', 'The PIN works the same here.'],
  ['Opening GroupMe for you', 'It copies the message. You open GroupMe and paste.'],
  ['Call Review and Claude Code', 'Those need the Windows app.'],
];

export default function WebPage() {
  return (
    <div className="fb-team">
      <p>Every screen is here, with the same account and the same clients. A browser holds these back:</p>
      <ul className="fb-team__steps">
        {CANT.map(([what, why]) => (
          <li key={what}>
            <b>{what}.</b> {why}
          </li>
        ))}
      </ul>
      <section className="fb-team__part">
        <h2>With no signal</h2>
        <p>Once it has opened one time, it opens anywhere. Looking up an address, signing in and team numbers still need a signal.</p>
        <p>On an iPhone, put it on your home screen. Safari can clear a website’s data after a week without a visit, and the home screen one keeps its own.</p>
      </section>
      <InstallSteps />
    </div>
  );
}
