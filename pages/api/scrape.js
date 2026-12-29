import { getRedis } from '../../lib/kv.js';
import { runScrape } from '../../lib/collect.js';
import { pruneLog } from '../../lib/advice-log.js';
import { isAlertTime, reportProblems, crashAlert, sendAlert } from '../../lib/alert.js';
import { isCron } from '../../lib/http.js';
import { todayId, isWeekend } from '../../lib/date.js';

export const config = { maxDuration: 300 };

// Vercel zaseknutý sběr po 300 s utne bez varování; tohle nechá čas poslat e-mail (nejvýš 20 s).
// Pomalý, ale zdravý sběr smí trvat přes 260 s, proto se zkracuje co nejméně a jen když se hlídá.
function withDeadline(promise, ms) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Sběr trval moc dlouho')), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// Vercel umí tentýž rozvrh výjimečně spustit dvakrát; druhý běh už stejný e-mail neposílá.
// Když nejede databáze, e-mail odejde i tak, právě o tom má dát vědět.
async function claimAlert(day) {
  try {
    const kv = getRedis();
    return !kv || await kv.set(`hlidac:${day}`, '1', { nx: true, ex: 3600 }) === 'OK';
  } catch {
    return true;
  }
}

// Plný sběr menu — spouští ho Vercel podle rozvrhu ve vercel.json.
export default async function handler(req, res) {
  if (!isCron(req)) return res.status(401).json({ error: 'Unauthorized' });
  const day = todayId();
  let result = null;
  let error = null;
  try {
    const kv = getRedis();
    if (!kv) throw new Error('Databáze není nastavená');
    const scrape = runScrape(kv);
    result = await (isAlertTime(day) ? withDeadline(scrape, 275000) : scrape);
    await pruneLog(kv).catch(e => console.error('Promazání záznamů selhalo:', e.message));
  } catch (e) {
    error = e.message;
    console.error('Sběr selhal:', e);
  }

  let alertFailed = false;
  if (isAlertTime(day)) {
    try {
      if (await claimAlert(day)) {
        await (result ? reportProblems(getRedis(), result.data.restaurants, day, result.notes) : sendAlert(crashAlert(error)));
      }
    } catch (e) {
      alertFailed = true;
      await getRedis()?.del(`hlidac:${day}`).catch(() => {}); // neodeslaný e-mail smí další běh zkusit znovu
      console.error('Upozornění se neodeslalo:', e.message);
    }
  }

  if (!result) return res.status(500).json({ error: 'Sběr selhal' });
  const { data, problems, withMenu } = result;
  // Když v pracovní den nemá nic ANI JEDEN podnik, je rozbitý sběr, ne shoda náhod.
  // Chybový stav je na Vercelu vidět, tiché "ok" by zapadlo.
  const broken = !isWeekend(day) && problems.length === data.restaurants.length;
  res.status(broken || alertFailed ? 500 : 200).json({ ok: !broken && !alertFailed, date: data.date, withMenu, problems });
}
