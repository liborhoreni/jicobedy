import { getRedis } from '../../../lib/kv.js';
import { isAdmin } from '../../../lib/admin.js';
import { fromOurPage } from '../../../lib/http.js';
import { saveUpload, dropUpload, fromUpload } from '../../../lib/upload.js';
import { runScrape, forgetToday } from '../../../lib/collect.js';
import { pickDay } from '../../../lib/reader.js';
import { isDayId, mondayOf, addDays, todayId, isWeekend } from '../../../lib/date.js';

export const config = { maxDuration: 300, api: { bodyParser: { sizeLimit: '4mb' } } };

const KANCL = { id: 'kancl', name: 'Kancl Bistro' };
const RESTAURANT_ID = '8518';
const LIMIT_MS = 285 * 1000; // Vercel utne požadavek po 300 s i s odpovědí

// Fotka už je uložená (nebo zrušená), proto potíž sběru není chyba nahrání. Vrací, jestli se stránka obnovila.
async function refreshPage(kv, started) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Sběr se nestihl')), Math.max(0, LIMIT_MS - (Date.now() - started)));
  });
  try {
    await Promise.race([runScrape(kv), late]);
    return true;
  } catch (e) {
    console.error('Obnovení stránky po změně fotky selhalo:', e);
    return false;
  } finally { clearTimeout(timer); }
}

// Nahrání fotky s menu Kanclu z redakce: { photo: base64, monday } nebo { undo: true }.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' || !fromOurPage(req)) return res.status(403).json({ error: 'Nepovoleno' });
  if (!isAdmin(req)) return res.status(401).json({ error: 'Přihlas se' });
  const { photo, monday, undo } = req.body || {};
  const kv = getRedis();
  const today = todayId();
  const started = Date.now();
  try {
    let saved = null;
    let now;
    if (undo) {
      now = pickDay(await dropUpload(kv, KANCL.id), today);
      if (now.menu || now.closure) await forgetToday(kv, RESTAURANT_ID);
    } else {
      const thisWeek = mondayOf(today);
      if (typeof photo !== 'string' || !isDayId(monday) || ![thisWeek, addDays(thisWeek, 7)].includes(monday)) {
        return res.status(400).json({ error: 'Chybí fotka nebo týden.' });
      }
      saved = await saveUpload(kv, KANCL, Buffer.from(photo, 'base64'), monday);
      if (!saved) return res.status(422).json({ error: 'Z fotky se nepodařilo přečíst menu ani zavření. Zkus větší nebo ostřejší.' });
      now = await fromUpload(kv, KANCL.id, today);
    }
    // Na stránku se propíše hned, jen když se týká dneška; jinak si ho vezme ranní sběr.
    const refreshed = isWeekend(today) || !(now.menu || now.closure) || await refreshPage(kv, started);
    res.json({ ok: true, saved, refreshed });
  } catch (e) {
    console.error('Nahrání fotky selhalo:', e);
    res.status(500).json({ error: 'Nahrání se nepovedlo, zkus to znovu.' });
  }
}
