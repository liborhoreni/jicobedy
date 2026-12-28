// Zkušební sběr na Macu: node --env-file=.env.local scripts/sber.js [RRRR-MM-DD]
// Píše jen do data/kv.json, na živý web nesahá.
import { getRedis } from '../lib/kv.js';
import { runScrape } from '../lib/collect.js';

const { data } = await runScrape(getRedis(), process.argv[2] || null);
console.log(data.date);
for (const r of data.restaurants) {
  console.log(`\n== ${r.name}`, r.closure ? `[${r.closure.title}: ${r.closure.reason || 'důvod neuveden'}. ${r.closure.text}]` : '', r.standingCount ? `(stálých jídel: ${r.standingCount})` : '', r.error || '');
  for (const [k, items] of Object.entries(r.menu || {})) for (const i of items) console.log(`  ${k} | ${i.name} | ${i.price} | ${i.allergens}${i.veggie ? ' | vege' : ''}`);
}
