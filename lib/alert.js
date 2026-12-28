import { hasMenuData, isSettled } from './menu.js';
import { pragueNow, todayId, weekdayOf, holidayName, czDate } from './date.js';

// Hlídač: v pondělí dopoledne pošle e-mail, když některý podnik nemá na webu dnešní menu.
// Posílá se přes Resend; nastavení RESEND_API_KEY a ALERT_EMAIL je na Vercelu.
const FROM = 'JIC obědy <jicobedy@podnikanispresahem.cz>';

// Ranní sběr v 6–8 hodin se nehlídá, to restaurace menu teprve píšou.
export const isAlertTime = (day = todayId(), hour = pragueNow().getHours()) =>
  weekdayOf(day) === 1 && !holidayName(day) && hour >= 9;

function reason(r) {
  if (r.closure) return `${r.closure.title}. ${r.closure.text}`;
  if (r.error) return `Načtení selhalo: ${r.error}`;
  if (r.standingCount > 0) return 'Je tu jen stálá nabídka, denní menu chybí.';
  return 'Menu se nenašlo.';
}

// { subject, lines }, nebo null, když menu mají všichni.
export function buildAlert(restaurants, day) {
  const missing = restaurants.filter(r => !hasMenuData(r));
  if (!missing.length) return null;
  return {
    subject: `JIC obědy: bez menu ${missing.map(r => r.name).join(', ')}`,
    lines: [
      `Na jicobedy.cz teď (${czDate(day)}) chybí menu:`,
      ...missing.map(r => `${r.name}: ${reason(r)} ${r.sourceUrl}`),
      // Sám se web ptá znovu, jen když u někoho neví nic; zavřeno a stálá nabídka mu stačí (api/refresh).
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

// Stejný `key` během 24 hodin = Resend pošle e-mail jen jednou.
export async function sendAlert({ subject, lines }, key) {
  const { RESEND_API_KEY, ALERT_EMAIL } = process.env;
  if (!RESEND_API_KEY || !ALERT_EMAIL) throw new Error('E-mail není nastavený (RESEND_API_KEY, ALERT_EMAIL)');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({
      from: FROM, to: [ALERT_EMAIL], subject,
      text: lines.join('\n\n'),
      html: lines.map(l => `<p>${esc(l)}</p>`).join(''),
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`E-mail se neodeslal, Resend odpověděl ${res.status}`);
}
