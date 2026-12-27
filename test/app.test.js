import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../server.js';
import { openStore } from '../lib/store.js';

test('passcode, automatic fields, promote and delete', async t => {
  const file = path.join(await mkdtemp(path.join(tmpdir(), 'hub-')), 'v.json');
  const server = await createApp({ store: await openStore('', file), passcode: 'open sesame', hosted: true });
  await new Promise(r => server.listen(0, r));
  t.after(() => server.close());
  const call = async (url, method = 'GET', body, code = 'open sesame') => {
    const res = await fetch(`http://localhost:${server.address().port}${url}`,
      { method, body: body && JSON.stringify(body), headers: { 'x-passcode': encodeURIComponent(code) } });
    return [res.status, await res.json()];
  };
  assert.equal((await call('/api/ventures', 'GET', null, 'nope'))[0], 401);
  const [status, v] = await call('/api/ventures', 'POST', { pitch: 'An app to track team leave requests' });
  assert.equal(status, 201);
  assert.ok(v.name && v.stage === 'Spark' && v.sales === 'Pre-revenue' && v.domain === 'WorkTech');
  const [, up] = await call('/api/ventures/' + v.id, 'PATCH', { stage: 'Launched', customers: '3' });
  assert.equal(up.stage, 'Launched');
  assert.equal(up.name, v.name);
  assert.equal(up.customers, 3);
  assert.equal((await call('/api/ventures', 'POST', { pitch: 'x' }))[0], 400);
  assert.equal((await call('/api/ventures', 'POST', { pitch: 'bad link here', link: 'javascript:1' }))[0], 400);
  assert.equal((await openStore('', file).then(s => s.list())).length, 1);
  assert.equal((await call('/api/ventures/' + v.id, 'DELETE'))[0], 200);
});
