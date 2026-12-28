import { getRedis } from '../../lib/kv.js';

export default async function handler(req, res) {
  try {
    const data = await getRedis().get('menus');
    // Minutová mezipaměť Vercelu — šetří databázi a zrychluje načtení (jen pro úspěšnou odpověď)
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    if (!data) return res.json({ date: null, restaurants: [], scrapedAt: null });
    // Stálou nabídku (desítky jídel) stránka neukazuje, zná ji jen poradce. Chyby a upozornění patří jen do redakce.
    res.json({ ...data, restaurants: data.restaurants.map(({ standing, error, warning, ...r }) => r) });
  } catch (err) {
    // Radši přiznat chybu než servírovat stará nebo klamavá data
    console.error('Menu nejde načíst:', err);
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).json({ error: 'Menu se nepodařilo načíst.' });
  }
}
