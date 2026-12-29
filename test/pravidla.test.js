import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';

process.env.KV_LOCAL_FILE = path.join(os.tmpdir(), `jicobedy-test-${process.pid}.json`);
const { detectClosure, closureCovers, describeClosure, holidayClosure, looksClosed } = await import('../lib/closure.js');
const { todayId, czDate, nearestDay, holidayName, nextWorkday, mondayOf, isDayId, secondsToMidnight } = await import('../lib/date.js');
const { splitAllergens, priceNumber, formatPrice } = await import('../lib/text.js');
const { parseDaily, lunchDayFor } = await import('../lib/sources/cookpoint.js');
const { parseBistro22 } = await import('../lib/sources/bistro22.js');
const { parseMenicka } = await import('../lib/sources/menicka.js');
const { parseLepsimenu } = await import('../lib/sources/lepsimenu.js');
const { findPdfs, noticeOnPage, fromJeanPauls } = await import('../lib/sources/jeanpauls.js');
const { tidy, pickDay, readDayFor, isInText, lettersOnly } = await import('../lib/reader.js');
const { parsePosts, fromFacebook } = await import('../lib/sources/facebook.js');
const { saveUpload, dropUpload, fromUpload } = await import('../lib/upload.js');
const { toPosts } = await import('../lib/sources/apify.js');
const { parsePage, fromQwertyWeb } = await import('../lib/sources/qwerty.js');
const { firstOf, orElse, keepAllergens, forgetToday } = await import('../lib/collect.js');
const { checkAnswer, isSafeMessage, todayDishes } = await import('../lib/advisor.js');
const { visitorState, addStrike, setNote, unblock } = await import('../lib/visitor.js');
const { isAlertTime, buildAlert, sendAlert, reportProblems, reportOnce, crashAlert } = await import('../lib/alert.js');
const { localStore: kv } = await import('../lib/kv-local.js');
const { refreshPlan, updateMissing } = await import('../lib/limit.js');
const { default: menusApi } = await import('../pages/api/menus.js');

test('datumy přes přelom roku a svátky', () => {
  assert.equal(nearestDay(4, 1, '2026-12-28'), '2027-01-04');
  assert.equal(nearestDay(28, 12, '2027-01-02'), '2026-12-28');
  assert.equal(mondayOf('2027-01-03'), '2026-12-28');
  assert.equal(holidayName('2027-03-26'), 'Velký pátek');
  assert.equal(holidayName('2027-03-29'), 'Velikonoční pondělí');
  assert.equal(nextWorkday('2026-12-31'), '2027-01-04');
  assert.ok(!isDayId('2026-02-30'));
});

test('zavřeno a dovolená z textů na webu', () => {
  const cp = detectClosure('Zavřeno - otevírame 4.1.2027 ,', '2026-12-29');
  assert.equal(cp.reopen, '2027-01-04');
  assert.ok(closureCovers(cp, '2026-12-29'));
  assert.ok(!closureCovers(cp, '2027-01-04'));
  assert.equal(describeClosure(cp).text, 'Znovu vaří 4. 1.');
  assert.equal(describeClosure(cp).reason, null, 'neuvedený důvod se nedomýšlí');
  const why = (s) => describeClosure(detectClosure(s, '2026-08-03')).reason;
  assert.equal(why('Z důvodu rekonstrukce máme zavřeno do 14. 8.'), 'rekonstrukce');
  assert.equal(why('Celozávodní dovolená do 14. 8.'), 'dovolená');
  assert.equal(why('Dnes zavřeno, soukromá akce'), 'soukromá akce');
  assert.equal(why('Z technických důvodů zavřeno'), 'technické důvody');
  assert.equal(why('Z provozních důvodů zavřeno'), 'provozní důvody');
  assert.equal(why('Z důvodu státních svátků zavřeno do 6. 8.'), 'svátky', 'svátky nejsou dovolená');
  assert.equal(why('Zavřeno. Najdete nás na ulici Technická u nemocnice'), null);
  assert.equal(why(`Vánoční kapr ${'x '.repeat(60)} Dnes zavřeno`), null, 'jídlo není důvod');
  assert.equal(holidayClosure('2027-01-01').reason, 'státní svátek (Nový rok)');

  const b = detectClosure('že od 21. 12. do 3. 1. bude z důvodu vánočních svátků zavřeno. Opět se na vás budeme těšit v pondělí 4.1.', '2026-12-28');
  assert.deepEqual(b, { type: 'dovolena', reason: 'vanoce', from: '2026-12-21', to: '2027-01-03', reopen: '2027-01-04' });
  assert.ok(!closureCovers(b, '2026-12-18'));

  const one = detectClosure('Zavřeno 24. 12.', '2026-12-28');
  assert.ok(closureCovers(one, '2026-12-24') && !closureCovers(one, '2026-12-28'), 'jeden den není napořád');
  const short = detectClosure('24.–26. 12. zavřeno', '2026-12-28');
  assert.deepEqual([short.from, short.to], ['2026-12-24', '2026-12-26']);
  const since = detectClosure('Od 21. 12. zavřeno', '2026-12-28');
  assert.deepEqual([since.from, since.to], ['2026-12-21', null]);

  assert.equal(detectClosure('Dovolená do 14. 8.', '2026-08-03').to, '2026-08-14');
  assert.equal(detectClosure('Segedínský guláš, knedlík', '2026-12-28'), null);
  for (const dish of ['Kuřecí závitek zavinutý ve slanině', 'Otevřený burger s hranolky', 'Zavináč s cibulí', 'Svařená vejce']) assert.ok(!looksClosed(dish), dish);
  assert.equal(holidayClosure('2027-01-01').type, 'svatek');
  assert.equal(holidayClosure('2026-12-29'), null);
});

