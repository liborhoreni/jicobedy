import { getRedis } from '../../lib/kv.js';
import { runScrape } from '../../lib/collect.js';
import { refreshPlan, MISSING_KEY } from '../../lib/limit.js';
import { reportOnce, morningAlert, crashAlert } from '../../lib/alert.js';
import { todayId, isWeekend, pragueNow } from '../../lib/date.js';

export const config = { maxDuration: 300 };

// Veřejné "doplň chybějící menu" pro stránku. Kolikrát denně a kdy smí sběr spustit, určuje lib/limit.js,
// společně pro všechny návštěvníky; když nic nechybí, nespustí se vůbec.
export default async function handler(req, res) {
  const kv = getRedis();
  if (!kv) return res.status(500).json({ error: 'Databáze není nastavená' });
  const today = todayId();
  if (isWeekend(today)) return res.json({ ok: true, skipped: 'weekend' });
  let plan = {};
  try {
    const [current, missingSince] = await Promise.all([kv.get('menus'), kv.get(MISSING_KEY)]);
    plan = refreshPlan(current, missingSince, today, pragueNow().getHours());
    if (plan.skip) return res.json({ ok: true, skipped: plan.skip });
    const triesKey = `doplneni:${today}:${plan.counter}`;
    if (Number(await kv.get(triesKey)) >= plan.max) return res.json({ ok: true, skipped: 'daily-limit' });
    if (await kv.set('scrape:lock', '1', { nx: true, ex: plan.wait }) !== 'OK') {
      return res.json({ ok: true, skipped: 'recently-scraped' });
    }
    await kv.incr(triesKey);
    await kv.expire(triesKey, 2 * 86400);
    const { withMenu } = await runScrape(kv);
    if (plan.counter === 'dnesek') {
      await reportOnce(kv, 'rano', morningAlert(withMenu
        ? 'Náhradní načtení se povedlo, stránka už dnešní data má.'
        : 'Náhradní načtení proběhlo, ale menu se nenašlo u žádného podniku.'));
    }
    res.json({ ok: true, withMenu });
  } catch (err) {
    console.error('Doplnění menu selhalo:', err);
    await reportOnce(kv, 'doplneni', plan.counter === 'dnesek' ? morningAlert(`Náhradní načtení taky selhalo: ${err.message}`) : crashAlert(err.message));
    res.status(500).json({ error: 'Doplnění menu selhalo' });
  }
}
