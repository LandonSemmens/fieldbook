/**
 * How pages get to the printer. A browser shows its own print window with the pages in it.
 * The iPhone app has none: it makes a PDF and opens iPhone's share list, which prints, sends or saves it. The Windows app can't (Windows says "This app doesn't support print preview"), so it hands in a preview of its own.
 */
import { sheetFileName, type SheetPage, sheetPdf } from '@fieldbook/core/sheet-pdf';

let shellPrint: (() => Promise<unknown>) | null = null;

/** The Windows app's preview window. It answers once he has printed or closed it. */
export function connectPrinter(print: (() => Promise<unknown>) | null): void {
  shellPrint = print;
}

let giveSheet: ((name: string, text: string) => Promise<void>) | null = null;

/** The iPhone app's share list. It answers when he has picked something or closed it. */
export function connectSheetFile(give: ((name: string, text: string) => Promise<void>) | null): void {
  giveSheet = give;
}

/** Shows what is about to print. `done` runs when the pages aren't needed any more. */
export function printPages(pages: readonly SheetPage[], done?: () => void): void {
  if (giveSheet)
    return void giveSheet(sheetFileName(pages), sheetPdf(pages))
      .catch((e: unknown) => window.alert(`The sheet didn’t open. ${e instanceof Error ? e.message : ''}`.trim()))
      .then(done);
  if (shellPrint) return void shellPrint().catch(() => {}).then(done);
  if (done) window.addEventListener('afterprint', done, { once: true });
  window.print();
}
