// Kolik z měsíčního limitu Apify je vyčerpáno. Klíč se nevypisuje.
const t = process.env.APIFY_TOKEN;
if (!t) { console.log('APIFY_TOKEN tu není'); process.exit(); }
for (const p of ['users/me/limits', 'users/me/usage/monthly']) {
  const r = await fetch(`https://api.apify.com/v2/${p}`, { headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(15000) });
  const d = (await r.json()).data;
  console.log(p, r.status, JSON.stringify(p.endsWith('limits') ? d && { cyklus: d.monthlyUsageCycle, limit: d.limits?.maxMonthlyUsageUsd, utraceno: d.current?.monthlyUsageUsd } : d && { celkem: d.totalUsageCreditsUsdAfterVolumeDiscount }));
}
