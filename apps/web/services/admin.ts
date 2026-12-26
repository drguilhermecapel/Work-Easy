import { VERIFICATION_LABELS } from '../catalog/labels';
import type { VerificationStep } from '../catalog/types';
import { AppError, toAppError } from '../lib/errors';
import { formatMoney } from '../lib/money';
import { saoPauloDateTime } from '../lib/timezone';
import type { Json } from '../lib/database.types';
import { db, nullable, unwrap, unwrapMaybe } from './client';
import { occupationNames } from './occupationNames';
import type { BookingStatus } from './bookings';
import type { DataRequestKind, PlanCode, ProviderStatus } from './types';
import { getVerificationPlan, type VerificationPlan } from './verificationPlan';

// Administration: everything here is allowed only by the database (is_admin()
// in RLS and in the admin_* functions). The screens hide it from other users,
// but the real check is server side.

export const PAGE_SIZE = 25;

/** One page of a list; `hasMore` is true when a next page exists (one extra row is read to know). */
export interface Page<T> {
  rows: T[];
  hasMore: boolean;
  page: number;
}

const toPage = <T>(rows: T[], page: number): Page<T> => ({ rows: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE, page });
const from = (page: number) => page * PAGE_SIZE;
/** Inclusive end, one row past the page. */
const to = (page: number) => page * PAGE_SIZE + PAGE_SIZE;

const invalid = (message: string): AppError => new AppError('invalid_input', { message });

/** The reason an administrator gives for an action, trimmed; refuses an empty one. */
export const requireReason = (reason: string | null | undefined): string => {
  const text = reason?.trim() ?? '';
  if (!text) throw invalid('Informe o motivo. Ele fica no histórico da ação.');
  return text;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string): boolean => UUID.test(value.trim());

// ---------------------------------------------------------------------------
// Errors of the admin_* functions in the words of the administration
// ---------------------------------------------------------------------------

/** What the database says in `details` (after the code) when it refuses an admin action. */
const REFUSAL_DETAILS: Record<string, string> = {
  'file missing': 'O arquivo deste documento não está no armazenamento. Peça ao prestador para enviar de novo antes de aceitar.',
  'policy missing':
    'Esta ocupação não tem política no catálogo, então não há como saber quais documentos exigir. Cadastre a política antes de aprovar ou de incluir a ocupação.',
  'registry rejected': 'O registro profissional desta ocupação está rejeitado. Só depois de uma nova conferência a ocupação pode ser aprovada.',
  'reason required to reject': 'Informe o motivo da rejeição. O prestador vê o motivo.',
  'reason required': 'Informe o motivo. Ele fica no histórico da ação.',
};

const stepList = (steps: string): string =>
  steps
    .split(',')
    .map(step => step.trim())
    .filter(Boolean)
    .map(step => VERIFICATION_LABELS[step as VerificationStep] ?? step)
    .join('; ');

/** The registry rule of the table: the policy asks for the registry and the provider gave no number. */
export const REGISTRY_NUMBER_MISSING =
  'O prestador ainda não informou o número do registro que a política exige. Peça que ele informe o número no cadastro antes de aprovar.';

/** `invalid_setting` carries the key in English (`proposal_limit is a whole number from 1 to 10`): say it with the screen's own sentence. */
const settingRefusal = (details: string): string => {
  const key = /^([a-z_]+) is /.exec(details)?.[1] ?? '';
  const limits = (NUMBER_LIMITS as Record<string, { message: string } | undefined>)[key];
  if (limits) return `O banco recusou o valor. ${limits.message}`;
  if ((BOOLEAN_SETTINGS as readonly string[]).includes(key)) return 'O banco recusou o valor: esta configuração só aceita ligada ou desligada.';
  return 'O banco recusou o valor: confira a faixa aceita para esta configuração.';
};

/**
 * The database refuses with generic codes (`not_allowed`, `documents_missing`, `registry_required`)
 * written for the provider's screens; here the same refusal is explained for the person who administers.
 */
export const explainAdminError = (err: unknown): AppError => {
  const app = toAppError(err);
  const details = (app.cause as { details?: unknown } | null | undefined)?.details;
  const text = typeof details === 'string' ? details.trim() : '';
  if (app.code === 'registry_required') {
    return new AppError('registry_required', {
      cause: app.cause,
      detail: app.detail,
      message: 'O banco recusou: a política de uma das ocupações exige o número do registro e o prestador ainda não o informou. Peça que ele informe o número no cadastro e tente de novo.',
    });
  }
  if (/^invalid_setting\b/.test(app.detail ?? '')) {
    return new AppError('invalid_input', { cause: app.cause, detail: app.detail, message: settingRefusal(text) });
  }
  if (/^setting_without_effect\b/.test(app.detail ?? '')) {
    return new AppError('invalid_input', { cause: app.cause, detail: app.detail, message: 'Esta chave ainda não tem efeito no sistema. Por isso não pode ser ligada.' });
  }
  if (app.code === 'documents_missing') {
    const steps = stepList(text);
    return new AppError('documents_missing', {
      cause: app.cause,
      detail: app.detail,
      message: steps
        ? `O banco recusou a aprovação: falta documento aceito para ${steps}.`
        : 'O banco recusou a aprovação: faltam documentos aceitos exigidos pela política da ocupação.',
    });
  }
  if (app.code === 'not_allowed' && REFUSAL_DETAILS[text]) {
    return new AppError('not_allowed', { cause: app.cause, detail: app.detail, message: REFUSAL_DETAILS[text] });
  }
  return app;
};

/** Runs an admin call; a refusal comes out explained by `explainAdminError`. */
const guarded = async <T>(run: () => Promise<T>): Promise<T> => {
  try {
    return await run();
  } catch (err) {
    throw explainAdminError(err);
  }
};

/** Names of profiles by id; a best-effort read (an anonymized account has none). */
const profileNames = async (ids: Array<string | null>): Promise<Map<string, string>> => {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const names = new Map<string, string>();
  if (unique.length === 0) return names;
  const { data } = await db().from('profiles').select('id, full_name').in('id', unique);
  for (const row of (data ?? []) as Array<{ id: string; full_name: string | null }>) if (row.full_name) names.set(row.id, row.full_name);
  return names;
};

// ---------------------------------------------------------------------------
// Metrics (view admin_metrics)
// ---------------------------------------------------------------------------

/** The tables the view counts by status (one table of the panel each). */
export const METRIC_ENTITIES = ['requests', 'proposals', 'bookings', 'payments', 'providers'] as const;
export type MetricEntity = (typeof METRIC_ENTITIES)[number];

/** Additional funnel rows used by the panel. Ignore historical subscription and allowance rows. */
export const FUNNEL_ENTITIES = ['requests_with_proposal'] as const;
export type FunnelEntity = (typeof FUNNEL_ENTITIES)[number];

export interface MetricRow {
  entity: MetricEntity | FunnelEntity;
  status: string;
  this_week: number;
  this_month: number;
  total: number;
  /** Created in the last 7 and 30 days (rolling, unlike this_week and this_month, which are calendar). */
  last_7_days: number;
  last_30_days: number;
  /** Payments only: the sum of the amounts counted in `total` and in `this_month`; null for the rest. */
  amount_cents: number | null;
  month_amount_cents: number | null;
}

const isMetricEntity = (value: unknown): value is MetricEntity => (METRIC_ENTITIES as readonly unknown[]).includes(value);
const isFunnelEntity = (value: unknown): value is FunnelEntity => (FUNNEL_ENTITIES as readonly unknown[]).includes(value);

const METRIC_COLUMNS = 'entity, status, this_week, this_month, total, last_7_days, last_30_days, amount_cents, month_amount_cents';
const count = (value: unknown): number => Number(value) || 0;
const cents = (value: unknown): number | null => (value === null || value === undefined ? null : count(value));

