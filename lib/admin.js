import { sign, safeEqual, isLive, setCookie } from './http.js';

// Přihlášení na soukromou stránku /redakce jedním heslem (ADMIN_PASSWORD na Vercelu).
// Při vývoji na Macu platí heslo "jic".
const COOKIE = 'jo_redakce';
const DAYS = 30;
const password = () => process.env.ADMIN_PASSWORD || (isLive ? null : 'jic');

export function logIn(res, given) {
  const pass = password();
  if (!pass || typeof given !== 'string' || !safeEqual(sign(given, 'heslo'), sign(pass, 'heslo'))) return false;
  const exp = Date.now() + DAYS * 86400e3;
  setCookie(res, COOKIE, `${exp}.${sign(`redakce:${exp}`, pass)}`, DAYS * 86400);
  return true;
}

export function isAdmin(req) {
  const pass = password();
  const [exp, mac] = String(req.cookies?.[COOKIE] || '').split('.');
  return !!pass && Number(exp) > Date.now() && !!mac && safeEqual(mac, sign(`redakce:${exp}`, pass));
}
