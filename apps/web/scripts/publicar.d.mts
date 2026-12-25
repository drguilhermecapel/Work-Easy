export interface WorkflowRun {
  head_branch?: string;
  head_sha?: string;
  event?: string;
  status?: string;
  conclusion?: string | null;
  display_title?: string;
  html_url?: string;
}
export interface AfterInput {
  repository: string;
  sha: string;
  previous?: string;
  live: string;
  checks?: string;
  database?: string;
  site?: string;
  dryRun: boolean;
}
export function liveCommit(site: string, request?: typeof fetch): Promise<string>;
export function ciProblem(runs: WorkflowRun[]): string | null;
export function runOfCommit(runs: WorkflowRun[], sha: string): string;
export function afterSummary(input: AfterInput): string;
export function run(
  action: string,
  env: Record<string, string | undefined>,
  tools?: { request?: typeof fetch; write?: (file: string, text: string) => void; log?: Pick<Console, 'log' | 'error'> },
): Promise<boolean>;
export function publishedCommit(env: Record<string, string | undefined>, request?: typeof fetch): Promise<string>;
