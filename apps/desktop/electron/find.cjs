// Finds a street address with the US Census, which is free and needs no account. It doesn't answer
// web pages, so the shell asks. The page passes only the address line; it can't pick where it goes.
const { ipcMain, net } = require('electron');

const CENSUS = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress';

async function find(line) {
  const address = String(line).slice(0, 200);
  const res = await net.fetch(`${CENSUS}?${new URLSearchParams({ address, benchmark: 'Public_AR_Current', format: 'json' })}`, { credentials: 'omit', signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

function listen() {
  ipcMain.handle('find:address', (_e, line) => find(line));
}

module.exports = { listen };
