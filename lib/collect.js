import RESTAURANTS from './restaurants.js';
import { todayId, czDate, isWeekend, isDayId } from './date.js';
import { hasMenuData, isSettled } from './menu.js';
import { closureCovers, describeClosure, holidayClosure } from './closure.js';
import { markVeggie } from './veggie.js';
import { fromMenicka } from './sources/menicka.js';
import { fromLepsimenu } from './sources/lepsimenu.js';
import { fromBistro22 } from './sources/bistro22.js';
import { fromCookpoint } from './sources/cookpoint.js';
import { fromJeanPauls } from './sources/jeanpauls.js';
import { fromFacebook } from './sources/facebook.js';

// Zdroje se zkouší v pořadí, první menu vyhrává. Zavření se bere, jen když menu nikde není.
async function firstOf(name, sources) {
  let closure = null;
  let error = null;
  for (const source of sources) {
    try {
      const got = await source();
      if (got.menu) return got;
      closure ||= got.closure;
    } catch (e) {
      error = e;
      console.error(`${name}: ${e.message}`);
    }
  }
  if (!closure && error) throw error;
  return { menu: null, closure };
}

// Celý jídelníček na týden bez dnů (Kancl) se ukazuje jako denní menu, jako dosud.
const weekAsDaily = ({ menu, closure }) => ({
  menu: menu && { soups: menu.soups, meals: [...menu.weekly, ...menu.meals], weekly: [] }, closure,
});

const SOURCES = {
  8518: (kv, day) => firstOf('Kancl Bistro', [
    async () => weekAsDaily(await fromFacebook(kv, '8518', day)),
    () => fromMenicka('https://www.menicka.cz/8518-kancl-bistro.html', day),
    () => fromLepsimenu('kancl-bistro', day),
  ]),
  4931: (kv, day, isTest) => fromCookpoint(kv, day, isTest),
  bistro22: (kv, day) => fromBistro22(day),
  qwerty: (kv, day) => firstOf('QWERTY', [
    () => fromFacebook(kv, 'qwerty', day),
    () => fromLepsimenu('qwerty', day),
  ]),
  3884: (kv, day) => fromJeanPauls(kv, day),
};

async function collectOne(kv, r, day, isTest, before) {
  let got = { menu: null, closure: null };
  let error = null;
  try {
    got = await SOURCES[r.id](kv, day, isTest);
  } catch (e) {
    error = e.message;
    console.error(`${r.name}: ${e.message}`);
    // Výpadek webu nesmí smazat menu, které už dnes jednou správně bylo.
    if (before && isSettled(before)) return { ...before, error };
  }
  // Nepřečtený dokument chybu nehlásí, jen nic nevrátí — ani ten nesmí smazat dnešní menu.
  if (!got.menu && !got.closure && (hasMenuData(before) || (before?.standingCount > 0 && !got.standing?.length))) return before;
  // "Zavřeno" smí být na stránce, jen když to platí dnes a menu nikde není.
  const closed = !got.menu && got.closure && closureCovers(got.closure, day) ? describeClosure(got.closure) : null;
  const standing = got.standing || [];
  return {
    id: r.id, name: r.name, slug: r.slug, logo: r.logo, sourceUrl: r.sourceUrl,
    menu: got.menu,
    closure: closed || (got.menu ? null : holidayClosure(day)),
    standing,
    standingCount: standing.length,
    standingUrl: got.standingUrl || null,
    error,
    scrapedAt: new Date().toISOString(),
  };
}

// `testDay` = zkouška s jiným datem; nic neukládá do toho, co vidí lidé.
export async function runScrape(kv, testDay = null) {
  if (testDay && !isDayId(testDay)) throw new Error('Datum musí být ve tvaru RRRR-MM-DD');
  const day = testDay || todayId();
  const previous = testDay ? null : await kv.get('menus');
  const sameDay = previous?.date === czDate(day) ? previous.restaurants : [];

  const restaurants = await Promise.all(RESTAURANTS.map(r =>
    collectOne(kv, r, day, !!testDay, sameDay.find(p => p.id === r.id))));

  try {
    await markVeggie(restaurants.flatMap(r => [...Object.values(r.menu || {}).flat(), ...(r.standing || [])]), kv);
  } catch (e) {
    console.error('Rozpoznání vegetariánských jídel selhalo:', e.message);
  }

  const data = { date: czDate(day), scrapedAt: new Date().toISOString(), restaurants };
  const problems = isWeekend(day) ? [] : restaurants.filter(r => !isSettled(r)).map(r => r.name);
  if (!testDay) {
    await kv.set('menus', data);
    // Stopa po tichém selhání: jinak by zůstala stará data a nikdo by nevěděl proč.
    await kv.set('scrape:health', { date: data.date, scrapedAt: data.scrapedAt, problems, ok: !problems.length });
  }
  if (problems.length) console.error('Sběr skončil bez menu u:', problems.join(', '));
  return { data, problems, withMenu: restaurants.filter(hasMenuData).length };
}
