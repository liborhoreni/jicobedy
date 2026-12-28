import * as cheerio from 'cheerio';
import { fetchHtml } from './fetch.js';
import { squash, splitAllergens, normalizeAllergens, dedupe } from '../text.js';

const JUNK = /nezveřejnil|nebylo zadáno|pro tento den|má tento den zavřeno/i;
// menicka.cz sama označí řádek jako polévku a tomu věříme. Tohle jen odchytí případy,
// kdy restaurace do řádku polévky napíše dezert nebo hlavní chod.
const NOT_SOUP = /buchtičky|buchty|dezert|koláč|zmrzlin|řízek|steak|svíčková|panenka|kachní/i;

export function parseMenicka(html, day) {
  const $ = cheerio.load(html);
  const [, m, d] = day.split('-').map(Number);
  // Hranice před dnem, jinak "1.1." sedí i na "11.1."
  const dateRe = new RegExp(`(^|\\D)${d}\\.\\s*${m}\\.`);
  const block = $('div.menicka').filter((i, el) => dateRe.test($(el).find('div.nadpis').first().text())).first();
  if (!block.length) return { menu: null, closure: null };
  if (/má tento den zavřeno/i.test(block.text())) {
    return { menu: null, closure: { type: 'zavreno', from: day, to: null, reopen: null } };
  }

  const menu = { soups: [], meals: [], weekly: [] };
  block.find('li.polevka, li.jidlo').each((i, li) => {
    const $li = $(li);
    const name$ = $li.find('.polozka').clone();
    const marked = name$.find('em').map((k, em) => $(em).text().trim()).get().filter(t => /^\d/.test(t)).join(', ');
    name$.find('.poradi, em').remove();
    const { name: full, allergens } = splitAllergens(name$.text());
    if (!full || JUNK.test(full)) return;
    const isWeekly = /^Týdenní menu:\s*/i.test(full);
    const item = {
      name: full.replace(/^Týdenní menu:\s*/i, ''),
      price: squash($li.find('.cena').text()),
      allergens: normalizeAllergens(marked) || allergens,
    };
    if ($li.hasClass('polevka') && !NOT_SOUP.test(full)) menu.soups.push(item);
    else menu[isWeekly ? 'weekly' : 'meals'].push(item);
  });
  for (const k of Object.keys(menu)) menu[k] = dedupe(menu[k]);
  const any = menu.soups.length || menu.meals.length || menu.weekly.length;
  return { menu: any ? menu : null, closure: null };
}

export const fromMenicka = async (url, day) => parseMenicka(await fetchHtml(url), day);
