import { nearestDay, czDate, holidayName, addDays } from './date.js';

// Rozpoznání "zavřeno / dovolená" v textu z webu restaurace a jednotná hláška pro stránku.

const CLOSED_RE = /zav[řr]en|dovolen|neva[řr][íi]me|celozávodní|otev[íiř][a-zíáě]*\s+(?:až\s+)?(?:od\s+)?\d{1,2}\s*\.\s*\d{1,2}/i;

// Důvod zavření: klíč → jak ho napsat lidem. Neuvedený důvod se nedomýšlí.
export const REASONS = {
  rekonstrukce: 'rekonstrukce', sanitarni: 'sanitární den', technicke: 'technické důvody', akce: 'soukromá akce',
  nemoc: 'nemoc', vanoce: 'vánoční svátky', dovolena: 'dovolená', svatky: 'svátky', provozni: 'provozní důvody',
};
const REASON_RE = {
  rekonstrukce: /rekonstrukc|přestavb|malování/i, sanitarni: /sanit[áa]rn/i, technicke: /technick\S*\s+(?:důvod|příčin|závad|problém|potíž|poruch|odstáv)|havári|porucha|poruše|výpad/i,
  akce: /(?:soukrom|uzavřen|firemn)\S*\s+(?:akc|společnost|večír)/i, nemoc: /nemoc(?!ni[cč])|onemocn/i,
  vanoce: /váno|silvestr/i, dovolena: /dovolen|prázdnin/i, svatky: /svátk|svátc|svátek/i,
  provozni: /provozní\S*\s+(?:důvod|příčin)/i,
};
const findReason = (s) => Object.keys(REASON_RE).find(k => REASON_RE[k].test(s)) || null;
// Jen okolí slov o zavření: v textu můžou být i jídla ("Vánoční kapr") a ta důvodem nejsou.
const aroundClosed = (s) => [...s.matchAll(new RegExp(CLOSED_RE, 'gi'))]
  .map(m => s.slice(Math.max(0, m.index - 80), m.index + m[0].length + 80)).join(' | ');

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
  const near = aroundClosed(s);
  return {
    type: /dovolen|prázdnin|vánoč|svátk|svátc/i.test(near) ? 'dovolena' : 'zavreno',
    reason: findReason(near),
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

// Zavření bez konce ("od 21. 12. máme dovolenou") platí jen do novějšího menu.
export const isOpenEnded = (c) => !!c && !c.to && !c.reopen;

// To, co se ukáže u podniku: { type, title, reason, text, reopen }.
export function describeClosure(c) {
  const reopen = c.reopen || (c.to ? addDays(c.to, 1) : null);
  const reason = REASONS[c.reason] || (c.type === 'dovolena' ? REASONS.dovolena : null);
  return {
    type: c.reason === 'vanoce' ? 'vanoce' : c.type,
    title: 'Dnes zavřeno',
    reason,
    text: c.reopen ? `Znovu vaří ${czDate(c.reopen, false)}` : c.to ? `Zavřeno do ${czDate(c.to, false)}` : '',
    reopen,
  };
}

export function holidayClosure(day) {
  const name = holidayName(day);
  return name && { type: 'svatek', title: 'Dnes zavřeno', reason: `státní svátek (${name})`, text: '', reopen: null };
}
