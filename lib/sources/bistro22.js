import * as cheerio from 'cheerio';
import { fetchHtml } from './fetch.js';
import { squash, splitAllergens, normalizeAllergens, dedupe } from '../text.js';
import { detectClosure, closureCovers, looksClosed } from '../closure.js';

function parseItem($, el) {
  const name$ = el.find('.menu-list_item-name').clone();
  let inWeight = '';
  name$.find('.menu-list_item-weight').each((k, w) => {
    inWeight = $(w).text().match(/\(\s*([\d,\s]+)\s*\)/)?.[1] || inWeight;
  });
  name$.find('.menu-list_item-weight').remove();
  const { name, allergens } = splitAllergens(name$.text());
  if (!name || looksClosed(name)) return null;
  return { name, price: squash(el.find('.menu-list_item-price').text()), allergens: normalizeAllergens(inWeight) || allergens };
}

export function parseBistro22(html, day) {
  const $ = cheerio.load(html);
  const [y, m, d] = day.split('-');
  let own = null;
  const weekly = [];
  const otherDays = [];

  $('div.menu-list_day').each((i, dayEl) => {
    const heading = $(dayEl).text();
    const rows = $(dayEl).nextUntil('.menu-list_day', '.menu-list_item');
    const items = rows.map((k, el) => parseItem($, $(el))).get();
    // Nadpisy bez data ("Týdenní nabídka…", "Tortilly:") platí celý týden.
    if (!/\d{1,2}\.\d{1,2}\.\d{4}/.test(heading)) weekly.push(...items);
    else if (!heading.includes(`${d}.${m}.${y}`)) otherDays.push(...rows.get());
    else own ||= items;
  });

  if (own?.length) {
    // První položka dne bez ceny je polévka (je v ceně menu).
    const soups = own[0].price ? [] : [own[0]];
    return { menu: { soups, meals: dedupe(own.slice(soups.length)), weekly: dedupe(weekly) }, closure: null };
  }
  // Hláška s datem platí, ať je kdekoli; holé "Zavřeno" u jiného dne se dneška netýká.
  const rows = $('section.menu-list .menu-list_item');
  const anywhere = detectClosure(rows.text(), day);
  const dated = anywhere?.from || anywhere?.to || anywhere?.reopen ? anywhere : null;
  const own$ = rows.filter((i, el) => !otherDays.includes(el));
  return { menu: null, closure: [dated, detectClosure(own$.text(), day)].find(c => closureCovers(c, day)) || null };
}

export const fromBistro22 = async (day) => parseBistro22(await fetchHtml('https://bistro22.cz/'), day);
