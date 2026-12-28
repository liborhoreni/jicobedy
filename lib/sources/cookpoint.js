import { createHash } from 'node:crypto';
import * as cheerio from 'cheerio';
import { fetchHtml, fetchFile } from './fetch.js';
import { squash, normalizeAllergens } from '../text.js';
import { detectClosure, closureCovers, looksClosed } from '../closure.js';
import { isWorkday, nextWorkday, pragueNow } from '../date.js';
import { readMenu, pickDay } from '../reader.js';

// Jídelna CEITEC má menu na dvou místech:
// 1) "Denní nabídka" na webu — bez data. Po obědě ji přepíše na menu DALŠÍHO dne.
// 2) Týdenní PDF — má datum, ale občas se zpozdí.
// Bere se denní nabídka, PDF je záloha. Místo jídla tam jídelna píše i "Zavřeno - otevíráme…".

const SEEN_KEY = 'cookpoint:nabidky';

export function parseDaily(html) {
  const $ = cheerio.load(html);
  const menu = { soups: [], meals: [], weekly: [] };
  let notice = '';
  $('#denni-menu .hpbox tr').each((i, tr) => {
    const name = squash($(tr).find('.mname').text());
    if (!name) return;
    if (looksClosed(name)) { notice += ` ${squash($(tr).find('td').first().text())}`; return; }
    const small = $(tr).find('small').clone();
    const portion = squash(small.find('strong').text()).replace(/,\s*$/, '');
    small.find('strong').remove();
    let allergens = '';
    const rest = squash(small.text())
      .replace(/\(\s*Alergeny\s*([^)]*)\)/i, (full, inner) => { allergens = normalizeAllergens(inner); return ''; })
      .trim().replace(/^,\s*|,\s*$/g, '');
    // "Zapečené brambory" + "s brokolicí…" → mezerou; "Kuřecí Teriyaki" + "rýže…" → čárkou
    const sep = /^(s|se|a|na|v|ve|z|ze|do|po|pod)\s/i.test(rest) ? ' ' : ', ';
    const price = squash($(tr).find('.price').text());
    const item = { name: rest ? `${name}${sep}${rest}` : name, price: /\d/.test(price) ? price : '', allergens };
    // polévka má porci v litrech ("0,25l")
    if (/^\d+([,.]\d+)?\s*l$/i.test(portion) || /polévk/i.test(name)) menu.soups.push(item);
    else menu.meals.push(item);
  });
  return { menu: menu.soups.length || menu.meals.length ? menu : null, notice: notice.trim() };
}

// Ke kterému obědu patří nabídka poprvé spatřená teď: do 14:00 (konec výdeje)
// v pracovní den k dnešku, potom k dalšímu pracovnímu dni.
export const lunchDayFor = (today, hour) => (isWorkday(today) && hour < 14 ? today : nextWorkday(today));

// Pamatujeme si poslední čtyři nabídky a den, ke kterému patří — odpoledne tak dál
// ukážeme dnešní, i když web už ukazuje zítřek.
async function dailyFor(kv, menu, day, isTest) {
  let seen = (await kv.get(SEEN_KEY)) || [];
  if (menu && !isTest) {
    const hash = createHash('sha256').update(JSON.stringify(menu)).digest('hex');
    if (!seen.some(e => e.hash === hash)) {
      seen = [{ hash, lunchDay: lunchDayFor(day, pragueNow().getHours()), menu }, ...seen].slice(0, 4);
      await kv.set(SEEN_KEY, seen);
    }
  }
  return seen.find(e => e.lunchDay === day)?.menu || null;
}

export async function fromCookpoint(kv, day, isTest) {
  const html = await fetchHtml('https://www.cookpoint.cz/');
  const { menu, notice } = parseDaily(html);
  const daily = await dailyFor(kv, menu, day, isTest);
  if (daily) return { menu: daily, closure: null };

  const noticed = notice ? detectClosure(notice, day) : null;
  const closure = noticed && closureCovers(noticed, day) ? noticed : null;
  const pdfUrl = html.match(/href="(https:\/\/www\.cookpoint\.cz\/wp-content\/uploads\/[^"]+\.pdf)"/i)?.[1];
  if (!pdfUrl) return { menu: null, closure };
  try {
    const picked = pickDay(await readMenu(kv, await fetchFile(pdfUrl), { restaurant: 'Jídelna CEITEC', today: day }), day);
    // Hláška z webu ví, kdy zase otevřou; "ZAVŘENO" u dne v PDF ne.
    return { menu: picked.menu, closure: closure || picked.closure };
  } catch (e) {
    if (!closure) throw e;
    return { menu: null, closure };
  }
}
