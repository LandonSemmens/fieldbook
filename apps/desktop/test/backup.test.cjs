const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');
const { cloud, inRepo, keeper } = require('../electron/backup.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fieldbook-backup-test-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const NAME = 'fieldbook-backup-2026-12-22.json';

test('keeps copies, and leaves everything else in the folder alone', async () => {
  const folder = path.join(root, 'a');
  const place = keeper(path.join(root, 'note.json'), folder);
  assert.deepEqual(await place.list(false), []);
  await place.save(false, NAME, 'one');
  await place.save(false, NAME, 'two');
  await place.save(true, NAME, 'made up');
  fs.writeFileSync(path.join(folder, 'taxes.json'), 'mine');
  assert.deepEqual(await place.list(false), [NAME]);
  assert.equal(await place.read(false, NAME), 'two');
  assert.equal(await place.read(true, NAME), 'made up');
  await place.drop(false, [NAME]);
  assert.deepEqual(await place.list(false), []);
  assert.deepEqual(fs.readdirSync(folder).sort(), ['Practice', 'taxes.json']);
});

test('only a backup’s own name is ever used', async () => {
  const place = keeper(path.join(root, 'note.json'), path.join(root, 'a'));
  for (const bad of ['../x.json', 'taxes.json', `..\\${NAME}`, `sub/${NAME}`, '']) {
    await assert.rejects(async () => place.read(false, bad), /Not a backup file/);
    await assert.rejects(place.save(false, bad, 'x'), /Not a backup file/);
    await assert.rejects(place.drop(false, [bad]), /Not a backup file/);
  }
});

test('never in a code project, and says so when it is a cloud folder', async () => {
  const repo = path.join(root, 'repo');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'deep', 'er'), { recursive: true });
  assert.equal(inRepo(path.join(repo, 'deep', 'er')), true);
  const place = keeper(path.join(root, 'note2.json'), path.join(repo, 'deep'));
  assert.throws(() => place.use(path.join(repo, 'deep')), /code project/);
  await assert.rejects(place.save(false, NAME, 'x'), /code project/);
  assert.equal(fs.existsSync(path.join(repo, 'deep', NAME)), false);
  const env = { OneDrive: 'C:\\Users\\sam\\OneDrive' };
  assert.equal(cloud('C:\\Users\\sam\\OneDrive\\Desktop\\x', env), 'OneDrive');
  assert.equal(cloud('C:\\Users\\sam\\OneDrive - Work\\x', {}), 'OneDrive');
  assert.equal(cloud('C:\\Users\\sam\\Dropbox\\x', {}), 'Dropbox');
  assert.equal(cloud('C:\\Users\\sam\\Fieldbook Backups', env), null);
});

test('remembers the folder he picked', async () => {
  const note = path.join(root, 'note3.json');
  const picked = path.join(root, 'picked');
  fs.mkdirSync(picked);
  keeper(note, path.join(root, 'a')).use(picked);
  assert.equal(keeper(note, path.join(root, 'a')).where(false).path, picked);
});
