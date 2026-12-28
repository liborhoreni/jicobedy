import { getRedis } from '../../lib/kv.js';
import { runScrape } from '../../lib/collect.js';
import { isSettled } from '../../lib/menu.js';
import { todayId, czDate, isWeekend } from '../../lib/date.js';

export const config = { maxDuration: 300 };

// Veřejné "doplň chybějící menu" pro stránku. Zámek pustí nejvýš jeden sběr za 10 minut
// bez ohledu na počet lidí; když nic nechybí, nespustí se vůbec.
export default async function handler(req, res) {
  const kv = getRedis();
  if (!kv) return res.status(500).json({ error: 'Databáze není nastavená' });
  const today = todayId();
  if (isWeekend(today)) return res.json({ ok: true, skipped: 'weekend' });
  try {
    const current = await kv.get('menus');
    if (current?.date === czDate(today) && current.restaurants?.length && current.restaurants.every(isSettled)) {
      return res.json({ ok: true, skipped: 'up-to-date' });
    }
    if (await kv.set('scrape:lock', '1', { nx: true, ex: 600 }) !== 'OK') {
      return res.json({ ok: true, skipped: 'recently-scraped' });
    }
    const { withMenu } = await runScrape(kv);
    res.json({ ok: true, withMenu });
  } catch (err) {
    console.error('Doplnění menu selhalo:', err);
    res.status(500).json({ error: 'Doplnění menu selhalo' });
  }
}
