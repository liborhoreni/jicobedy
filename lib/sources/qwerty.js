import * as cheerio from 'cheerio';
import { readMenu, pickDay } from '../reader.js';
import { squash, isBetterMenu } from '../text.js';
import { fetchHtml, fetchFile } from './fetch.js';
import { partsOf, pickDated, isOtherWeek, START_LIMIT_MS } from './facebook.js';

// QWERTY má polední menu i oznámení o zavření na vlastním webu, na rozdíl od textů na Facebooku i s alergeny.
const PAGE = 'https://qwerty-restaurant--catering3.webnode.cz/menu/';

// Obsah stránky bez hlavičky a patičky: { text po řádcích, photo }.
export function parsePage(html) {
  const $ = cheerio.load(html);
  const main = $('main');
  const src = main.find('img').map((i, el) => $(el).attr('src')).get().find(s => /\.(?:jpe?g|png|webp)/i.test(s));
  main.find('script, style').remove();
  main.find('br, p, div, li, tr, h1, h2, h3, h4').after('\n');
  main.find('td, th').after(' ');
  const text = main.text().split('\n').map(squash).filter(Boolean).join('\n');
  return { text, photo: src ? new URL(src, PAGE).href : null };
}

// Je v textu napsané datum toho dne ("Pondělí 7.12.")? Pak menu platí i bez rozsahu týdne v nadpisu.
function hasDate(text, day) {
  const [, m, d] = day.split('-').map(Number);
  return new RegExp(`(?:^|\\D)0?${d}\\.\\s*0?${m}(?:\\D|$)`).test(text);
}

export async function fromQwertyWeb(kv, day, started = Date.now()) {
  const page = parsePage(await fetchHtml(PAGE));
  let plainMenu = null;
  let closure = null;
  let failure = null;
  // Stránka je jen na menu, proto se čte i text s méně cenami nebo s cenami bez "Kč".
  const parts = partsOf(page);
  if (!parts.length && page.text) parts.push('text');
  for (const part of parts) {
    if (Date.now() - started > START_LIMIT_MS) {
      failure ||= new Error('čtení webu QWERTY se nestihlo, zbytek příště');
      break;
    }
    // Nepovedené čtení textu nesmí zabránit přečtení fotky.
    try {
      const reading = await readMenu(kv, part === 'text' ? page.text : await fetchFile(page.photo),
        { restaurant: 'QWERTY', today: day, note: part === 'text' ? '' : page.text });
      const got = part === 'text' && hasDate(page.text, day) ? pickDay(reading, day) : pickDated(reading, day);
      if (got.menu && isBetterMenu(got.menu, plainMenu?.menu)) return got;
      if (got.menu) plainMenu ||= got;
      closure ||= got.closure;
      if (part === 'text' && isOtherWeek(reading, day)) break;
    } catch (e) {
      console.error(`QWERTY web: ${e.message}`);
      failure = e;
    }
  }
  if (plainMenu) return plainMenu;
  if (failure && !closure) throw failure;
  return { menu: null, closure };
}
