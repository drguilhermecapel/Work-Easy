// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

// The two manual workflows of plan FD-02: journeys.yml (phone pictures of the 5 journeys) and preview-web.yml
// (the preview link of a branch, against the rehearsal project). Both run only on demand with a read-only token;
// the preview never names a production secret or variable and never publishes to the production branch.
const REPO = join(process.cwd(), '..', '..');
const text = (name: string): string => readFileSync(join(REPO, '.github', 'workflows', name), 'utf8');

interface Step {
  name?: string;
  id?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
  'working-directory'?: string;
}
interface Job {
  environment?: string | { name: string; url?: string };
  steps: Step[];
}
interface Workflow {
  on: Record<string, { inputs?: Record<string, unknown> }>;
  permissions: Record<string, string>;
  jobs: Record<string, Job>;
}
const workflow = (name: string): Workflow => parse(text(name)) as Workflow;
const steps = (name: string): Step[] => Object.values(workflow(name).jobs).flatMap(job => job.steps);
const NAMES = ['journeys.yml', 'preview-web.yml'];

// Names of the production secrets of this repository (deploy-web.yml, deploy-supabase.yml, web-release.yml)
const PRODUCTION_SECRETS = /CLOUDFLARE_API_TOKEN|SUPABASE_ACCESS_TOKEN|SUPABASE_AUTH_CONFIG_TOKEN|SUPABASE_AUTH_RESEND_KEY|SERVICE_ROLE_KEY|SUPABASE_DB_PASSWORD|ASAAS_API_KEY|SENTRY_AUTH_TOKEN|ANDROID_|APPLE_|IOS_/;

