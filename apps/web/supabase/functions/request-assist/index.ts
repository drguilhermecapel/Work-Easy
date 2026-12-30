// Claude API reference used (2026-10-22): Anthropic TypeScript SDK
// (https://github.com/anthropics/anthropic-sdk-typescript), structured outputs
// via output_config.format (json_schema), effort via output_config.effort.
//
// Model: this is a short classification (pick one of at most 20 slugs, one
// boolean, a 3-sentence summary), so it runs on Claude Haiku 5.5, the cheapest
// current model ($0.10 / $0.50 per million tokens), with thinking off and effort
// low. Haiku 5.5 has no server-side refusal fallback: a refusal is answered
// with the "fill it in manually" message.
import { createClassifier } from '../_runtime/anthropic.ts';
import { PILOT_MODEL, pilotUsage } from '../_runtime/ai-pilot.ts';
import { aiConsentGranted, authenticate, config, logError, must, now, serve, serviceClient } from '../_runtime/supabase.ts';
import { fetchAllRows, type OccupationCandidate, quotaGranted } from '../_shared/assist.ts';
import { handler, type AssistDeps, requestAssistSwitchOn } from './handler.ts';

const MAX_TOKENS = 700;

const deps: AssistDeps = {
  siteUrl: config.siteUrl,
  allowDevOrigins: config.allowDevOrigins,
  now,
  logError,
  async featureEnabled() {
    // Same reader shape as the platform's other switches (private.setting_bool): a missing row is off
    const row = must(
      await serviceClient().from('platform_settings').select('value').eq('key', 'request_assist_enabled').maybeSingle(),
    ) as { value: unknown } | null;
    return requestAssistSwitchOn(row?.value);
  },
  classify: config.anthropicApiKey
    ? createClassifier({ apiKey: config.anthropicApiKey, model: PILOT_MODEL, maxTokens: MAX_TOKENS,
      fallback: 'Preencha o pedido manualmente.', pilot: true })
    : null,
  pilot: pilotUsage('request_assist'),
  hourlyLimit: config.assistHourlyLimit,
  usage: {
    consented: aiConsentGranted,
    // One call to the database, serialized per user: it counts the calls granted to the user in the
    // last 60 minutes and grants one more only while below the limit (take_assist_quota).
    async take(userId, limit) {
      return quotaGranted(
        must(await serviceClient().rpc('take_assist_quota', { p_user: userId, p_limit: limit })),
      );
    },
  },
  async session(req) {
    const caller = await authenticate(req);
    if (!caller) return null;
    return {
      user: caller.user,
      listOccupations() {
        // PostgREST cuts a response at max_rows (1000), so read the catalog page by page
        return fetchAllRows<OccupationCandidate>(async (from, to) =>
          (must(await caller.db.from('occupations').select('slug, name, synonyms').eq('is_active', true).order('slug').range(from, to)) as
            | OccupationCandidate[]
            | null) ?? []);
      },
    };
  },
};

serve(req => handler(req, deps));
