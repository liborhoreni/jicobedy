import { getRedis } from '../../lib/kv.js';
import { visitorId, visitorState, setNote } from '../../lib/visitor.js';
import { fromOurPage } from '../../lib/http.js';

// Je tenhle prohlížeč zablokovaný? Čeká na něj vzkaz? POST = vzkaz přečten.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const kv = getRedis();
    const id = visitorId(req);
    if (req.method === 'POST') {
      if (!fromOurPage(req)) return res.status(403).end();
      if (id) await setNote(kv, id, null);
      return res.json({ ok: true });
    }
    const { blockedUntil, note } = await visitorState(kv, id);
    res.json({ blockedUntil, note });
  } catch (err) {
    console.error('Stav hosta nejde načíst:', err);
    res.status(503).json({ error: 'Nejde načíst' });
  }
}
