const HEADERS = { 'User-Agent': 'Mozilla/5.0 (jicobedy menu fetcher)' };

// Timeout, ať zaseknutý web restaurace nepodrží celý sběr.
async function get(url) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} odpovědělo ${res.status}`);
  return res;
}

export async function fetchHtml(url) {
  const res = await get(url);
  const buffer = await res.arrayBuffer();
  // menicka.cz dřív posílala windows-1250, teď UTF-8 — rozhoduje hlavička.
  const charset = (res.headers.get('content-type') || '').match(/charset=([\w-]+)/i)?.[1] || 'utf-8';
  return new TextDecoder(charset).decode(buffer);
}

export async function fetchFile(url) {
  return Buffer.from(await (await get(url)).arrayBuffer());
}
