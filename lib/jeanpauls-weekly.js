import { createHash } from 'crypto';
import Anthropic from '@anthropic-ai/sdk';
import { weekKey } from './date';

// Týdenní menu Jean Paul's (pobočka Běhounská) NENÍ na menicka.cz — žije jen
// v týdenním PDF "obědového menu" na jpbistro.cz. Tento modul ho najde,
// stáhne a přes Claude vytáhne řádek "Týdenní menu pondělí–pátek".
//
// Denní menu Jean Paul's na jicobédy pochází z menicka.cz (id 3884 = Běhounská),
// takže týdenní položku z této PDF přidáváme ke stejné pobočce → konzistentní.

const BEHOUNSKA_URL = 'https://www.jpbistro.cz/behounska/';

// PDF, ze kterého Claude menu nevyčetl, 45 minut znovu neposíláme: /api/refresh je veřejné
// a každý pokus stojí peníze. Déle ne, ať náhodné selhání nezablokuje menu až do oběda.
// Zvlášť od 'jeanpauls:week', kde musí zůstat poslední správné menu.
const FAILED_KEY = 'jeanpauls:neuspech';
async function markFailed(kv, hash) {
  if (!kv) return;
  try { await kv.set(FAILED_KEY, hash, { ex: 45 * 60 }); } catch {}
}

const WEEKLY_SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          price: { type: 'string' },
          allergens: { type: 'string' },
        },
        required: ['name', 'price', 'allergens'],
        additionalProperties: false,
      },
    },
  },
  required: ['found', 'items'],
  additionalProperties: false,
};

// Najde URL obědového/týdenního menu PDF (NE jídelní lístek / vinnou kartu).
async function findWeeklyPdfUrl() {
  const res = await fetch(BEHOUNSKA_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0 (jicobedy menu fetcher)' },
  });
  const html = await res.text();
  const urls = [...html.matchAll(/href="([^"]+\.pdf)"/gi)].map(m => m[1]);
  if (!urls.length) return null;

  // Vyřaď jídelní lístek / vinnou kartu — chceme PDF s denním+týdenním menu.
  const menuPdf = urls.find(u => !/listek|listk|vinn|karta/i.test(u));
  return menuPdf || urls[0];
}

