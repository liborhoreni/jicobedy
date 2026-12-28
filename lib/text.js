// Společné úpravy názvů, cen a alergenů.

export const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

export const plain = (s) => squash(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function normalizeAllergens(s) {
  return squash(s).replace(/\s*,\s*/g, ', ').replace(/^[,\s]+|[,\s]+$/g, '');
}

// Nejnižší cena v textu: "185/215 Kč" → 185, "175,-" → 175, "175,00 Kč" → 175, bez ceny → null.
export function priceNumber(price) {
  const nums = (String(price ?? '').replace(/(\d)[.,]\d{1,2}(?!\d)/g, '$1').match(/\d{2,4}/g) || []).map(Number);
  return nums.length ? Math.min(...nums) : null;
}

export function dedupe(items) {
  const seen = new Set();
  return items.filter(({ name }) => {
    const key = plain(name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Vrací { name, allergens } — alergeny se z názvu vytáhnou, ne zahodí.
export function splitAllergens(raw) {
  let name = squash(raw);
  let allergens = '';
  // "/1a, 3, 7/" nebo "(1, 3, 7)" na konci. Jen když je uvnitř číslice, jinak by se
  // ukrojila i závorka, která alergeny není: "Salát (vege)".
  name = name.replace(/\s*[/(]\s*([\d,\s a-zA-Z]*)\s*[/)]\s*$/, (full, inner) => {
    if (!/\d/.test(inner)) return full;
    allergens = inner;
    return '';
  });
  // "A 1, 7, 8" na konci — i s písmenem (1a) a překlepem "la" místo "1a" (Jean Paul's)
  if (!allergens) {
    name = name.replace(/\s*\bA\s*((?:\d{1,2}[a-h]?|l[a-h])(?:[\s,]+(?:\d{1,2}[a-h]?|l[a-h]))*)[\s,]*$/, (full, inner) => {
      allergens = inner.replace(/\bl(?=[a-h])/g, '1');
      return '';
    });
  }
  return { name: name.replace(/^\s*[MS]\s+/, '').trim(), allergens: normalizeAllergens(allergens) };
}

// Cena pro čtenáře: "175,-" → "175 Kč", "185/215 Kč" zůstane.
export function formatPrice(price) {
  const p = squash(price);
  if (priceNumber(p) === null) return '';
  return /kč/i.test(p) ? p : `${p.replace(/\s*,\s*-+/g, '')} Kč`;
}

// Jen čísla alergenů ("1a, 3, 7"); ze závorky "(3 ks)" v názvu se do pole dostane i počet kusů.
const ALLERGENS_RE = /^(?:A\s*)?\d{1,2}[a-z]?(?:[\s,./;]+\d{1,2}[a-z]?)*[\s,./;]*$/i;
export const hasAllergens = (menu) => Object.values(menu).flat().some(i => ALLERGENS_RE.test(i.allergens || ''));

// Má menu alergeny a je dost úplné, aby nahradilo už nalezené menu bez nich?
// Jinak by jediné jídlo z fotky "burger týdne" smazalo celou nabídku.
const countItems = (menu) => Object.values(menu).flat().length;
export const isBetterMenu = (menu, found) => hasAllergens(menu) && (!found || countItems(menu) >= countItems(found) * 0.6);
