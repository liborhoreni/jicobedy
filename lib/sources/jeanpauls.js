import * as cheerio from 'cheerio';
import { fetchHtml, fetchFile } from './fetch.js';
import { readMenu, pickDay } from '../reader.js';
import { squash } from '../text.js';

// Pobočka Technologický park (Purkyňova 107). Web má víc PDF a občas se u nich prohodí
// odkazy, proto rozhoduje obsah: denní a týdenní menu vezmeme, kdekoli je,
// stálou nabídku jen z PDF, které je opravdu obědové.
const PAGE = 'https://www.jpbistro.cz/technologicky-park/';

export function findPdfs(html) {
  const $ = cheerio.load(html);
  const links = $('a[href$=".pdf" i]').map((i, a) => ({
    url: new URL($(a).attr('href'), PAGE).href, label: squash($(a).text()),
  })).get().filter(l => l.url.startsWith('https://www.jpbistro.cz/') && !/sn[ií]da|vinn|n[aá]poj/i.test(l.url + l.label));
  const unique = [...new Map(links.map(l => [l.url, l])).values()];
  return unique.sort((a, b) => /obědov/i.test(b.label) - /obědov/i.test(a.label)).slice(0, 3).map(l => l.url);
}

export async function fromJeanPauls(kv, day) {
  const urls = findPdfs(await fetchHtml(PAGE));
  if (!urls.length) throw new Error("na webu Jean Paul's není PDF s menu");
  // Jedno nedostupné PDF nesmí shodit ta ostatní.
  const results = await Promise.allSettled(urls.map(async url => ({
    url, r: await readMenu(kv, await fetchFile(url), { restaurant: "Jean Paul's", today: day }),
  })));
  const readings = results.filter(x => x.status === 'fulfilled').map(x => x.value);
  const failures = results.filter(x => x.status === 'rejected').map(x => x.reason);
  for (const e of failures) console.error(`Jean Paul's: ${e.message}`);
  if (!readings.length) throw failures[0];

  const lunch = readings.find(x => x.r?.isLunchMenu && x.r.standing.length);
  const picks = readings.map(x => pickDay(x.r, day));
  return {
    menu: picks.find(p => p.menu)?.menu || null,
    closure: picks.find(p => p.closure)?.closure || null,
    standing: lunch?.r.standing || [],
    standingUrl: lunch?.url || null,
  };
}
