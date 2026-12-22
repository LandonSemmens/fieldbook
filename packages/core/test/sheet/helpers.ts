import { CELLS, type CellKey, type ReadRow } from '../../src/sheet/reading';

/** A read row, sure of everything unless told otherwise. */
export function readRow(slot: string, cells: Partial<Record<CellKey, string>>, confidence: Partial<Record<CellKey, number>> = {}): ReadRow {
  return {
    slot,
    cells: Object.fromEntries(CELLS.map((c) => [c, { text: cells[c] ?? '', confidence: confidence[c] ?? 0.99 }])) as ReadRow['cells'],
    box: null,
  };
}
