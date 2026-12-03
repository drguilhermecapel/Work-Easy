import { AppError } from '../lib/errors';
import { parseProjectSteps, type ProjectDraft } from '../lib/projectDraft';
import { db, unwrap, unwrapMaybe } from './client';

export async function getMyProjectPlan(accountId: string): Promise<ProjectDraft> {
  const result = await db().from('service_project_plans').select('revision, steps')
    .eq('client_id', accountId).maybeSingle();
  const plan = unwrapMaybe<NonNullable<typeof result.data>>(result);
  if (!plan) return { revision: 0, steps: [] };
  const steps = parseProjectSteps(plan.steps);
  if (!steps || !Number.isInteger(plan.revision) || plan.revision <= 0) throw new AppError('server_error');
  return { steps, revision: plan.revision };
}

type SaveResult = { status: 'saved'; revision: number } | { status: 'conflict' };

export async function saveMyProjectPlan(draft: ProjectDraft): Promise<SaveResult> {
  const result = unwrap<SaveResult>(await db().rpc('save_my_service_project', {
    p_expected_revision: draft.revision,
    p_steps: draft.steps.map(step => ({ ...step })),
  }));
  if (result.status === 'conflict') return result;
  if (result.status !== 'saved' || !Number.isInteger(result.revision) || result.revision < 1) throw new AppError('server_error');
  return result;
}

export async function publishServiceProjectNotice(bookingId: string, period: string, revision: number) {
  return unwrap<boolean>(await db().rpc('publish_service_project_notice', {
    p_booking: bookingId,
    p_expected_period: period,
    p_expected_revision: revision,
  }));
}

export async function getServiceProjectNotice(bookingId: string) {
  const result = await db().from('service_project_notices').select('created_at').eq('booking_id', bookingId).maybeSingle();
  return unwrapMaybe<NonNullable<typeof result.data>>(result);
}

export async function listServiceProjectNoticeIds() {
  const rows = unwrap<Array<{ booking_id: string }>>(await db().from('service_project_notices').select('booking_id'));
  return new Set(rows.map(row => row.booking_id));
}