export const getMetrics = async (): Promise<MetricRow[]> => {
  const rows = unwrap<Array<Record<string, unknown>>>(await db().from('admin_metrics').select(METRIC_COLUMNS));
  return rows
    .filter(row => isMetricEntity(row.entity) || isFunnelEntity(row.entity))
    .map(row => ({
      entity: row.entity as MetricRow['entity'],
      status: String(row.status),
      this_week: count(row.this_week),
      this_month: count(row.this_month),
      total: count(row.total),
      last_7_days: count(row.last_7_days),
      last_30_days: count(row.last_30_days),
      amount_cents: cents(row.amount_cents),
      month_amount_cents: cents(row.month_amount_cents),
    }));
};

/** The rows of each table of the panel; funnel rows and unknown entities are left out. */
export const groupMetrics = <Row extends { entity: string }>(rows: Row[]): Record<MetricEntity, Row[]> => {
  const grouped: Record<MetricEntity, Row[]> = { requests: [], proposals: [], bookings: [], payments: [], providers: [] };
  for (const row of rows) if (isMetricEntity(row.entity)) grouped[row.entity].push(row);
  return grouped;
};

// ---------------------------------------------------------------------------
// Operating funnel (read from the same view)
// ---------------------------------------------------------------------------

/** From request to completion; the panel lists the bookings in this order. */
export const BOOKING_FUNNEL_STATUSES: BookingStatus[] = ['requested', 'accepted', 'paid', 'in_progress', 'completed', 'released', 'canceled', 'disputed'];

/**
 * A payment counts as received once the money came in: received, held (kept by the platform while
 * the escrow is on) and released. Confirmed (not credited yet), refunded, failed and canceled do not.
 */
export const RECEIVED_PAYMENT_STATUSES: readonly string[] = ['received', 'held', 'released'];

/** Created in the last 7 days, in the last 30 days, and ever. */
export interface WindowCount {
  last7: number;
  last30: number;
  total: number;
}

export interface Funnel {
  providers: Record<ProviderStatus, number>;
  requests: WindowCount;
  /** Requests (by the day they were created) that received at least one proposal, even one withdrawn later. */
  requestsWithProposal: WindowCount;
  bookings: Array<{ status: BookingStatus; last30: number; total: number }>;
  /** Payments received, in count and in cents (gross: what the clients paid, not revenue of the platform). */
  paymentsReceived: { count: number; cents: number; monthCount: number; monthCents: number };
}

const sumOf = (rows: MetricRow[], pick: (row: MetricRow) => number): number => rows.reduce((total, row) => total + pick(row), 0);

/** The operating funnel out of the rows of admin_metrics; what the view has no row for counts as zero. */
export const buildFunnel = (rows: MetricRow[]): Funnel => {
  const of = (entity: MetricRow['entity']): MetricRow[] => rows.filter(row => row.entity === entity);
  const window = (entity: MetricRow['entity']): WindowCount => ({
    last7: sumOf(of(entity), row => row.last_7_days),
    last30: sumOf(of(entity), row => row.last_30_days),
    total: sumOf(of(entity), row => row.total),
  });
  const totalOf = (entity: MetricRow['entity'], status: string): number => sumOf(of(entity).filter(row => row.status === status), row => row.total);

  const received = of('payments').filter(row => RECEIVED_PAYMENT_STATUSES.includes(row.status));
  return {
    providers: {
      draft: totalOf('providers', 'draft'),
      pending_review: totalOf('providers', 'pending_review'),
      approved: totalOf('providers', 'approved'),
      suspended: totalOf('providers', 'suspended'),
    },
    requests: window('requests'),
    requestsWithProposal: window('requests_with_proposal'),
    bookings: BOOKING_FUNNEL_STATUSES.map(status => {
      const own = of('bookings').filter(row => row.status === status);
      return { status, last30: sumOf(own, row => row.last_30_days), total: sumOf(own, row => row.total) };
    }),
    paymentsReceived: {
      count: sumOf(received, row => row.total),
      cents: sumOf(received, row => row.amount_cents ?? 0),
      monthCount: sumOf(received, row => row.this_month),
      monthCents: sumOf(received, row => row.month_amount_cents ?? 0),
    },
  };
};

// ---------------------------------------------------------------------------
// Provider queue and review
// ---------------------------------------------------------------------------

export type RegistryStatus = 'not_required' | 'informed' | 'confirmed' | 'rejected';
export type DocumentStatus = 'submitted' | 'accepted' | 'rejected';

/** Whose turn it is (plan QT-06), decided by the database: late, due today, for the team to do, or waiting for the person. */
export type ReviewSituation = 'late' | 'today' | 'review' | 'waiting';

/** admin_provider_queue_v2 */
export interface QueueRow {
  provider_id: string;
  display_name: string;
  slug: string;
  status: ProviderStatus;
  created_at: string;
  full_name: string | null;
  phone: string | null;
  occupations: string[];
  registries_to_review: number;
  occupations_to_approve: number;
  documents_submitted: number;
  documents_accepted: number;
  documents_rejected: number;
  /** The recruiting channel of the registration (?origem= of the QR card, plan LO-07); null when unknown. */
  signup_source: string | null;
  /** The date shown to the person; null outside the review and while it waits for them. */
  review_due_at: string | null;
  situation: ReviewSituation;
  /** Steps with no accepted document, by occupation still to approve. */
  missing_steps: Partial<Record<string, VerificationStep[]>>;
  /** The team took back the approval of an occupation, and it stands. */
  withdrawn: boolean;
}

const QUEUE_COLUMNS =
  'provider_id, display_name, slug, status, created_at, full_name, phone, occupations, registries_to_review, occupations_to_approve, documents_submitted, documents_accepted, documents_rejected, signup_source, review_due_at, situation, missing_steps, withdrawn';

const COUNTS = ['registries_to_review', 'occupations_to_approve', 'documents_submitted', 'documents_accepted', 'documents_rejected'] as const;

export const listProviderQueue = async (): Promise<QueueRow[]> => {
  const rows = unwrap<QueueRow[]>(await db().from('admin_provider_queue_v2').select(QUEUE_COLUMNS)
    .order('priority').order('review_due_at').order('submitted_at').order('created_at'));
  // Counts are bigint in the view: make sure they are numbers
  return rows.map(row => {
    const next = { ...row, occupations: row.occupations ?? [], missing_steps: row.missing_steps ?? {} };
    for (const key of COUNTS) next[key] = Number(row[key]) || 0;
    return next;
  });
};

export interface ReviewCounts {
  /** Registrations that wait for the team. */
  to_review: number;
  late: number;
  waiting: number;
  documents: number;
}

/** Counters of the administration menu. */
export const getReviewCounts = async (): Promise<ReviewCounts> => {
  const raw = unwrap<Partial<ReviewCounts> | null>(await db().rpc('admin_review_counts'));
  const read = (key: keyof ReviewCounts) => Number(raw?.[key]) || 0;
  return { to_review: read('to_review'), late: read('late'), waiting: read('waiting'), documents: read('documents') };
};

// ---------------------------------------------------------------------------
// List of providers (search by name, filter by status)
// ---------------------------------------------------------------------------

/** "queue": registrations in review and approved providers with an occupation still to approve (admin_provider_queue_v2). */
export type ProviderListFilter = 'queue' | 'all' | ProviderStatus;
export const PROVIDER_LIST_FILTERS: ProviderListFilter[] = ['queue', 'all', 'pending_review', 'approved', 'suspended', 'draft'];

