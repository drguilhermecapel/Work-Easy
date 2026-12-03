import { findOccupation } from '../catalog';
import { projectDraftKey } from './requestDraft';

export interface ProjectStep {
  id: number;
  occupation: string;
  after: number[];
  requestId: string | null;
}

export interface ProjectDraft {
  revision: number;
  steps: ProjectStep[];
}

/** A dependency must appear before its dependent step. This also rules out cycles. */
export function isProjectOrderValid(steps: ProjectStep[]): boolean {
  const seen = new Set<number>();
  for (const step of steps) {
    if (seen.has(step.id) || !step.after.every(dependency => seen.has(dependency))) return false;
    seen.add(step.id);
  }
  return true;
}

export function parseProjectSteps(value: unknown): ProjectStep[] | null {
  if (!Array.isArray(value)) return null;
  const entries = value.filter((step): step is ProjectStep =>
    step && Number.isSafeInteger(step.id) && step.id > 0 &&
    typeof step.occupation === 'string' && !!findOccupation(step.occupation) &&
    Array.isArray(step.after) && step.after.every(Number.isSafeInteger) &&
    (step.requestId === null || typeof step.requestId === 'string'),
  );
  const linked = entries.flatMap(step => step.requestId ? [step.requestId] : []);
  if (entries.length !== value.length || !isProjectOrderValid(entries) || new Set(linked).size !== linked.length) return null;
  return entries.map(({ id, occupation, after, requestId }) => ({ id, occupation, after, requestId }));
}

export function readProjectDraft(accountId: string): ProjectDraft | null {
  try {
    const raw = sessionStorage.getItem(projectDraftKey(accountId));
    if (raw === null) return null;
    const stored = JSON.parse(raw);
    // Older sessions kept only the step array and have never saved to the account.
    const revision = Array.isArray(stored) ? 0 : stored?.revision;
    const steps = parseProjectSteps(Array.isArray(stored) ? stored : stored?.steps);
    return steps && Number.isInteger(revision) && revision >= 0 ? { steps, revision } : null;
  } catch {
    return null;
  }
}

export function saveProjectDraft(accountId: string, draft: ProjectDraft): boolean {
  try {
    sessionStorage.setItem(projectDraftKey(accountId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}
