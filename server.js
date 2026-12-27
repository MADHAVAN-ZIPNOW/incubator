import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PORTFOLIOS, SALES, nameFor, venture } from './lib/model.js';
import { openStore } from './lib/store.js';
import { authConfig, handleAuth, nameOf, ready, userOf } from './lib/auth.js';

const PUBLIC = new URL('./public/', import.meta.url);
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/dropdown.js': ['dropdown.js', 'text/javascript; charset=utf-8'],
  '/inter.woff2': ['inter.woff2', 'font/woff2'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
};

export async function createApp({ store, auth = authConfig(), hosted = !!process.env.RENDER } = {}) {
  store ||= await openStore();

  // Every open page listens here and reloads the list the moment anyone changes it.
  const listeners = new Set();
  const changed = () => listeners.forEach(res => res.write('data: changed\n\n'));
  const listen = (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    listeners.add(res);
    const beat = setInterval(() => res.write(': still here\n\n'), 25_000); // keeps proxies from closing a quiet line
    // The line is renewed every 10 minutes, so someone removed from the list stops hearing about changes.
    const renew = setTimeout(() => res.end(), 600_000);
    res.on('close', () => { clearInterval(beat); clearTimeout(renew); listeners.delete(res); });
  };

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
    if (hosted && !ready(auth)) return send(res, 503, { error: 'Sign-in is not set up on the server yet.' });
    if ((hosted || ready(auth)) && !userOf(auth, req)) return send(res, 401, { error: 'Please sign in.' });
    const [, , resource, id] = path.split('/');
    const m = req.method;
    if (resource === 'ventures' && !id && m === 'GET') {
      const items = (await store.list()).sort((a, b) => b.created.localeCompare(a.created));
      return send(res, 200, { items, portfolios: PORTFOLIOS, sales: SALES, durable: store.durable });
    }
    if (resource === 'events' && m === 'GET') return listen(req, res);
    if (resource === 'export' && m === 'GET') {
      const keys = ['name', 'domain', 'stage', 'sales', 'customers', 'score', 'next', 'pitch', 'link', 'addedBy', 'updatedBy', 'created'];
      // A leading = + - @ would run as a formula in a spreadsheet, so it is quoted off.
      const cell = x => `"${String(x ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
      const rows = [keys, ...(await store.list()).map(v => keys.map(k => v[k]))].map(r => r.map(cell).join(','));
      res.setHeader('Content-Disposition', 'attachment; filename="incubator-hub.csv"');
      return send(res, 200, rows.join('\r\n'), 'text/csv; charset=utf-8');
    }
    if (resource === 'name' && m === 'POST') {
      const { pitch = '', variant = 0 } = await readBody(req);
      return send(res, 200, { name: nameFor(String(pitch).slice(0, 280), Math.trunc(Number(variant)) || 0) });
    }
    if (resource === 'ventures' && !id && m === 'POST') {
      const v = { ...venture(await readBody(req)), id: randomUUID(), addedBy: nameOf(auth, req), created: new Date().toISOString() };
      await store.put(v);
      changed();
      return send(res, 201, v);
    }
    if (resource === 'ventures' && id && m === 'PATCH') {
      const old = await store.get(id);
      if (!old) return send(res, 404, { error: 'Not found.' });
      const v = { ...old, ...venture(await readBody(req), old), updatedBy: nameOf(auth, req) };
      await store.put(v);
      changed();
      return send(res, 200, v);
    }
    if (resource === 'ventures' && id && m === 'DELETE') {
      if (!(await store.remove(id))) return send(res, 404, { error: 'Not found.' });
      changed();
      return send(res, 200, {});
    }
    send(res, 404, { error: 'Not found.' });
  }

  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    const path = url.pathname;
    try {
      if (path === '/api/health') return send(res, 200, { status: 'ok' });
      if (['/auth/login', '/auth/callback', '/auth/logout'].includes(path)) return await handleAuth(auth, req, res, url);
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