export interface ProviderListRow {
  id: string;
  display_name: string;
  full_name: string | null;
  slug: string;
  status: ProviderStatus;
  created_at: string;
  occupations: Array<{ slug: string; name: string }>;
  /** Occupations not approved yet. */
  occupations_to_approve: number;
  /** Review counters; only the queue view has them. */
  review: Pick<QueueRow, 'documents_submitted' | 'documents_accepted' | 'documents_rejected' | 'registries_to_review' | 'review_due_at' | 'situation' | 'missing_steps' | 'withdrawn'> | null;
  /** The recruiting channel; only the queue view has it. */
  signup_source: string | null;
}

const fold = (text: string): string => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Escapes the wildcards of LIKE so that what is typed is searched literally. */
const likeLiteral = (text: string): string => text.replace(/[\\%_]/g, char => `\\${char}`);

/**
 * Providers for the administration list. The queue filter is the work to do (read from the queue view,
 * searched here, by expected date); the other filters read the whole table, a page at a time, by name.
 */
export const listProviders = async ({
  filter = 'queue',
  search = '',
  page = 0,
}: {
  filter?: ProviderListFilter;
  search?: string;
  page?: number;
} = {}): Promise<Page<ProviderListRow>> => {
  const term = search.trim();

  if (filter === 'queue') {
    const needle = fold(term);
    const queue = (await listProviderQueue()).filter(
      row => !needle || [row.display_name, row.full_name ?? '', row.slug].some(text => fold(text).includes(needle)),
    );
    const names = await occupationNames(queue.flatMap(row => row.occupations));
    return {
      rows: queue.map(row => ({
        id: row.provider_id,
        display_name: row.display_name,
        full_name: row.full_name,
        slug: row.slug,
        status: row.status,
        created_at: row.created_at,
        occupations: row.occupations.map(slug => ({ slug, name: names.get(slug) ?? slug })),
        occupations_to_approve: row.occupations_to_approve,
        review: {
          documents_submitted: row.documents_submitted,
          documents_accepted: row.documents_accepted,
          documents_rejected: row.documents_rejected,
          registries_to_review: row.registries_to_review,
          review_due_at: row.review_due_at ?? null,
          situation: row.situation,
          missing_steps: row.missing_steps,
          withdrawn: row.withdrawn === true,
        },
        signup_source: row.signup_source ?? null,
      })),
      hasMore: false,
      page: 0,
    };
  }

  let query = db().from('providers').select(PROVIDER_COLUMNS).order('display_name', { ascending: true }).order('id', { ascending: true });
  if (filter !== 'all') query = query.eq('status', filter);
  if (term) query = query.ilike('display_name', `%${likeLiteral(term)}%`);
  const result = toPage(unwrap<AdminProvider[]>(await query.range(from(page), to(page))), page);
  const ids = result.rows.map(row => row.id);
  if (ids.length === 0) return { ...result, rows: [] };

  const [occupationRows, names] = await Promise.all([
    db().from('provider_occupations').select('provider_id, occupation_slug, is_primary, approved').in('provider_id', ids),
    profileNames(ids),
  ]);
  const occupations = unwrap<Array<{ provider_id: string; occupation_slug: string; is_primary: boolean; approved: boolean }>>(occupationRows);
  const labels = await occupationNames(occupations.map(row => row.occupation_slug));
  return {
    ...result,
    rows: result.rows.map(row => {
      const own = occupations
        .filter(o => o.provider_id === row.id)
        .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.occupation_slug.localeCompare(b.occupation_slug));
      return {
        id: row.id,
        display_name: row.display_name,
        full_name: names.get(row.id) ?? null,
        slug: row.slug,
        status: row.status,
        created_at: row.created_at,
        occupations: own.map(o => ({ slug: o.occupation_slug, name: labels.get(o.occupation_slug) ?? o.occupation_slug })),
        occupations_to_approve: own.filter(o => !o.approved).length,
        review: null,
        signup_source: null,
      };
    }),
  };
};

export interface AdminProvider {
  id: string;
  display_name: string;
  slug: string;
  bio: string | null;
  status: ProviderStatus;
  plan: PlanCode;
  created_at: string;
}

export interface AdminPolicy {
  occupation_slug: string;
  regulated: boolean;
  regulator_body: string | null;
  registry_name: string | null;
  legal_basis: string | null;
  verification: VerificationStep[];
  sources: string[] | null;
}

export interface AdminOccupation {
  provider_id: string;
  occupation_slug: string;
  /** Name in pt-BR (static catalog, else the database; the slug when neither knows it). */
  name: string;
  is_primary: boolean;
  registry_number: string | null;
  registry_uf: string | null;
  registry_status: RegistryStatus;
  approved: boolean;
  policy: AdminPolicy | null;
  /** Why the team took the approval back, when that was its last decision; undefined when it never was. */
  withdrawn?: string;
}

export interface AdminDocument {
  id: string;
  provider_id: string;
  step: VerificationStep;
  storage_path: string;
  status: DocumentStatus;
  reviewed_at: string | null;
  expires_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  /** documento_selfie sent as two files: which half this one is; null = the file covers both. */
  part?: string | null;
}

export interface ProviderDetail {
  provider: AdminProvider;
  profile: { full_name: string | null; phone: string | null } | null;
  occupations: AdminOccupation[];
  documents: AdminDocument[];
  /** Which step is asked for when (QT-03); null when it could not be read. */
  plan: VerificationPlan | null;
}

const PROVIDER_COLUMNS = 'id, display_name, slug, bio, status, plan, created_at';
const OCCUPATION_COLUMNS = 'provider_id, occupation_slug, is_primary, registry_number, registry_uf, registry_status, approved';
const DOCUMENT_COLUMNS = 'id, provider_id, step, storage_path, status, reviewed_at, expires_at, rejection_reason, created_at, part';
const POLICY_COLUMNS = 'occupation_slug, regulated, regulator_body, registry_name, legal_basis, verification, sources';

export const getProviderDetail = async (providerId: string): Promise<ProviderDetail> => {
  const [provider, profile, occupations, documents, plan] = await Promise.all([
    db().from('providers').select(PROVIDER_COLUMNS).eq('id', providerId).maybeSingle(),
    db().from('profiles').select('full_name, phone').eq('id', providerId).maybeSingle(),
    db().from('provider_occupations').select(OCCUPATION_COLUMNS).eq('provider_id', providerId).order('is_primary', { ascending: false }),
    // A purged document has no file to open (its record stays in audit_log): the list leaves it out.
    db().from('provider_documents').select(DOCUMENT_COLUMNS).eq('provider_id', providerId)
      .in('status', ['submitted', 'accepted', 'rejected']).order('created_at', { ascending: false }),
    getVerificationPlan(providerId),
  ]);
  const providerRow = unwrapMaybe<AdminProvider>(provider);
  if (!providerRow) throw new AppError('not_found');
  const occupationRows = unwrap<Array<Omit<AdminOccupation, 'policy' | 'name' | 'withdrawn'>>>(occupations);
  const documentRows = unwrap<AdminDocument[]>(documents);

  const slugs = occupationRows.map(row => row.occupation_slug);
  const names = await occupationNames(slugs);
  const policies = new Map<string, AdminPolicy>();
  if (slugs.length > 0) {
    const rows = unwrap<AdminPolicy[]>(await db().from('occupation_policies').select(POLICY_COLUMNS).in('occupation_slug', slugs));
    for (const policy of rows) policies.set(policy.occupation_slug, { ...policy, verification: policy.verification ?? [] });
  }

  // The last decision on each occupation: one taken back on purpose is not offered again in one tap
  const withdrawn = new Map<string, string | undefined>();
  if (slugs.length > 0) {
    const decisions = unwrap<Array<{ entity_id: string; data: { approved?: boolean; reason?: string | null } | null }>>(
      await db().from('audit_log').select('entity_id, data').eq('action', 'occupation.approval')
        .in('entity_id', slugs.map(slug => `${providerId}:${slug}`)).order('at', { ascending: false }),
    );
    for (const { entity_id, data } of decisions) {
      const slug = entity_id.slice(providerId.length + 1);
      if (!withdrawn.has(slug)) withdrawn.set(slug, data?.approved === false ? data.reason ?? '' : undefined);
    }
  }

  return {
    provider: providerRow,
    profile: unwrapMaybe<{ full_name: string | null; phone: string | null }>(profile),
    occupations: occupationRows.map(row => ({ ...row, name: names.get(row.occupation_slug) ?? row.occupation_slug, policy: policies.get(row.occupation_slug) ?? null, withdrawn: withdrawn.get(row.occupation_slug) })),
    documents: documentRows,
    plan,
  };
};

