// Synthetic vendor smoke test. Run with Node.js and a credential confined to a test workspace.
import { interpretResponse, messageParams, type ModelRequest, type ModelResponseLike } from '../supabase/functions/_shared/ai-model.ts';
import { ASSIST_SYSTEM_PROMPT, assertLiteralAssistSummary, assistSchema, buildAssistUserMessage, parseAssistOutput } from '../supabase/functions/_shared/assist.ts';
import { QUOTE_ASSIST_SYSTEM_PROMPT, allowedUnits, buildQuoteUserMessage, parseQuoteOutput, quoteSchema } from '../supabase/functions/_shared/quote-assist.ts';

const MODEL = 'claude-haiku-5-5';
const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const RESERVE_USD_MICROS = 22_000;
const MAX_APPROVED_USD_MICROS = 100_000;
const text = 'Preciso pintar duas paredes da sala. O cliente fornece a tinta.';
const candidates = [{ slug: 'pintor', name: 'Pintor' }, { slug: 'diarista', name: 'Diarista' }];
const occupation = { slug: 'pintor', name: 'Pintor', priceUnits: ['m2'] };
const references = [{ label: 'Pintura de parede', unit_price_cents: 3500, unit: 'm2' as const }];
const units = allowedUnits(occupation);

const cases: Array<{ name: string; maxTokens: number; request: ModelRequest; check: (output: string) => void }> = [
  {
    name: 'request-assist',
    maxTokens: 700,
    request: { system: ASSIST_SYSTEM_PROMPT, user: buildAssistUserMessage(text, candidates), schema: assistSchema(candidates) },
    check(output) {
      const suggestion = parseAssistOutput(output, candidates);
      assertLiteralAssistSummary(suggestion.summary, text);
      if (suggestion.occupation_slug !== 'pintor') throw new Error('Categoria de pintura incorreta.');
    },
  },
  {
    name: 'quote-assist',
    maxTokens: 1200,
    request: {
      system: QUOTE_ASSIST_SYSTEM_PROMPT,
      user: buildQuoteUserMessage({ description: text, occupation, references, units }),
      schema: quoteSchema(references, units),
    },
    check(output) {
      if (!parseQuoteOutput(output, { references, units }).sections) throw new Error('Orçamento sem as seções obrigatórias.');
    },
  },
];

type Usage = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };
type VendorResponse = ModelResponseLike & { model: string; usage: Usage };

async function run(): Promise<void> {
  const plan = cases.map(item => ({ ...item, payload: JSON.stringify(messageParams(MODEL, item.maxTokens, item.request)) }));
  if (plan.some(item => new TextEncoder().encode(item.payload).length > 24_000)) throw new Error('Um corpo excede o limite do piloto.');
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--dry-run') {
    console.log(JSON.stringify({ model: MODEL, calls: plan.map(({ name, maxTokens }) => ({ name, max_output_tokens: maxTokens })), reserve_usd_micros: RESERVE_USD_MICROS }));
    return;
  }
  if (args.length !== 1 || args[0] !== '--live') throw new Error('Use --dry-run ou --live.');
  const key = process.env.WORKEASY_HOMOLOG_ANTHROPIC_API_KEY?.trim();
  const budget = Number(process.env.WORKEASY_HOMOLOG_APPROVED_USD_MICROS);
  if (!key) throw new Error('Credencial de homologação ausente no ambiente.');
  if (!Number.isSafeInteger(budget) || budget < RESERVE_USD_MICROS || budget > MAX_APPROVED_USD_MICROS) {
    throw new Error('Forneça um teto autorizado entre 22.000 e 100.000 milionésimos de dólar.');
  }

  let estimatedCost = 0;
  for (const item of plan) {
    const started = performance.now();
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      body: item.payload,
    });
    if (!response.ok) throw new Error(item.name + ' falhou com HTTP ' + response.status + '.');
    const answer: VendorResponse = await response.json().catch(() => {
      throw new Error(item.name + ' devolveu uma resposta HTTP sem JSON válido.');
    });
    const result = interpretResponse(answer);
    const usage = answer.usage;
    if (!usage || !Number.isSafeInteger(usage.input_tokens) || usage.input_tokens < 1 || usage.input_tokens > 100_000 ||
        !Number.isSafeInteger(usage.output_tokens) || usage.output_tokens < 0 || usage.output_tokens > item.maxTokens ||
        usage.cache_creation_input_tokens || usage.cache_read_input_tokens) {
      throw new Error(item.name + ' reportou consumo fora das premissas do ensaio.');
    }
    const cost = Math.ceil(usage.input_tokens * 0.10 + usage.output_tokens * 0.50);
    estimatedCost += cost;
    console.log(JSON.stringify({
      feature: item.name, model: answer.model, vendor_request_id: response.headers.get('request-id'),
      input_tokens: usage.input_tokens, output_tokens: usage.output_tokens,
      estimated_usd_micros: cost, latency_ms: Math.round(performance.now() - started), outcome: result.kind,
    }));
    if (result.kind !== 'ok') throw new Error(item.name + ' não concluiu a sugestão.');
    item.check(result.text);
  }
  console.log(JSON.stringify({ checks: plan.length, estimated_total_usd_micros: estimatedCost }));
}

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Falha na homologação.');
  process.exitCode = 1;
}
