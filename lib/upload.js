import { readMenu, pickDay } from './reader.js';
import { addDays } from './date.js';
import { isOpenEnded } from './closure.js';

// Fotka menu nebo oznámení o zavření nahraná v redakci. Použije se přednostně před všemi zdroji.
// Fotky Kanclu nemají datum, týden proto vybírá redakce (`monday`).
const keyOf = (id) => `rucne:${id}`;
const KEEP = 6;

export async function saveUpload(kv, { id, name }, photo, monday) {
  const friday = addDays(monday, 4);
  // Rozmazanou fotku vidí redakce hned při nahrání, do upozornění nepatří.
  const reading = await readMenu(kv, photo, { restaurant: name, today: monday, note: `Týden od ${monday} do ${friday}`, watch: false });
  if (!reading) return null;
  const c = reading.closure;
  const dated = !!c && !!(c.from || c.to || c.reopen);
  const closedDays = reading.days.some(d => d.closed);
  const hasFood = [...reading.days, reading.week].some(p => p.soups.length || p.meals.length);
  // Oznámení o zavření bez data platí pro týden vybraný v redakci.
  const wholeWeek = !hasFood && !dated && !closedDays && reading.kind === 'zavreno';
  if (!hasFood && !dated && !closedDays && !wholeWeek) return null;
  const saved = hasFood ? { ...reading, from: monday, to: friday } : { ...reading, from: null, to: null };
  if (wholeWeek) saved.closure = { type: 'zavreno', reason: null, ...c, from: monday, to: friday };
  const older = (await kv.get(keyOf(id))) || [];
  // Tatáž fotka nahraná podruhé se nezdvojí, jinak by ji „Zrušit" odebralo jen napůl.
  const others = older.filter(r => JSON.stringify(r) !== JSON.stringify(saved));
  await kv.set(keyOf(id), [saved, ...others].slice(0, KEEP), { ex: 60 * 24 * 3600 });
  return saved;
}

// Vrací zrušenou fotku (přečtenou), nebo null.
export async function dropUpload(kv, id) {
  const [dropped = null, ...rest] = (await kv.get(keyOf(id))) || [];
  await kv.set(keyOf(id), rest, { ex: 60 * 24 * 3600 });
  return dropped;
}

// Co z nahraných fotek platí v daný den; novější má přednost.
export async function fromUpload(kv, id, day) {
  let newestMenu = null; // začátek novějšího menu: zavření bez konce platí jen do něj
  for (const reading of (await kv.get(keyOf(id))) || []) {
    const got = pickDay(reading, day);
    if (!got.menu && isOpenEnded(got.closure) && got.closure.from < day && newestMenu > got.closure.from) continue;
    if (got.menu || got.closure) return got;
    if (reading.from && reading.from <= day && !(newestMenu > reading.from)) newestMenu = reading.from;
  }
  return { menu: null, closure: null };
}
