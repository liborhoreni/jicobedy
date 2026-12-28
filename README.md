# JIC obědy

Dnešní polední nabídka restaurací kolem JIC na jicobedy.cz, s poradcem „Chci poradit“.

## Jak to funguje

1. **Sběr** (`lib/collect.js`, zdroje v `lib/sources/`): weby restaurací, jejich PDF, Facebook Kanclu přes placené Apify (`lib/sources/apify.js`; záloha menicka.cz), web QWERTY (záloha: vkládací okénko Facebooku, bez klíče a zdarma) a lepsimenu.cz jako záloha. Když první zdroj neuvádí alergeny, zkusí se další. PDF a fotky čte `lib/reader.js` přes AI, každý dokument jen jednou.
2. **Stránka** (`pages/index.js`): menu, filtry, srdíčka, náhodné jídlo. Kdo nevaří, má u sebe obrázek, důvod a datum, kdy zase otevře.
3. **Poradce** (`lib/advisor.js`): AI vidí jen veřejné menu a vrací čísla jídel. Názvy a ceny dosazuje kód, větu kontroluje `checkAnswer`.
4. **Blokace** (`lib/visitor.js`): podle cookie, vždy jen jeden prohlížeč, nikdy IP adresa.
5. **Redakce** (`/redakce`): dotazy, vzkazy, odblokování, statistiky, stav sběru. Heslo `ADMIN_PASSWORD`, při vývoji `jic`.
6. **Hlídač** (`lib/alert.js`): v pondělí při druhém sběru (9–10 h, v létě 10–11 h) pošle přes Mailgun e-mail, když některému podniku chybí menu nebo sběr spadl. Zavřené podniky nehlásí.

## Vývoj

```bash
npm run dev      # data jsou v data/kv.json, živé databáze se to nedotkne
npm test
node --env-file=.env.local scripts/sber.js [RRRR-MM-DD]     # zkušební sběr
node --env-file=.env.local scripts/zkouska-poradce.js       # po každé změně zadání pro AI, asi 0,2 USD
```

Potřebná nastavení jsou v `.env.example`, rozvrh sběru ve `vercel.json`.
