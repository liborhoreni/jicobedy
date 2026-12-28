import fs from 'node:fs';
import path from 'node:path';

// Náhrada databáze pro vývoj na Macu: stejné příkazy, data v data/kv.json (mimo git).
// Každý příkaz čte a zapisuje celý soubor najednou, takže se příkazy nepředbíhají.
const FILE = process.env.KV_LOCAL_FILE || path.join(process.cwd(), 'data', 'kv.json');

function load() {
  let db = {};
  try { db = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ FILE, 'utf8')); } catch {}
  for (const [k, e] of Object.entries(db)) if (e.exp && e.exp < Date.now()) delete db[k];
  return db;
}
function save(db) {
  fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(FILE), { recursive: true });
  fs.writeFileSync(/*turbopackIgnore: true*/ `${FILE}.tmp`, JSON.stringify(db));
  fs.renameSync(/*turbopackIgnore: true*/ `${FILE}.tmp`, FILE);
}
const read = (fn) => async (...args) => structuredClone(fn(load(), ...args) ?? null);
const write = (fn) => async (...args) => {
  const db = load();
  const out = fn(db, ...args);
  save(db);
  return out ?? null;
};
const entry = (db, key, empty) => (db[key] ||= { v: empty });

export const localStore = {
  get: read((db, k) => db[k]?.v),
  set: write((db, k, v, { nx, ex } = {}) => {
    if (nx && db[k]) return null;
    db[k] = { v: structuredClone(v), ...(ex && { exp: Date.now() + ex * 1000 }) };
    return 'OK';
  }),
  del: write((db, k) => { delete db[k]; }),
  expire: write((db, k, s) => { if (db[k]) db[k].exp = Date.now() + s * 1000; }),
  incr: write((db, k) => (entry(db, k, 0).v += 1)),
  incrby: write((db, k, n) => (entry(db, k, 0).v += n)),
  hgetall: read((db, k) => db[k]?.v),
  hget: read((db, k, f) => db[k]?.v[f]),
  hmget: read((db, k, ...fs_) => (db[k] ? Object.fromEntries(fs_.map(f => [f, db[k].v[f] ?? null])) : null)),
  hset: write((db, k, obj) => { Object.assign(entry(db, k, {}).v, obj); }),
  hdel: write((db, k, ...fs_) => { for (const f of fs_) if (db[k]) delete db[k].v[f]; }),
  hlen: read((db, k) => Object.keys(db[k]?.v || {}).length),
  hincrby: write((db, k, f, n) => {
    const h = entry(db, k, {}).v;
    return (h[f] = Number(h[f] || 0) + n);
  }),
  sadd: write((db, k, m) => { const s = entry(db, k, []).v; if (!s.includes(m)) s.push(m); }),
  scard: read((db, k) => (db[k]?.v || []).length),
  lpush: write((db, k, v) => { entry(db, k, []).v.unshift(structuredClone(v)); }),
  ltrim: write((db, k, a, b) => { if (db[k]) db[k].v = db[k].v.slice(a, b === -1 ? undefined : b + 1); }),
  lrange: read((db, k, a, b) => (db[k]?.v || []).slice(a, b === -1 ? undefined : b + 1)),
};
