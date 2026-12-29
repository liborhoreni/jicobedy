import RESTAURANTS from './restaurants.js';
import { todayId, czDate, isWeekend, isDayId, secondsToMidnight } from './date.js';
import { updateMissing, MISSING_KEY } from './limit.js';
import { hasMenuData, isSettled } from './menu.js';
import { closureCovers, describeClosure, holidayClosure, isOpenEnded } from './closure.js';
import { plain, isBetterMenu } from './text.js';
import { markVeggie } from './veggie.js';
import { fromMenicka } from './sources/menicka.js';
import { fromLepsimenu } from './sources/lepsimenu.js';
import { fromBistro22 } from './sources/bistro22.js';
import { fromCookpoint } from './sources/cookpoint.js';
import { fromJeanPauls } from './sources/jeanpauls.js';
import { fromQwertyWeb } from './sources/qwerty.js';
import { fromUpload } from './upload.js';
import { fromFacebook } from './sources/facebook.js';

// Zdroje se zkouší v pořadí, první menu s alergeny vyhrává; když je neuvádí žádný zdroj, první menu.
// Zavření se bere, jen když menu nikde není.
export async function firstOf(name, sources) {
  let plainMenu = null;
  let closure = null;
  let error = null;
  for (const source of sources) {
    try {
      const got = await source();
      if (got.menu && isBetterMenu(got.menu, plainMenu?.menu)) return got;
      if (got.menu) plainMenu ||= got;
      closure ||= got.closure;
    } catch (e) {
      error = e;
      console.error(`${name}: ${e.message}`);
    }
  }
  // Lepší zdroj měl výpadek: menu je, ale v redakci má být vidět, proč je bez alergenů.
  if (plainMenu) return error ? { ...plainMenu, warning: error.message } : plainMenu;
  if (!closure && error) throw error;
  return { menu: null, closure };
}

// Když podnik na svém webu nemá menu ani zprávu o zavření, zkusí se ještě jeho Facebook.
// `error` u výsledku ze zálohy = web podniku měl výpadek.
export async function orElse(name, main, backup) {
  let failure = null;
  let got = { menu: null, closure: null };
  try {
    got = await main();
    if (got.menu || got.closure) return got;
  } catch (e) {
    console.error(`${name}: ${e.message}`);
    failure = e;
  }
  try {
    const found = await backup();
    if (found.menu || found.closure) return failure ? { ...found, error: failure.message } : found;
  } catch (e) {
    console.error(`${name}: ${e.message}`);
  }
  if (failure) throw failure;
  return got;
}

// Alergeny, které stejné jídlo dnes už mělo, nesmí zmizet, když je pozdější (záložní) zdroj neuvádí.
export function keepAllergens(menu, before) {
  const known = new Map(Object.values(before || {}).flat().filter(i => i.allergens).map(i => [plain(i.name), i.allergens]));
  for (const item of Object.values(menu || {}).flat()) item.allergens ||= known.get(plain(item.name)) || '';
}

const KANCL_VANOCE = { type: 'dovolena', reason: 'vanoce', from: '2026-12-21', to: '2027-01-01', reopen: null };

const SOURCES = {
  8518: async (kv, day, isTest, started = Date.now()) => {
    const uploaded = await fromUpload(kv, 'kancl', day);
    // Zavření nahrané v redakci platí, i když jinde ještě visí menu. Bez konce jen první den, pak už menu odjinud může být novější.
    const c = uploaded.menu ? null : uploaded.closure;
    if (c && (!isOpenEnded(c) || c.from === day)) return uploaded;
    return firstOf('Kancl Bistro', [
      () => uploaded,
      () => fromFacebook(kv, { id: 'kancl', name: 'Kancl Bistro', page: 'https://www.facebook.com/p/KANCL-bistro-100089043302243/', paid: true }, day, started),
      () => fromMenicka('https://www.menicka.cz/8518-kancl-bistro.html', day),
      () => fromLepsimenu('kancl-bistro', day),
      // Oznámení z Facebooku přepsané ručně 28. 12. 2026, protože Apify má do 16. 1. vyčerpaný limit. Po 1. 1. 2027 smazat.
      async () => ({ menu: null, closure: closureCovers(KANCL_VANOCE, day) ? KANCL_VANOCE : null }),
    ]);
  },
  4931: (kv, day, isTest, started = Date.now()) => orElse('Jídelna CEITEC',
    () => fromCookpoint(kv, day, isTest),
    () => fromFacebook(kv, { id: 'ceitec', name: 'Jídelna CEITEC', page: 'https://www.facebook.com/jidelnaceitec' }, day, started)),
  bistro22: (kv, day, isTest, started = Date.now()) => orElse('Bistro 22',
    () => fromBistro22(day),
    () => fromFacebook(kv, { id: 'bistro22', name: 'Bistro 22', page: 'https://www.facebook.com/Bistro22Brno', paid: true }, day, started)),
  qwerty: (kv, day, isTest, started = Date.now()) => firstOf('QWERTY', [
    () => fromQwertyWeb(kv, day, started),
    () => fromFacebook(kv, { id: 'qwerty', name: 'QWERTY', page: 'https://www.facebook.com/QwertyRestaurant/' }, day, started),
    () => fromLepsimenu('qwerty', day),
  ]),
  3884: (kv, day) => fromJeanPauls(kv, day),
};

