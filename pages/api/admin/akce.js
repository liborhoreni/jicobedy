import { getRedis } from '../../../lib/kv.js';
import { isAdmin } from '../../../lib/admin.js';
import { fromOurPage } from '../../../lib/http.js';
import { sendAlert } from '../../../lib/alert.js';
import { isVisitorId, setNote, block, unblock } from '../../../lib/visitor.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' || !fromOurPage(req)) return res.status(403).json({ error: 'Nepovoleno' });
  if (!isAdmin(req)) return res.status(401).json({ error: 'Přihlas se' });
  const { host, action, note } = req.body || {};
  if (action === 'zkusebni-email') {
    try {
      await sendAlert({ subject: 'JIC obědy: zkušební e-mail', lines: ['Upozornění na chybějící menu funguje.'] }, `zkouska-${Date.now()}`);
      return res.json({ ok: true });
    } catch (e) {
      return res.status(502).json({ error: e.message });
    }
  }
  if (!isVisitorId(host)) return res.status(400).json({ error: 'Neznámý host' });
  const kv = getRedis();
  if (action === 'vzkaz') {
    if (typeof note !== 'string' || note.length > 300) return res.status(400).json({ error: 'Vzkaz může mít nejvýš 300 znaků.' });
    await setNote(kv, host, note.trim());
  } else if (action === 'zablokovat') await block(kv, host);
  else if (action === 'odblokovat') await unblock(kv, host);
  else return res.status(400).json({ error: 'Neznámá akce' });
  res.json({ ok: true });
}
