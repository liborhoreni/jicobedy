import { randomBytes } from 'node:crypto';
import { setCookie } from './http.js';

// Host = jeden konkrétní prohlížeč, poznaný podle náhodného čísla v cookie.
// Napomenutí, blokace i vzkaz patří jen jemu, NIKDY celé IP adrese (v JIC ji sdílí všichni).

const COOKIE = 'jo_host';
const DAY = 86400;
const KEEP = 90 * DAY;
const WARNING_LASTS = 30 * DAY * 1000;
export const BLOCK_DAYS = 7;
export const STRIKES_TO_BLOCK = 2;

const keyOf = (id) => `host:${id}`;
export const isVisitorId = (id) => typeof id === 'string' && /^[\w-]{22}$/.test(id);

export function visitorId(req) {
  const id = req.cookies?.[COOKIE];
  return isVisitorId(id) ? id : null;
}

export function ensureVisitor(req, res) {
  const id = visitorId(req) || randomBytes(16).toString('base64url');
  setCookie(res, COOKIE, id, 365 * DAY);
  return id;
}

export async function visitorState(kv, id) {
  const h = (id && await kv.hgetall(keyOf(id))) || {};
  const until = Number(h.blockedUntil) || 0;
  return {
    blockedUntil: until > Date.now() ? until : null,
    strikes: Date.now() - Number(h.lastStrike || 0) < WARNING_LASTS ? Number(h.strikes) || 0 : 0,
    note: h.note ? String(h.note) : null,
  };
}

// Dotaz mimo jídlo: první = napomenutí, druhý = blokace. Vrací čas konce blokace, nebo null.
export async function addStrike(kv, id) {
  const key = keyOf(id);
  if ((await visitorState(kv, id)).strikes === 0) await kv.hset(key, { strikes: 0 });
  const strikes = await kv.hincrby(key, 'strikes', 1);
  await kv.hset(key, { lastStrike: Date.now() });
  await kv.expire(key, KEEP);
  return strikes >= STRIKES_TO_BLOCK ? block(kv, id) : null;
}

export async function block(kv, id) {
  const until = Date.now() + BLOCK_DAYS * DAY * 1000;
  await kv.hset(keyOf(id), { blockedUntil: until, strikes: 0 });
  await kv.expire(keyOf(id), KEEP);
  return until;
}

export const unblock = (kv, id) => kv.hset(keyOf(id), { blockedUntil: 0, strikes: 0 });

export async function setNote(kv, id, note) {
  if (!note) return kv.hdel(keyOf(id), 'note');
  await kv.hset(keyOf(id), { note });
  await kv.expire(keyOf(id), KEEP);
}