/**
 * Verification steps that keep the occupation from being approved. The server's plan decides (a step of the payout
 * stage does not block, and the photo document needs its selfie); without it, every step needs an accepted document.
 */
export const missingSteps = (
  policy: AdminPolicy | null,
  documents: Pick<AdminDocument, 'step' | 'status'>[],
  plan: VerificationPlan | null = null,
): VerificationStep[] =>
  (policy?.verification ?? []).filter(step => {
    const planned = plan?.steps.find(item => item.step === step);
    return planned
      ? planned.stage !== 'repasse' && planned.state !== 'accepted'
      : !documents.some(d => d.step === step && d.status === 'accepted');
  });

/** Steps needed to enter that have no accepted document yet; without the server's plan, every step of every occupation. */
export const entrySteps = (occupations: AdminOccupation[], documents: AdminDocument[], plan: VerificationPlan | null): VerificationStep[] =>
  plan
    ? plan.steps.filter(item => item.stage === 'entrada' && item.state !== 'accepted').map(item => item.step)
    : [...new Set(occupations.flatMap(item => missingSteps(item.policy, documents)))];

/** Where one verification step of a policy stands: accepted, sent (to review), only rejected, or nothing sent. */
export type StepState = 'accepted' | 'submitted' | 'rejected' | 'missing';

export interface StepStatus {
  step: VerificationStep;
  state: StepState;
  /** Every document of the provider for this step, newest first as given. */
  documents: AdminDocument[];
  /** Asked for only before the first payout, by the receiving account: it does not hold the approval. */
  payout: boolean;
}

/** The steps the policy asks for, each with its state (an accepted document wins over a sent one, a sent one over a rejected one). */
export const stepStatuses = (policy: AdminPolicy | null, documents: AdminDocument[], plan: VerificationPlan | null = null): StepStatus[] =>
  (policy?.verification ?? []).map(step => {
    const own = documents.filter(d => d.step === step);
    const planned = plan?.steps.find(item => item.step === step);
    if (planned) return { step, state: planned.state, documents: own, payout: planned.stage === 'repasse' };
    const state: StepState = own.some(d => d.status === 'accepted')
      ? 'accepted'
      : own.some(d => d.status === 'submitted')
        ? 'submitted'
        : own.some(d => d.status === 'rejected')
          ? 'rejected'
          : 'missing';
    return { step, state, documents: own, payout: false };
  });

/** Whether the policy asks for the professional registry, so the occupation must carry a registry number. */
export const requiresRegistry = (policy: Pick<AdminPolicy, 'verification'> | null): boolean =>
  Boolean(policy?.verification?.includes('registro_profissional'));

/** Whether the occupation has a registry number on file (blank counts as none). */
export const hasRegistryNumber = (occupation: Pick<AdminOccupation, 'registry_number'>): boolean => Boolean(occupation.registry_number?.trim());

/**
 * Whether the screen offers "approve occupation": every step of the policy accepted, a registry
 * number on file when the policy asks for the registry, and a registry that was not rejected. It is
 * the same rule as admin_set_occupation_approval (and the registry rule of the table, which raises
 * registry_required), shown to save a trip; the database is the one that decides.
 */
export const approvalCheck = (
  occupation: Pick<AdminOccupation, 'registry_status' | 'policy'> & Partial<Pick<AdminOccupation, 'registry_number'>>,
  documents: AdminDocument[],
  plan: VerificationPlan | null = null,
): { ok: boolean; reason: string | null } => {
  if (occupation.registry_status === 'rejected') {
    return { ok: false, reason: 'O registro está rejeitado. Com ele rejeitado a ocupação não pode ser aprovada.' };
  }
  // Without a policy nothing says which documents are required, so the database refuses too
  if (!occupation.policy) {
    return { ok: false, reason: 'Esta ocupação não tem política no catálogo, então não há como saber quais documentos exigir.' };
  }
  // A number that was not read (undefined) is not a number that is missing: only an empty one blocks
  if (requiresRegistry(occupation.policy) && occupation.registry_number !== undefined && !hasRegistryNumber({ registry_number: occupation.registry_number })) {
    return { ok: false, reason: REGISTRY_NUMBER_MISSING };
  }
  const missing = missingSteps(occupation.policy, documents, plan);
  if (missing.length > 0) {
    return { ok: false, reason: `Falta documento aceito para: ${missing.map(step => VERIFICATION_LABELS[step] ?? step).join('; ')}.` };
  }
  return { ok: true, reason: null };
};

/**
 * Link to the search for the public lookup of the professional council, only when the policy names
 * a registry. The registry number and the state are NOT sent to the search engine: it is the
 * administrator who types the number the screen shows into the council's own lookup. The app does
 * not know each council's address, and the result is not read back.
 */
export const registryLookupUrl = (policy: Pick<AdminPolicy, 'registry_name' | 'regulator_body'> | null): string | null => {
  const registry = policy?.registry_name?.trim();
  if (!registry) return null;
  const terms = ['consulta pública', registry, policy?.regulator_body?.trim()].filter(Boolean).join(' ');
  return `https://www.google.com/search?q=${encodeURIComponent(terms)}`;
};

/** Signed address (5 minutes) of a file in the private bucket provider-documents. */
export const SIGNED_URL_SECONDS = 300;

/** The view is recorded first: when the record fails, no address is returned. */
export const createDocumentUrl = async (storagePath: string): Promise<string> => {
  await guarded(async () =>
    unwrapMaybe<unknown>(await db().rpc('admin_log_document_view', { p_storage_path: storagePath })),
  );
  const { data, error } = await db().storage.from('provider-documents').createSignedUrl(storagePath, SIGNED_URL_SECONDS);
  if (error) throw toAppError(error);
  if (!data?.signedUrl) throw new AppError('not_found');
  return data.signedUrl;
};

/** Files the page can show as an image; the others open in a new tab. */
export const isImagePath = (path: string): boolean => /\.(jpe?g|png|webp)$/i.test(path);

/**
 * The image behind a signed address, to show on the page: the content policy of the site only accepts images of its
 * own, so the file is read and shown from memory. null when it cannot be read; the address still opens in a new tab.
 */
export const fetchDocumentImage = async (address: string): Promise<Blob | null> => {
  try {
    const response = await fetch(address, { cache: 'no-store' });
    return response.ok ? await response.blob() : null;
  } catch {
    return null;
  }
};

/** Accepts or rejects a document; rejecting needs a reason (the provider sees it). */
export const reviewDocument = async (documentId: string, accept: boolean, reason?: string): Promise<DocumentStatus> => {
  const text = accept ? reason?.trim() || null : requireReason(reason);
  const data = await guarded(async () =>
    unwrapMaybe<unknown>(await db().rpc('admin_review_document', { p_document: documentId, p_accept: accept, p_reason: nullable(text) })),
  );
  return data === 'accepted' || data === 'rejected' ? data : accept ? 'accepted' : 'rejected';
};

