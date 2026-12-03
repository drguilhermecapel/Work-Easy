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
