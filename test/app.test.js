import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../server.js';
import { openStore } from '../lib/store.js';
import { seal } from '../lib/auth.js';

test('sign-in, automatic fields, promote and delete', async t => {
  const file = path.join(await mkdtemp(path.join(tmpdir(), 'hub-')), 'v.json');
  const auth = { tenant: 't', clientId: 'c', clientSecret: 's', secret: 'k', base: 'http://localhost', allowed: ['me@x.com'] };
  const server = await createApp({ store: await openStore('', file), auth, hosted: true });
  await new Promise(r => server.listen(0, r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const call = async (url, method = 'GET', body, email = 'me@x.com', purpose = 'session') => {
    const res = await fetch(`http://localhost:${server.address().port}${url}`,
      { method, body: body && JSON.stringify(body), headers: { cookie: `session=${seal('k', purpose, { email }, 60)}` } });
    return [res.status, await res.json()];
  };
  assert.equal((await call('/api/ventures', 'GET', null, 'stranger@x.com'))[0], 401);
  assert.equal((await call('/api/ventures', 'GET', null, 'me@x.com', 'flow'))[0], 401);
  const events = await fetch(`http://localhost:${server.address().port}/api/events`, { headers: { cookie: `session=${seal('k', 'session', { email: 'me@x.com' }, 60)}` } });
  const reader = events.body.getReader(), heard = async () => new TextDecoder().decode((await reader.read()).value);
  assert.match(await heard(), /retry/);
  const [status, v] = await call('/api/ventures', 'POST', { pitch: 'An app to track team leave requests' });
  assert.equal(status, 201);
  assert.match(await heard(), /data: changed/);
  assert.equal(v.addedBy, 'Me');
  assert.ok(v.name && v.stage === 'Spark' && v.sales === 'Pre-revenue' && v.domain === 'WorkTech');
  const [, up] = await call('/api/ventures/' + v.id, 'PATCH', { stage: 'Launched', customers: '3' });
  assert.equal(up.stage, 'Launched');
  assert.equal(up.name, v.name);
  assert.equal(up.customers, 3);
  assert.deepEqual(up.history.map(h => h.stage), ['Spark', 'Launched']);
  assert.equal(up.score, 50);
  await call('/api/ventures/' + v.id, 'PATCH', { next: '=1+1', impact: 99 });
  const csv = await fetch(`http://localhost:${server.address().port}/api/export`, { headers: { cookie: `session=${seal('k', 'session', { email: 'me@x.com' }, 60)}` } });
  assert.match(await csv.text(), /"'=1\+1"/);
  assert.equal((await call('/api/ventures', 'POST', { pitch: 'x' }))[0], 400);
  assert.equal((await call('/api/ventures', 'POST', { pitch: 'bad link here', link: 'javascript:1' }))[0], 400);
  assert.equal((await openStore('', file).then(s => s.list())).length, 1);
  assert.equal((await call('/api/ventures/' + v.id, 'DELETE'))[0], 200);
});
