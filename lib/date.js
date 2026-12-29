// Vercel běží v UTC — všechna "dnešní" data musí vycházet z pražského času.
// Dny se v celé aplikaci zapisují jako "2026-12-28", takže se dají porovnávat jako text.

export function pragueNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Prague' }));
}

const pad = (n) => String(n).padStart(2, '0');
const toId = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const fromId = (id) => new Date(`${id}T12:00:00Z`);

export function todayId() {
  const d = pragueNow();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Sekundy do pražské půlnoci (nejméně 1).
export function secondsToMidnight(now = pragueNow()) {
  return Math.max(1, 86400 - (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()));
}

export function isDayId(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
    && !Number.isNaN(fromId(s).getTime()) && toId(fromId(s)) === s;
}

export function addDays(id, n) {
  const d = fromId(id);
  d.setUTCDate(d.getUTCDate() + n);
  return toId(d);
}

// 0 = neděle … 6 = sobota
export const weekdayOf = (id) => fromId(id).getUTCDay();
export const mondayOf = (id) => addDays(id, -((weekdayOf(id) + 6) % 7));
export const isWeekend = (id) => weekdayOf(id) === 0 || weekdayOf(id) === 6;

// "2026-12-28" → "28. 12. 2026" (v tomhle tvaru datum čeká stránka)
export function czDate(id, withYear = true) {
  const [y, m, d] = id.split('-').map(Number);
  return withYear ? `${d}. ${m}. ${y}` : `${d}. ${m}.`;
}

// Den a měsíc bez roku → nejbližší takové datum k `today` (ošetří přelom roku).
export function nearestDay(day, month, today) {
  const year = Number(today.slice(0, 4));
  const candidates = [year - 1, year, year + 1]
    .map(y => `${y}-${pad(month)}-${pad(day)}`)
    .filter(isDayId);
  const dist = (id) => Math.abs(fromId(id) - fromId(today));
  return candidates.sort((a, b) => dist(a) - dist(b))[0] || null;
}

const HOLIDAYS = {
  '01-01': 'Nový rok', '05-01': 'Svátek práce', '05-08': 'Den vítězství',
  '07-05': 'svátek Cyrila a Metoděje', '07-06': 'svátek Jana Husa', '09-28': 'Den české státnosti',
  '10-28': 'Den vzniku Československa', '11-17': 'Den boje za svobodu a demokracii',
  '12-24': 'Štědrý den', '12-25': '1. svátek vánoční', '12-26': '2. svátek vánoční',
};

function easterSunday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return `${y}-${pad(month)}-${pad(((h + l - 7 * m + 114) % 31) + 1)}`;
}

// Název státního svátku, nebo null.
export function holidayName(id) {
  const fixed = HOLIDAYS[id.slice(5)];
  if (fixed) return fixed;
  const easter = easterSunday(Number(id.slice(0, 4)));
  if (id === addDays(easter, -2)) return 'Velký pátek';
  if (id === addDays(easter, 1)) return 'Velikonoční pondělí';
  return null;
}

export const isWorkday = (id) => !isWeekend(id) && !holidayName(id);

export function nextWorkday(id) {
  let d = id;
  do { d = addDays(d, 1); } while (!isWorkday(d));
  return d;
}
