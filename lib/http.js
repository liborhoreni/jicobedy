import { createHmac, timingSafeEqual } from 'node:crypto';
import { todayId } from './date.js';

export const isLive = !!process.env.VERCEL;
const secret = () => process.env.CRON_SECRET || (isLive ? null : 'jen-pro-vyvoj');

export const sign = (text, key = secret()) => (key ? createHmac('sha256', key).update(text).digest('base64url') : null);

export function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

// Automatické spouštění z Vercelu. Bez nastaveného klíče se na živém webu nepustí nikdo.
export function isCron(req) {
  const key = secret();
  return !!key && safeEqual(req.headers.authorization || '', `Bearer ${key}`);
}

// Požadavek musí přijít z naší vlastní stránky, ne z cizího webu.
export function fromOurPage(req) {
  try {
    return new URL(req.headers.origin).host === req.headers.host;
  } catch {
    return false;
  }
}

// Otisk IP adresy platný jeden den; adresa samotná se nikam neukládá.
export function ipPrint(req) {
  const ip = String(req.headers['x-forwarded-for'] || 'neznama').split(',')[0].trim();
  return sign(`${todayId()}:${ip}`)?.slice(0, 24) || null;
}

// Počítadlo s vypršením. Vrací true, dokud se limit nepřekročí.
export async function underLimit(kv, key, max, seconds) {
  const n = await kv.incr(key);
  if (n === 1) await kv.expire(key, seconds);
  return n <= max;
}

export function setCookie(res, name, value, maxAge) {
  const cookie = `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isLive ? '; Secure' : ''}`;
  res.setHeader('Set-Cookie', cookie);
}
