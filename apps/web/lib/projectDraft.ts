import { findOccupation } from '../catalog';
import { projectDraftKey } from './requestDraft';

export interface ProjectStep {
  id: number;
  occupation: string;
  after: number[];
  requestId: string | null;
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

export function readProjectDraft(accountId: string): ProjectStep[] {
  try {
    const raw = sessionStorage.getItem(projectDraftKey(accountId));
    const value: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(value)) return [];
    const entries = value.filter((step): step is ProjectStep =>
      step && Number.isSafeInteger(step.id) && step.id > 0 &&
      typeof step.occupation === 'string' && !!findOccupation(step.occupation) &&
      Array.isArray(step.after) && step.after.every(Number.isSafeInteger) &&
      (step.requestId === null || typeof step.requestId === 'string'),
    );
    const linked = entries.flatMap(step => step.requestId ? [step.requestId] : []);
    if (!isProjectOrderValid(entries) || new Set(linked).size !== linked.length) return [];
    return entries.map(({ id, occupation, after, requestId }) => ({ id, occupation, after, requestId }));
  } catch {
    return [];
  }
}

export function saveProjectDraft(accountId: string, steps: ProjectStep[]): boolean {
  try {
    sessionStorage.setItem(projectDraftKey(accountId), JSON.stringify(steps));
    return true;
  } catch {
    return false;
  }
}
