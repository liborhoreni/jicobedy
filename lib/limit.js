import { isSettled } from './menu.js';
import { czDate } from './date.js';

// Kolikrát smí otevřená stránka spustit hledání chybějícího menu (pravidelný sběr z vercel.json se nepočítá).
// Den a déle bez menu i bez zprávy o zavření = už jen jeden pokus denně.
export const MISSING_KEY = 'bez-menu'; // { id podniku: první pracovní den bez menu }

const FROM_HOUR = 9, TO_HOUR = 14; // dřív restaurace menu teprve píšou, později už se nevaří
const LONG_FROM_HOUR = 11;
const MORNING_HOUR = 8;

// { counter, max, wait } = čím se pokusy počítají, nejvýš kolik za den a sekundy mezi nimi, nebo { skip: důvod }.
// Pokusy o celý dnešek mají vlastní počítadlo, ať neuberou z poledního hledání jednotlivých podniků.
export function refreshPlan(current, missingSince, today, hour) {
  const noToday = current?.date !== czDate(today) || !current.restaurants?.length;
  // V noci se nehledá: menu ještě není a ranní sběr (6:00, v létě 7:00) si ho vezme sám.
  if (noToday && hour < MORNING_HOUR) return { skip: 'noc' };
  // Dnešní data vůbec nejsou (ranní sběr selhal): zkouší se po zbytek dne.
  if (noToday) return { counter: 'dnesek', max: 4, wait: 30 * 60 };
  const missing = current.restaurants.filter(r => !isSettled(r));
  if (!missing.length) return { skip: 'up-to-date' };
  const long = missing.every(r => missingSince?.[r.id] < today);
  if (hour < (long ? LONG_FROM_HOUR : FROM_HOUR) || hour >= TO_HOUR) return { skip: 'mimo-hodiny' };
  // Hodinový odstup, aby pokusy nedošly dřív, než podniky kolem poledne menu dopíšou.
  return { counter: 'podniky', max: long ? 1 : 4, wait: 60 * 60 };
}

// Kdo je bez menu ode dneška a kdo už déle.
export const updateMissing = (before, restaurants, today) => Object.fromEntries(
  restaurants.filter(r => !isSettled(r)).map(r => [r.id, before?.[r.id] || today]));
