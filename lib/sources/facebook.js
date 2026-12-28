import { readMenu, pickDay } from '../reader.js';
import { hasAllergens, isBetterMenu } from '../text.js';
import { looksClosed } from '../closure.js';
import { fetchHtml, fetchFile } from './fetch.js';
import { apifyPosts, lastPosts } from './apify.js';

// Záloha pro QWERTY a CEITEC, které dávají menu a zprávy o zavření i na Facebook. Posledních pár příspěvků čteme z okénka, které Facebook
// nabízí k vložení na cizí weby (Page Plugin): zdarma, bez klíče a bez přihlášení.
// Kancl, Jean Paul's a Bistro 22 v okénku příspěvky nemají (ověřeno 28. 12. 2026); Kancl a Bistro 22 jdou přes Apify.

const WEEK_SECONDS = 7 * 24 * 3600;
const FRESH_SECONDS = 21 * 24 * 3600;
// Celý sběr má 300 s: jedno čtení smí trvat 180 s a po něm ještě 60 s rozpoznání jídel bez masa.
export const START_LIMIT_MS = 40 * 1000; // potom už se další čtení nezačíná
const pluginUrl = (page) => `https://www.facebook.com/plugins/page.php?${new URLSearchParams({ href: page, tabs: 'timeline', width: 500, height: 1500 })}`;

// Příspěvky z okénka, nejnovější první: { text, time, photo }.
export function parsePosts(html) {
  const found = html.matchAll(/"message":(null|"(?:[^"\\]|\\.)*"),"createdTime":(\d+),"attachmentType":"[^"]*","photoURL":(null|"(?:[^"\\]|\\.)*")/g);
  return [...found]
    .map(([, text, time, photo]) => ({ text: JSON.parse(text) || '', time: Number(time), photo: JSON.parse(photo) }))
    .sort((a, b) => b.time - a.time);
}

// Co z příspěvku číst, dokud se nenajde menu s alergeny: ty bývají jen na fotce. U textu o zavření může být menu ještě na fotce.
export function partsOf({ text, photo }) {
  if ((text.match(/\d\s*(?:kč|,\s*[-–—])/gi) || []).length >= 3) return ['text', photo && 'photo'].filter(Boolean);
  return [looksClosed(text) && 'text', photo && 'photo'].filter(Boolean);
}

// Na Facebooku visí i staré příspěvky, proto se počítá jen menu nebo zavření s napsaným datem.
export function pickDated(reading, day) {
  const dated = reading?.from || reading?.closure?.from || reading?.closure?.to || reading?.closure?.reopen;
  return dated ? pickDay(reading, day) : { menu: null, closure: null };
}

// Menu v textu platí v jiném týdnu? Fotka u něj je totéž menu, její čtení by jen ubralo čas dalším příspěvkům.
export const isOtherWeek = (reading, day) => reading?.kind === 'menu' && !!reading.from && !!reading.to && (day < reading.from || day > reading.to);

// Zavření bez konce ("od 21. 12. máme dovolenou") platí jen do novějšího menu.
const isOpenEnded = (c) => !!c && !c.to && !c.reopen;

// `started` = kdy začal sběr podniku; čtení jiného zdroje před Facebookem se do limitu počítá.
// `paid` = příspěvky stahuje Apify, ne okénko zdarma.
export async function fromFacebook(kv, { id, name, page, paid = false }, day, started = Date.now()) {
  const savedKey = `fb:${id}`; // poslední použitý příspěvek pro případ výpadku Facebooku
  let failure = null;
  let plainMenu = null; // nejnovější platné menu bez alergenů: { reading, got, time }
  let newestMenu = null; // začátek nejnovějšího menu, které už podnik po zavření vydal
  const pick = (reading) => {
    const got = pickDated(reading, day);
    const since = got.closure?.from;
    if (!got.menu && isOpenEnded(got.closure) && since < day && newestMenu > since) return { menu: null, closure: null };
    return got;
  };
  if (paid) {
    // Za stažení se neplatí, když už víme, na čem dnes jsme.
    const known = pick(await kv.get(savedKey));
    if (known.menu ? hasAllergens(known.menu) : known.closure && !isOpenEnded(known.closure)) return known;
  }
  try {
    // Při výpadku Apify se projdou naposledy stažené příspěvky: v pátečních už může být menu na tenhle týden.
    const posts = paid ? await apifyPosts(kv, { id, page }, day).catch(async (e) => {
      failure = e;
      return lastPosts(kv, id);
    }) : parsePosts(await fetchHtml(pluginUrl(page)));
    if (!posts.length) throw failure || new Error('Facebook nevrátil žádné příspěvky');
    search: for (const post of posts.filter(p => Date.now() / 1000 - p.time < FRESH_SECONDS)) {
      // Kvůli alergenům se hledá dál jen v příspěvcích ze stejného týdne.
      if (plainMenu && post.time < plainMenu.time - WEEK_SECONDS) break;
      let closed = null;
      for (const part of partsOf(post)) {
        if (Date.now() - started > START_LIMIT_MS) {
          failure ||= new Error('čtení příspěvků se nestihlo, zbytek příště');
          if (closed) break;
          break search;
        }
        try {
          // Každý příspěvek čte AI jen jednou, pak je v mezipaměti.
          const reading = await readMenu(kv, part === 'text' ? post.text : await fetchFile(post.photo),
            { restaurant: name, today: day, note: part === 'text' ? '' : post.text });
          const got = pick(reading);
          if (got.menu) {
            if (isBetterMenu(got.menu, plainMenu?.got.menu)) {
              await kv.set(savedKey, reading);
              return got;
            }
            plainMenu ||= { reading, got, time: post.time };
          }
          if (got.closure) closed ||= { reading, got };
          if (reading?.kind === 'menu' && reading.from && reading.from <= day && !(newestMenu > reading.from)) newestMenu = reading.from;
          if (part === 'text' && isOtherWeek(reading, day)) break;
        } catch (e) {
          console.error(`Facebook ${name}: ${e.message}`);
          failure = e;
        }
      }
      if (closed && !plainMenu) {
        await kv.set(savedKey, closed.reading);
        return closed.got;
      }
    }
  } catch (e) {
    failure = e;
  }
  if (plainMenu) {
    // Fotka se teď nepřečetla, ale dřív už menu s alergeny na dnešek dala: to platí dál a nepřepisuje se.
    const known = failure && pick(await kv.get(savedKey).catch(() => null));
    if (known?.menu && hasAllergens(known.menu)) return known;
    await kv.set(savedKey, plainMenu.reading);
    return plainMenu.got;
  }
  const saved = pick(await kv.get(savedKey));
  if (failure && !saved.menu && !saved.closure) throw failure;
  return saved;
}