async function collectOne(kv, r, day, isTest, before) {
  let got = { menu: null, closure: null };
  let error = null;
  try {
    got = await SOURCES[r.id](kv, day, isTest);
    // Totéž, když při výpadku odpověděla jen záloha nebo zpráva na stránce: dnešní menu má přednost.
    if (got.error && hasMenuData(before)) return { ...before, error: got.error };
  } catch (e) {
    error = e.message;
    console.error(`${r.name}: ${e.message}`);
    // Výpadek webu nesmí smazat menu, které už dnes jednou správně bylo.
    if (before && isSettled(before)) return { ...before, error };
  }
  // Nepřečtený dokument chybu nehlásí, jen nic nevrátí — ani ten nesmí smazat dnešní menu.
  if (!got.menu && !got.closure && (hasMenuData(before) || (before?.standingCount > 0 && !got.standing?.length))) return before;
  keepAllergens(got.menu, before?.menu);
  // "Zavřeno" smí být na stránce, jen když to platí dnes a menu nikde není.
  const closed = !got.menu && got.closure && closureCovers(got.closure, day) ? describeClosure(got.closure) : null;
  const holiday = got.menu ? null : holidayClosure(day);
  // Zavřeno bez důvodu o státním svátku: důvod je svátek.
  if (closed && !closed.reason && holiday) Object.assign(closed, { type: holiday.type, reason: holiday.reason });
  const standing = got.standing || [];
  return {
    id: r.id, name: r.name, slug: r.slug, logo: r.logo, sourceUrl: r.sourceUrl,
    menu: got.menu,
    closure: closed || holiday,
    standing,
    standingCount: standing.length,
    standingUrl: got.standingUrl || null,
    error: error || got.error || null,
    warning: got.warning || null,
    scrapedAt: new Date().toISOString(),
  };
}

// Menu se o půlnoci samo smaže: raději žádné než včerejší. Sběr, který půlnoc přetáhl, už se neukládá.
async function saveMenus(kv, data) {
  if (data.date === czDate(todayId())) await kv.set('menus', data, { ex: secondsToMidnight() });
}

// Zapomene, co dnes stránka u podniku ukazuje. Bez toho by se zrušená fotka držela jako "dnešní menu".
export async function forgetToday(kv, id) {
  const data = await kv.get('menus');
  if (data?.date !== czDate(todayId())) return;
  await saveMenus(kv, { ...data, restaurants: data.restaurants.map(r => (r.id === id ? { ...r, menu: null, closure: null } : r)) });
}

// `testDay` = zkouška s jiným datem; nic neukládá do toho, co vidí lidé.
export async function runScrape(kv, testDay = null) {
  if (testDay && !isDayId(testDay)) throw new Error('Datum musí být ve tvaru RRRR-MM-DD');
  const day = testDay || todayId();
  const previous = testDay ? null : await kv.get('menus');
  const sameDay = previous?.date === czDate(day) ? previous.restaurants : [];

  // Počítá se jen to, co nejde přečíst teď; dokument, který restaurace mezitím vyměnila, už ne.
  await Promise.all(RESTAURANTS.map(r => kv.del(`necitelne:${r.name}`)));
  const restaurants = await Promise.all(RESTAURANTS.map(r =>
    collectOne(kv, r, day, !!testDay, sameDay.find(p => p.id === r.id))));

  for (const r of restaurants) r.unreadable = (await kv.hlen(`necitelne:${r.name}`)) > 0;

  const notes = [];
  try {
    await markVeggie(restaurants.flatMap(r => [...Object.values(r.menu || {}).flat(), ...(r.standing || [])]), kv);
  } catch (e) {
    console.error('Rozpoznání vegetariánských jídel selhalo:', e.message);
    notes.push('Nepodařilo se rozpoznat jídla bez masa, filtr na stránce je může skrývat.');
  }

  const data = { date: czDate(day), scrapedAt: new Date().toISOString(), restaurants };
  const problems = isWeekend(day) ? [] : restaurants.filter(r => !isSettled(r)).map(r => r.name);
  if (!testDay) {
    await saveMenus(kv, data);
    if (!isWeekend(day)) await kv.set(MISSING_KEY, updateMissing(await kv.get(MISSING_KEY), restaurants, day));
    // Stopa po tichém selhání: jinak by zůstala stará data a nikdo by nevěděl proč.
    await kv.set('scrape:health', { date: data.date, scrapedAt: data.scrapedAt, problems, ok: !problems.length });
  }
  if (problems.length) console.error('Sběr skončil bez menu u:', problems.join(', '));
  return { data, problems, notes, withMenu: restaurants.filter(hasMenuData).length };
}