// Vrátí pole { name, price } pro týdenní menu, nebo [] když nic nenajde.
export async function fetchJeanPaulsWeekly(kv) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return [];

  // Poslední úspěšně načtený týden. Když teď něco selže (jpbistro.cz neodpoví,
  // Claude vrátí prázdno), vrátíme radši tohle než nic — jeden zaškobrtnutý scrape
  // nesmí lidem vymazat týdenní menu, které už jednou bylo správně načtené.
  // Ale JEN pokud je záznam z tohoto týdne: týdenní menu platí po–pá, takže starší
  // zápis by znamenal ukazovat jídlo z minulého týdne. To radši neukážeme nic.
  let cached = null;
  if (kv) {
    try { cached = await kv.get('jeanpauls:week'); } catch {}
  }
  const fallback = () => {
    if (!cached || !Array.isArray(cached.items)) return [];
    if (cached.weekKey !== weekKey()) {
      console.warn("Jean Paul's: v cache je jen minulý týden, radši nic neukazujeme");
      return [];
    }
    return cached.items;
  };

  const pdfUrl = await findWeeklyPdfUrl();
  if (!pdfUrl) {
    console.warn("Jean Paul's: na jpbistro.cz nenalezeno PDF s menu");
    return fallback();
  }

  const pdfRes = await fetch(pdfUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (jicobedy menu fetcher)' },
  });
  if (!pdfRes.ok) {
    console.warn(`Jean Paul's: PDF ${pdfUrl} vrátilo HTTP ${pdfRes.status}`);
    return fallback();
  }
  const buffer = await pdfRes.arrayBuffer();

  // Web občas místo souboru vrátí HTML (ochrana proti robotům) i s kódem 200.
  // Bez téhle kontroly to putuje Claudovi, ten v tom logicky menu nenajde a vrátí prázdno.
  if (Buffer.from(buffer).subarray(0, 4).toString('latin1') !== '%PDF') {
    console.warn("Jean Paul's: odpověď není PDF (nejspíš ochranná stránka)");
    return fallback();
  }

  // Cache podle OBSAHU PDF, ne podle URL: Jean Paul's přepisuje pořád stejný soubor
  // (Behounska.pdf), takže cache na URL se nikdy neobnovila a týdenní menu zamrzlo
  // na tom, co tam bylo poprvé. Stažení PDF je zadarmo, Claude voláme jen při změně.
  const hash = createHash('sha256').update(Buffer.from(buffer)).digest('hex');
  if (cached && cached.hash === hash && Array.isArray(cached.items)) return cached.items;

  let failedHash = null;
  if (kv) {
    try { failedHash = await kv.get(FAILED_KEY); } catch {}
  }
  if (failedHash === hash) {
    console.warn("Jean Paul's: tohle PDF se před chvílí nepodařilo přečíst, Claude znovu nevoláme");
    return fallback();
  }

  const base64 = Buffer.from(buffer).toString('base64');

  const client = new Anthropic({ apiKey });
  const response = await client.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: 6000, // včetně přemýšlení modelu
    output_config: { effort: 'low', format: { type: 'json_schema', schema: WEEKLY_SCHEMA } },
    messages: [{
      role: 'user',
      content: [
        { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } },
        { type: 'text', text: `Toto je obědové menu restaurace Jean Paul's.

Na konci sekce s denními menu je samostatná sekce nadepsaná "Týdenní menu pondělí–pátek" — jedno (nebo více) jídel dostupných celý týden.

Vrať POUZE položky z této sekce "Týdenní menu pondělí–pátek".

Pravidla:
- "found" = true pokud sekce Týdenní menu existuje, jinak false a prázdné "items"
- "name" = název jídla VČETNĚ přílohy/popisu, ale BEZ alergenů (nezahrnuj "A 1,3,7,8" apod.) a BEZ gramáže
- "price" = cena ve formátu "185 Kč"; pokud chybí, prázdný string
- "allergens" = čísla alergenů u daného jídla jako čárkou oddělený seznam, např. "1, 3, 7" (jen čísla, bez písmene "A" a bez slova "alergeny"). Pokud u jídla žádné alergeny uvedené nejsou, vrať prázdný string ""
- IGNORUJ denní menu (Pondělí/Úterý/…), à la carte, nápoje, dezerty — chci JEN sekci "Týdenní menu pondělí–pátek"` },
      ],
    }],
  });

  if (response.stop_reason !== 'end_turn') {
    console.warn(`Jean Paul's: Claude nedokončil odpověď (${response.stop_reason})`);
    await markFailed(kv, hash);
    return fallback();
  }

  let items = [];
  try {
    const text = response.content.find(b => b.type === 'text')?.text ?? '';
    const json = JSON.parse(text);
    if (json.found && Array.isArray(json.items)) {
      items = json.items
        .filter(it => it && it.name)
        .map(it => ({
          name: String(it.name).trim(),
          price: (it.price || '').trim(),
          allergens: (it.allergens || '').trim(),
        }));
    }
  } catch {
    console.warn("Jean Paul's: odpověď Claude nešla přečíst");
    await markFailed(kv, hash);
    return fallback();
  }

  if (!items.length) {
    console.warn("Jean Paul's: v PDF se nenašla sekce Týdenní menu");
    await markFailed(kv, hash);
    return fallback();
  }

  // ulož nacachovaný týden (jen když se něco našlo, ať prázdek nezablokuje pozdější pokus)
  if (kv) {
    try { await kv.set('jeanpauls:week', { url: pdfUrl, hash, weekKey: weekKey(), items }); } catch {}
  }
  return items;
}
