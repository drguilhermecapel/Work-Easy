// Plan FD-11: the two ends of .github/workflows/publicar.yml. It only reads (GitHub API and the public site) and
// writes the summary of the run; nothing here publishes.
//   node scripts/publicar.mjs antes    before anything: the CI of this commit, what is live now, preview and pictures
//   node scripts/publicar.mjs depois   at the end, even after a failure: what went out, what did not, how to go back
//   node scripts/publicar.mjs no-ar    the commit of the last real publication of the site (web-monitor.yml)
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const MARKER = '/.well-known/workeasy-release.json';
const SHA = /^[a-f0-9]{40}$/;
const short = sha => sha.slice(0, 7);

/** The commit the public site serves now, or '' when it cannot be read. */
export async function liveCommit(site, request = fetch) {
  try {
    const url = new URL(MARKER, site);
    url.searchParams.set('t', String(Date.now()));
    const response = await request(url, { headers: { 'Cache-Control': 'no-cache' }, redirect: 'error', signal: AbortSignal.timeout(15000) });
    const { commit } = response.ok ? await response.json() : {};
    return SHA.test(commit ?? '') ? commit : '';
  } catch {
    return '';
  }
}

const PUBLISH_STEP = 'Publicar no Cloudflare Pages';

/**
 * The commit of the newest run that really published the site, by either button. A rehearsal also ends in success, but
 * its publishing step is skipped; a run whose later check failed published all the same.
 */
export async function publishedCommit(env, request = fetch) {
  const lists = await Promise.all(['publicar.yml', 'deploy-web.yml'].map(file => workflowRuns(env, file, 'branch=main&status=completed', request)));
  const runs = lists.flat().sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const run of runs) {
    const response = await request(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/actions/runs/${run.id}/jobs?per_page=100`, {
      headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`O GitHub recusou a consulta da execução ${run.id} (HTTP ${response.status}).`);
    const { jobs = [] } = await response.json();
    if (jobs.some(job => job.steps?.some(step => step.name === PUBLISH_STEP && step.conclusion === 'success')) && SHA.test(run.head_sha)) return run.head_sha;
  }
  throw new Error('Não foi possível identificar a última publicação do site.');
}

export async function workflowRuns(env, file, query, request = fetch) {
  const response = await request(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/actions/workflows/${file}/runs?per_page=50&${query}`, {
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`O GitHub recusou a consulta de ${file} (HTTP ${response.status}).`);
  return (await response.json()).workflow_runs ?? [];
}

/** Null when the newest CI run of this commit on main passed; otherwise what to do. */
export function ciProblem(runs) {
  const [run] = runs.filter(item => item.head_branch === 'main' && item.event !== 'pull_request');
  if (!run) return 'Os testes (Web CI) não rodaram neste commit. Em Actions, abra "Web CI", toque em "Run workflow" na main e espere passar.';
  if (run.status !== 'completed') return `Os testes (Web CI) ainda estão rodando. Espere terminar e tente de novo: ${run.html_url}`;
  if (run.conclusion !== 'success') return `Os testes (Web CI) não passaram neste commit: ${run.html_url}`;
  return null;
}

/** The newest successful run that shows this commit. The title of those runs ends with the ref that was asked for. */
export function runOfCommit(runs, sha) {
  return runs.find(run => {
    const ref = String(run.display_title ?? '').split(' ').at(-1);
    return run.conclusion === 'success' && (ref === sha || (ref === 'main' && run.head_sha === sha));
  })?.html_url ?? '';
}

export function beforeSummary({ repository, sha, live, preview, pictures, dryRun }) {
  const page = file => `https://github.com/${repository}/actions/workflows/${file}`;
  const lines = [
    dryRun ? '## Ensaio: nada será publicado' : '## Publicação de verdade', '',
    '| Item | Valor |', '|---|---|',
    `| Versão a publicar | \`${short(sha)}\` |`,
    `| Versão no ar agora | ${live ? `\`${short(live)}\`` : 'não foi possível ler'} |`,
  ];
  if (live && live !== sha) lines.push(`| O que muda | [ver a lista](https://github.com/${repository}/compare/${live}...${sha}) |`);
  if (live === sha) lines.push('| O que muda | o site já está nesta versão |');
  lines.push(
    `| Prévia para ver no celular | ${preview ? `[abrir](${preview})` : `ainda não há desta versão: [gerar](${page('preview-web.yml')})`} |`,
    `| Capturas das telas | ${pictures ? `[abrir](${pictures})` : `ainda não há desta versão: [gerar](${page('journeys.yml')})`} |`,
    '| Testes automáticos | passaram |', '',
    'Faltam 2 aprovações suas nesta mesma página: a primeira libera o banco e as funções; a segunda, o site.', '',
  );
  return lines.join('\n');
}

const state = (result, dryRun) => {
  if (result === 'success') return dryRun ? 'conferido, nada publicado' : '**publicado**';
  const partly = dryRun ? 'nada publicado' : 'pode ter saído em parte';
  if (result === 'failure') return `**parou**; ${partly}`;
  if (result === 'cancelled') return `**cancelado**; ${partly}`;
  return 'não começou';
};

export function afterSummary({ repository, sha, previous, live, checks, database, site, dryRun }) {
  const passed = [checks, database, site].every(result => result === 'success');
  const title = passed ? (dryRun ? 'Ensaio concluído: nada foi publicado' : 'Publicação concluída') : 'A publicação parou antes do fim';
  const lines = [
    `## ${title}`, '', '| Parte | Situação |', '|---|---|',
    `| 1. Conferências | ${checks === 'success' ? 'passaram' : 'não passaram'} |`,
    `| 2. Banco e funções | ${state(database, dryRun)} |`,
    `| 3. Site | ${state(site, dryRun)} |`,
    `| Versão do site no ar agora | ${live ? `\`${short(live)}\`` : 'não foi possível ler'} |`, '',
  ];
  if (passed && dryRun) lines.push('Para publicar: rode de novo com o ensaio desligado e digite DEPLOY.');
  if (!passed) {
    lines.push('O motivo está no passo em vermelho desta página.');
    if (checks !== 'success' || dryRun) lines.push('Nada foi alterado em produção.');
    else if (database !== 'success') lines.push('O site não foi tocado. Antes de repetir, veja o item 8 de `docs/RUNBOOKS.md`.');
    else lines.push('O banco e as funções já estão na versão nova; o site pode ter ficado na anterior. Corrija a causa e aperte o botão de novo: repetir o banco não faz mal.');
  }
  if (!dryRun && checks === 'success' && SHA.test(previous ?? '') && previous !== sha) {
    lines.push('', '**Se precisar voltar**', '',
      `- Versão anterior: \`${previous}\`.`,
      '- Site: no painel do Cloudflare Pages, em Deployments, escolha a versão anterior e "Rollback".',
      `- Funções: [Publicar Supabase](https://github.com/${repository}/actions/workflows/deploy-supabase.yml), com o código acima no campo \`ref\` e "Publicar as Edge Functions" ligado.`,
      '- Banco: não volta. A correção é uma migração nova.');
  }
  return `${lines.join('\n')}\n`;
}

