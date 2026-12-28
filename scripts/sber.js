// Zkušební sběr na Macu: node --env-file=.env.local scripts/sber.js [RRRR-MM-DD] [--facebook]
// Píše jen do data/kv.json, na živý web nesahá.
import { getRedis } from '../lib/kv.js';
import { runScrape } from '../lib/collect.js';
import { refreshFacebook, FB_PAGES } from '../lib/sources/facebook.js';
import { todayId } from '../lib/date.js';

const args = process.argv.slice(2);
const day = args.find(a => /^\d/.test(a)) || null;
if (args.includes('--facebook')) {
  await Promise.all(Object.keys(FB_PAGES).map(async id =>
    console.log(FB_PAGES[id].name, '→', await refreshFacebook(getRedis(), id, day || todayId()))));
}
const { data } = await runScrape(getRedis(), day);
console.log(data.date);
for (const r of data.restaurants) {
  console.log(`\n== ${r.name}`, r.closure ? `[${r.closure.title}: ${r.closure.text}]` : '', r.standingCount ? `(stálých jídel: ${r.standingCount})` : '', r.error || '');
  for (const [k, items] of Object.entries(r.menu || {})) for (const i of items) console.log(`  ${k} | ${i.name} | ${i.price} | ${i.allergens}${i.veggie ? ' | vege' : ''}`);
}