export const setRegistryStatus = async (
  providerId: string,
  occupation: string,
  status: 'confirmed' | 'rejected',
  reason: string,
): Promise<RegistryStatus> => {
  const text = requireReason(reason);
  await guarded(async () =>
    unwrapMaybe<unknown>(
      await db().rpc('admin_set_registry_status', { p_provider: providerId, p_occupation: occupation, p_status: status, p_reason: text }),
    ),
  );
  return status;
};

export const setProviderStatus = async (providerId: string, status: 'approved' | 'suspended', reason: string): Promise<ProviderStatus> => {
  const text = requireReason(reason);
  await guarded(async () =>
    unwrapMaybe<unknown>(await db().rpc('admin_set_provider_status', { p_provider: providerId, p_status: status, p_reason: text })),
  );
  return status;
};

/** Approves or withdraws one occupation of a provider (approving needs the accepted documents the policy asks for). */
export const setOccupationApproval = async (providerId: string, occupation: string, approved: boolean, reason: string): Promise<boolean> => {
  const text = requireReason(reason);
  await guarded(async () =>
    unwrapMaybe<unknown>(
      await db().rpc('admin_set_occupation_approval', {
        p_provider: providerId,
        p_occupation: occupation,
        p_approved: approved,
        p_reason: text,
      }),
    ),
  );
  return approved;
};

// ---------------------------------------------------------------------------
// Disputes
// ---------------------------------------------------------------------------

/** admin_open_disputes */
export interface DisputeRow {
  booking_id: string;
  occupation_slug: string;
  /** tstzrange text */
  period: string;
  price_cents: number;
  platform_fee_cents: number;
  origin: 'platform' | 'own';
  client_id: string | null;
  client_name: string | null;
  provider_id: string | null;
  provider_name: string | null;
  disputed_at: string | null;
  payment_statuses: string[];
}

const DISPUTE_COLUMNS =
  'booking_id, occupation_slug, period, price_cents, platform_fee_cents, origin, client_id, client_name, provider_id, provider_name, disputed_at, payment_statuses';

export const listOpenDisputes = async (): Promise<DisputeRow[]> =>
  unwrap<DisputeRow[]>(await db().from('admin_open_disputes').select(DISPUTE_COLUMNS)).map(row => ({
    ...row,
    payment_statuses: row.payment_statuses ?? [],
  }));

/** Current context for one open dispute. The admin view checks access again on each read. */
export const getOpenDisputeContext = async (bookingId: string) =>
  unwrapMaybe<Pick<DisputeRow, 'period' | 'price_cents' | 'disputed_at' | 'payment_statuses'>>(
    await db().from('admin_open_disputes').select('period, price_cents, disputed_at, payment_statuses')
      .eq('booking_id', bookingId).maybeSingle(),
  );

/** Only state and time are needed for the handoff, which omits actors and free-form reasons. */
export const getRecentDisputeStates = async (bookingId: string) =>
  unwrap<Array<{ to_status: BookingStatus; at: string }>>(
    await db().from('booking_events').select('to_status, at').eq('booking_id', bookingId)
      .order('at', { ascending: false }).order('id', { ascending: false }).range(0, 1),
  );

/** How an administrator may close a dispute. */
export type DisputeOutcome = Extract<BookingStatus, 'released' | 'canceled'>;

export const resolveDispute = async (bookingId: string, outcome: DisputeOutcome, reason: string): Promise<DisputeOutcome> => {
  const text = requireReason(reason);
  await guarded(async () => unwrapMaybe<unknown>(await db().rpc('admin_resolve_dispute', { p_booking: bookingId, p_to: outcome, p_reason: text })));
  return outcome;
};

// ---------------------------------------------------------------------------
// Payments (list of the table; `raw` is never read: the grant is by column)
// ---------------------------------------------------------------------------

export type AdminPaymentStatus = 'pending' | 'confirmed' | 'received' | 'held' | 'released' | 'refunded' | 'failed' | 'canceled';
export const PAYMENT_STATUSES: AdminPaymentStatus[] = ['pending', 'confirmed', 'received', 'held', 'released', 'refunded', 'failed', 'canceled'];

export interface AdminPayment {
  id: string;
  booking_id: string | null;
  quote_id: string | null;
  provider_id: string | null;
  payer_id: string | null;
  method: 'pix' | 'credit_card' | 'boleto' | 'undefined';
  amount_cents: number;
  platform_fee_cents: number;
  status: AdminPaymentStatus;
  escrow: boolean;
  due_date: string | null;
  created_at: string;
  provider_name?: string | null;
}

const PAYMENT_COLUMNS =
  'id, booking_id, quote_id, provider_id, payer_id, method, amount_cents, platform_fee_cents, status, escrow, due_date, created_at';

export interface PaymentFilters {
  /** Only this payment (the link of the "Exigem atenção" list). */
  id?: string;
  status?: AdminPaymentStatus | '';
  /** "YYYY-MM-DD" in São Paulo, inclusive */
  from?: string;
  /** "YYYY-MM-DD" in São Paulo, inclusive */
  to?: string;
  page?: number;
}

const nextDay = (day: string): string => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
};

/** Start (inclusive) and end (exclusive) instants of a São Paulo date interval. */
export const periodBounds = (fromDay?: string, toDay?: string): { start: string | null; end: string | null } => {
  const start = fromDay ? saoPauloDateTime(fromDay, '00:00') : null;
  const end = toDay ? saoPauloDateTime(nextDay(toDay), '00:00') : null;
  if ((fromDay && !start) || (toDay && !end)) throw invalid('Confira as datas do período.');
  if (start && end && start.getTime() >= end.getTime()) throw invalid('A data inicial não pode ser depois da data final.');
  return { start: start?.toISOString() ?? null, end: end?.toISOString() ?? null };
};

export const listPayments = async ({ id, status, from: fromDay, to: toDay, page = 0 }: PaymentFilters = {}): Promise<Page<AdminPayment>> => {
  const { start, end } = periodBounds(fromDay, toDay);
  if (id && !isUuid(id)) throw invalid('O pagamento do link não foi reconhecido. Abra a lista e escolha de novo.');
  let query = db().from('payments').select(PAYMENT_COLUMNS).order('created_at', { ascending: false });
  if (id) query = query.eq('id', id.trim());
  if (status) query = query.eq('status', status);
  if (start) query = query.gte('created_at', start);
  if (end) query = query.lt('created_at', end);
  const rows = unwrap<AdminPayment[]>(await query.range(from(page), to(page)));
  const result = toPage(rows, page);

  const providerIds = [...new Set(result.rows.map(row => row.provider_id).filter((id): id is string => Boolean(id)))];
  if (providerIds.length > 0) {
    const { data } = await db().from('providers').select('id, display_name').in('id', providerIds);
    const names = new Map(((data ?? []) as Array<{ id: string; display_name: string }>).map(p => [p.id, p.display_name]));
    result.rows = result.rows.map(row => ({ ...row, provider_name: row.provider_id ? names.get(row.provider_id) ?? null : null }));
  }
  return result;
};

// ---------------------------------------------------------------------------
// Payments that need a person (view admin_payments_attention)
// ---------------------------------------------------------------------------

/** The audit entries the webhook writes when money needs a manual decision. */
export type PaymentAttentionAction = 'payment.refund_failed' | 'payment.received_after_cancel' | 'payment.service_split_review';

/** One row of admin_payments_attention: an open audit entry with the payment it is about. */
export interface PaymentAttentionEvent {
  audit_id: number;
  action: PaymentAttentionAction;
  at: string;
  data: Record<string, unknown>;
}

