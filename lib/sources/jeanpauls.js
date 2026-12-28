import * as cheerio from 'cheerio';
import { fetchHtml, fetchFile } from './fetch.js';
import { readMenu, pickDay } from '../reader.js';
import { squash } from '../text.js';
import { detectClosure, closureCovers } from '../closure.js';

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

// "So, Ne ZAVŘENO", "V sobotu a neděli zavřeno", "So, Ne a svátky zavřeno"; ne "do neděle zavřeno".
const WEEKEND_HOURS = /(?<!\p{L})(?<!\bdo\s)(?:so(?:bot[auy])?|ne(?:děl[eiy])?|víkend\p{L}*)(?:[\s,.:|/+&–-]|(?:a|v|so(?:bot[auy])?|ne(?:děl[eiy])?|státní|svátk\p{L}*)(?!\p{L}))*zavřeno/giu;
// Samotné "novou pobočku otevíráme 15. 9." zavření není.
const SAYS_CLOSED = /zav[řr]en|dovolen|neva[řr][íi]me|celozávodní/i;

// Zpráva o zavření přímo na stránce. Počítá se jen s datem, protože otevírací doba píše "So, Ne ZAVŘENO" pořád.
export function noticeOnPage(html, day) {
  const $ = cheerio.load(html);
  $('script, style, noscript').remove();
  $('br').replaceWith(' ');
  const blocks = $('p, li, h1, h2, h3, h4, h5, h6, div, span');
  blocks.append(' '); // jinak se sousední bloky slijí: "zavřenood 2. 8."
  const notices = blocks.get()
    .map(el => squash($(el).text()).replace(WEEKEND_HOURS, ' '))
    .filter(t => t.length <= 400 && SAYS_CLOSED.test(t))
    .map(t => ({ t, c: detectClosure(t, day) }))
    .filter(({ c }) => c && (c.from || c.to || c.reopen))
    .map(n => ({ ...n, now: closureCovers(n.c, day) }));
  // Tatáž zpráva je na stránce víckrát: v odstavci i v celém bloku kolem něj. Blok nesmí prodloužit skončené zavření
  // o datum z vedlejšího odstavce a odstavec bez konce neplatí, když blok kolem píše, že už je otevřeno.
  const valid = ({ t, c, now }) => now && !notices.some(o => !o.now && o.t !== t
    && (t.includes(o.t) || (!c.to && !c.reopen && o.t.includes(t))));
  return notices.find(valid)?.c || null;
}

export async function fromJeanPauls(kv, day) {
  const html = await fetchHtml(PAGE);
  const notice = noticeOnPage(html, day);
  const urls = findPdfs(html);
  if (!urls.length && notice) return { menu: null, closure: notice };
  if (!urls.length) throw new Error("na webu Jean Paul's není PDF s menu");
  // Jedno nedostupné PDF nesmí shodit ta ostatní.
  const results = await Promise.allSettled(urls.map(async url => ({
    url, r: await readMenu(kv, await fetchFile(url), { restaurant: "Jean Paul's", today: day }),
  })));
  const readings = results.filter(x => x.status === 'fulfilled').map(x => x.value);
  const failures = results.filter(x => x.status === 'rejected').map(x => x.reason);
  for (const e of failures) console.error(`Jean Paul's: ${e.message}`);
  if (!readings.length && !notice) throw failures[0];

  const lunch = readings.find(x => x.r?.isLunchMenu && x.r.standing.length);
  const picks = readings.map(x => pickDay(x.r, day));
  const menu = picks.find(p => p.menu)?.menu || null;
  return {
    menu,
    closure: picks.find(p => p.closure)?.closure || notice,
    // Menu mohlo být v PDF, které teď nejde stáhnout: zpráva ze stránky nesmí smazat to dnešní.
    ...(!menu && failures.length && { error: failures[0].message }),
    standing: lunch?.r.standing || [],
    standingUrl: lunch?.url || null,
  };
}
