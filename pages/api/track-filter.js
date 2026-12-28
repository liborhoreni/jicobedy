import { getRedis } from '../../lib/kv.js';
import { countWeekly } from '../../lib/stats.js';

// Neveřejné měření: kolik lidí si vyřadí který alergen / maso.
// Počítá se jen ZAPNUTÍ filtru, ne vypnutí.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const { type, value } = req.body || {};
  const num = Number(value);
  if (type !== 'meat' && !(type === 'allergen' && Number.isInteger(num) && num >= 1 && num <= 14)) {
    return res.status(400).json({ error: 'bad value' });
  }
  try {
    const kv = getRedis();
    if (type === 'meat') await kv.incr('filter:meat');
    else await kv.hincrby('filter:allergens', String(num), 1);
    await countWeekly(kv, type === 'meat' ? 'maso' : `alergen:${num}`);
    res.json({ ok: true });
  } catch (err) {
    console.error('Filtr se nezapočítal:', err);
    res.status(500).json({ error: 'Nepodařilo se uložit' });
  }
}
