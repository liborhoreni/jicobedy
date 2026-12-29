import { getRedis } from '../../../lib/kv.js';
import { isAdmin } from '../../../lib/admin.js';
import { readLog } from '../../../lib/advice-log.js';
import { visitorState } from '../../../lib/visitor.js';
import { lastWeeks } from '../../../lib/stats.js';
import { isSettled } from '../../../lib/menu.js';
import { todayId } from '../../../lib/date.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!isAdmin(req)) return res.status(401).json({ error: 'Přihlas se' });
  const kv = getRedis();
  const [log, favorites, allergens, meat, weeks, spent, menus] = await Promise.all([
    readLog(kv), kv.hgetall('favorites'), kv.hgetall('filter:allergens'), kv.get('filter:meat'),
    lastWeeks(kv), kv.get(`rady:utrata:${todayId()}`), kv.get('menus'),
  ]);
  const ids = [...new Set(log.map(r => r.host))].slice(0, 100);
  const hosts = Object.fromEntries(await Promise.all(ids.map(async id => [id, await visitorState(kv, id)])));
  const sorted = (h) => Object.entries(h || {}).map(([name, count]) => ({ name, count: Number(count) }))
    .filter(x => x.count > 0).sort((a, b) => b.count - a.count);
  res.json({
    log, hosts,
    favorites: sorted(favorites),
    filters: { meat: Number(meat) || 0, allergens: sorted(allergens) },
    weeks,
    spentToday: (Number(spent) || 0) / 1e6,
    collection: {
      at: menus?.scrapedAt || null,
      date: menus?.date || null,
      restaurants: (menus?.restaurants || []).map(r => ({
        name: r.name, ok: isSettled(r), error: r.error || null, warning: r.warning || null, unreadable: !!r.unreadable, closure: r.closure?.title || null,
      })),
    },
  });
}
