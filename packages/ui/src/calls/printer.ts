/**
 * How pages get to the printer. A browser and the iPhone show their own print window with the pages in it.
 * The Windows app can't (Windows says "This app doesn't support print preview"), so it hands in a preview of its own.
 */
let shellPrint: (() => Promise<unknown>) | null = null;

/** The Windows app's preview window. It answers once he has printed or closed it. */
export function connectPrinter(print: (() => Promise<unknown>) | null): void {
  shellPrint = print;
}

/** Shows what is about to print. `done` runs when the pages aren't needed any more. */
export function printPages(done?: () => void): void {
  if (shellPrint) return void shellPrint().catch(() => {}).then(done);
  if (done) window.addEventListener('afterprint', done, { once: true });
  window.print();
}
