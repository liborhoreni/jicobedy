import { Redis } from '@upstash/redis';
import { localStore } from './kv-local.js';

let redis;

// Na Vercelu ostrá databáze. Při vývoji na Macu soubor data/kv.json — lokální pokusy
// tak nikdy nesáhnou na to, co vidí lidé na jicobedy.cz.
export function getRedis() {
  if (!process.env.VERCEL) return localStore;
  if (!redis) {
    const url = process.env.KV_REST_API_URL;
    const token = process.env.KV_REST_API_TOKEN;
    if (!url || !token) return null;
    redis = new Redis({ url, token });
  }
  return redis;
}
