// Draws the Fieldbook logo (a field notebook: dark spine, white label, red band) in every size the apps use.
//   node design/logo/make.mjs <path to a playwright-core index.mjs> [path to Chrome]
// The in-app copy is packages/ui/src/components/Logo.tsx: change both together.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const [, , playwright, chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'] = process.argv;
const { chromium } = await import(pathToFileURL(playwright).href);

const INK = '#1C2230', BLUE = '#2F4FB5', PAPER = '#F7F5F0', RED = '#C4372E';
/** On a 512 grid. `snap` lines every edge up with whole pixels, for the small sizes. */
function svg(size, { round = true, snap = false } = {}) {
  const k = size / 512;
  const at = (v) => (snap ? Math.round(v * k) / k : v);
  const px = 1 / k;
  const w = (v) => (snap ? Math.max(px, Math.round(v * k) / k) : v);
  const band = snap ? Math.max(size >= 24 ? 2 * px : px, w(44)) : 44;
  const line = w(20);
  const [lx, ly, lw, lh] = [at(156), at(136), at(320) - at(156), at(286) - at(136)];
  const pad = snap ? Math.max(px, at(28)) : 28;
  const rule = (y, width) => `<rect x="${lx + pad}" y="${y}" width="${width}" height="${line}" rx="${snap ? 0 : 10}" fill="${INK}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512"><clipPath id="c"><rect width="512" height="512" rx="${round ? 112 : 0}"/></clipPath><g clip-path="url(#c)"><rect width="512" height="512" fill="${BLUE}"/><rect width="${at(104)}" height="512" fill="${INK}"/><rect x="${at(372)}" width="${band}" height="512" fill="${RED}"/><rect x="${lx}" y="${ly}" width="${lw}" height="${lh}" rx="${snap && size < 32 ? 0 : 20}" fill="${PAPER}"/>${
    snap && size < 24 ? rule(at(ly + lh / 2 - line / 2), lw - 2 * pad) : rule(at(176), lw - 2 * pad) + rule(at(222), at(70))
  }</g></svg>`;
}

const browser = await chromium.launch({ executablePath: chrome });
const page = await browser.newPage();
async function png(size, options) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg(size, options)}`);
  return page.screenshot({ omitBackground: options?.round !== false });
}
/** Windows picks the size it needs out of one .ico. */
async function ico(sizes) {
  const images = [];
  for (const s of sizes) images.push([s, await png(s, { snap: s <= 48 })]);
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(([s, data], i) => {
    const o = 6 + 16 * i;
    head[o] = s % 256;
    head[o + 1] = s % 256;
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(data.length, o + 8);
    head.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map(([, data]) => data)]);
}

const root = new URL('../../', import.meta.url);
const put = (file, data) => fs.writeFileSync(new URL(file, root), data);
put('design/logo/logo.svg', svg(512));
put('apps/desktop/assets/icon.png', await png(512));
put('apps/desktop/assets/icon.ico', await ico([16, 20, 24, 32, 40, 48, 64, 128, 256]));
put('apps/desktop/assets/tray.png', await png(32, { snap: true }));
put('apps/web/public/favicon.png', await png(32, { snap: true }));
put('apps/web/public/icon-192.png', await png(192));
put('apps/web/public/icon-512.png', await png(512));
// The phone rounds these itself, so they fill the whole square.
put('apps/web/public/icon-maskable.png', await png(512, { round: false }));
put('apps/web/public/apple-touch-icon.png', await png(180, { round: false }));
put('apps/ios/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', await png(1024, { round: false }));
// The opening screen on the iPhone: the logo in the middle of a plain page.
await page.setViewportSize({ width: 2732, height: 2732 });
await page.setContent(`<style>html,body{margin:0;height:100%;background:${PAPER}}body{display:grid;place-items:center}svg{display:block}</style>${svg(420)}`);
const splash = await page.screenshot();
for (const name of ['splash-2732x2732', 'splash-2732x2732-1', 'splash-2732x2732-2']) put(`apps/ios/ios/App/App/Assets.xcassets/Splash.imageset/${name}.png`, splash);
await browser.close();
