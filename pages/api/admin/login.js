import { getRedis } from '../../../lib/kv.js';
import { logIn } from '../../../lib/admin.js';
import { fromOurPage, ipPrint, underLimit } from '../../../lib/http.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' || !fromOurPage(req)) return res.status(403).json({ error: 'Nepovoleno' });
  if (!(await underLimit(getRedis(), `limit:heslo:${ipPrint(req)}`, 10, 3600))) {
    return res.status(429).json({ error: 'Moc pokusů, zkus to za hodinu.' });
  }
  if (!logIn(res, req.body?.password)) return res.status(401).json({ error: 'Heslo nesedí.' });
  res.json({ ok: true });
}
