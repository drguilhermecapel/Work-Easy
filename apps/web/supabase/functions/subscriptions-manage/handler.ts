// Older clients can cancel an existing Asaas renewal. Never create a
// subscription, trial, customer or charge, including on a stale app build.
import { AsaasError, type AsaasClient } from '../_shared/asaas-client.ts';
import {
  type AuditEntry, type AuthUser, type BaseDeps, auditSafely, corsOf, toHttpError, validated,
} from '../_shared/handler-kit.ts';
import { errors, readJson, route } from '../_shared/http.ts';
import { planAfterCancel } from '../_shared/subscriptions.ts';
import type { PlanCode, SubscriptionStatus } from '../_shared/types.ts';
import { object, oneOf } from '../_shared/validate.ts';

export interface SubscriptionRow {
  provider_id: string;
  plan: PlanCode;
  status: SubscriptionStatus;
  asaas_subscription_id: string | null;
  current_period_end: string | null;
  canceled_at: string | null;
}

export interface SubscriptionsDeps extends BaseDeps {
  asaas: AsaasClient | null;
  session(req: Request): Promise<{
    user: AuthUser;
    getProvider(): Promise<{ id: string } | null>;
  } | null>;
  admin: {
    getSubscription(providerId: string): Promise<SubscriptionRow | null>;
    saveSubscription(row: SubscriptionRow): Promise<void>;
    setProviderPlan(providerId: string, plan: PlanCode): Promise<void>;
    audit(entry: AuditEntry): Promise<void>;
  };
}

const Body = object({ action: oneOf(['subscribe', 'cancel'] as const) });

export function handler(req: Request, deps: SubscriptionsDeps): Promise<Response> {
  return route(req, { methods: ['POST'], ...corsOf(deps), onError: deps.logError }, async () => {
    const session = await deps.session(req);
    if (!session) throw errors.unauthorized();
    const input = validated(Body, await readJson(req));
    if (input.action === 'subscribe') {
      throw errors.conflict('service_commission_only', 'O Work Easy não vende mais assinaturas nem oferece períodos de teste.');
    }
    const asaas = deps.asaas;
    if (!asaas) throw errors.paymentsNotConfigured();
    const provider = await session.getProvider();
    if (!provider || provider.id !== session.user.id) throw errors.notAllowed('Disponível apenas para prestadores.');
    const current = await deps.admin.getSubscription(provider.id);
    const now = deps.now();
    if (!current || current.status === 'canceled' || !current.asaas_subscription_id) {
      throw errors.conflict('no_subscription', 'Não há assinatura ativa para cancelar.');
    }
    const subscriptionId = current.asaas_subscription_id;
    try {
      await asaas.deleteSubscription(subscriptionId);
    } catch (error) {
      // Already removed in Asaas (404): only the local rows are left to update
      if (!(error instanceof AsaasError && error.status === 404)) throw toHttpError(error);
    }
    const plan = planAfterCancel(current.current_period_end, now);
    await deps.admin.saveSubscription({ ...current, status: 'canceled', canceled_at: now.toISOString() });
    await deps.admin.setProviderPlan(provider.id, plan);
    await auditSafely(deps, {
      actor_id: provider.id,
      action: 'subscription.cancel',
      entity: 'subscriptions',
      entity_id: provider.id,
      data: { asaas_subscription_id: subscriptionId, plan_after: plan },
    });
    return {
      data: {
        status: 'canceled' as const,
        plan,
        pro_until: plan === 'pro' ? current.current_period_end : null,
      },
    };
  });
}
