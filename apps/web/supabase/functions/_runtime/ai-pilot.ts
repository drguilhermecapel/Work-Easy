import type { PilotUsage } from '../_shared/ai-pilot.ts';
import { logError, must, serviceClient } from './supabase.ts';

/** Amounts are approximate USD micros from the public Haiku 5.5 rate, without cache. */
export const PILOT_MODEL = 'claude-haiku-5-5';
const CONFIG = {
  request_assist: 'o20-a2/haiku55-standard-2026-11-29',
  quote_assist: 'o20-a1/haiku55-standard-2026-11-29',
} as const;

export function pilotUsage(feature: 'request_assist' | 'quote_assist'): PilotUsage {
  return {
    async begin(userId, taskId, userLimit) {
      const result = must(await serviceClient().rpc('begin_ai_pilot_call', {
        p_user: userId, p_feature: feature, p_task: taskId, p_user_limit: userLimit,
        p_model: PILOT_MODEL, p_config_version: CONFIG[feature],
      }));
      return typeof result === 'string' ? result : null;
    },
    async finish(id, outcome, latency, result) {
      const usage = result?.usage;
      const cost = usage && !usage.cached && usage.input <= 100_000
        ? Math.ceil(usage.input * 0.10 + usage.output * 0.50)
        : null;
      try {
        must(await serviceClient().rpc('finish_ai_pilot_call', {
          p_id: id, p_outcome: outcome, p_latency: latency,
          p_input: usage?.input ?? null, p_output: usage?.output ?? null, p_cost: cost,
        }));
      } catch {
        // The reserved attempt remains visible for reconciliation. Never record payloads or vendor errors here.
        logError(new Error('ai_pilot_finish_failed'));
      }
    },
  };
}
