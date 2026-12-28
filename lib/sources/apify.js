import { mondayOf } from '../date.js';

// Příspěvky z Facebooku přes placenou službu Apify, pro podniky, které je v okénku zdarma nemají (Kancl, Bistro 22).
// Brzdy: nejvýš jedno stažení za 55 minut a pět za týden na podnik, u každého pevný strop ceny.
const RUN = 'https://api.apify.com/v2/actors/apify~facebook-posts-scraper/runs';
const MAX_PER_WEEK = 5;
const MAX_USD = 0.05;
const WAIT_SECONDS = 25; // čtení příspěvků se musí začít do 40 s od začátku sběru
const WEEK = 7 * 24 * 3600;

// `refused` = Apify požadavek odmítlo, takže se nic nespustilo ani nezaplatilo.
const refusal = (message) => Object.assign(new Error(message), { refused: true });

async function api(url, init = {}) {
  const token = process.env.APIFY_TOKEN;
  if (!token) throw refusal('Apify nemá klíč (APIFY_TOKEN)');
  const res = await fetch(url, {
    ...init, signal: AbortSignal.timeout((WAIT_SECONDS + 5) * 1000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, // klíč nikdy do adresy, ta bývá v záznamech
  });
  if (res.status === 401) throw refusal('Apify odmítlo klíč (APIFY_TOKEN je neplatný)');
  if (res.status === 402 || res.status === 403) throw refusal('Apify stažení nepovolilo, nejspíš došel měsíční limit');
  if (!res.ok) throw Object.assign(new Error(`Apify odpovědělo ${res.status}`), { refused: res.status < 500 });
  return res.json();
}

// Odpověď Apify → stejný tvar jako příspěvky z okénka: { text, time, photo }, nejnovější první.
export const toPosts = (items) => (Array.isArray(items) ? items : [])
  .map(p => ({
    text: p.text || '',
    time: Math.floor(new Date(p.time).getTime() / 1000),
    photo: p.media?.[0]?.photo_image?.uri || p.media?.[0]?.thumbnail || null,
  }))
  .filter(p => p.time > 0).sort((a, b) => b.time - a.time);

const postsKeyOf = (id) => `apify:prispevky:${id}`;
export const lastPosts = async (kv, id) => (await kv.get(postsKeyOf(id))) || [];

// Vrací příspěvky; když je zabrzděno, ty naposledy stažené (jejich čtení už je zaplacené).
export async function apifyPosts(kv, { id, page }, day) {
  const runKey = `apify:beh:${id}`;
  let run = await kv.get(runKey); // stažení, které se minule nestihlo dokončit nebo převzít
  if (run) ({ data: run } = await api(`https://api.apify.com/v2/actor-runs/${run.id}?waitForFinish=${WAIT_SECONDS}`));
  else {
    const triesKey = `apify:pokusy:${id}:${mondayOf(day)}`;
    if (Number(await kv.get(triesKey)) >= MAX_PER_WEEK) return lastPosts(kv, id);
    if (!(await kv.set(`apify:brzda:${id}`, 1, { nx: true, ex: 55 * 60 }))) return lastPosts(kv, id);
    // Počítá se předem: když se odpověď ztratí, stažení mohlo proběhnout a stát peníze.
    await kv.incr(triesKey);
    await kv.expire(triesKey, 2 * WEEK);
    ({ data: run } = await api(`${RUN}?${new URLSearchParams({ waitForFinish: WAIT_SECONDS, timeout: 180, maxTotalChargeUsd: MAX_USD })}`, {
      method: 'POST', body: JSON.stringify({ captionText: false, resultsLimit: 3, startUrls: [{ url: page }] }),
    }).catch(async (e) => {
      if (e.refused) await kv.incrby(triesKey, -1);
      throw e;
    }));
    await kv.set(runKey, { id: run.id }, { ex: 3600 });
  }
  if (['READY', 'RUNNING'].includes(run.status)) throw new Error('Apify ještě stahuje, dočte se při příštím načtení');
  if (run.status !== 'SUCCEEDED') {
    await kv.del(runKey);
    throw new Error(`Apify skončilo stavem ${run.status}`);
  }
  const posts = toPosts(await api(`https://api.apify.com/v2/datasets/${run.defaultDatasetId}/items?clean=true`));
  if (posts.length) await kv.set(postsKeyOf(id), posts, { ex: WEEK });
  await kv.del(runKey); // až po převzetí, jinak by se zaplacené stažení při výpadku ztratilo
  return posts;
}