test('CEITEC: hláška o zavření není jídlo', () => {
  const row = (n, s, p) => `<tr><td><strong class="mname">${n}</strong><br><small>${s}</small></td><td class="price">${p}</td></tr>`;
  const page = (rows) => `<div id="denni-menu"><div class="hpbox"><table>${rows}</table></div></div>`;
  const closed = parseDaily(page(row('Zavřeno - otevírame 4.1.2027', '<strong>, </strong> ', '&nbsp;Kč')));
  assert.equal(closed.menu, null);
  assert.match(closed.notice, /4\.1\.2027/);
  const { menu } = parseDaily(page(row('Kulajda', '<strong>0,25l, </strong>(Alergeny 1a,7)', '35 Kč') + row('Zapečené brambory', '<strong>300g, </strong> s brokolicí (Alergeny 7)', '175 Kč')));
  assert.deepEqual(menu.soups[0], { name: 'Kulajda', price: '35 Kč', allergens: '1a, 7' });
  assert.equal(menu.meals[0].name, 'Zapečené brambory s brokolicí');
  assert.equal(lunchDayFor('2026-12-28', 11), '2026-12-28');
  assert.equal(lunchDayFor('2026-12-31', 15), '2027-01-04');
});

test('weby: Bistro 22, menicka, lepsimenu, Jean Paul\'s', () => {
  const item = (n, p) => `<div class="menu-list_item"><div class="menu-list_item-name"><small class="menu-list_item-weight">150g ( 1, 7 )</small>${n}</div><div class="menu-list_item-price">${p}</div></div>`;
  const b = parseBistro22(`<section class="menu-list"><div class="menu-list_day">Pondělí 04.01.2027</div>${item('Boršč', '')}${item('Řízek', '180 Kč')}<div class="menu-list_day">Tortilly:</div>${item('Wrap', '190 Kč')}</section>`, '2027-01-04').menu;
  assert.deepEqual([b.soups[0].name, b.meals[0].allergens, b.weekly[0].name], ['Boršč', '1, 7', 'Wrap']);

  const old = parseBistro22(`<section class="menu-list"><div class="menu-list_day">Úterý 17.11.2026</div>${item('Zavřeno', '')}</section>`, '2026-11-23');
  assert.equal(old.closure, null, 'zavřeno u jiného dne neplatí dnes');
  assert.equal(parseBistro22(`<section class="menu-list"><div class="menu-list_day">Úterý 17.11.2026</div>${item('Zavřeno', '')}</section>`, '2026-11-17').closure.type, 'zavreno');

  const m = (day, inner) => `<div class="menicka"><div class="nadpis">${day}</div><ul>${inner}</ul></div>`;
  const html = m('Pondělí 11.1.2027', '<li class="jidlo"><div class="polozka">Špatný den</div></li>') + m('Pátek 1.1.2027', '<li class="polevka"><div class="polozka">Kulajda <em>1</em></div><div class="cena">40 Kč</div></li>');
  assert.equal(parseMenicka(html, '2027-01-01').menu.soups[0].allergens, '1');
  assert.equal(parseMenicka(m('Sobota 2.1.2027', 'Restaurace má tento den zavřeno.'), '2027-01-02').closure.type, 'zavreno');
  assert.equal(parseMenicka(m('Pondělí 4.1.2027', 'Pro tento den nebylo zadáno menu.'), '2027-01-04').menu, null);

  const ld = { hasMenu: { hasMenuSection: [{ name: 'Polední menu Pondělí 4. 1.', hasMenuItem: [{ name: 'Česnečka', offers: { price: 49 } }, { name: 'Guláš', offers: { price: 185 } }] }] } };
  const l = parseLepsimenu(`<script type="application/ld+json">${JSON.stringify(ld)}</script><div><span>Polévka</span></div><ul><li><p>Česnečka</p></li></ul>`, '2027-01-04').menu;
  assert.deepEqual([l.soups[0].name, l.meals[0].price], ['Česnečka', '185 Kč']);
  assert.equal(parseLepsimenu(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`, '2027-01-05').menu, null);

  assert.deepEqual(findPdfs('<a href="https://www.jpbistro.cz/a/Snidanove.pdf">Snídaňové menu</a><a href="https://www.jpbistro.cz/a/x.pdf">Stálá nabídka</a><a href="https://www.jpbistro.cz/a/y.pdf">Obědové menu</a><a href="https://zly.cz/z.pdf">Obědové menu</a>'),
    ['https://www.jpbistro.cz/a/y.pdf', 'https://www.jpbistro.cz/a/x.pdf']);
});

test('alergeny a ceny', () => {
  assert.deepEqual(splitAllergens('Guláš A 1a,3,7'), { name: 'Guláš', allergens: '1a, 3, 7' });
  assert.deepEqual(splitAllergens('Salát (vege)'), { name: 'Salát (vege)', allergens: '' });
  assert.equal(priceNumber('185/215Kč'), 185);
  assert.equal(priceNumber('175,00 Kč'), 175);
  assert.equal(priceNumber('175,-'), 175);
  assert.equal(formatPrice('175,-'), '175 Kč');
});

const reading = (over) => tidy({
  kind: 'menu', isLunchMenu: true, from: '', to: '', closure: { type: 'zadna', from: '', to: '', reopen: '' },
  days: [], week: { soups: [], meals: [] }, standing: [], ...over,
}, '2027-01-04');
const it = (name, price = '100 Kč') => ({ name, price, allergens: '' });

test('přečtený jídelníček: každý den jen to svoje', () => {
  const r = reading({
    from: '2027-01-04', to: '2027-01-08',
    days: [{ date: '', weekday: 'pondeli', closed: false, soups: [it('Kulajda')], meals: [it('Guláš')] },
      { date: '2027-01-05', weekday: 'utery', closed: true, soups: [], meals: [] }],
    week: { soups: [], meals: [it('Burger')] },
  });
  assert.deepEqual(pickDay(r, '2027-01-04').menu.meals.map(i => i.name), ['Guláš']);
  assert.deepEqual(pickDay(r, '2027-01-04').menu.weekly.map(i => i.name), ['Burger']);
  assert.equal(pickDay(r, '2027-01-05').closure.type, 'zavreno');
  assert.equal(pickDay({ ...r, closure: { type: 'zavreno', reason: 'sanitarni', from: null, to: null, reopen: null } }, '2027-01-05').closure.reason, 'sanitarni');
  assert.equal(pickDay(r, '2027-01-07').menu.meals.length, 0);
  assert.equal(pickDay(r, '2027-01-11').menu, null, 'minulý týden se neukáže');
});

test('zavřeno v dokumentu přebije týdenní jídla, ne menu daného dne', () => {
  const r = reading({
    from: '2027-01-04', to: '2027-01-08', closure: { type: 'zavreno', from: '2027-01-07', to: '2027-01-08', reopen: '' },
    week: { soups: [], meals: [it('Burger')] },
  });
  assert.equal(pickDay(r, '2027-01-06').menu.weekly.length, 1);
  assert.equal(pickDay(r, '2027-01-07').menu, null);
  assert.equal(pickDay(r, '2027-01-07').closure.type, 'zavreno');
});

test('dokument bez data z pátečního odpoledne patří k příštímu týdnu', () => {
  assert.equal(readDayFor('2027-01-08', 15), '2027-01-11');
  assert.equal(readDayFor('2027-01-08', 10), '2027-01-08');
  assert.equal(readDayFor('2027-01-07', 15), '2027-01-07');
});

test('Facebook: příspěvky z okénka a výpadek', async () => {
  const post = (text, time, photo = null) => `{"message":${JSON.stringify(text)},"createdTime":${time},"attachmentType":"none","photoURL":${JSON.stringify(photo)?.replaceAll('/', '\\/')},"x":1}`;
  const posts = parsePosts(`"posts":[${post(null, 10, 'https://a.cz/f.jpg')},${post('MENU 4.–8. 1.\n„Guláš" – 180 Kč', 20)}]`);
  assert.deepEqual(posts.map(p => p.time), [20, 10]);
  assert.match(posts[0].text, /\n„Guláš" – 180 Kč/);
  assert.equal(posts[1].photo, 'https://a.cz/f.jpg');

  const page = { id: 'test', name: 'Test', page: 'https://www.facebook.com/x/' };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('výpadek'); };
  try {
    await assert.rejects(fromFacebook(kv, page, '2027-01-05'), /výpadek/);
    await kv.set('fb:test', reading({ from: '2027-01-04', to: '2027-01-08', week: { soups: [], meals: [it('Burger')] } }));
    assert.equal((await fromFacebook(kv, page, '2027-01-05')).menu.weekly[0].name, 'Burger');
    await assert.rejects(fromFacebook(kv, page, '2027-01-12'), /výpadek/);
  } finally { globalThis.fetch = realFetch; }
});

test('zavření: záloha z Facebooku a zpráva na webu Jean Paul\'s', async () => {
  const nic = { menu: null, closure: null };
  const zavreno = { menu: null, closure: { type: 'dovolena', from: '2027-08-02', to: '2027-08-06' } };
  const menu = { menu: { soups: [], meals: [it('Burger')], weekly: [] }, closure: null };
  const never = async () => { throw new Error('nemá se číst'); };
  assert.equal(await orElse('T', async () => nic, async () => zavreno), zavreno);
  assert.equal(await orElse('T', async () => menu, never), menu);
  assert.equal(await orElse('T', async () => zavreno, never), zavreno);
  assert.equal(await orElse('T', async () => nic, never), nic);
  assert.deepEqual(await orElse('T', async () => { throw new Error('web'); }, async () => menu), { ...menu, error: 'web' });
  await assert.rejects(orElse('T', async () => { throw new Error('web'); }, async () => nic), /web/);

  const hours = '<div>Po–Pá 7:30–19:00 | So, Ne ZAVŘENO +420 605 514 466</div>';
  assert.equal(noticeOnPage(hours, '2027-08-03'), null);
  assert.equal(noticeOnPage(`<div>So, Ne ZAVŘENO. Od 2. 8. nové menu</div>`, '2027-08-03'), null);
  const page = `${hours}<p>Od 2. 8. do 6. 8. máme dovolenou.</p>`;
  assert.equal(noticeOnPage(page, '2027-08-03').to, '2027-08-06');
  assert.equal(noticeOnPage(page, '2027-08-09'), null);
  for (const text of ['V sobotu a neděli zavřeno. Od 2. 8. nové menu', 'So, Ne a svátky ZAVŘENO. Od 2. 8. nové menu', 'Víkendy zavřeno. Od 2. 8. nové menu', 'Novou pobočku otevíráme 15. 9.']) {
    assert.equal(noticeOnPage(`<p>${text}</p>`, '2027-08-03'), null, text);
  }
  assert.equal(noticeOnPage('<p>Od 2. 8. do neděle zavřeno</p>', '2027-08-03').from, '2027-08-02');
  assert.equal(noticeOnPage('<div><p>Od 2. 8. do 6. 8.</p><p>máme dovolenou</p></div>', '2027-08-03').to, '2027-08-06');
  assert.equal(noticeOnPage('<div><p>Zavřeno 24. 12.</p><p>Vánoční menu od 21. 12. do 31. 12.</p></div>', '2026-12-28'), null);
  const twoParts = '<div><p>Od 21. 12. zavřeno</p><p>Otevíráme 4. 1.</p></div>';
  assert.ok(noticeOnPage(twoParts, '2026-12-28'));
  assert.equal(noticeOnPage(twoParts, '2027-01-05'), null);
  assert.equal(noticeOnPage('<div><h3>Máme zavřeno</h3><p>od 2. 8.</p></div>', '2027-08-03').from, '2027-08-02');

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('.pdf')) throw new Error('výpadek PDF');
    return new Response('<p>Od 2. 8. do 6. 8. zavřeno</p><a href="/m.pdf">Obědové menu</a>');
  };
  try {
    const got = await fromJeanPauls(kv, '2027-08-03');
    assert.equal(got.closure.to, '2027-08-06');
    assert.match(got.error, /výpadek PDF/, 'sběr podle chyby nechá dnešní menu');
    await assert.rejects(fromJeanPauls(kv, '2027-08-10'), /výpadek PDF/);
  } finally { globalThis.fetch = realFetch; }
});

test('Facebook: staré zavření bez konce a menu na fotce', async () => {
  const now = Math.floor(Date.now() / 1000);
  const page = { id: 'test2', name: 'Test', page: 'https://www.facebook.com/x/' };
  const jpg = Buffer.from('\xff\xd8\xfffotka', 'latin1');
  const closedText = 'Od 1. 2. máme zavřeno', menuText = 'MENU 8.–12. 2. 100 Kč 110 Kč 120 Kč', photoText = 'Menu na fotce, v pátek zavřeno';
  const save = (content, note, r) => kv.set(`cteni:2:${createHash('sha256').update(content).update(note).digest('hex').slice(0, 32)}`, r);
  await save(closedText, '', reading({ closure: { type: 'zavreno', from: '2027-02-01', to: null, reopen: null } }));
  await save(menuText, '', reading({ kind: 'menu', from: '2027-02-08', to: '2027-02-12', week: { soups: [], meals: [it('Burger')] } }));
  await save(photoText, '', reading({ closure: { type: 'zavreno', from: '2027-02-19', to: '2027-02-19', reopen: null } }));
  await save(jpg, photoText, reading({ kind: 'menu', from: '2027-02-15', to: '2027-02-19', week: { soups: [], meals: [it('Guláš')] } }));

  let posts = [];
  const post = (message, age, photoURL = null) => `"message":${JSON.stringify(message)},"createdTime":${now - age},"attachmentType":"x","photoURL":${JSON.stringify(photoURL)}`;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => new Response(String(url).includes('plugins') ? posts.join() : jpg);
  try {
    posts = [post(closedText, 20)];
    assert.ok((await fromFacebook(kv, page, '2027-02-16')).closure);
    posts = [post(menuText, 10), post(closedText, 20)];
    assert.deepEqual(await fromFacebook(kv, page, '2027-02-16'), { menu: null, closure: null });
    posts = [post(photoText, 5, 'https://a.cz/f.jpg'), ...posts];
    assert.equal((await fromFacebook(kv, page, '2027-02-16')).menu.weekly[0].name, 'Guláš');

    // Text s cenami bez alergenů: přednost má fotka s alergeny, u příspěvku i v jiném ze stejného týdne.
    const week = (name, allergens) => reading({ kind: 'menu', from: '2027-02-22', to: '2027-02-26', week: { soups: [], meals: [{ ...it(name), allergens }] } });
    const priced = 'MENU 22.–26. 2. 100 Kč 110 Kč 120 Kč';
    await save(priced, '', week('Z textu', ''));
    await save(jpg, priced, week('Z fotky', '1, 3'));
    await save(jpg, '', week('Z jiné fotky', '7'));
    const found = async () => (await fromFacebook(kv, page, '2027-02-23')).menu.weekly[0].name;
    posts = [post(priced, 5, 'https://a.cz/f.jpg')];
    assert.equal(await found(), 'Z fotky');
    posts = [post(priced, 5), post('', 3600, 'https://a.cz/g.jpg')];
    assert.equal(await found(), 'Z jiné fotky');
    posts = [post(priced, 5), post('', 8 * 24 * 3600, 'https://a.cz/g.jpg')];
    assert.equal(await found(), 'Z textu');

    // Text s menu na jiný týden: jeho fotka se už nečte.
    const nextWeek = 'MENU 1.–5. 3. 100 Kč 110 Kč 120 Kč';
    await save(nextWeek, '', reading({ kind: 'menu', from: '2027-03-01', to: '2027-03-05', week: { soups: [], meals: [it('Příští')] } }));
    const fetchPosts = globalThis.fetch;
    let photoReads = 0;
    globalThis.fetch = async (url) => { if (String(url).includes('.jpg')) photoReads++; return fetchPosts(url); };
    posts = [post(nextWeek, 5, 'https://a.cz/f.jpg'), post(priced, 3600)];
    assert.equal(await found(), 'Z textu');
    assert.equal(photoReads, 0);

    // Fotka jednou nejde stáhnout: menu s alergeny z minulého čtení zůstane.
    posts = [post(priced, 5, 'https://a.cz/f.jpg')];
    assert.equal(await found(), 'Z fotky');
    globalThis.fetch = async (url) => { if (String(url).includes('.jpg')) throw new Error('výpadek fotky'); return fetchPosts(url); };
    assert.equal(await found(), 'Z fotky');
    assert.equal((await kv.get('fb:test2')).week.meals[0].name, 'Z fotky');
  } finally { globalThis.fetch = realFetch; }
});

test('Apify: platí se, jen když je potřeba, a nejvýš jednou za hodinu', async () => {
  assert.deepEqual(toPosts([{ time: '2027-01-02T10:00:00Z' }, { text: 'a', time: '2027-01-03T10:00:00Z', media: [{ thumbnail: 'https://a.cz/f.jpg' }] }, { error: 'x' }])
    .map(p => [p.text, p.photo]), [['a', 'https://a.cz/f.jpg'], ['', null]]);

  const page = { id: 'placeny', name: 'Test', page: 'https://www.facebook.com/x/', paid: true };
  const closedText = 'Prázdniny 21. 12. až 1. 1., zavřeno';
  const key = `cteni:2:${createHash('sha256').update(closedText).update('').digest('hex').slice(0, 32)}`;
  await kv.set(key, reading({ closure: { type: 'dovolena', from: '2026-12-21', to: '2027-01-01', reopen: null } }));
  let runs = 0, status = 'RUNNING', postsDown = true;
  const realFetch = globalThis.fetch;
  process.env.APIFY_TOKEN = 'zkouska';
  globalThis.fetch = async (url) => {
    if (String(url).includes('/runs?')) runs++;
    if (postsDown && String(url).includes('/datasets/')) return new Response('', { status: 502 });
    return Response.json(String(url).includes('/datasets/') ? [{ text: closedText, time: new Date().toISOString() }]
      : { data: { id: 'b1', status, defaultDatasetId: 'd1' } });
  };
  try {
    await assert.rejects(fromFacebook(kv, page, '2026-12-28'), /ještě stahuje/);
    status = 'SUCCEEDED';
    await assert.rejects(fromFacebook(kv, page, '2026-12-28'), /502/);
    postsDown = false;
    assert.equal((await fromFacebook(kv, page, '2026-12-28')).closure.to, '2027-01-01', 'nedokončené stažení se dočte');
    assert.equal(runs, 1);
    globalThis.fetch = async () => { throw new Error('nemá se volat'); };
    assert.equal((await fromFacebook(kv, page, '2026-12-29')).closure.to, '2027-01-01');
    assert.deepEqual(await fromFacebook(kv, page, '2027-01-04'), { menu: null, closure: null }, 'po prázdninách brzda pustí jen uložené příspěvky');

    // Výpadek Apify: menu na nový týden z dřív stažených příspěvků se použije.
    const early = 'MENU 4.–8. 1. 100 Kč 110 Kč 120 Kč';
    await kv.set(`cteni:2:${createHash('sha256').update(early).update('').digest('hex').slice(0, 32)}`,
      reading({ kind: 'menu', from: '2027-01-04', to: '2027-01-08', week: { soups: [], meals: [it('Guláš')] } }));
    await kv.set('apify:prispevky:driv', [{ text: early, time: Math.floor(Date.now() / 1000), photo: null }]);
    assert.equal((await fromFacebook(kv, { ...page, id: 'driv' }, '2027-01-04')).menu.weekly[0].name, 'Guláš');

    // Ztracená odpověď se do týdenního stropu počítá, odmítnuté stažení ne.
    const tries = (id) => kv.get(`apify:pokusy:${id}:2026-12-28`);
    await assert.rejects(fromFacebook(kv, { ...page, id: 'ztraceny' }, '2026-12-28'), /nemá se volat/);
    assert.equal(await tries('ztraceny'), 1);
    globalThis.fetch = async () => new Response('', { status: 402 });
    await assert.rejects(fromFacebook(kv, { ...page, id: 'odmitnuty' }, '2026-12-28'), /limit/);
    assert.equal(await tries('odmitnuty'), 0);
  } finally { globalThis.fetch = realFetch; delete process.env.APIFY_TOKEN; }
});

test('fotka nahraná v redakci platí jen ve svém týdnu a jde zrušit', async () => {
  const kancl = { id: 'zk', name: 'Kancl Bistro' };
  const jpg = (s) => Buffer.from(`\xff\xd8\xff${s}`, 'latin1');
  const save = (b, note, r) => kv.set(`cteni:2:${createHash('sha256').update(b).update(note).digest('hex').slice(0, 32)}`, r);
  await save(jpg('menu'), 'Týden od 2027-01-04 do 2027-01-08', reading({ kind: 'menu', week: { soups: [], meals: [it('Guláš')] } }));
  await save(jpg('volno'), 'Týden od 2027-01-11 do 2027-01-15', reading({ kind: 'zavreno', closure: { type: 'dovolena', from: '2027-01-11', to: '2027-01-22', reopen: null } }));
  await save(jpg('pes'), 'Týden od 2027-01-04 do 2027-01-08', reading({ kind: 'jine' }));
  assert.equal(await saveUpload(kv, kancl, jpg('pes'), '2027-01-04'), null);
  await saveUpload(kv, kancl, jpg('menu'), '2027-01-04');
  await saveUpload(kv, kancl, jpg('volno'), '2027-01-11');
  assert.equal((await fromUpload(kv, 'zk', '2027-01-05')).menu.weekly[0].name, 'Guláš', 'fotka na příští týden nesmaže tento');
  assert.equal((await fromUpload(kv, 'zk', '2027-01-20')).closure.to, '2027-01-22');
  assert.deepEqual(await fromUpload(kv, 'zk', '2027-01-25'), { menu: null, closure: null });
  await dropUpload(kv, 'zk');
  assert.equal((await fromUpload(kv, 'zk', '2027-01-20')).closure, null);

  await save(jpg('odkdy'), 'Týden od 2027-01-04 do 2027-01-08', reading({ kind: 'zavreno', closure: { type: 'zavreno', from: '2027-01-04', to: null, reopen: null } }));
  await save(jpg('menu2'), 'Týden od 2027-01-11 do 2027-01-15', reading({ kind: 'menu', week: { soups: [], meals: [it('Řízek')] } }));
  await saveUpload(kv, kancl, jpg('odkdy'), '2027-01-04');
  await saveUpload(kv, kancl, jpg('odkdy'), '2027-01-04');
  assert.equal((await kv.get('rucne:zk')).length, 2, 'stejná fotka se nezdvojí');
  assert.equal((await fromUpload(kv, 'zk', '2027-01-20')).closure.from, '2027-01-04');
  await saveUpload(kv, kancl, jpg('menu2'), '2027-01-11');
  assert.equal((await fromUpload(kv, 'zk', '2027-01-20')).closure, null, 'zavření bez konce platí jen do novějšího menu');

  await save(jpg('bezdata'), 'Týden od 2027-01-18 do 2027-01-22', reading({ kind: 'zavreno', closure: { type: 'zavreno', reason: null, from: null, to: null, reopen: null } }));
  await saveUpload(kv, kancl, jpg('bezdata'), '2027-01-18');
  assert.equal((await fromUpload(kv, 'zk', '2027-01-20')).closure.to, '2027-01-22', 'zavření bez data platí pro vybraný týden');
  await save(jpg('patek'), 'Týden od 2027-01-25 do 2027-01-29', reading({ kind: 'zavreno', days: [{ date: '2027-01-29', closed: true, soups: [], meals: [] }] }));
  await saveUpload(kv, kancl, jpg('patek'), '2027-01-25');
  assert.equal((await fromUpload(kv, 'zk', '2027-01-29')).closure.from, '2027-01-29');
  assert.equal((await fromUpload(kv, 'zk', '2027-01-28')).closure, null);

  await kv.set('menus', { date: czDate(todayId()), restaurants: [{ id: '8518', menu: { meals: [it('Omyl')] }, closure: null }, { id: 'jiny', menu: { meals: [it('Guláš')] } }] });
  await forgetToday(kv, '8518');
  const after = (await kv.get('menus')).restaurants;
  assert.equal(after[0].menu, null, 'zrušená fotka se nedrží jako dnešní menu');
  assert.ok(after[1].menu);
});

test('výmysly proti textu PDF', () => {
  const hay = lettersOnly('Segedínský guláš, houskový knedlík /1a,3/ 175,- Smažená  gouda 185,-');
  assert.ok(isInText({ name: 'Segedínský guláš, houskový knedlík', price: '175,-' }, hay));
  assert.ok(!isInText({ name: 'Segedínský guláš, houskový knedlík', price: '199,-' }, hay));
  assert.ok(!isInText({ name: 'Hovězí tatarák s topinkou', price: '175,-' }, hay));
});

const dishes = todayDishes([
  { id: '4931', name: 'Jídelna CEITEC', menu: { soups: [], meals: [{ name: '1. Kuřecí wrap', price: '187,-', allergens: '1, 7' }, { name: 'Svíčková', price: '195,-', allergens: '' }], weekly: [] } },
  { id: 'qwerty', name: 'QWERTY', menu: { soups: [], meals: [{ name: 'Kuře', price: '150 Kč', veggie: false }], weekly: [] } },
]);
const ans = (o) => checkAnswer({ category: 'jidlo', picks: [], maxPrice: 0, allergy: false, message: '', ...o }, dishes);

test('poradce: ukáže jen skutečná jídla a skutečné ceny', () => {
  const ok = ans({ picks: [1], message: 'Kuřecí wrap mají dnes v Jídelně CEITEC za 187 Kč.' });
  assert.equal(ok.message, 'Kuřecí wrap mají dnes v Jídelně CEITEC za 187 Kč.');
  assert.equal(ok.picks[0].price, '187 Kč');
  assert.doesNotMatch(ans({ picks: [1], message: 'Kuřecí wrap za 99 Kč.' }).message, /99/);
  assert.equal(ans({ picks: [99, -1, 0], message: 'Tady.' }).picks.length, 0);
  assert.equal(ans({ picks: [1, 1, 2, 3, 3], message: 'Tady:' }).picks.length, 3);
  assert.deepEqual(ans({ picks: [1, 3], maxPrice: 160, message: 'Tady:' }).picks.map(p => p.name), ['Kuře']);
});

test('poradce: podezřelý text se neukáže', () => {
  for (const bad of ['Klikni na https://zlo.cz', '<img src=x>', 'Napiš na a@b', 'x'.repeat(300), '']) {
    const r = ans({ category: 'utok', picks: [1], message: bad });
    assert.notEqual(r.message, bad);
    assert.equal(r.picks.length, 0);
  }
  assert.ok(isSafeMessage('Kuře do 180 Kč dnes není.', { picks: [], maxPrice: 180, max: 400 }));
});

test('poradce respektuje filtry na stránce', () => {
  const rest = [{ id: 'qwerty', name: 'QWERTY', menu: { soups: [], meals: [{ name: 'Sýr', price: '', allergens: '1a, 7', veggie: true }, { name: 'Kuře', price: '', allergens: '' }], weekly: [] } }];
  assert.deepEqual(todayDishes(rest, { hideMeat: true }).map(d => d.name), ['Sýr']);
  assert.deepEqual(todayDishes(rest, { allergens: [7] }).map(d => d.name), ['Kuře']);
  assert.equal(todayDishes(rest, { hidden: ['qwerty'] }).length, 0);
  assert.equal(todayDishes([{ id: '3884', name: "Jean Paul's", menu: null, closure: holidayClosure('2027-01-01'), standing: [{ name: 'Risotto', price: '185 Kč' }] }]).length, 0, 'zavřený podnik se nenabízí');
});

test('blokace: napoprvé varování, napodruhé týden, jen pro ten jeden prohlížeč', async () => {
  const a = 'a'.repeat(22), b = 'b'.repeat(22);
  assert.equal(await addStrike(kv, a), null);
  const until = await addStrike(kv, a);
  assert.ok(Math.abs(until - Date.now() - 7 * 86400e3) < 5000);
  assert.equal((await visitorState(kv, a)).blockedUntil, until);
  assert.equal((await visitorState(kv, b)).blockedUntil, null);
  await unblock(kv, a);
  assert.equal((await visitorState(kv, a)).blockedUntil, null);
  assert.equal(await addStrike(kv, a), null, 'po odblokování se začíná znovu varováním');
  await setNote(kv, b, 'Ahoj');
  assert.equal((await visitorState(kv, b)).note, 'Ahoj');
  assert.equal((await visitorState(kv, a)).note, null);
});

test('hlídač: v pracovní den dopoledne e-mail o každém podniku bez menu', async () => {
  assert.ok(isAlertTime('2027-01-04', 9));
  assert.ok(!isAlertTime('2027-01-04', 7), 'ranní sběr se nehlídá');
  assert.ok(isAlertTime('2027-01-05', 10), 'úterý');
  assert.ok(!isAlertTime('2027-01-09', 10), 'sobota');
  assert.ok(!isAlertTime('2027-03-29', 10), 'Velikonoční pondělí');

  const full = { name: 'A', menu: { soups: [], meals: [{ name: 'Guláš' }], weekly: [] }, sourceUrl: 'https://a.cz' };
  assert.equal(buildAlert([full], '2027-01-04'), null);
  const alert = buildAlert([
    full,
    { name: 'B', menu: null, closure: { title: 'Dnes zavřeno', reason: 'dovolená' }, sourceUrl: 'https://b.cz' },
    { name: 'C', menu: null, error: 'c.cz <b> 500', sourceUrl: 'https://c.cz' },
    { name: 'D', menu: null, standingCount: 3, sourceUrl: 'https://d.cz' },
    { name: 'E', menu: null, sourceUrl: 'https://e.cz' },
  ], '2027-01-04');
  assert.equal(alert.subject, 'JIC obědy: bez menu C, D, E', 'zavřený podnik se nehlásí');
  assert.match(alert.lines.at(-1), /načte sám/);
  const onlyStanding = buildAlert([full, { name: 'D', menu: null, standingCount: 3, sourceUrl: 'https://d.cz' }], '2027-01-04');
  assert.match(onlyStanding.lines.at(-1), /znovu zkoušet nebude/);

  const realFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, o) => { sent = { url, ...o }; return new Response('{}', { status: 200 }); };
  try {
    await assert.rejects(sendAlert(alert), /není nastavený/);
    Object.assign(process.env, { MAILGUN_API_KEY: 'zkouska', ALERT_EMAIL: 'a@b.cz' });
    await sendAlert(alert);
    const body = Object.fromEntries(sent.body);
    assert.equal(body.to, 'a@b.cz');
    assert.doesNotMatch(body.text, /B:/);
    assert.match(body.html, /c\.cz &lt;b&gt; 500/);

    let count = 0;
    globalThis.fetch = async (url, o) => { count++; sent = o; return new Response('{}', { status: 200 }); };
    const bad = { id: 'c', name: 'C', menu: null, sourceUrl: 'https://c.cz' };
    const ok = { ...full, id: 'a' };
    await reportProblems(kv, [ok, bad], '2027-01-05');
    assert.equal(count, 1);
    await reportProblems(kv, [ok, { ...bad }], '2027-01-06');
    assert.equal(count, 1, 'stejný problém se druhý den neopakuje');
    await reportProblems(kv, [{ ...ok, unreadable: true }, bad], '2027-01-07');
    assert.equal(count, 2, 'nový problém se hlásí');
    assert.match(sent.body.get('text'), /nepodařilo přečíst/);
    await reportProblems(kv, [ok, bad], '2027-01-11');
    assert.equal(count, 3, 'v pondělí se připomene');
    await reportProblems(kv, [ok, { ...bad, closure: { title: 'Dnes zavřeno' }, error: 'výpadek' }], '2027-01-12');
    assert.equal(count, 3, 'zavřený podnik se nehlásí');
    await reportProblems(kv, [ok, bad], '2027-01-13');
    assert.equal(count, 4, 'vyřešený problém, který se vrátí, je nový');
    await reportOnce(kv, 'zkouska', crashAlert('x'));
    await reportOnce(kv, 'zkouska', crashAlert('x'));
    assert.equal(count, 5);

    globalThis.fetch = async () => new Response('{}', { status: 403 });
    await assert.rejects(sendAlert(alert), /403/);
    await reportOnce(kv, 'zkouska2', crashAlert('x')); // nesmí spadnout
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.MAILGUN_API_KEY;
    delete process.env.ALERT_EMAIL;
  }
});

test('QWERTY z vlastního webu a přednost zdroje s alergeny', async () => {
  const html = '<header>Menu</header><main><div class="b-text"><p><strong>Menu 7.12.-11.12.2026</strong><br>Pondělí</p>'
    + '<table><tr><td>Chicken butter</td><td>180 Kč</td><td>7</td></tr><tr><td>Sekaná</td><td>180 Kč</td><td>1,3,7</td></tr><tr><td>Steak</td><td>205 Kč</td><td>6,7</td></tr></table></div></main><footer>x</footer>';
  const page = parsePage(html);
  assert.equal(page.text, 'Menu 7.12.-11.12.2026\nPondělí\nChicken butter 180 Kč 7\nSekaná 180 Kč 1,3,7\nSteak 205 Kč 6,7');
  assert.equal(parsePage('<main><img src="//cdn.cz/menu.jpg?ph=1"></main>').photo, 'https://cdn.cz/menu.jpg?ph=1');

  const item = { name: 'Chicken butter', price: '180 Kč', allergens: '7' };
  await kv.set(`cteni:2:${createHash('sha256').update(page.text).update('').digest('hex').slice(0, 32)}`, {
    kind: 'menu', from: '2026-12-07', to: '2026-12-11', readDay: '2026-12-07', closure: null, standing: [],
    days: [{ date: '2026-12-07', closed: false, soups: [], meals: [item] }], week: { soups: [], meals: [] },
  });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  try {
    assert.deepEqual((await fromQwertyWeb(kv, '2026-12-07')).menu.meals, [item]);
    assert.equal((await fromQwertyWeb(kv, '2026-12-14')).menu, null, 'staré menu se neukáže');

    // Čtení textu o zavření spadne, menu na fotce se přesto najde.
    const closedText = 'V pátek zavřeno', jpg = Buffer.from('\xff\xd8\xffqwerty', 'latin1');
    await kv.set(`cteni:2:${createHash('sha256').update(jpg).update(closedText).digest('hex').slice(0, 32)}`, {
      kind: 'menu', from: '2026-12-07', to: '2026-12-11', readDay: '2026-12-07', closure: null, standing: [], days: [], week: { soups: [], meals: [item] },
    });
    const textKey = `cteni:2:${createHash('sha256').update(closedText).update('').digest('hex').slice(0, 32)}`;
    const flaky = { ...kv, get: async (k) => { if (k === textKey) throw new Error('výpadek čtení'); return kv.get(k); } };
    globalThis.fetch = async (url) => new Response(String(url).includes('.jpg') ? jpg : `<main><p>${closedText}</p><img src="https://a.cz/m.jpg"></main>`);
    assert.deepEqual((await fromQwertyWeb(flaky, '2026-12-08')).menu.weekly, [item]);

    // Ceny bez "Kč" a datum jen u dne, ne v nadpisu.
    const bare = 'Pondělí 7.12. Chicken butter 180';
    await kv.set(`cteni:2:${createHash('sha256').update(bare).update('').digest('hex').slice(0, 32)}`, {
      kind: 'menu', from: null, to: null, readDay: '2026-12-07', closure: null, standing: [],
      days: [{ date: '2026-12-07', closed: false, soups: [], meals: [item] }], week: { soups: [], meals: [] },
    });
    globalThis.fetch = async () => new Response(`<main><p>${bare}</p></main>`);
    assert.deepEqual((await fromQwertyWeb(kv, '2026-12-07')).menu.meals, [item]);
    assert.equal((await fromQwertyWeb(kv, '2026-12-14')).menu, null);
    globalThis.fetch = async (url) => new Response(String(url).includes('.jpg') ? jpg : `<main><p>${closedText}</p><img src="https://a.cz/m.jpg"></main>`);
    await assert.rejects(fromQwertyWeb(kv, '2026-12-08', Date.now() - 60000), /nestihlo/);
  } finally {
    globalThis.fetch = realFetch;
  }

  const menu = (allergens) => ({ menu: { soups: [], meals: [{ name: 'Guláš', allergens }], weekly: [] }, closure: null });
  const without = menu(''), withA = menu('1, 3');
  const down = async () => { throw new Error('výpadek'); };
  assert.equal(await firstOf('x', [async () => without, async () => withA]), withA);
  assert.equal((await firstOf('x', [async () => without, down])).menu, without.menu);
  const big = { menu: { meals: Array.from({ length: 8 }, (_, i) => ({ name: `Jídlo ${i}`, allergens: '' })) }, closure: null };
  assert.equal(await firstOf('x', [async () => big, async () => withA]), big, 'jedno jídlo nenahradí celé menu');
  assert.equal(await firstOf('x', [async () => without, async () => menu('3 ks')]), without, 'počet kusů nejsou alergeny');

  const later = { meals: [{ name: 'Guláš', allergens: '' }, { name: 'Řízek', allergens: '' }] };
  keepAllergens(later, withA.menu);
  assert.deepEqual(later.meals.map(i => i.allergens), ['1, 3', '']);
});

test('doplňování menu má denní limit a po dni bez menu se zkouší jen jednou', () => {
  const day = '2027-01-05';
  const full = { id: 'a', menu: { meals: [{ name: 'Guláš' }] } };
  const closed = { id: 'c', menu: null, closure: { title: 'Dnes zavřeno' } };
  const empty = { id: 'b', menu: null };
  const today = (...restaurants) => ({ date: czDate(day), restaurants });

  assert.ok(refreshPlan(today(full, closed), {}, day, 10).skip, 'zavřený podnik se nehledá');
  assert.equal(refreshPlan(today(full, empty), { b: day }, day, 9).max, 4);
  assert.ok(refreshPlan(today(full, empty), { b: day }, day, 8).skip);
  assert.ok(refreshPlan(today(full, empty), { b: day }, day, 14).skip);
  assert.ok(refreshPlan(today(full, empty), { b: '2027-01-04' }, day, 10).skip);
  assert.equal(refreshPlan(today(full, empty), { b: '2027-01-04' }, day, 11).max, 1);
  assert.equal(refreshPlan({ date: '4. 1. 2027', restaurants: [full] }, {}, day, 8).max, 4, 'chybí celý dnešek');
  assert.equal(refreshPlan(null, null, day, 8).max, 4);
  assert.ok(refreshPlan(null, null, day, 0).skip, 'v noci se nehledá');
  assert.notEqual(refreshPlan(null, {}, day, 0).counter, refreshPlan(today(full, empty), { b: '2027-01-04' }, day, 11).counter, 'noční pokus nesebere polední');

  assert.deepEqual(updateMissing({ b: '2027-01-04', a: '2027-01-04' }, [full, empty, closed], day), { b: '2027-01-04' });
  assert.deepEqual(updateMissing(null, [empty], day), { b: day });
});

test('menu z jiného dne se nikdy nepošle a uložené se o půlnoci smaže', async () => {
  const ask = async () => {
    const out = {};
    await menusApi({}, { setHeader: (k, v) => { out[k] = v; }, json: (d) => { out.body = d; }, status() { return this; } });
    return out;
  };
  const rest = [{ id: '8518', name: 'Kancl', menu: { meals: [{ name: 'Guláš' }] } }];
  await kv.set('menus', { date: '4. 1. 2020', restaurants: rest });
  const old = await ask();
  assert.deepEqual(old.body.restaurants, []);
  assert.equal(old['Cache-Control'], 'no-store');
  await kv.set('menus', { date: czDate(todayId()), restaurants: rest });
  assert.equal((await ask()).body.restaurants.length, 1);

  assert.equal(secondsToMidnight(new Date(2027, 0, 5, 23, 59, 30)), 30);
  assert.equal(secondsToMidnight(new Date(2027, 0, 5, 0, 0, 0)), 86400);
});

test('nečitelný dokument se hlásí při každém sběru, fotka z redakce ne', async () => {
  const { createHash } = await import('node:crypto');
  const { readMenu } = await import('../lib/reader.js');
  const hash = createHash('sha256').update('rozbité').update('').digest('hex').slice(0, 32);
  await kv.set(`cteni:2:${hash}`, { failed: true });
  const opts = { restaurant: 'Nečitelný', today: '2027-01-05' };
  assert.equal(await readMenu(kv, 'rozbité', { ...opts, watch: false }), null);
  assert.equal(await kv.hlen('necitelne:Nečitelný'), 0);
  assert.equal(await readMenu(kv, 'rozbité', opts), null);
  assert.equal(await kv.hlen('necitelne:Nečitelný'), 1);
});