/** A payment with every open entry of the view, newest first. */
export interface PaymentAttention {
  payment_id: string;
  booking_id: string | null;
  provider_id: string | null;
  provider_name: string | null;
  method: AdminPayment['method'] | null;
  amount_cents: number;
  status: AdminPaymentStatus;
  events: PaymentAttentionEvent[];
}

interface AttentionRow {
  audit_id: number;
  action: PaymentAttentionAction;
  at: string;
  data: Record<string, unknown> | null;
  payment_id: string;
  booking_id: string | null;
  provider_id: string | null;
  method: AdminPayment['method'] | null;
  amount_cents: number;
  status: AdminPaymentStatus;
}

const ATTENTION_COLUMNS = 'audit_id, action, at, data, payment_id, booking_id, provider_id, method, amount_cents, status';
/** Most entries read at once; an operation with more open cases than this has a bigger problem. */
export const ATTENTION_LIMIT = 200;

export interface PaymentAttentionList {
  payments: PaymentAttention[];
  /** More open entries exist than the screen reads. */
  truncated: boolean;
}

/**
 * Payments with an open payment.refund_failed or payment.received_after_cancel entry, newest first.
 * "Open" is decided by the view: a later payment.refunded_after_cancel or payment.reviewed closes it.
 */
export const listPaymentsNeedingAttention = async (): Promise<PaymentAttentionList> => {
  const rows = unwrap<AttentionRow[]>(
    await db()
      .from('admin_payments_attention')
      .select(ATTENTION_COLUMNS)
      .order('at', { ascending: false })
      .order('audit_id', { ascending: false })
      .range(0, ATTENTION_LIMIT),
  );
  const truncated = rows.length > ATTENTION_LIMIT;
  const byPayment = new Map<string, PaymentAttention>();
  for (const row of rows.slice(0, ATTENTION_LIMIT)) {
    const event: PaymentAttentionEvent = { audit_id: row.audit_id, action: row.action, at: row.at, data: row.data ?? {} };
    const known = byPayment.get(row.payment_id);
    if (known) known.events.push(event);
    else
      byPayment.set(row.payment_id, {
        payment_id: row.payment_id,
        booking_id: row.booking_id,
        provider_id: row.provider_id,
        provider_name: null,
        method: row.method,
        amount_cents: row.amount_cents,
        status: row.status,
        events: [event],
      });
  }
  const payments = [...byPayment.values()];

  const providerIds = [...new Set(payments.map(p => p.provider_id).filter((id): id is string => Boolean(id)))];
  if (providerIds.length > 0) {
    const { data } = await db().from('providers').select('id, display_name').in('id', providerIds);
    const names = new Map(((data ?? []) as Array<{ id: string; display_name: string }>).map(p => [p.id, p.display_name]));
    for (const payment of payments) payment.provider_name = payment.provider_id ? names.get(payment.provider_id) ?? null : null;
  }
  return { payments, truncated };
};

/**
 * Records that a payment needing manual action was dealt with (audit `payment.reviewed`, with the
 * reason). The reason is required here and in the database.
 */
export const markPaymentReviewed = async (paymentId: string, reason: string): Promise<void> => {
  const text = requireReason(reason);
  await guarded(async () => unwrapMaybe<unknown>(await db().rpc('admin_review_payment', { p_payment: paymentId, p_reason: text })));
};

// ---------------------------------------------------------------------------
// Settings (platform_settings, written only by admin_set_setting)
// ---------------------------------------------------------------------------

export const BOOLEAN_SETTINGS = ['commission_enabled', 'service_recurring_commission_enabled', 'escrow_enabled'] as const;
export const NUMBER_SETTINGS = ['proposal_limit', 'labor_lock_days_per_week'] as const;
export type BooleanSettingKey = (typeof BOOLEAN_SETTINGS)[number];
export type NumberSettingKey = (typeof NUMBER_SETTINGS)[number];

export interface SettingRow {
  key: string;
  value: unknown;
  internal: boolean;
  updated_at: string | null;
}

export const listSettings = async (): Promise<SettingRow[]> =>
  unwrap<SettingRow[]>(await db().from('platform_settings').select('key, value, internal, updated_at').order('key', { ascending: true }));

/** Limits checked by admin_set_setting. */
export const NUMBER_LIMITS: Record<NumberSettingKey, { min: number; max: number; message: string }> = {
  proposal_limit: { min: 1, max: 10, message: 'O limite de propostas por pedido vai de 1 a 10.' },
  labor_lock_days_per_week: { min: 1, max: 7, message: 'Os dias por semana vão de 1 a 7.' },
};

/** Text typed for a number setting → the value to store, or the sentence explaining what is wrong. */
export const parseNumberSetting = (key: NumberSettingKey, text: string): { value: number } | { error: string } => {
  const typed = text.trim();
  if (typed === '') return { error: 'Informe um valor.' };
  const value = /^\d+$/.test(typed) ? Number(typed) : null;
  if (value === null || !Number.isSafeInteger(value)) return { error: 'Informe um número inteiro.' };
  const limits = NUMBER_LIMITS[key];
  if (value < limits.min || value > limits.max) return { error: limits.message };
  return { value };
};

export const setSetting = async (key: BooleanSettingKey | NumberSettingKey, value: boolean | number): Promise<void> => {
  if (typeof value === 'number') {
    const limits = NUMBER_LIMITS[key as NumberSettingKey];
    if (!limits || !Number.isInteger(value) || value < limits.min || value > limits.max) throw invalid(limits?.message ?? 'Valor inválido.');
  }
  await guarded(async () => unwrapMaybe<unknown>(await db().rpc('admin_set_setting', { p_key: key, p_value: value })));
};

/** The exact words an administrator types to turn a money feature on. */
export const ENABLE_PHRASES: Record<BooleanSettingKey, string> = {
  commission_enabled: 'ligar comissão',
  service_recurring_commission_enabled: 'ligar comissão recorrente',
  // Same words as copy/admin/ligado.ts: the switch is on two screens and neither is the easy way in (DD240)
  escrow_enabled: 'assumo o risco sem advogado',
};

const normalizePhrase = (text: string): string =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Typed confirmation matches the phrase (case, accents and extra spaces do not matter). */
export const phraseMatches = (typed: string, phrase: string): boolean => normalizePhrase(typed) === normalizePhrase(phrase);

// ---------------------------------------------------------------------------
// Audit log (read only) and LGPD requests
// ---------------------------------------------------------------------------

export interface AuditRow {
  id: number;
  actor_id: string | null;
  actor_name?: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  data: Record<string, unknown>;
  at: string;
}

/** The provider an audit row is about (entity `provider`, or `provider_occupation` whose id is "provider:occupation"), when it has one. */
export const auditProviderId = (entity: string, entityId: string | null): string | null => {
  if (!entityId) return null;
  const id = entity === 'provider' ? entityId : entity === 'provider_occupation' ? entityId.split(':')[0] : '';
  return isUuid(id) ? id : null;
};

export interface AuditFilters {
  entity?: string;
  actor?: string;
  page?: number;
}

const AUDIT_COLUMNS = 'id, actor_id, action, entity, entity_id, data, at';

export const listAudit = async ({ entity, actor, page = 0 }: AuditFilters = {}): Promise<Page<AuditRow>> => {
  const actorId = actor?.trim();
  if (actorId && !isUuid(actorId)) throw invalid('O ator é o identificador (UUID) de um usuário, como aparece na lista.');
  let query = db().from('audit_log').select(AUDIT_COLUMNS).order('at', { ascending: false }).order('id', { ascending: false });
  if (entity?.trim()) query = query.eq('entity', entity.trim());
  if (actorId) query = query.eq('actor_id', actorId);
  const result = toPage(unwrap<AuditRow[]>(await query.range(from(page), to(page))), page);
  const names = await profileNames(result.rows.map(row => row.actor_id));
  result.rows = result.rows.map(row => ({ ...row, data: row.data ?? {}, actor_name: row.actor_id ? names.get(row.actor_id) ?? null : null }));
  return result;
};

