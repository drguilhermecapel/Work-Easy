import type { ModelRequest, ModelResult } from './ai-model.ts';
import { errors } from './http.ts';

type PilotOutcome = 'ok' | 'refusal' | 'incomplete' | 'invalid_output' | 'error';

export interface PilotUsage {
  begin(userId: string, taskId: string, userLimit: number): Promise<string | null>;
  finish(id: string, outcome: PilotOutcome, latency: number, result?: ModelResult): Promise<void>;
}

/** Admit exactly one external attempt and record its outcome, even when there is no usage receipt. */
export async function runPilotAssist<T extends object>(
  pilot: PilotUsage,
  input: { userId: string; taskId?: string; userLimit: number; request: ModelRequest },
  classify: (request: ModelRequest) => Promise<ModelResult>,
  parse: (result: ModelResult) => Promise<T> | T,
): Promise<T & { suggestion_id: string }> {
  const id = await pilot.begin(input.userId, input.taskId ?? crypto.randomUUID(), input.userLimit);
  if (!id) throw errors.tooMany('assist_rate_limited', 'A ajuda com IA está indisponível para esta conta ou atingiu o limite. Continue manualmente.');
  const started = performance.now();
  let result: ModelResult | undefined;
  let outcome: PilotOutcome = 'error';
  let latency = 0;
  try {
    result = await classify(input.request);
    latency = Math.round(performance.now() - started);
    outcome = result.kind === 'ok' ? 'invalid_output' : result.kind;
    const data = await parse(result);
    outcome = 'ok';
    return { ...data, suggestion_id: id };
  } finally {
    await pilot.finish(id, outcome, result ? latency : Math.round(performance.now() - started), result);
  }
}
