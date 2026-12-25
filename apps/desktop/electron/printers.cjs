// Which printer the preview starts on, and what is sent to it. No Electron in here, so it can be tested.
'use strict';

/** Windows lists these as printers, but nothing comes out of them on paper. */
const NOT_PAPER = /onenote|print to pdf|\bxps\b|\bfax\b|hp smart printing/i;
const isPaper = (p) => !NOT_PAPER.test(`${p.name} ${p.displayName ?? ''}`);

/** The one he used last, else Windows' default when that is a real printer, else the first real one, else whatever there is. */
function pickPrinter(printers, last) {
  return (printers.find((p) => p.name === last) ?? printers.find((p) => p.isDefault && isPaper(p)) ?? printers.find(isPaper) ?? printers.find((p) => p.isDefault) ?? printers[0])?.name ?? null;
}

/** The sheet is a Letter page on its side with its own margins, whatever the printer is set to. */
const PAGE = { landscape: true, pageSize: 'Letter', margins: { marginType: 'none' }, printBackground: true };

function printOptions(printers, deviceName, copies) {
  if (!printers.some((p) => p.name === deviceName)) return null;
  const n = Math.round(Number(copies));
  return { ...PAGE, silent: true, deviceName, copies: Number.isFinite(n) ? Math.min(20, Math.max(1, n)) : 1 };
}

module.exports = { pickPrinter, printOptions, PAGE };
