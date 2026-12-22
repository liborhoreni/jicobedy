import { getRedis } from '../../lib/kv';
import { fetchQwertyMenu } from '../../lib/qwerty-fb';
import { todayKey, covers } from '../../lib/date';

export const config = {
  maxDuration: 300, // Apify až 45 s + čtení fotek modelem, který přemýšlí
};

// Stáhne týdenní menu QWERTY z FB (přes Apify + Claude OCR) a uloží do KV `qwerty:week`.
// JEDINÉ místo, které volá Apify — Vercel cron ho spouští 3× v pondělí ráno a 2× v úterý
// (viz vercel.json); díky cache-checku níž jde o max 5 placených volání týdně, typicky 1.
// Když menu do úterý nechytíme, tento týden se prostě nezobrazí (runScrape už Apify nevolá).
// runScrape pak `qwerty:week` mergne do id 'qwerty'.
export default async function handler(req, res) {
  // Ochrana proti zneužití: endpoint spouští placený Apify + Claude OCR.
  // Chráněno stejně jako /api/scrape (?key=CRON_SECRET nebo Authorization: Bearer).
  // Dokud CRON_SECRET není nastavené, chová se jako dřív (otevřené).
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const authorized =
      req.headers.authorization === `Bearer ${secret}` ||
      req.query.key === secret;
    if (!authorized) return res.status(401).json({ error: 'Unauthorized' });
  }

  const kv = getRedis();
  if (!kv) return res.status(500).json({ error: 'KV není nakonfigurované' });

  try {
    const dk = todayKey();
    const cached = await kv.get('qwerty:week');
    if (cached && cached.menu && covers(cached, dk)) {
      return res.json({ ok: true, skipped: 'have-week' });
    }

    // Brzda na placené Apify: nejvýš 1 pokus za hodinu, ať endpoint volá cokoli.
    // 31.8.2026 proteklo 52 běhů (~$0,68) za den — frontendový auto-refresh tehdy volal
    // Apify přes runScrape (opraveno v commitu 5835769, Apify volají už jen crony po+út);
    // tahle pojistka zůstává, protože Apify je od září na Free tarifu s $5 kredity/měsíc
    // sdílenými s Pozitivními zprávami.
    const lastTry = await kv.get('qwerty:last-apify-try');
    if (lastTry && Date.now() - lastTry < 55 * 60 * 1000) {
      return res.json({ ok: true, skipped: 'apify-cooldown' });
    }
    await kv.set('qwerty:last-apify-try', Date.now());

    const result = await fetchQwertyMenu();
    if (!result) {
      return res.json({ ok: true, found: false, note: 'Žádný FB příspěvek s dnešním menu' });
    }

    await kv.set('qwerty:week', { fromKey: result.fromKey, toKey: result.toKey, menu: result.menu, scrapedAt: result.scrapedAt });
    res.json({
      ok: true,
      found: true,
      items: result.menu.soups.length + result.menu.meals.length + result.menu.weekly.length,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}
