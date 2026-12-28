import { mondayOf, todayId, addDays } from './date.js';

// Vedle celkových součtů i počty po týdnech, ať je vidět vývoj.
const keyOf = (monday) => `tyden:${monday}`;

export async function countWeekly(kv, field) {
  const key = keyOf(mondayOf(todayId()));
  await kv.hincrby(key, field, 1);
  await kv.expire(key, 60 * 60 * 24 * 400);
}

export async function lastWeeks(kv, n = 8) {
  const monday = mondayOf(todayId());
  const weeks = Array.from({ length: n }, (_, i) => addDays(monday, -7 * i));
  return Promise.all(weeks.map(async w => ({ week: w, counts: (await kv.hgetall(keyOf(w))) || {} })));
}
