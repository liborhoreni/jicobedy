import { hasMenuData, isSettled } from './menu.js';
import { pragueNow, todayId, weekdayOf, isWorkday, czDate } from './date.js';

// Hlídač: v pracovní den dopoledne pošle e-mail, když něco nefunguje: podniku chybí menu a neví se proč,
// jeho web má výpadek, jídelníček nejde přečíst nebo selhal celý sběr. Tentýž problém se připomene až v pondělí.
// Kdo má zavřeno (dovolená, svátek…), do e-mailu nepatří, důvod je vidět na stránce.
// Posílá se přes Mailgun jako Pozitivní zprávy; MAILGUN_API_KEY a ALERT_EMAIL jsou na Vercelu.
const DOMAIN = 'pozitivni-zpravy.cz';
const FROM = `JIC obědy <jicobedy@${DOMAIN}>`;

const REPORTED_KEY = 'hlidac:nahlaseno'; // problémy, o kterých už e-mail odešel

// Ranní sběr v 6–8 hodin se nehlídá, to restaurace menu teprve píšou.
export const isAlertTime = (day = todayId(), hour = pragueNow().getHours()) => isWorkday(day) && hour >= 9;

const isMissing = (r) => !hasMenuData(r) && !r.closure;

function reason(r) {
  const parts = [];
  if (isMissing(r)) parts.push(r.standingCount > 0 ? 'Je tu jen stálá nabídka, denní menu chybí.' : 'Menu se nenašlo.');
  if (r.error) parts.push(`Načtení selhalo: ${r.error}.`);
  if (r.warning) parts.push(`Menu je bez alergenů: ${r.warning}.`);
  if (r.unreadable) parts.push('Jídelníček nebo jeho část se nepodařilo přečíst.');
  return parts.join(' ');
}

const inTrouble = (restaurants) => restaurants.filter(r => isMissing(r) || (!r.closure && (r.error || r.warning || r.unreadable)));

// Druh problému bez podrobností: text chyby se mění a hlásil by se pořád znovu.
export const problemKeys = (restaurants, notes = []) => [
  ...inTrouble(restaurants).flatMap(r => [
    isMissing(r) && 'menu', r.error && 'vypadek', r.warning && 'alergeny', r.unreadable && 'cteni',
  ].filter(Boolean).map(kind => `${r.id}:${kind}`)),
  ...notes,
];

// { subject, lines }, nebo null, když je všechno v pořádku. `notes` = potíže, které se netýkají jednoho podniku.
export function buildAlert(restaurants, day, notes = []) {
  const trouble = inTrouble(restaurants);
  if (!trouble.length && !notes.length) return null;
  const missing = trouble.filter(isMissing);
  const names = (list) => list.map(r => r.name).join(', ');
  return {
    subject: missing.length ? `JIC obědy: bez menu ${names(missing)}`
      : trouble.length ? `JIC obědy: potíže s načtením ${names(trouble)}` : 'JIC obědy: potíže s načítáním',
    lines: [
      `Na jicobedy.cz teď (${czDate(day)}) není všechno v pořádku:`,
      ...trouble.map(r => `${r.name}: ${reason(r)} ${r.sourceUrl}`),
      ...notes,
      // Sám se web ptá znovu, jen když u někoho neví nic; stálá nabídka mu stačí (api/refresh).
      ...(!missing.length ? [] : [missing.every(isSettled)
        ? 'Web to dnes už znovu zkoušet nebude, další načtení proběhne příští pracovní den ráno.'
        : 'Když ho restaurace zveřejní později, web si ho načte sám: do 14 hodin to ještě zkusí, když stránku někdo otevře, a pak zase další pracovní den ráno.']),
    ],
  };
}

// Pošle e-mail, když je mezi problémy nějaký nový; v pondělí připomene i ty staré.
export async function reportProblems(kv, restaurants, day, notes = []) {
  const keys = problemKeys(restaurants, notes);
  const known = (await kv.get(REPORTED_KEY)) || [];
  if (keys.length && (weekdayOf(day) === 1 || keys.some(k => !known.includes(k)))) {
    await sendAlert(buildAlert(restaurants, day, notes));
  }
  await kv.set(REPORTED_KEY, keys);
}

// Selhání mimo pravidelný sběr: nejvýš jeden e-mail denně od každého druhu. Nikdy nevyhodí chybu.
export async function reportOnce(kv, kind, alert) {
  const key = `hlidac:${kind}:${todayId()}`;
  try {
    if (await kv.set(key, '1', { nx: true, ex: 86400 }) !== 'OK') return;
    await sendAlert(alert).catch(async (e) => { await kv.del(key); throw e; });
  } catch (e) {
    console.error('Upozornění se neodeslalo:', e.message);
  }
}

export const crashAlert = (error) => ({
  subject: 'JIC obědy: načítání menu selhalo',
  lines: ['Dnešní načítání menu na jicobedy.cz skončilo chybou:', error],
});

export const morningAlert = (result) => ({
  subject: 'JIC obědy: ranní načtení menu neproběhlo',
  lines: ['Na jicobedy.cz ráno chyběla dnešní menu všech podniků.', result],
});

export const advisorAlert = (error) => ({
  subject: 'JIC obědy: poradce nefunguje',
  lines: ['Poradce „Chci poradit“ dnes už třikrát neodpověděl. Poslední chyba:', error],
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
