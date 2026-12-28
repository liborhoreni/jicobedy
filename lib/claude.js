import Anthropic from '@anthropic-ai/sdk';

export const MODEL = 'claude-sonnet-5-6';
// Ceny modelu v USD za token — z nich se počítá denní útrata poradce.
const PRICE_IN = 2 / 1e6;
const PRICE_OUT = 10 / 1e6;

// Zeptá se Claude a vrátí { data, cost, stop }. `data` je null, když odpověď není
// dokončená nebo nesedí na zadaný tvar (useknutá, odmítnutá…).
// `timeout` platí pro celou odpověď i s opakováním; knihovna sama hlídá jen její začátek.
export async function askJson({ system, content, schema, maxTokens, effort = 'low', timeout = 120000 }) {
  const client = new Anthropic({ timeout, maxRetries: 1 });
  const res = await client.messages.stream({
    model: MODEL,
    max_tokens: maxTokens, // včetně přemýšlení modelu
    ...(system && { system }),
    output_config: { effort, format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content }],
  }, { signal: AbortSignal.timeout(timeout) }).finalMessage();

  const u = res.usage;
  const cost = ((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0)) * PRICE_IN
    + (u.output_tokens || 0) * PRICE_OUT;
  let data = null;
  if (res.stop_reason === 'end_turn') {
    const text = res.content.filter(b => b.type === 'text').at(-1)?.text ?? '';
    try { data = JSON.parse(text); } catch {}
  }
  return { data, cost, stop: res.stop_reason };
}

export const obj = (properties) => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
});
export const list = (items) => ({ type: 'array', items });
export const oneOf = (...values) => ({ type: 'string', enum: values });
export const text = { type: 'string' };
export const bool = { type: 'boolean' };
export const int = { type: 'integer' };
