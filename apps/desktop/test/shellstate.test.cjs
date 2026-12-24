const assert = require('node:assert/strict');
const { test } = require('node:test');
const { fitBounds, readPrefs, readWindow } = require('../electron/shellstate.cjs');

const screens = [{ x: 0, y: 0, width: 1920, height: 1040 }];

test('the window opens where it was, if that is still on a screen', () => {
  assert.deepEqual(fitBounds({ x: 100, y: 80, width: 1300, height: 900 }, screens), { x: 100, y: 80, width: 1300, height: 900 });
});
test('a screen that is gone: back to the usual size and place', () => {
  assert.deepEqual(fitBounds({ x: 3000, y: 80, width: 1300, height: 900 }, screens), { width: 1440, height: 960 });
  assert.deepEqual(fitBounds(null, screens), { width: 1440, height: 960 });
  assert.deepEqual(fitBounds({ x: 'a', y: 1, width: 1, height: 1 }, screens), { width: 1440, height: 960 });
});
test('never smaller than the app can use, never bigger than the screen', () => {
  const b = fitBounds({ x: 10, y: 10, width: 300, height: 200 }, screens);
  assert.deepEqual([b.width, b.height], [1024, 700]);
  const c = fitBounds({ x: 0, y: 0, width: 3000, height: 4000 }, screens);
  assert.deepEqual([c.width, c.height], [1920, 1040]);
});
test('tray and start-with-Windows are off until he says so, whatever the file looks like', () => {
  assert.deepEqual(readPrefs(''), { tray: false, startWithWindows: false });
  assert.deepEqual(readPrefs('{oops'), { tray: false, startWithWindows: false });
  assert.deepEqual(readPrefs('{"tray":"yes","startWithWindows":1}'), { tray: false, startWithWindows: false });
  assert.deepEqual(readPrefs('{"tray":true}'), { tray: true, startWithWindows: false });
});
test('a missing or broken window file is just “no saved place”', () => {
  assert.deepEqual(readWindow(''), { bounds: null, maximized: false });
  assert.deepEqual(readWindow('{"bounds":{"x":1},"maximized":true}'), { bounds: { x: 1 }, maximized: true });
});