/** Runs one end of the workflow; false stops the publication. */
export async function run(action, env, { request = fetch, write = appendFileSync, log = console } = {}) {
  const { GITHUB_SHA: sha, GITHUB_REPOSITORY: repository } = env;
  if (!SHA.test(sha ?? '')) throw new Error('GITHUB_SHA inválido.');
  const dryRun = env.DRY_RUN !== 'false';
  const live = await liveCommit(env.SITE_URL, request);
  if (action === 'depois') {
    write(env.GITHUB_STEP_SUMMARY, afterSummary({
      repository, sha, previous: env.PREVIOUS, live, checks: env.CHECKS, database: env.DATABASE, site: env.SITE, dryRun,
    }));
    return true;
  }
  if (action !== 'antes') throw new Error('Use antes ou depois.');
  write(env.GITHUB_OUTPUT, `previous=${live}\n`);
  const problem = ciProblem(await workflowRuns(env, 'web-ci.yml', `head_sha=${sha}`, request));
  if (problem) {
    log.error(`::error::${problem}`);
    return false;
  }
  // Preview and pictures help the approval; without them the publication goes on
  const find = file => workflowRuns(env, file, 'event=workflow_dispatch', request).then(runs => runOfCommit(runs, sha), () => '');
  const [preview, pictures] = await Promise.all([find('preview-web.yml'), find('journeys.yml')]);
  write(env.GITHUB_STEP_SUMMARY, beforeSummary({ repository, sha, live, preview, pictures, dryRun }));
  if (!preview) log.log('::warning::Não há prévia desta versão. Se alguma tela mudou, gere a prévia e abra no celular antes de aprovar.');
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv[2] === 'no-ar') console.log(await publishedCommit(process.env));
    else if (!(await run(process.argv[2], process.env))) process.exitCode = 1;
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
