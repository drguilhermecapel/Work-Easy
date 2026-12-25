// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { afterSummary, ciProblem, publishedCommit, run, runOfCommit } from '../../scripts/publicar.mjs';

// Plano FD-11: um botão publica banco, funções e site, nesta ordem, e o ensaio não publica nada.
interface Step { name?: string; if?: string; run?: string; env?: Record<string, string> }
interface Job { needs?: string | string[]; if?: string; uses?: string; secrets?: string; with?: Record<string, unknown>; permissions?: object; environment?: unknown; steps?: Step[] }
interface Input { type: string; default?: unknown; required?: boolean }
interface Workflow {
  on: { workflow_dispatch: { inputs: Record<string, Input> }; workflow_call?: { inputs: Record<string, Input> } };
  concurrency: { group: string; 'cancel-in-progress': boolean };
  permissions: Record<string, string>;
  jobs: Record<string, Job>;
}
const read = (name: string): Workflow => parse(readFileSync(join(process.cwd(), '..', '..', '.github', 'workflows', name), 'utf8')) as Workflow;
const wf = read('publicar.yml');
const web = read('deploy-web.yml');
const database = read('deploy-supabase.yml');

describe('publicar.yml', () => {
  it('só tem disparo manual, só lê o repositório e começa em ensaio', () => {
    expect(Object.keys(wf.on)).toEqual(['workflow_dispatch']);
    expect(wf.permissions).toEqual({ contents: 'read' });
    expect(wf.jobs.conferir.permissions).toEqual({ contents: 'read', actions: 'read' });
    expect(wf.on.workflow_dispatch.inputs.dry_run).toMatchObject({ type: 'boolean', default: true });
    expect(wf.on.workflow_dispatch.inputs.configurar_avisos.default).toBe(false);
    expect(wf.on.workflow_dispatch.inputs.configurar_asaas.default).toBe(false);
  });

  it('segue a ordem: conferências, banco e funções, site; o que falha impede o que vem depois', () => {
    const { conferir, banco, site, resumo } = wf.jobs;
    expect(banco).toMatchObject({ needs: 'conferir', uses: './.github/workflows/deploy-supabase.yml' });
    expect(site).toMatchObject({ needs: ['conferir', 'banco'], uses: './.github/workflows/deploy-web.yml' });
    // Sem `if:`, o GitHub só roda o job quando tudo de que ele depende deu certo
    expect([conferir.if, banco.if, site.if]).toEqual([undefined, undefined, undefined]);
    expect(resumo).toMatchObject({ needs: ['conferir', 'banco', 'site'], if: '${{ always() }}' });
  });

  it('repassa o ensaio aos dois, e só entradas que cada um declara, com as obrigatórias', () => {
    for (const [job, target] of [[wf.jobs.banco, database], [wf.jobs.site, web]] as const) {
      const declared = target.on.workflow_call?.inputs ?? {};
      const sent = Object.keys(job.with ?? {});
      expect(Object.keys(declared)).toEqual(expect.arrayContaining(sent));
      expect(sent).toEqual(expect.arrayContaining(Object.keys(declared).filter(name => declared[name].required)));
      expect(job.with?.dry_run).toBe('${{ inputs.dry_run }}');
      expect(job.secrets).toBe('inherit');
    }
    expect(wf.jobs.banco.with?.deploy_functions).toBe(true);
  });

  it('só liga o Asaas quando pedido, e no ensaio apenas confere', () => {
    expect(wf.jobs.banco.with?.configure_asaas).toBe('${{ inputs.configurar_asaas }}');
    const step = database.jobs.supabase.steps?.find(item => item.run?.includes('supabase_asaas.py'));
    expect(step?.if).toBe('${{ inputs.configure_asaas }}');
    expect(step?.env?.DRY_RUN).toBe('${{ inputs.dry_run }}');
    expect(step?.run).toContain('if [ "$DRY_RUN" = "true" ]; then args+=(--check); fi');
  });

  it('mantém as 2 aprovações do ambiente production nos workflows chamados', () => {
    expect(database.jobs.supabase.environment).toMatchObject({ name: 'production' });
    expect(web.jobs.publish.environment).toMatchObject({ name: 'production' });
  });

  it('não usa o grupo de concorrência dos chamados (a execução esperaria por si mesma)', () => {
    expect(wf.concurrency).toEqual({ group: 'publicar-production', 'cancel-in-progress': false });
    expect([web.concurrency.group, database.concurrency.group]).not.toContain(wf.concurrency.group);
  });

  it.each([
    ['refs/heads/main', 'true', '', 0],
    ['refs/heads/main', 'false', 'DEPLOY', 0],
    ['refs/heads/main', 'false', '', 1],
    ['refs/heads/main', 'false', 'deploy', 1],
    ['refs/heads/outra', 'true', '', 1],
    ['refs/heads/outra', 'false', 'DEPLOY', 1],
  ])('em %s, com ensaio %s e a palavra "%s", sai com %i nos dois portões', (ref, dryRun, confirm, status) => {
    const gates = [wf.jobs.conferir, web.jobs.publish].map(job => job.steps?.find(step => step.env?.CONFIRM));
    for (const gate of gates) {
      const result = spawnSync('bash', ['-e', '-c', gate?.run ?? 'exit 9'], {
        env: { ...process.env, GITHUB_REF: ref, DRY_RUN: dryRun, CONFIRM: confirm },
      });
      expect(result.status).toBe(status);
    }
  });
});

