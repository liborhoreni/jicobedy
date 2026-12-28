import { getRedis } from '../../lib/kv.js';
import { countWeekly } from '../../lib/stats.js';

// Je jídlo v aktuálním menu? Stránka posílá název bez úvodního čísla ("1. Svíčková" → "Svíčková").
async function isOnMenu(kv, meal) {
  const menus = await kv.get('menus');
  return (menus?.restaurants || []).some(r => ['soups', 'meals', 'weekly'].some(k =>
    (r.menu?.[k] || []).some(i => String(i?.name ?? '').replace(/^\d+\.\s*/, '') === meal)));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const { meal, action } = req.body || {};
  if (typeof meal !== 'string' || !meal.trim() || meal.length > 250) return res.status(400).json({ error: 'invalid meal' });
  if (action !== 'add' && action !== 'remove') return res.status(400).json({ error: 'invalid action' });

  try {
    const kv = getRedis();
    // Cizí texty tiše přeskoč: přidat jde jen jídlo z menu, odebrat jen to, co se už počítá.
    if (action === 'add') {
      if (await isOnMenu(kv, meal)) {
        await kv.hincrby('favorites', meal, 1);
        await countWeekly(kv, 'srdicko');
      }
    } else if (Number(await kv.hget('favorites', meal)) > 0) {
      await kv.hincrby('favorites', meal, -1);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Srdíčko se neuložilo:', err);
    res.status(500).json({ error: 'Nepodařilo se uložit' });
  }
}
