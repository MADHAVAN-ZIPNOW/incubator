import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PORTFOLIOS, SALES, nameFor, venture } from './lib/model.js';
import { openStore } from './lib/store.js';

const PUBLIC = new URL('./public/', import.meta.url);
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
};
const digest = s => createHash('sha256').update(String(s)).digest();

export async function createApp({ store, passcode = process.env.APP_PASSCODE || '', hosted = !!process.env.RENDER } = {}) {
  store ||= await openStore();
  let failures = 0, since = Date.now();

  const send = (res, status, body, type = 'application/json') => {
    res.writeHead(status, {
      'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'",
    });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };
  const readBody = async req => {
    let text = '';
    for await (const chunk of req) {
      text += chunk;
      if (text.length > 10_000) throw new Error('Request too large.');
    }
    return JSON.parse(text || '{}');
  };

  async function api(req, res, path) {
    if (hosted && !passcode) return send(res, 503, { error: 'Set APP_PASSCODE on the server first.' });
    if (Date.now() - since > 60_000) { failures = 0; since = Date.now(); }
    if (passcode && !timingSafeEqual(digest(req.headers['x-passcode'] || ''), digest(encodeURIComponent(passcode)))) {
      if (++failures > 20) return send(res, 429, { error: 'Too many attempts. Wait a minute.' });
      return send(res, 401, { error: 'Wrong passcode.' });
    }
    const [, , resource, id] = path.split('/');
    const m = req.method;
    if (resource === 'ventures' && !id && m === 'GET') {
      const items = (await store.list()).sort((a, b) => b.created.localeCompare(a.created));
      return send(res, 200, { items, portfolios: PORTFOLIOS, sales: SALES, durable: store.durable });
    }
    if (resource === 'name' && m === 'POST') {
      const { pitch = '', variant = 0 } = await readBody(req);
      return send(res, 200, { name: nameFor(String(pitch).slice(0, 280), Math.trunc(Number(variant)) || 0) });
    }
    if (resource === 'ventures' && !id && m === 'POST') {
      const v = { ...venture(await readBody(req)), id: randomUUID(), created: new Date().toISOString() };
      await store.put(v);
      return send(res, 201, v);
    }
    if (resource === 'ventures' && id && m === 'PATCH') {
      const old = await store.get(id);
      if (!old) return send(res, 404, { error: 'Not found.' });
      const v = { ...old, ...venture(await readBody(req), old) };
      await store.put(v);
      return send(res, 200, v);
    }
    if (resource === 'ventures' && id && m === 'DELETE') {
      return (await store.remove(id)) ? send(res, 200, {}) : send(res, 404, { error: 'Not found.' });
    }
    send(res, 404, { error: 'Not found.' });
  }

  return createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    try {
      if (path === '/api/health') return send(res, 200, { status: 'ok' });
      if (path.startsWith('/api/')) return await api(req, res, path);
      const file = FILES[path];
      if (!file) return send(res, 404, { error: 'Not found.' });
      send(res, 200, await readFile(new URL(file[0], PUBLIC)), file[1]);
    } catch (e) {
      const bad = e instanceof SyntaxError || /^(Describe|Unknown|The link|Request too)/.test(e.message);
      if (!bad) console.error(e);
      send(res, bad ? 400 : 500, { error: bad ? e.message : 'Something went wrong.' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3000;
  (await createApp()).listen(port, () => console.log(`Incubator Hub on http://localhost:${port}`));
}
