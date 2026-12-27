// Postgres when DATABASE_URL is set (survives restarts), otherwise a JSON file.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function openStore(url = process.env.DATABASE_URL, file = process.env.DATA_FILE || 'data/ventures.json') {
  if (url) {
    const { default: pg } = await import('pg');
    const db = new pg.Pool({ connectionString: url, max: 4 });
    db.on('error', e => console.error('database:', e.message));
    await db.query('create table if not exists incubator_hub_ventures (id text primary key, data jsonb not null)');
    return {
      durable: true,
      list: async () => (await db.query('select data from incubator_hub_ventures')).rows.map(r => r.data),
      get: async id => (await db.query('select data from incubator_hub_ventures where id=$1', [id])).rows[0]?.data,
      put: async v => { await db.query('insert into incubator_hub_ventures values ($1,$2) on conflict (id) do update set data=$2', [v.id, v]); },
      remove: async id => (await db.query('delete from incubator_hub_ventures where id=$1', [id])).rowCount > 0,
    };
  }
  let items = [];
  try { items = JSON.parse(await readFile(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  let queue = Promise.resolve();
  const save = () => (queue = queue.catch(() => {}).then(async () => {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file + '.tmp', JSON.stringify(items));
    await rename(file + '.tmp', file);
  }));
  return {
    durable: false,
    list: async () => [...items],
    get: async id => items.find(v => v.id === id),
    put: async v => { items = [...items.filter(x => x.id !== v.id), v]; await save(); },
    remove: async id => { const n = items.length; items = items.filter(x => x.id !== id); await save(); return n > items.length; },
  };
}