describe.each(NAMES)('%s', name => {
  const wf = workflow(name);

  it('só tem disparo manual (nunca push nem pull_request)', () => {
    expect(Object.keys(wf.on)).toEqual(['workflow_dispatch']);
    expect(text(name)).not.toMatch(/^\s*(push|pull_request|pull_request_target|schedule|workflow_run):/m);
  });

  it('pede a ref como entrada e só lê o repositório', () => {
    expect(wf.on.workflow_dispatch.inputs).toHaveProperty('ref');
    expect(wf.permissions).toEqual({ contents: 'read' });
  });

  it('fixa as actions de terceiros por SHA com a versão no comentário; as do GitHub na major', () => {
    const lines = text(name).split('\n').filter(line => /^\s*(-\s*)?uses:/.test(line)).map(line => line.trim());
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      if (/uses:\s*actions\//.test(line)) expect(line).toMatch(/uses:\s*actions\/[\w-]+@v\d+$/);
      else expect(line).toMatch(/uses:\s*[\w.-]+\/[\w.-]+@[0-9a-f]{40} # v?\d+\.\d+\.\d+$/);
    }
  });

  it('todo checkout usa a ref pedida, sem guardar credencial', () => {
    const checkouts = steps(name).filter(s => s.uses?.startsWith('actions/checkout@'));
    expect(checkouts.length).toBeGreaterThan(0);
    for (const s of checkouts) {
      expect(s.with?.['persist-credentials']).toBe(false);
      expect(s.with?.ref).toBe('${{ inputs.ref }}');
    }
  });

  it('nenhum segredo de produção e nenhum ambiente de produção', () => {
    expect(text(name)).not.toMatch(/environment:\s*production|name:\s*production/);
    expect(text(name)).not.toMatch(/secrets\.(CLOUDFLARE_API_TOKEN|SUPABASE_\w+|ASAAS_\w+|SENTRY_\w+)/);
    const secretRefs = [...text(name).matchAll(/\$\{\{\s*secrets\.(\w+)/g)].map(m => m[1]);
    for (const secret of secretRefs) expect(secret).toMatch(/^PREVIEW_/);
    expect(text(name).replace(/^\s*CLOUDFLARE_API_TOKEN:.*$/m, '')).not.toMatch(PRODUCTION_SECRETS);
  });

  it('não escreve o marcador de versão de produção', () => {
    expect(text(name)).not.toMatch(/cloudflare-pages-release\.mjs\s+write|release-config\.mjs/);
  });
});

describe('journeys.yml', () => {
  const all = steps('journeys.yml');

  it('instala uma versão exata do Playwright dentro do job, fora do package.json', () => {
    const install = all.find(s => /Playwright/.test(s.name ?? ''));
    expect(install?.run).toMatch(/npm install --prefix "\$RUNNER_TEMP\/playwright"/);
    expect(text('journeys.yml')).toMatch(/PLAYWRIGHT_VERSION: '\d+\.\d+\.\d+'/);
    expect(install?.run).toContain('NODE_PATH=');
    const pkg = readFileSync(join(process.cwd(), 'package.json'), 'utf8');
    expect(pkg).not.toMatch(/"playwright"|"@playwright\/test"/);
  });

  it('roda o roteiro nos dois modos e publica as capturas mesmo quando falha', () => {
    const run = all.find(s => s.name === 'Rodar as jornadas')?.run ?? '';
    expect(run).toContain('node scripts/journeys/run.mjs --mock');
    expect(run).toContain('node scripts/journeys/run.mjs --base "$ENDERECO"');
    const upload = all.find(s => s.uses?.startsWith('actions/upload-artifact@')) as Step & { if?: string };
    expect(upload).toBeDefined();
    expect(upload.if).toBe('always()');
    expect(String(upload.with?.path)).toContain('apps/web/artifacts/journeys/');
  });

  it('não usa segredo nenhum', () => {
    expect(text('journeys.yml')).not.toMatch(/\$\{\{\s*secrets\./);
  });
});

describe('preview-web.yml', () => {
  const wf = workflow('preview-web.yml');
  const job = wf.jobs.preview;
  const all = steps('preview-web.yml');

  it('roda no ambiente "preview"', () => {
    expect(Object.keys(wf.jobs)).toEqual(['preview']);
    expect(typeof job.environment === 'string' ? job.environment : job.environment?.name).toBe('preview');
  });

  it('lê só variáveis PREVIEW_ (uma variável ausente nunca cai na de produção) e liga a faixa de prévia', () => {
    const vars = [...text('preview-web.yml').matchAll(/\$\{\{\s*vars\.(\w+)/g)].map(m => m[1]);
    expect(vars.length).toBeGreaterThan(3);
    for (const name of vars) expect(name).toMatch(/^PREVIEW_/);
    const env = (job as Job & { env: Record<string, string> }).env;
    expect(env.VITE_PREVIEW).toBe('1');
    expect(env.VITE_SUPABASE_URL).toBe('${{ vars.PREVIEW_SUPABASE_URL }}');
  });

  it('recusa o projeto de produção antes do build', () => {
    const guard = all.findIndex(s => /Recusar produção/.test(s.name ?? ''));
    const build = all.findIndex(s => s.run?.trim() === 'npm run build');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(build);
    expect(all[guard].run).toContain('PRODUCTION_PROJECT');
  });

  it('acrescenta X-Robots-Tag: noindex só no build de prévia e confere segredos no bundle', () => {
    const mark = all.find(s => /noindex/.test(s.name ?? ''));
    expect(mark?.run).toMatch(/X-Robots-Tag: noindex/);
    expect(mark?.run).toContain('dist/_headers');
    expect(all.some(s => s.run?.includes('scripts/check-bundle-secrets.mjs --dist dist'))).toBe(true);
    // The production headers stay without noindex
    expect(readFileSync(join(process.cwd(), 'public', '_headers'), 'utf8')).not.toMatch(/noindex/i);
  });

  it('publica com o wrangler de tools/wrangler numa branch que não é main', () => {
    const install = all.find(s => s.name === 'Instalar o wrangler');
    expect(install?.['working-directory']).toBe('apps/web/tools/wrangler');
    expect(install?.run?.trim()).toBe('npm ci');
    const publish = all.find(s => s.id === 'publish');
    expect(publish?.run).toMatch(/^tools\/wrangler\/node_modules\/\.bin\/wrangler pages deploy dist /);
    const branch = /--branch\s+(\S+)/.exec(publish?.run ?? '')?.[1];
    expect(branch).toBe('previa');
    expect(text('preview-web.yml')).not.toMatch(/--branch\s+(main|master|production)\b/);
    expect(publish?.run).toContain('GITHUB_STEP_SUMMARY');
  });
});
