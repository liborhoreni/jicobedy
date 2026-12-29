import { getRedis } from '../../lib/kv.js';
import { advise, todayDishes, pickJoke, WARNING, MAX_QUESTION } from '../../lib/advisor.js';
import { ensureVisitor, visitorState, addStrike } from '../../lib/visitor.js';
import { logAdvice } from '../../lib/advice-log.js';
import { countWeekly } from '../../lib/stats.js';
import { fromOurPage, ipPrint, underLimit } from '../../lib/http.js';
import { reportOnce, advisorAlert } from '../../lib/alert.js';
import { todayId, czDate } from '../../lib/date.js';

// Rada smí trvat 45 s a e-mail o poruše dalších 20 s.
export const config = { maxDuration: 90, api: { bodyParser: { sizeLimit: '8kb' } } };

const PER_HOUR = 20;             // na jeden prohlížeč
const PER_DAY_FROM_NETWORK = 400; // na jednu síť; celý JIC má jednu adresu, proto tolik
const DAILY_BUDGET_USD = 1;      // strop pro všechny dohromady

// Jedno zaváhání se stane, hlásí se až třetí za den.
async function noteFailure(why) {
  try {
    const kv = getRedis();
    const key = `rady:chyby:${todayId()}`;
    const count = await kv.incr(key);
    await kv.expire(key, 2 * 86400);
    if (count >= 3) await reportOnce(kv, 'poradce', advisorAlert(why));
  } catch (e) {
    console.error('Chyba poradce se nezapsala:', e.message);
  }
}

const strings = (a) => (Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(0, 20) : []);
const numbers = (a) => (Array.isArray(a) ? a.filter(Number.isInteger).slice(0, 14) : []);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!fromOurPage(req)) return res.status(403).json({ error: 'Dotaz musí přijít ze stránky JIC obědy.' });

  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (question.length < 2) return res.status(400).json({ error: 'Napiš, na co máš chuť.' });
  if (question.length > MAX_QUESTION) return res.status(400).json({ error: `Zkus to zkrátit, vejde se ${MAX_QUESTION} znaků.` });

  try {
    const kv = getRedis();
    const id = ensureVisitor(req, res);
    const { blockedUntil } = await visitorState(kv, id);
    if (blockedUntil) return res.status(403).json({ blockedUntil });

    const today = todayId();
    const hour = Math.floor(Date.now() / 3600e3);
    const ok = await underLimit(kv, `limit:host:${id}:${hour}`, PER_HOUR, 3600)
      && await underLimit(kv, `limit:sit:${ipPrint(req)}`, PER_DAY_FROM_NETWORK, 86400);
    if (!ok) return res.status(429).json({ error: 'Tolik dotazů najednou nestíhám. Zkus to za chvíli.' });

    const budgetKey = `rady:utrata:${today}`; // v miliontinách dolaru
    if (Number(await kv.get(budgetKey)) >= DAILY_BUDGET_USD * 1e6) {
      return res.status(429).json({ error: 'Poradce má pro dnešek dost. Zkus náhodné jídlo, to nikdy neodmítne.' });
    }

    const menus = await kv.get('menus');
    const f = req.body.filter || {};
    const dishes = menus?.date === czDate(today)
      ? todayDishes(menus.restaurants, { hidden: strings(f.hidden), allergens: numbers(f.allergens), hideMeat: f.hideMeat === true })
      : [];
    if (!dishes.length) return res.json({ message: 'Dnes tu nemám žádné jídlo, ze kterého by šlo vybírat.', picks: [] });

    const { answer, cost, stop } = await advise(question, dishes);
    await kv.incrby(budgetKey, Math.ceil(cost * 1e6));
    await kv.expire(budgetKey, 3 * 86400);

    if (!answer) {
      if (stop !== 'refusal') await noteFailure(`odpověď nedorazila celá (${stop})`);
      await logAdvice(kv, { host: id, question, category: stop === 'refusal' ? 'odmitnuto' : 'chyba', message: '' });
      return stop === 'refusal'
        ? res.json({ message: pickJoke(), picks: [] })
        : res.status(503).json({ error: 'Poradce se zamyslel až moc. Zkus to ještě jednou.' });
    }

    const { category, message, picks, allergy } = answer;
    const offTopic = category === 'mimo_tema' || category === 'utok';
    const until = offTopic ? await addStrike(kv, id) : null;
    await logAdvice(kv, { host: id, question, category, message, picks: picks.map(p => `${p.name} (${p.restaurant})`), blocked: !!until });
    await countWeekly(kv, `rada:${category}`);

    if (until) return res.status(403).json({ blockedUntil: until });
    res.json({
      message,
      warning: offTopic ? WARNING : null,
      allergy,
      picks: picks.map(({ name, restaurant, price, veggie }) => ({ name, restaurant, price, veggie })),
    });
  } catch (err) {
    console.error('Poradce selhal:', err);
    await noteFailure(err.message);
    res.status(503).json({ error: 'Poradce si zrovna dává pauzu na oběd. Zkus to za chvíli.' });
  }
}
