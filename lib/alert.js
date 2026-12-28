import { hasMenuData, isSettled } from './menu.js';
import { pragueNow, todayId, weekdayOf, holidayName, czDate } from './date.js';

// Hlídač: v pondělí dopoledne pošle e-mail, když některému podniku chybí dnešní menu a neví se proč.
// Kdo má zavřeno (dovolená, svátek…), do e-mailu nepatří, důvod je vidět na stránce.
// Posílá se přes Mailgun jako Pozitivní zprávy; MAILGUN_API_KEY a ALERT_EMAIL jsou na Vercelu.
const DOMAIN = 'pozitivni-zpravy.cz';
const FROM = `JIC obědy <jicobedy@${DOMAIN}>`;

// Ranní sběr v 6–8 hodin se nehlídá, to restaurace menu teprve píšou.
export const isAlertTime = (day = todayId(), hour = pragueNow().getHours()) =>
  weekdayOf(day) === 1 && !holidayName(day) && hour >= 9;

function reason(r) {
  if (r.error) return `Načtení selhalo: ${r.error}`;
  if (r.standingCount > 0) return 'Je tu jen stálá nabídka, denní menu chybí.';
  return 'Menu se nenašlo.';
}

// { subject, lines }, nebo null, když menu mají všichni, kdo dnes vaří.
export function buildAlert(restaurants, day) {
  const missing = restaurants.filter(r => !hasMenuData(r) && !r.closure);
  if (!missing.length) return null;
  return {
    subject: `JIC obědy: bez menu ${missing.map(r => r.name).join(', ')}`,
    lines: [
      `Na jicobedy.cz teď (${czDate(day)}) chybí menu:`,
      ...missing.map(r => `${r.name}: ${reason(r)} ${r.sourceUrl}`),
      // Sám se web ptá znovu, jen když u někoho neví nic; stálá nabídka mu stačí (api/refresh).
      missing.every(isSettled)
        ? 'Web to dnes už znovu zkoušet nebude, další načtení proběhne příští pracovní den ráno.'
        : 'Když ho restaurace zveřejní později, web si ho načte sám, jakmile stránku někdo otevře.',
    ],
  };
}

export const crashAlert = (error) => ({
  subject: 'JIC obědy: načítání menu selhalo',
  lines: ['Dnešní načítání menu na jicobedy.cz skončilo chybou:', error],
});

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function sendAlert({ subject, lines }) {
  const { MAILGUN_API_KEY, ALERT_EMAIL } = process.env;
  if (!MAILGUN_API_KEY || !ALERT_EMAIL) throw new Error('E-mail není nastavený (MAILGUN_API_KEY, ALERT_EMAIL)');
  const res = await fetch(`https://api.eu.mailgun.net/v3/${DOMAIN}/messages`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`api:${MAILGUN_API_KEY}`).toString('base64')}` },
    body: new URLSearchParams({
      from: FROM, to: ALERT_EMAIL, subject,
      text: lines.join('\n\n'),
      html: lines.map(l => `<p>${esc(l)}</p>`).join(''),
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`E-mail se neodeslal, Mailgun odpověděl ${res.status}`);
}