describe('deploy-web.yml no ensaio', () => {
  it('sozinho continua pedindo DEPLOY e não oferece ensaio; chamado, recebe o ensaio', () => {
    expect(Object.keys(web.on)).toEqual(['workflow_dispatch', 'workflow_call']);
    expect(Object.keys(web.on.workflow_dispatch.inputs)).toEqual(['confirm', 'sync_auth_templates']);
    const gate = web.jobs.publish.steps?.find(step => step.env?.CONFIRM);
    const alone = spawnSync('bash', ['-e', '-c', gate?.run ?? 'exit 9'], { env: { ...process.env, GITHUB_REF: 'refs/heads/main', DRY_RUN: '', CONFIRM: '' } });
    expect(alone.status).toBe(1);
  });

  it('todo passo que muda produção fica de fora do ensaio', () => {
    const writes = (web.jobs.publish.steps ?? []).filter(step => /--apply|pages deploy/.test(step.run ?? ''));
    expect(writes).toHaveLength(3);
    for (const step of writes) expect(step.if).toContain('!inputs.dry_run');
  });

  it('o despachante só começa depois dos segredos de e-mail, e o ensaio confere os dois sem gravar', () => {
    const steps = Object.values(database.jobs).flatMap(job => job.steps ?? []);
    const at = (script: string) => steps.findIndex(step => step.run?.includes(script));
    const [email, dispatch] = [at('supabase_email_secrets.py'), at('supabase_dispatch_cron.py')];
    expect(email).toBeGreaterThan(-1);
    expect(dispatch).toBeGreaterThan(email);
    for (const step of [steps[email], steps[dispatch], steps[at('supabase_asaas.py')]]) {
      expect(step.if).not.toContain('dry_run');
      expect(step.run).toContain('if [ "$DRY_RUN" = "true" ]; then args+=(--check); fi');
    }
  });
});

const SHA = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const ENV = {
  GITHUB_SHA: SHA, GITHUB_REPOSITORY: 'dono/app', GITHUB_TOKEN: 't', GITHUB_OUTPUT: 'saida', GITHUB_STEP_SUMMARY: 'resumo',
  SITE_URL: 'https://site.example', DRY_RUN: 'false',
};
const ci = (over = {}) => ({ head_branch: 'main', event: 'push', status: 'completed', conclusion: 'success', html_url: 'https://ci', ...over });

const execute = async (action: string, answers: { live?: object; ci?: object[]; preview?: object[] }, env = {}) => {
  const files: Record<string, string> = {};
  const errors: string[] = [];
  const request = vi.fn(async (input: string | URL) => {
    const url = String(input);
    if (url.startsWith('https://site.example')) return answers.live ? Response.json(answers.live) : new Response('', { status: 404 });
    if (url.includes('web-ci.yml')) return Response.json({ workflow_runs: answers.ci ?? [] });
    if (url.includes('preview-web.yml')) return Response.json({ workflow_runs: answers.preview ?? [] });
    return new Response('', { status: 500 });
  });
  const ok = await run(action, { ...ENV, ...env }, {
    request: request as unknown as typeof fetch,
    write: (file: string, text: string) => { files[file] = (files[file] ?? '') + text; },
    log: { log: () => undefined, error: (text: string) => { errors.push(text); } } as unknown as Console,
  });
  return { ok, files, errors, request };
};

describe('publicar.mjs antes', () => {
  it('para antes do banco quando os testes da versão não passaram, não acabaram ou não rodaram', async () => {
    expect(ciProblem([ci()])).toBeNull();
    expect(ciProblem([])).toMatch(/não rodaram/);
    expect(ciProblem([ci({ head_branch: 'outra' }), ci({ event: 'pull_request' })])).toMatch(/não rodaram/);
    expect(ciProblem([ci({ status: 'in_progress', conclusion: null }), ci()])).toMatch(/ainda estão rodando/);
    const red = await execute('antes', { ci: [ci({ conclusion: 'failure' }), ci()] });
    expect(red.ok).toBe(false);
    expect(red.errors.join()).toMatch(/não passaram/);
    expect(red.files.resumo).toBeUndefined();
  });

  it('guarda a versão no ar e mostra o que muda e a prévia; sem capturas, segue', async () => {
    const result = await execute('antes', {
      live: { commit: OLD }, ci: [ci()],
      preview: [{ conclusion: 'success', display_title: 'Prévia de main', head_sha: SHA, html_url: 'https://previa' }],
    });
    expect(result.ok).toBe(true);
    expect(result.files.saida).toBe(`previous=${OLD}\n`);
    expect(result.files.resumo).toContain(`compare/${OLD}...${SHA}`);
    expect(result.files.resumo).toContain('[abrir](https://previa)');
    expect(result.files.resumo).toMatch(/Capturas das telas \| ainda não há/);
    // A chave do GitHub nunca vai para o site
    expect(result.request.mock.calls.filter(([url]) => String(url).startsWith('https://site.example'))).toHaveLength(1);
  });

  it('um marcador estranho no site nunca chega à saída do passo', async () => {
    const result = await execute('antes', { live: { commit: 'x\nprevious=y' }, ci: [ci()] });
    expect(result.files.saida).toBe('previous=\n');
  });

  it('só aceita prévia desta versão', () => {
    const made = (display_title: string, head_sha: string, conclusion = 'success') => ({ display_title, head_sha, conclusion, html_url: 'u' });
    expect(runOfCommit([made('Prévia de main', SHA)], SHA)).toBe('u');
    expect(runOfCommit([made(`Prévia de ${SHA}`, OLD)], SHA)).toBe('u');
    expect(runOfCommit([made('Prévia de main', OLD), made('Prévia de outra', SHA), made('Prévia de main', SHA, 'failure')], SHA)).toBe('');
  });
});

