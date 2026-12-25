const { test } = require('node:test');
const assert = require('node:assert');
const { pickPrinter, printOptions } = require('../electron/printers.cjs');

const smart = { name: 'HP Smart Printing', isDefault: true };
const pdf = { name: 'Microsoft Print to PDF', isDefault: false };
const jet = { name: 'HP DeskJet 2800 series', isDefault: false };
const other = { name: 'EPSON ET-2720 Series', isDefault: false };

test('starts on a printer with paper in it, then on the one he used last', () => {
  assert.equal(pickPrinter([pdf, smart, jet, other], null), jet.name);
  assert.equal(pickPrinter([pdf, jet, { ...other, isDefault: true }], null), other.name);
  assert.equal(pickPrinter([pdf, smart, jet, other], other.name), other.name);
  assert.equal(pickPrinter([pdf, jet], 'gone'), jet.name);
  assert.equal(pickPrinter([pdf], null), pdf.name);
  assert.equal(pickPrinter([], null), null);
});

test('always a Letter page on its side, on a printer that exists, and a sane number of copies', () => {
  const o = printOptions([jet], jet.name, '2');
  assert.equal(o.landscape, true);
  assert.equal(o.pageSize, 'Letter');
  assert.equal(o.silent, true);
  assert.equal(o.copies, 2);
  assert.equal(printOptions([jet], 'made up', 1), null);
  assert.equal(printOptions([jet], jet.name, 9999).copies, 20);
  assert.equal(printOptions([jet], jet.name, 'x').copies, 1);
  assert.equal(printOptions([jet], jet.name, 0).copies, 1);
});
