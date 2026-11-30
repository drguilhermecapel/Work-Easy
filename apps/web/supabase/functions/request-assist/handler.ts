// request-assist (cliente, fase 3): turns free text into a structured request
// draft { occupation_slug, urgent, summary } with Claude on the server. The
// occupation is chosen only among catalog candidates and validated again
// here. Without ANTHROPIC_API_KEY the function answers 503. Every call costs
// money on the platform's account, so each user gets `hourlyLimit` calls in any
// 60-minute window (429 above it). The quota is taken atomically in the database
// (take_assist_quota: the calls granted to the user in the last 60 minutes) before
// the model is called, so a burst of simultaneous requests cannot pass the limit.
//
// Off by default: the text leaves the platform for a third-party model, so the
// function answers 503 feature_disabled until platform_settings holds
// `request_assist_enabled` as JSON true (an admin sets it with admin_set_setting).
// A missing key or any other value keeps it off. While on, the text reaches the
// model only after redactPersonalData (redact.ts): no CPF, CNPJ, phone, e-mail,
// link or CEP.

import { runPilotAssist, type PilotUsage } from '../_shared/ai-pilot.ts';
import { AI_CONSENT_REQUIRED_MESSAGE, type AiUsage, type ModelRequest, type ModelResult } from '../_shared/ai-model.ts';
import {
  ASSIST_SYSTEM_PROMPT, AssistOutputError, assistSchema, buildAssistUserMessage, type OccupationCandidate,
  parseAssistOutput, rankOccupations, TEXT_MAX, TEXT_MIN,
} from '../_shared/assist.ts';
import { type AuthUser, type BaseDeps, corsOf, validated } from '../_shared/handler-kit.ts';
import { errors, HttpError, readJson, route } from '../_shared/http.ts';
import { object, optional, string, uuid } from '../_shared/validate.ts';
import { redactPersonalData } from './redact.ts';

/** platform_settings.request_assist_enabled: only the JSON boolean true turns the assistant on. */
export const requestAssistSwitchOn = (value: unknown): boolean => value === true;

export type ClassifyRequest = ModelRequest;
export type ClassifyResult = ModelResult;

/** The same quota and consent rule of the other assistants (see AiUsage). */
export type AssistUsage = AiUsage;

export interface AssistDeps extends BaseDeps {
  /** platform_settings.request_assist_enabled is true (see requestAssistSwitchOn). A read failure rejects: nothing is sent. */
  featureEnabled(): Promise<boolean>;
  /** Null when ANTHROPIC_API_KEY is not set. */
  classify: ((request: ClassifyRequest) => Promise<ClassifyResult>) | null;
  /** Calls per user in any 60-minute window (ASSIST_HOURLY_LIMIT). */
  hourlyLimit: number;
  usage: AssistUsage;
  pilot?: PilotUsage;
  session(req: Request): Promise<{ user: AuthUser; listOccupations(): Promise<OccupationCandidate[]> } | null>;
}

const Body = object({ text: string({ min: TEXT_MIN, max: TEXT_MAX }), task_id: optional(uuid()) });

export function handler(req: Request, deps: AssistDeps): Promise<Response> {
  return route(req, { methods: ['POST'], ...corsOf(deps), onError: deps.logError }, async () => {
    // Checked first: while the switch is off, no session, quota or model call happens
    if (!(await deps.featureEnabled())) {
      throw new HttpError(503, 'feature_disabled', 'O assistente de pedidos está desligado nesta plataforma. Preencha o pedido manualmente.');
    }
    const session = await deps.session(req);
    if (!session) throw errors.unauthorized();
    const classify = deps.classify;
    if (!classify) {
      throw new HttpError(503, 'assist_not_configured', 'O assistente de pedidos depende de configuração no servidor (ANTHROPIC_API_KEY).');
    }
    // What the model receives: the text without contact and document numbers
    const input = validated(Body, await readJson(req));
    const text = redactPersonalData(input.text);

    // Consent first, like the other assistants: without the recorded agreement nothing is sent and no quota is spent
    if (deps.hourlyLimit >= 1 && !(await deps.usage.consented(session.user.id))) {
      throw new HttpError(403, 'assist_consent_required', AI_CONSENT_REQUIRED_MESSAGE);
    }
    if (deps.hourlyLimit < 1 || (!deps.pilot && !(await deps.usage.take(session.user.id, deps.hourlyLimit)))) {
      throw errors.tooMany(
        'assist_rate_limited',
        'Você atingiu o limite de pedidos organizados pelo assistente nos últimos 60 minutos. Tente de novo mais tarde ou preencha o pedido manualmente.',
      );
    }

    const catalog = await session.listOccupations();
    const candidates = rankOccupations(text, catalog);
    const request = {
      system: ASSIST_SYSTEM_PROMPT,
      user: buildAssistUserMessage(text, candidates),
      schema: assistSchema(candidates),
    };
    const parse = (result: ClassifyResult) => {
      if (result.kind === 'refusal') {
        throw new HttpError(422, 'assist_declined', 'Não foi possível organizar este texto. Preencha o pedido manualmente.');
      }
      if (result.kind === 'incomplete') {
        deps.logError(new Error(`request-assist incomplete: ${result.reason}`));
        throw new HttpError(502, 'assist_unavailable', 'O assistente não concluiu a resposta. Preencha o pedido manualmente.');
      }
      try {
        const parsed = parseAssistOutput(result.text, candidates);
        if (deps.pilot) {
          const source = text.replace(/\s+/g, ' ').trim();
          const excerpt = parsed.summary.replace(/…$/, '');
          // A substitute excerpt could reintroduce identifying details excluded by the prompt.
          if (!excerpt || !source.includes(excerpt)) {
            throw new AssistOutputError('model summary is not a literal excerpt');
          }
        }
        return { ...parsed, candidates: candidates.map(c => ({ slug: c.slug, name: c.name })) };
      } catch (error) {
        if (error instanceof AssistOutputError) {
          deps.logError(error);
          throw new HttpError(502, 'assist_unavailable', 'O assistente devolveu uma resposta inválida. Preencha o pedido manualmente.');
        }
        throw error;
      }
    };
    const data = deps.pilot
      ? await runPilotAssist(deps.pilot, { userId: session.user.id, taskId: input.task_id, userLimit: deps.hourlyLimit, request }, classify, parse)
      : parse(await classify(request));
    return { data };
  });
}
