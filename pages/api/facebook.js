import { getRedis } from '../../lib/kv.js';
import { refreshFacebook, FB_PAGES } from '../../lib/sources/facebook.js';
import { isCron } from '../../lib/http.js';
import { todayId } from '../../lib/date.js';

export const config = { maxDuration: 300 };

// JEDINÉ místo, které volá placené Apify. Spouští ho Vercel podle rozvrhu ve vercel.json,
// další brzdy jsou v lib/sources/facebook.js.
export default async function handler(req, res) {
  if (!isCron(req)) return res.status(401).json({ error: 'Unauthorized' });
  const kv = getRedis();
  if (!kv) return res.status(500).json({ error: 'Databáze není nastavená' });

  const results = await Promise.all(Object.entries(FB_PAGES).map(async ([id, { name }]) => {
    try {
      return { name, ok: true, result: await refreshFacebook(kv, id, todayId()) };
    } catch (e) {
      console.error(`Facebook ${name}: ${e.message}`);
      return { name, ok: false, result: e.message };
    }
  }));
  await kv.set('fb:stav', { at: Date.now(), results });
  res.status(results.every(r => r.ok) ? 200 : 500).json({ results });
}
