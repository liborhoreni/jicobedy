import { nearestDay, czDate, holidayName, addDays } from './date.js';

// Rozpoznání "zavřeno / dovolená" v textu z webu restaurace a jednotná hláška pro stránku.

const CLOSED_RE = /zav[řr]en|dovolen|neva[řr][íi]me|celozávodní|otev[íiř][a-zíáě]*\s+(?:až\s+)?(?:od\s+)?\d{1,2}\s*\.\s*\d{1,2}/i;

export const looksClosed = (s) => CLOSED_RE.test(s || '');

const DAY = String.raw`(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?(?:\s*20\d\d)?`;

// "Zavřeno - otevírame 4.1.2027", "od 21. 12. do 3. 1. bude zavřeno" →
// { type, from, to, reopen } (dny jako "2027-01-04", neznámé null), nebo null.
export function detectClosure(raw, today) {
  const s = (raw || '').replace(/\s+/g, ' ');
  if (!looksClosed(s)) return null;
  const day = (m, i = 1) => (m ? nearestDay(Number(m[i]), Number(m[i + 1]), today) : null);

  const range = s.match(new RegExp(`${DAY}\\s*(?:do|až|-|–|—)\\s*${DAY}`, 'i'));
  // "24.–26. 12." má měsíc jen jednou
  const short = !range && s.match(new RegExp(`\\b(\\d{1,2})\\s*\\.?\\s*(?:do|až|-|–|—)\\s*${DAY}`, 'i'));
  const until = s.match(new RegExp(`\\bdo\\s+(?:[a-zěščřžýáíéúů]+\\s+)?${DAY}`, 'i'));
  const reopen = s.match(new RegExp(`(?:otev[íiř]|opět|znovu|zase|těšit)\\D{0,60}?${DAY}`, 'i'));
  let from = day(range), to = range ? day(range, 3) : day(until);
  if (short) {
    from = nearestDay(Number(short[1]), Number(short[3]), today);
    to = day(short, 2);
    if (from > to) from = null;
  } else if (!range && !until && !reopen) {
    const since = s.match(new RegExp(`\\bod\\s+(?:[a-zěščřžýáíéúů]+\\s+)?${DAY}`, 'i'));
    if (since) from = day(since);
    else {
      // "Zavřeno 24. 12." platí jen ten den, ne napořád.
      const days = [...s.matchAll(new RegExp(DAY, 'g'))].map(m => day(m)).filter(Boolean);
      from = to = days.includes(today) ? today : days[0] || null;
    }
  }
  return {
    type: /dovolen|prázdnin|vánoč|svátk|svátc/i.test(s) ? 'dovolena' : 'zavreno',
    from, to, reopen: day(reopen),
  };
}

export function closureCovers(c, day) {
  if (!c) return false;
  if (c.from && day < c.from) return false;
  if (c.to && day > c.to) return false;
  if (c.reopen && day >= c.reopen) return false;
  return true;
}

// To, co se ukáže u podniku: { type, title, text }.
export function describeClosure(c) {
  const title = c.type === 'dovolena' ? 'Mají dovolenou' : 'Mají zavřeno';
  const reopen = c.reopen || (c.to ? addDays(c.to, 1) : null);
  if (c.reopen) return { type: c.type, title, text: `Znovu vaří ${czDate(c.reopen, false)}`, reopen };
  if (c.to) return { type: c.type, title, text: `Zavřeno do ${czDate(c.to, false)}`, reopen };
  return { type: c.type, title, text: 'Dnes se tu nevaří.', reopen: null };
}

export function holidayClosure(day) {
  const name = holidayName(day);
  return name && { type: 'svatek', title: 'Dnes je svátek', text: `${name}, nejspíš se nevaří.`, reopen: null };
}
