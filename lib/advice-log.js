// Záznam dotazů na poradce. Maže se po 90 dnech, nejvýš posledních 2000.
const KEY = 'rady:zaznam';
const MAX = 2000;
const KEEP_MS = 90 * 24 * 3600 * 1000;

export async function logAdvice(kv, row) {
  await kv.lpush(KEY, { at: Date.now(), ...row });
  await kv.ltrim(KEY, 0, MAX - 1);
}

export const readLog = async (kv, n = 300) =>
  ((await kv.lrange(KEY, 0, n - 1)) || []).filter(r => Date.now() - r.at < KEEP_MS);

// Volá se jednou denně při sběru menu.
export async function pruneLog(kv) {
  const rows = (await kv.lrange(KEY, 0, -1)) || [];
  const keep = rows.filter(r => Date.now() - r.at < KEEP_MS).length;
  if (keep === rows.length) return;
  if (keep === 0) await kv.del(KEY);
  else await kv.ltrim(KEY, 0, keep - 1);
}
