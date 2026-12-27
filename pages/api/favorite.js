import { createHmac } from 'crypto';
import { getRedis } from '../../lib/kv';
import { pragueDayId } from '../../lib/date';

// Je jídlo v aktuálním menu? Stránka posílá název bez úvodního čísla ("1. Svíčková" → "Svíčková").
async function isOnMenu(kv, meal) {
  const menus = await kv.get('menus');
  return (menus?.restaurants || []).some(r =>
    ['soups', 'meals', 'weekly'].some(k =>
      (r.menu?.[k] || []).some(i => String(i?.name ?? '').replace(/^\d+\.\s*/, '') === meal)));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const kv = getRedis();
  if (!kv) return res.status(200).json({ ok: true });

  const { meal, action } = req.body || {};
  // Validace: název jídla musí být rozumný string (ochrana proti zaplevelení KV).
  if (typeof meal !== 'string' || !meal.trim() || meal.length > 200) {
    return res.status(400).json({ error: 'invalid meal' });
  }
  if (action !== 'add' && action !== 'remove') {
    return res.status(400).json({ error: 'invalid action' });
  }

  try {
    // Cizí texty tiše přeskoč: přidat jde jen jídlo z menu, odebrat jen to, co se už počítá.
    const known = action === 'add' ? await isOnMenu(kv, meal) : await kv.hexists('favorites', meal);
    if (!known) return res.json({ ok: true });

    if (action === 'add') {
      await kv.hincrby('favorites', meal, 1);
      await kv.incr('favorites:total');
    } else if (action === 'remove') {
      // Odebrání může počítadlo stlačit pod nulu (odebrání bez předchozího přidání,
      // např. po vymazání localStorage) — dorovnáme zpátky na nulu, ať součty sedí.
      const left = await kv.hincrby('favorites', meal, -1);
      if (left < 0) await kv.hset('favorites', { [meal]: 0 });
      const total = await kv.decr('favorites:total');
      if (total < 0) await kv.set('favorites:total', 0);
    }

    // Track unique users (approximate, by day). Denní sada se sama smaže po 2 dnech
    // (čte se jen dnešek). Místo IP adresy se ukládá jen otisk s tajným klíčem.
    const today = pragueDayId();
    const secret = process.env.CRON_SECRET;
    if (secret) {
      const ip = req.headers['x-forwarded-for'] || 'unknown';
      const userKey = createHmac('sha256', secret).update(`${today}:${ip}`).digest('hex').slice(0, 24);
      await kv.sadd(`users:${today}`, userKey);
      await kv.expire(`users:${today}`, 60 * 60 * 24 * 2);
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}
