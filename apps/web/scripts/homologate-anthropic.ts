// Synthetic vendor smoke test. Run with Node.js and a credential confined to a test workspace.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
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

function checkoutRevision(): string | null {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

export async function runAnthropicHomologation(args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  const plan = cases.map(item => ({ ...item, payload: JSON.stringify(messageParams(MODEL, item.maxTokens, item.request)) }));
  if (plan.some(item => new TextEncoder().encode(item.payload).length > 24_000)) throw new Error('Um corpo excede o limite do piloto.');
  if (args.length === 1 && args[0] === '--dry-run') {
    console.log(JSON.stringify({ model: MODEL, calls: plan.map(({ name, maxTokens }) => ({ name, max_output_tokens: maxTokens })), reserve_usd_micros: RESERVE_USD_MICROS }));
    return;
  }
  if (args.length !== 1 || args[0] !== '--live') throw new Error('Use --dry-run ou --live.');
  const key = env.WORKEASY_HOMOLOG_ANTHROPIC_API_KEY?.trim();
  const budget = Number(env.WORKEASY_HOMOLOG_APPROVED_USD_MICROS);
  if (!key) throw new Error('Credencial de homologação ausente no ambiente.');
  if (!Number.isSafeInteger(budget) || budget < RESERVE_USD_MICROS || budget > MAX_APPROVED_USD_MICROS) {
    throw new Error('Forneça um teto autorizado entre 22.000 e 100.000 milionésimos de dólar.');
  }

  const startedAt = new Date().toISOString();
  const revision = checkoutRevision();
  let estimatedCost = 0;
  let attempts = 0;
  let checks = 0;
  let receipts = 0;
  try {
    for (const item of plan) {
      attempts++;
      const started = performance.now();
      let requestId: string | null = null;
      let httpStatus: number | null = null;
      let inputTokens: number | null = null;
      let outputTokens: number | null = null;
      let cost: number | null = null;
      let outcome = 'transport_error';
      try {
        const response = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(30_000),
          body: item.payload,
        }).catch(() => { throw new Error(`${item.name}: falha de transporte.`); });
        const vendorRequestId = response.headers.get('request-id');
        if (vendorRequestId && /^[\w-]{1,128}$/.test(vendorRequestId)) requestId = vendorRequestId;
        httpStatus = response.status;
        outcome = 'http_error';
        if (!response.ok) throw new Error(`${item.name}: falha HTTP ${response.status}.`);

        outcome = 'invalid_response';
        const answer: VendorResponse = await response.json().catch(() => {
          throw new Error(`${item.name}: resposta HTTP sem JSON válido.`);
        });
        if (!answer || answer.model !== MODEL) throw new Error(`${item.name}: modelo da resposta fora das premissas do ensaio.`);
        const usage = answer.usage;
        outcome = 'invalid_usage';
        if (!usage || !Number.isSafeInteger(usage.input_tokens) || usage.input_tokens < 1 || usage.input_tokens > 100_000 ||
            !Number.isSafeInteger(usage.output_tokens) || usage.output_tokens < 0 || usage.output_tokens > item.maxTokens ||
            usage.cache_creation_input_tokens || usage.cache_read_input_tokens) {
          throw new Error(`${item.name}: consumo fora das premissas do ensaio.`);
        }
        inputTokens = usage.input_tokens;
        outputTokens = usage.output_tokens;
        cost = Math.ceil(inputTokens * 0.10 + outputTokens * 0.50);
        estimatedCost += cost;
        receipts++;

        outcome = 'invalid_response';
        if (!Array.isArray(answer.content) || answer.content.some(block => !block || typeof block.type !== 'string')) {
          throw new Error(`${item.name}: estrutura da resposta inválida.`);
        }
        const result = interpretResponse(answer);
        outcome = result.kind;
        if (result.kind !== 'ok') throw new Error(`${item.name}: sugestão não concluída.`);
        outcome = 'invalid_output';
        try {
          item.check(result.text);
        } catch {
          throw new Error(`${item.name}: sugestão fora do contrato.`);
        }
        outcome = 'ok';
        checks++;
      } finally {
        console.log(JSON.stringify({
          feature: item.name, model: MODEL, vendor_request_id: requestId, http_status: httpStatus,
          input_tokens: inputTokens, output_tokens: outputTokens, estimated_usd_micros: cost,
          latency_ms: Math.round(performance.now() - started), outcome,
        }));
      }
    }
  } finally {
    console.log(JSON.stringify({
      execution: 'isolated-api', revision, started_at: startedAt, finished_at: new Date().toISOString(),
      attempts, checks, attempts_with_valid_usage: receipts, estimated_total_usd_micros: estimatedCost,
    }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await runAnthropicHomologation(process.argv.slice(2), process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Falha na homologação.');
    process.exitCode = 1;
  }
}
