import { getRedis } from '../../lib/kv.js';
import { runScrape } from '../../lib/collect.js';
import { pruneLog } from '../../lib/advice-log.js';
import { isCron } from '../../lib/http.js';
import { todayId, isWeekend } from '../../lib/date.js';

export const config = { maxDuration: 300 };

// Plný sběr menu — spouští ho Vercel podle rozvrhu ve vercel.json.
export default async function handler(req, res) {
  if (!isCron(req)) return res.status(401).json({ error: 'Unauthorized' });
  const kv = getRedis();
  if (!kv) return res.status(500).json({ error: 'Databáze není nastavená' });
  try {
    const { data, problems, withMenu } = await runScrape(kv);
    await pruneLog(kv);
    // Když v pracovní den nemá nic ANI JEDEN podnik, je rozbitý sběr, ne shoda náhod.
    // Chybový stav je na Vercelu vidět, tiché "ok" by zapadlo.
    const broken = !isWeekend(todayId()) && problems.length === data.restaurants.length;
    res.status(broken ? 500 : 200).json({ ok: !broken, date: data.date, withMenu, problems });
  } catch (err) {
    console.error('Sběr selhal:', err);
    res.status(500).json({ error: 'Sběr selhal' });
  }
}