export type DataRequestStatus = 'pending' | 'processing' | 'completed' | 'failed';
export const DATA_REQUEST_STATUSES: DataRequestStatus[] = ['pending', 'processing', 'completed', 'failed'];

export interface DataRequestRow {
  id: string;
  user_id: string | null;
  user_name?: string | null;
  kind: DataRequestKind;
  status: DataRequestStatus;
  completed_at: string | null;
  result_path: string | null;
  created_at: string;
}

export const listDataRequests = async ({ status, page = 0 }: { status?: DataRequestStatus | ''; page?: number } = {}): Promise<Page<DataRequestRow>> => {
  let query = db()
    .from('data_requests')
    .select('id, user_id, kind, status, completed_at, result_path, created_at')
    .order('created_at', { ascending: false });
  if (status) query = query.eq('status', status);
  const result = toPage(unwrap<DataRequestRow[]>(await query.range(from(page), to(page))), page);
  const names = await profileNames(result.rows.map(row => row.user_id));
  result.rows = result.rows.map(row => ({ ...row, user_name: row.user_id ? names.get(row.user_id) ?? null : null }));
  return result;
};

// ---------------------------------------------------------------------------
// Reports (content_reports, read through admin_list_reports)
// ---------------------------------------------------------------------------

export const REPORT_STATUSES = ['open', 'actioned', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export type ReportTargetType = 'provider' | 'review' | 'request';

export interface ReportRow {
  id: string;
  created_at: string;
  status: ReportStatus;
  target_type: ReportTargetType;
  target_id: string;
  target_user_id: string | null;
  /** Provider name (profile and review) or occupation slug (request); null once the target is gone. */
  target_label: string | null;
  /** The text that was reported, as it is now. */
  target_text: string | null;
  reason: string;
  details: string | null;
  reporter_id: string | null;
  resolution_note: string | null;
  resolved_at: string | null;
  open_reports_on_target: number;
}

export const REPORTS_PAGE_SIZE = 20;

export const listReports = async ({ status, page = 0 }: { status?: ReportStatus | ''; page?: number } = {}): Promise<{ rows: ReportRow[]; hasMore: boolean }> => {
  const rows = unwrap<ReportRow[]>(
    await db().rpc('admin_list_reports', { p_status: nullable(status || null), p_limit: REPORTS_PAGE_SIZE + 1, p_offset: page * REPORTS_PAGE_SIZE }),
  );
  return { rows: rows.slice(0, REPORTS_PAGE_SIZE), hasMore: rows.length > REPORTS_PAGE_SIZE };
};

export const RESOLUTION_NOTE_MAX = 1000;

/** Closes a report as acted on or dismissed. The action itself (unpublish, suspend) is done with the other admin tools. */
export const resolveReport = async (id: string, status: Exclude<ReportStatus, 'open'>, note: string): Promise<void> => {
  const text = note.trim();
  if (text.length > RESOLUTION_NOTE_MAX) throw new AppError('invalid_input', { message: `A anotação pode ter até ${RESOLUTION_NOTE_MAX} caracteres.` });
  unwrapMaybe<unknown>(await db().rpc('admin_resolve_report', { p_report: id, p_status: status, p_note: nullable(text || null) }));
};

export const countOpenReports = async (): Promise<number> => {
  const { count, error } = await db().from('content_reports').select('id', { count: 'exact', head: true }).eq('status', 'open');
  if (error) throw toAppError(error);
  return count ?? 0;
};

// ---------------------------------------------------------------------------
// Waiting list and daily funnel
// ---------------------------------------------------------------------------

export interface WaitlistSummaryRow {
  neighborhood_id: string;
  neighborhood_name: string;
  occupation_slug: string | null;
  entries: number;
  last_entry_at: string;
}

/** Demand outside the pilot neighborhoods, most asked first. */
export const getWaitlistSummary = async (): Promise<WaitlistSummaryRow[]> =>
  unwrap<WaitlistSummaryRow[]>(await db().rpc('admin_waitlist_summary')).map(row => ({ ...row, entries: Number(row.entries) }));

export interface WorkerWaitlistRow {
  occupation_slug: string;
  neighborhood_name: string;
  waiting: number;
}

/** Who wants to work outside the launch cell, counted per occupation and district (plan QT-02), never who. */
export const getWorkerWaitlistSummary = async (): Promise<WorkerWaitlistRow[]> =>
  unwrapMaybe<WorkerWaitlistRow[]>(await db().rpc('admin_worker_waitlist_summary')) ?? [];

/** Steps of the product funnel, in the order a request travels (events of public.product_events). */
export const FUNNEL_EVENTS = [
  'request_created',
  'proposal_sent',
  'booking_requested',
  'booking_accepted',
  'payment_received',
  'review_published',
  'provider_submitted',
  'provider_approved',
  'occupation_approved',
] as const;
export type FunnelEvent = (typeof FUNNEL_EVENTS)[number];

export interface DailyFunnelRow {
  /** "YYYY-MM-DD", São Paulo. */
  day: string;
  counts: Partial<Record<FunnelEvent, number>>;
}

const isFunnelEvent = (value: unknown): value is FunnelEvent => (FUNNEL_EVENTS as readonly unknown[]).includes(value);

/** One row per day of the window that had any event, newest first; a day without events has no row. */
export const groupDailyFunnel = (rows: Array<{ day: string; event: string; events: number | string }>): DailyFunnelRow[] => {
  const days = new Map<string, DailyFunnelRow>();
  for (const row of rows) {
    if (!isFunnelEvent(row.event)) continue;
    const entry = days.get(row.day) ?? { day: row.day, counts: {} };
    entry.counts[row.event] = (entry.counts[row.event] ?? 0) + Number(row.events);
    days.set(row.day, entry);
  }
  return [...days.values()].sort((a, b) => b.day.localeCompare(a.day));
};

/** Events per day between two São Paulo dates, both included (admin_funnel_daily accepts up to 400 days). */
export const getDailyFunnel = async (fromDay: string, toDay: string): Promise<DailyFunnelRow[]> =>
  groupDailyFunnel(
    unwrap<Array<{ day: string; event: string; events: number | string }>>(await db().rpc('admin_funnel_daily', { p_from: fromDay, p_to: toDay })),
  );

export interface JourneyFunnelRow {
  journey: string;
  step: string;
  starts: number;
  finishes: number;
  abandons: number;
  /** Median seconds between start and finish; null without any finished pair. */
  medianSeconds: number | null;
  /** Events the hourly cap dropped in the period (the same number on every row). */
  dropped: number;
}

/** Where people stop, per journey and step, between two São Paulo dates (admin_journey_funnel, plan FD-01). */
export const getJourneyFunnel = async (fromDay: string, toDay: string): Promise<JourneyFunnelRow[]> =>
  (unwrap<Array<Record<string, number | string | null>> | null>(await db().rpc('admin_journey_funnel', { p_from: fromDay, p_to: toDay })) ?? []).map(row => ({
    journey: String(row.journey),
    step: String(row.step),
    starts: Number(row.starts ?? 0),
    finishes: Number(row.finishes ?? 0),
    abandons: Number(row.abandons ?? 0),
    medianSeconds: row.median_seconds === null || row.median_seconds === undefined ? null : Number(row.median_seconds),
    dropped: Number(row.dropped ?? 0),
  }));

export interface SearchMisses {
  terms: { term: string; total: number }[];
  /** Searches whose words appeared fewer than 3 times: counted, never shown. */
  rare: number;
}

/** What people searched without finding, between two dates (admin_search_misses, plan SC-14). */
export const getSearchMisses = async (fromDay: string, toDay: string): Promise<SearchMisses> =>
  unwrap<SearchMisses>(await db().rpc('admin_search_misses', { p_from: fromDay, p_to: toDay }));

// ---------------------------------------------------------------------------
// Launch controls (platform_settings care_line_open and pilot_neighborhoods)
// ---------------------------------------------------------------------------

/** Opens or closes the care line in the menu of every account (docs/DECISOES.md, D12). */
export const setCareLineOpen = async (open: boolean): Promise<void> => {
  await guarded(async () => unwrapMaybe<unknown>(await db().rpc('admin_set_setting', { p_key: 'care_line_open', p_value: open })));
};

/** "moema, Vila-Mariana ,," → ["moema", "vila-mariana"]: slugs in lower case, without repeats or blanks. */
export const parsePilotSlugs = (text: string): string[] => [
  ...new Set(
    text
      .split(/[\s,;]+/)
      .map(item => item.trim().toLowerCase())
      .filter(Boolean),
  ),
];

/**
 * Neighborhoods the request form offers; the empty list offers all of them. The database refuses a
 * slug that is not a neighborhood, so a typo cannot quietly hide the filter.
 */
export const setPilotNeighborhoods = async (slugs: string[]): Promise<void> => {
  await guarded(async () => unwrapMaybe<unknown>(await db().rpc('admin_set_setting', { p_key: 'pilot_neighborhoods', p_value: slugs })));
};

// ---------------------------------------------------------------------------
// "Hoje" (plan LO-05): what the owner has to do today, in one read.
// ---------------------------------------------------------------------------

export const TODAY_COUNTERS = [
  'providers_to_review', 'occupations_to_approve', 'requests_without_proposal', 'payments_to_review',
  'open_disputes', 'open_reports', 'waitlist', 'ride_proposals',
] as const;
export type TodayCounter = (typeof TODAY_COUNTERS)[number];

export interface TodayRequest {
  id: string;
  occupation: string;
  occupation_name: string;
  neighborhood: string;
  created_at: string;
  urgent: boolean;
}

export interface AdminToday {
  counts: Record<TodayCounter, number>;
  waitlist_top: { neighborhood: string; entries: number } | null;
  requests: TodayRequest[];
  rides_on: boolean;
  /** Money of other people in the platform's Asaas account, and what in it waits for somebody (DD240). */
  held: Record<'cents' | 'to_refund' | 'stuck' | 'late', number>;
}

export const getAdminToday = async (): Promise<AdminToday> => {
  const raw = unwrap<Partial<AdminToday> | null>(await db().rpc('admin_today'));
  const counts = Object.fromEntries(TODAY_COUNTERS.map(key => [key, Number(raw?.counts?.[key] ?? 0)])) as Record<TodayCounter, number>;
  return {
    counts,
    waitlist_top: raw?.waitlist_top ?? null,
    requests: Array.isArray(raw?.requests) ? raw.requests : [],
    rides_on: raw?.rides_on === true,
    held: { cents: 0, to_refund: 0, stuck: 0, late: 0, ...raw?.held },
  };
};

// ---------------------------------------------------------------------------
// Gate scoreboard (plan LO-06): liquidity of the cell and the 4 gate levels of O08.
// ---------------------------------------------------------------------------

export interface GateCell {
  occupation: string;
  district: string;
  district_name: string;
  approved: number;
  requests_14d: number;
  in_2h_14d: number;
  paid_30d: number;
  policy: boolean;
}
export interface GateWeek { week: string; requests: number; in_2h: number }
export interface GateDistrict {
  district: string;
  district_name: string;
  weeks: GateWeek[];
  approved: number;
  green_weeks_8: number;
  ok: boolean;
}
export interface LiquidityGates {
  today: string;
  cell: GateCell[];
  districts: GateDistrict[];
  city: {
    districts_green_8w: number;
    paid_total: number;
    paid_30d: number;
    repurchase: { clients: number; again: number };
    disputed: number;
    commission_on: boolean;
  };
  country: { paid_30d: number };
}

export const getLiquidityGates = async (): Promise<LiquidityGates> => {
  const raw = unwrap<LiquidityGates | null>(await db().rpc('admin_liquidity_gates', {}));
  if (!raw) throw new AppError('unknown');
  return {
    ...raw,
    cell: raw.cell ?? [],
    districts: raw.districts ?? [],
    city: { ...raw.city, repurchase: raw.city?.repurchase ?? { clients: 0, again: 0 } },
  };
};

// ---------------------------------------------------------------------------
// "O que está ligado" (plan FD-12): one read with everything that changes the behaviour of the product. The screen
// only shows; each change goes through admin_set_setting or the four-eyes console, both audited.

export const CHANNELS = [
  'email', 'whatsapp', 'web_push', 'android_push', 'ios_push', 'payments', 'payments_webhook', 'ai', 'route', 'address',
] as const;
export type Channel = (typeof CHANNELS)[number];

export interface SwitchboardSetting {
  key: string;
  value: Json;
  internal: boolean;
  has_effect: boolean;
  changed_at: string | null;
  changed_by: string | null;
}
export interface RideSignal {
  signal: 'location' | 'push' | 'guest_price' | 'offer_details' | 'public_share';
  enabled: boolean;
  evidence_ref: string | null;
  valid_until: string | null;
}
export interface Validity {
  item: string;
  label: string;
  due_at: string;
  days_left: number;
}
export interface Switchboard {
  settings: SwitchboardSetting[];
  rides: {
    environment: string;
    domains: Array<{ domain: string; label: string; active: number | null; pending: number }>;
    signals: RideSignal[];
  };
  validities: Validity[];
  channels: Array<{ channel: string; configured: boolean; reported_at: string }>;
  ai_pilot_accounts: number;
}

/** Days before the end when an item asks for attention (the same number as private.ops_validity_alerts). */
export const VALIDITY_WARNING_DAYS = 30;
export const nearTheEnd = (validities: Validity[]): Validity[] => validities.filter(v => v.days_left <= VALIDITY_WARNING_DAYS);

export const getSwitchboard = async (): Promise<Switchboard> => {
  const raw = unwrap<Partial<Switchboard> | null>(await db().rpc('admin_switchboard'));
  return {
    settings: raw?.settings ?? [],
    rides: { environment: raw?.rides?.environment ?? '', domains: raw?.rides?.domains ?? [], signals: raw?.rides?.signals ?? [] },
    validities: raw?.validities ?? [],
    channels: raw?.channels ?? [],
    ai_pilot_accounts: raw?.ai_pilot_accounts ?? 0,
  };
};

export interface AiUsage {
  calls: number;
  spent_usd_micros: number;
  limit_usd_micros: number;
}
/** The spending of the assistants in the last 24 hours, as the daily ceiling counts it (plan FD-14). */
export const getAiUsage = async (): Promise<AiUsage> => unwrap<AiUsage>(await db().rpc('admin_ai_usage'));

/** AI is billed in millionths of a dollar. */
export const formatUsdMicros = (micros: number): string => formatMoney(micros / 10_000, 'USD');

/** Stores one setting; the database checks the type and the range, refuses what has no effect and writes the audit row. */
export const saveSetting = async (key: string, value: Json): Promise<void> => {
  try {
    unwrapMaybe<unknown>(await db().rpc('admin_set_setting', { p_key: key, p_value: value }));
  } catch (error) {
    throw explainAdminError(error);
  }
};
