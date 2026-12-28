import * as cheerio from 'cheerio';
import { fetchHtml } from './fetch.js';
import { squash, splitAllergens } from '../text.js';

// Záloha pro Kancl a QWERTY, když jejich menu není na Facebooku. Alergeny tu nejsou.
export function parseLepsimenu(html, day) {
  const $ = cheerio.load(html);
  const [, m, d] = day.split('-').map(Number);
  let section = null;
  $('script[type="application/ld+json"]').each((i, el) => {
    try {
      const found = JSON.parse($(el).text()).hasMenu?.hasMenuSection
        ?.find(s => new RegExp(`(^|\\D)${d}\\.\\s*${m}\\.`).test(s.name));
      section ||= found;
    } catch {}
  });
  if (!section?.hasMenuItem?.length) return { menu: null, closure: null };

  const soupNames = new Set();
  $('span').filter((i, el) => /^polévk[ay]$/i.test(squash($(el).text()))).each((i, el) => {
    $(el).parent().next('ul').find('li p').each((k, p) => { soupNames.add(squash($(p).text())); });
  });
  const menu = { soups: [], meals: [], weekly: [] };
  for (const it of section.hasMenuItem) {
    const price = Number(it.offers?.price);
    const item = { ...splitAllergens(it.name), price: price ? `${price} Kč` : '' };
    menu[soupNames.has(squash(it.name)) ? 'soups' : 'meals'].push(item);
  }
  return { menu, closure: null };
}

export const fromLepsimenu = async (slug, day) =>
  parseLepsimenu(await fetchHtml(`https://www.lepsimenu.cz/r/${slug}`), day);