describe('publicar.mjs depois', () => {
  const base = { repository: 'dono/app', sha: SHA, previous: OLD, live: SHA, checks: 'success', database: 'success', site: 'success', dryRun: false };

  it('publicação completa: diz o que saiu e como voltar', () => {
    const text = afterSummary(base);
    expect(text).toContain('Publicação concluída');
    expect(text).toContain(OLD);
    expect(text).toContain('Rollback');
  });

  it('banco parou: o site não foi tocado', () => {
    const text = afterSummary({ ...base, live: OLD, database: 'failure', site: 'skipped' });
    expect(text).toContain('| 3. Site | não começou |');
    expect(text).toContain('O site não foi tocado');
    expect(text).not.toContain('Publicação concluída');
  });

  it('site parou: avisa que o banco já está na versão nova', () => {
    expect(afterSummary({ ...base, live: OLD, site: 'failure' })).toContain('já estão na versão nova');
  });

  it('ensaio, completo ou não, nunca diz que algo foi publicado nem ensina a voltar', () => {
    for (const site of ['success', 'failure', 'cancelled']) {
      const text = afterSummary({ ...base, live: OLD, site, dryRun: true });
      expect(text).not.toMatch(/\*\*publicado\*\*|em parte|já estão|Rollback/);
    }
  });

  it('sem DRY_RUN explícito, trata como ensaio', async () => {
    const result = await execute('depois', {}, { DRY_RUN: '', CHECKS: 'success', DATABASE: 'success', SITE: 'success', PREVIOUS: OLD });
    expect(result.files.resumo).toContain('Ensaio concluído');
  });
});

describe('a versão que o monitor espera no ar (web-monitor.yml)', () => {
  const sha = (letter: string) => letter.repeat(40);
  const env = { GITHUB_REPOSITORY: 'dono/app', GITHUB_TOKEN: 't' };
  const github = (steps: Record<number, string>, status = 200) =>
    vi.fn((url: string) => {
      const job = /runs\/(\d+)\/jobs/.exec(url);
      const body = job
        ? { jobs: [{ steps: [] }, { steps: [{ name: 'Publicar no Cloudflare Pages', conclusion: steps[Number(job[1])] }] }] }
        : url.includes('publicar.yml')
          ? { workflow_runs: [{ id: 3, head_sha: sha('c'), created_at: '2026-12-25T10:00:00Z' }, { id: 2, head_sha: sha('b'), created_at: '2026-12-24T10:00:00Z' }] }
          : { workflow_runs: [{ id: 1, head_sha: sha('a'), created_at: '2026-12-19T10:00:00Z' }] };
      return Promise.resolve(new Response(JSON.stringify(body), { status: job ? status : 200 }));
    }) as unknown as typeof fetch;

  it('é a da última publicação real, por qualquer um dos dois botões; ensaio não conta', async () => {
    expect(await publishedCommit(env, github({ 3: 'success', 2: 'success', 1: 'success' }))).toBe(sha('c'));
    expect(await publishedCommit(env, github({ 3: 'skipped', 2: 'success', 1: 'success' }))).toBe(sha('b'));
    expect(await publishedCommit(env, github({ 3: 'skipped', 2: 'skipped', 1: 'success' }))).toBe(sha('a'));
  });

  it('falha em vez de adivinhar', async () => {
    await expect(publishedCommit(env, github({ 3: 'skipped', 2: 'skipped', 1: 'skipped' }))).rejects.toThrow('última publicação');
    await expect(publishedCommit(env, github({}, 403))).rejects.toThrow('HTTP 403');
  });

  it('procura o passo pelo nome que ele tem em deploy-web.yml, e é o que o monitor chama', () => {
    const steps = Object.values(web.jobs).flatMap(job => job.steps ?? []);
    expect(steps.filter(step => step.name === 'Publicar no Cloudflare Pages')).toHaveLength(1);
    const monitor = Object.values(read('web-monitor.yml').jobs).flatMap(job => job.steps ?? []);
    expect(monitor.some(step => step.run?.includes('node scripts/publicar.mjs no-ar'))).toBe(true);
  });
});
