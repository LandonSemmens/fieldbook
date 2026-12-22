// The "let Claude in?" page, at http://localhost:5186/oauth/consent while Fieldbook is open.
// Supabase sends the browser here when an AI app asks to connect. Only this PC can reach it,
// it gives out nothing but the page's own files, and no other site can put it in a frame.
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');

const PORT = 5186;
const DIST = path.join(__dirname, '..', 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff' };
/** /oauth/consent is the page. Its files sit beside it, flat in one folder. */
const FILE = /^\/oauth\/(theme\.js|assets\/[\w.-]+)$/;

async function answer(req, res) {
  const { pathname } = new URL(req.url, 'http://localhost');
  // Another name for this address would mean some other site is asking.
  const local = req.headers.host === `localhost:${PORT}` || req.headers.host === `127.0.0.1:${PORT}`;
  const file = pathname === '/oauth/consent' ? 'consent.html' : FILE.exec(pathname)?.[1];
  const type = file && TYPES[path.extname(file)];
  if (!local || req.method !== 'GET' || !type) return res.writeHead(404).end();
  try {
    const body = await fs.readFile(path.join(DIST, file));
    res.writeHead(200, {
      'content-type': type,
      'cache-control': 'no-store',
      'content-security-policy': "frame-ancestors 'none'",
      'x-frame-options': 'DENY',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}

function listen() {
  // Browsers try either address for "localhost".
  for (const host of ['127.0.0.1', '::1'])
    http
      .createServer((req, res) => void answer(req, res).catch(() => res.destroy()))
      .on('error', (e) => console.error('AI sign-in page:', host, e.code))
      .listen(PORT, host);
}

module.exports = { listen, PORT };
