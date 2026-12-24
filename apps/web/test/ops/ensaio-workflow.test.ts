// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

// .github/workflows/ensaio.yml (plan EN-01): rebuilds and seeds the rehearsal project. These checks
// keep it away from production: manual only, environment "ensaio", no production secret, the
// production project refused first, the destructive action behind a typed phrase.
const REPO = join(process.cwd(), '..', '..');
const text = readFileSync(join(REPO, '.github', 'workflows', 'ensaio.yml'), 'utf8');
const workflow = parseYaml(text) as {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<string, { environment: string; steps: Array<{ name?: string; run?: string; if?: string; uses?: string }> }>;
};
const job = workflow.jobs.ensaio;
const stepIndex = (name: RegExp) => job.steps.findIndex(step => name.test(step.name ?? ''));

describe('workflow do ensaio', () => {
  it('runs only on demand, read-only token, in the "ensaio" environment', () => {
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(Object.keys(workflow.jobs)).toEqual(['ensaio']);
    expect(job.environment).toBe('ensaio');
  });

  it('never names a production secret or the production project', () => {
    expect(text).not.toMatch(/environment:\s*production/);
    expect(text).not.toMatch(/SUPABASE_AUTH_CONFIG_TOKEN|ASAAS_API_KEY|CLOUDFLARE_API_TOKEN|SERVICE_ROLE_KEY/);
    expect(text).not.toMatch(/hlzdgbxygtaklqaoihlq/);
  });

  it('refuses production, other branches and a missing phrase before linking anything', () => {
    const guard = stepIndex(/Recusar produção/);
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(stepIndex(/Vincular/));
    const run = job.steps[guard].run ?? '';
    expect(run).toContain('PRODUCTION_PROJECT');
    expect(run).toContain('refs/heads/main');
    expect(run).toContain('APAGAR O ENSAIO');
  });

  it('rebuilds only on the "reconstruir" action, marks the database and never applies seed.sql', () => {
    const rebuild = job.steps[stepIndex(/Reconstruir/)];
    expect(rebuild.if).toContain("inputs.acao == 'reconstruir'");
    expect(rebuild.run).toContain('db reset --remote --no-seed');
    expect(rebuild.run).toContain('supabase/ops/ensaio-marca.sql');
    expect(rebuild.run).toContain('APP_ENV=staging');
    expect(text).not.toMatch(/seed\.sql/);
  });

  it('seeds the window from a runner file with the accounts, removed at the end', () => {
    const seed = job.steps[stepIndex(/janela de corridas/)].run ?? '';
    expect(seed).toContain('--contas-sql "$RUNNER_TEMP/janela.sql"');
    expect(seed).toContain('supabase/ops/ensaio-janela.sql');
    expect(seed).toContain('rm -f "$RUNNER_TEMP/janela.sql"');
  });
});

describe('roteiro da janela', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase', 'ops', 'ensaio-janela.sql'), 'utf8');

  it('aborts first on a database without the ensaio mark', () => {
    const firstStatement = sql.replace(/^--[^\n]*\n/gm, '').trimStart();
    expect(firstStatement.startsWith('do $$')).toBe(true);
    expect(firstStatement.slice(0, 400)).toContain('private.ensaio_marker');
  });

  it('never turns on ride payment and holds no e-mail', () => {
    expect(sql).toMatch(/monetization_enabled = false/);
    expect(sql).not.toMatch(/monetization_enabled\s*=\s*true/);
    expect(sql).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
  });
});
