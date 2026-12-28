import { readMenu, pickDay } from '../reader.js';
import { mondayOf, isWeekend, addDays } from '../date.js';
import { fetchFile } from './fetch.js';

// Kancl a QWERTY dávají týdenní menu jen jako fotku na Facebook. Příspěvky stahuje placená
// služba Apify (kredity sdílené s jinými projekty), proto platí dvě brzdy: nejvýš jeden
// pokus za hodinu a pět za týden na podnik. Sběr menu z uložených výsledků jen čte.

const ACTOR = 'apify~facebook-posts-scraper';
const MAX_TRIES_PER_WEEK = 5;
export const FB_PAGES = {
  8518: { name: 'KANCL Bistro', url: 'https://www.facebook.com/p/KANCL-bistro-100089043302243/' },
  qwerty: { name: 'QWERTY', url: 'https://www.facebook.com/QwertyRestaurant/' },
};
const keyOf = (id) => `fb:${id}`;

async function runApify(startUrl) {
  // Klíč posíláme v hlavičce, ne v adrese — adresy se běžně objevují v záznamech.
  const headers = { Authorization: `Bearer ${process.env.APIFY_TOKEN}`, 'Content-Type': 'application/json' };
  const api = async (path, init = {}) => {
    const res = await fetch(`https://api.apify.com/v2/${path}`, { ...init, headers, signal: AbortSignal.timeout(20000) });
    if (res.status === 401) throw new Error('Apify odmítlo klíč (APIFY_TOKEN je neplatný)');
    if (!res.ok) throw new Error(`Apify odpovědělo ${res.status}`);
    return res.json();
  };
  let { data: run } = await api(`acts/${ACTOR}/runs`, {
    method: 'POST',
    body: JSON.stringify({ captionText: false, resultsLimit: 3, startUrls: [{ url: startUrl }] }),
  });
  for (let i = 0; i < 30 && ['READY', 'RUNNING'].includes(run.status); i++) {
    await new Promise(r => setTimeout(r, 2500));
    ({ data: run } = await api(`actor-runs/${run.id}`));
  }
  if (run.status !== 'SUCCEEDED') throw new Error(`Apify skončilo stavem ${run.status}`);
  const posts = await api(`datasets/${run.defaultDatasetId}/items?clean=true`);
  return (Array.isArray(posts) ? posts : []).sort((a, b) => new Date(b.time) - new Date(a.time));
}

// O víkendu hledáme už pondělní menu — nové se objevuje v sobotu nebo v neděli.
const targetDay = (today) => (isWeekend(today) ? addDays(mondayOf(today), 7) : today);
// Na Facebooku visí i staré fotky, proto se počítá jen menu nebo zavření s napsaným datem.
const isDated = (r) => !!(r?.from || r?.closure?.from || r?.closure?.to || r?.closure?.reopen);
const useful = (r, day) => {
  const p = isDated(r) ? pickDay(r, day) : {};
  return !!(p.menu || p.closure);
};

// Zavření bez konce ("od 21. 12. máme dovolenou") platí jen do novějšího příspěvku, proto se hledá dál.
const isFinal = (r, day) => {
  if (!useful(r, day)) return false;
  const { menu, closure } = pickDay(r, day);
  return !!menu || closure !== r.closure || !!(closure.to || closure.reopen);
};

export async function refreshFacebook(kv, id, today) {
  const { name, url } = FB_PAGES[id];
  const day = targetDay(today);
  if (isFinal(await kv.get(keyOf(id)), day)) return 'už máme';

  if (!(await kv.set(`fb:brzda:${id}`, 1, { nx: true, ex: 55 * 60 }))) return 'zkoušeno před chvílí';
  const triesKey = `fb:pokusy:${id}:${mondayOf(day)}`;
  if (Number(await kv.get(triesKey)) >= MAX_TRIES_PER_WEEK) return 'vyčerpané pokusy na tento týden';

  const posts = await runApify(url);
  // Počítá se až zaplacené stažení, ne výpadek služby.
  await kv.incr(triesKey);
  await kv.expire(triesKey, 60 * 60 * 24 * 14);
  let failure = null;
  for (const post of posts) {
    const img = post.media?.[0]?.photo_image?.uri || post.media?.[0]?.thumbnail;
    if (!img) continue;
    let reading = null;
    try {
      reading = await readMenu(kv, await fetchFile(img), { restaurant: name, today, note: post.text || '' });
    } catch (e) {
      // Jedna nedostupná fotka nesmí zahodit zbytek zaplaceného stažení.
      console.error(`Facebook ${name}: ${e.message}`);
      failure = e;
      continue;
    }
    if (useful(reading, day)) {
      await kv.set(keyOf(id), reading);
      return 'nalezeno';
    }
  }
  if (failure) throw failure;
  return `nic pro dnešek (příspěvků: ${posts.length})`;
}

// Uložené menu nebo zavření z Facebooku pro daný den (bez placeného volání).
export async function fromFacebook(kv, id, day) {
  return pickDay(await kv.get(keyOf(id)), day);
}
