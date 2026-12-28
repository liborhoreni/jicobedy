// Co v Apify běželo od začátku měsíčního cyklu a kolik to stálo. Jen čte, klíč se nevypisuje.
const headers = { Authorization: `Bearer ${process.env.APIFY_TOKEN}` };
const get = async (p) => (await (await fetch(`https://api.apify.com/v2/${p}`, { headers, signal: AbortSignal.timeout(15000) })).json()).data;
const from = (await get('users/me/limits')).monthlyUsageCycle.startAt;
const names = {}, sum = {};
for (let offset = 0; ; offset += 1000) {
  const { items } = await get(`actor-runs?desc=1&limit=1000&offset=${offset}`);
  for (const r of items.filter(r => r.startedAt >= from)) {
    names[r.actId] ||= (await get(`acts/${r.actId}`))?.name || r.actId;
    const s = sum[`${names[r.actId]} | ${r.meta?.origin}`] ||= { behu: 0, usd: 0, posledni: r.startedAt, dny: {} };
    s.behu++; s.usd += r.usageTotalUsd || 0;
    const d = r.startedAt.slice(5, 10); s.dny[d] = +((s.dny[d] || 0) + (r.usageTotalUsd || 0)).toFixed(3);
  }
  if (items.length < 1000 || items.at(-1).startedAt < from) break;
}
console.log('od', from); console.dir(sum, { depth: 4 });
const plan = await get('users/me'); console.log('tarif', plan.plan?.id, plan.plan?.monthlyBasePriceUsd);
