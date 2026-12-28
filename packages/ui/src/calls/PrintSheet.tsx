import { rowHeight } from '@fieldbook/core/printsheet';
import { SHEET_COLS, SHEET_HEADS, type SheetPage } from '@fieldbook/core/sheet-pdf';
import { memo } from 'react';
import './calls.css';

/** The widths of the paper's columns. The line and the live sheet use them too. */
export const COLS = SHEET_COLS.map((w) => `${w}%`);
const HEADS = SHEET_HEADS;

/**
 * The end-of-day sheet, exactly like his paper (approved boards PrintSheet and
 * PrintSheetSat): Letter landscape, 1056 x 816 px at 96 dpi, black 1.5 px
 * borders, Georgia for the headings and times, Arial in the cells, no color.
 * His name, the day it is for and the day it was made are at the top (his
 * request, 2026-12-22); the paper has only "Your why" there.
 * Always black on white, whatever the app's theme is.
 */
export const PrintSheet = memo(function PrintSheet({ rows, dateLine, madeLine, name, why }: SheetPage) {
  const h = rowHeight(rows.length);
  return (
    <div className="fb-print fb-c-page">
      <div className="fb-c-pagetop">
        <span className="fb-c-pagedate">
          Appointments for
          {dateLine ? <b>{dateLine}</b> : <span className="fb-c-pageblank" />}
        </span>
        <span className="fb-c-pagewhy">
          Your why:<span className="fb-c-pagewhyline">{why}</span>
        </span>
        <span className="fb-c-pagedate fb-c-pagedate--right">
          <b>{name}</b>
          Made {madeLine}
        </span>
      </div>
      <table className="fb-c-pagetable">
        <colgroup>
          {COLS.map((w, i) => (
            <col key={i} style={{ width: w }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {HEADS.map((t) => (
              <th key={t} scope="col">
                {t}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} style={{ height: h }}>
              <td className="fb-c-pagetime">
                {r.time}
                {r.exact ? <span className="fb-c-pageexact">at {r.exact}</span> : null}
              </td>
              <td className="fb-c-pagename">{r.name}</td>
              <td>{r.addr}</td>
              <td className="fb-c-pagephone">{r.phone}</td>
              <td>{r.sponsor}</td>
              <td>{r.notes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});
