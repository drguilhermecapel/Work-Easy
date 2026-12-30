// Verify the configured Pages project and the exact public revision it serves.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const MARKER = '/.well-known/workeasy-release.json';

export async function verifyPagesProject(env, request = fetch) {
  const missing = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_PAGES_PROJECT', 'CLOUDFLARE_API_TOKEN'].filter(name => !env[name]);
  if (missing.length) throw new Error(`Configure no ambiente production: ${missing.join(', ')}.`);
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_PAGES_PROJECT: project, CLOUDFLARE_API_TOKEN: token } = env;
  const host = new URL(env.VITE_SITE_URL).hostname;
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/pages/projects/${encodeURIComponent(project)}`;
  const get = async (suffix = '') => {
    const response = await request(endpoint + suffix, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`Cloudflare Pages recusou a consulta (HTTP ${response.status}).`);
    const result = await response.json();
    if (!result.success || !result.result) throw new Error('Cloudflare Pages não retornou a configuração esperada.');
    return result.result;
  };

  const target = await get();
  if (target.name !== project || target.production_branch !== 'main') {
    throw new Error('O nome do projeto ou sua branch de produção diverge da configuração.');
  }
  if (target.subdomain === host) return;
  if (!target.domains?.includes(host)) throw new Error('O domínio canônico não está associado ao projeto Pages.');
  const domain = await get(`/domains/${encodeURIComponent(host)}`);
  if (domain.name !== host || domain.status !== 'active') throw new Error('O domínio canônico ainda não está ativo no Pages.');
}

export async function verifyPublicRevision(site, commit, request = fetch) {
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error('Informe o SHA completo da revisão esperada.');
  const url = new URL(MARKER, site);
  if (url.protocol !== 'https:') throw new Error('A URL canônica precisa usar HTTPS.');
  url.searchParams.set('commit', commit);
  const response = await request(url, {
    headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Marcador de revisão indisponível (HTTP ${response.status}).`);
  const marker = await response.json();
  if (marker.commit !== commit) throw new Error('O site público ainda não serve a revisão desta publicação.');
}

const digest = bytes => createHash('sha256').update(bytes).digest('hex');

/**
 * Asks the public site for every file of dist/assets and compares it with the one that was built (DD251). Right after a
 * publication a file may still be on its way, so what is missing is asked again until `waitMs` ends. Each file is asked
 * with and without Origin, as pages do: Cloudflare keeps the two answers apart.
 */
export async function verifyPublicAssets(site, { dir = 'dist/assets', request = fetch, waitMs = 180000, pauseMs = 5000, parallel = 16 } = {}) {
  const base = new URL('/assets/', site);
  const files = readdirSync(dir).filter(name => /\.(?:js|css)$/.test(name));
  if (!files.length) throw new Error(`Nenhum arquivo em ${dir}: monte o site antes de conferir.`);
  let pending = files.flatMap(name => [{ name, headers: {} }, { name, headers: { Origin: base.origin } }]);
  const check = async ({ name, headers }) => {
    try {
      const response = await request(new URL(name, base), { headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
      const bytes = Buffer.from(await response.arrayBuffer());
      return response.ok && digest(bytes) === digest(readFileSync(`${dir}/${name}`));
    } catch {
      return false;
    }
  };
  const deadline = Date.now() + waitMs;
  for (;;) {
    const queue = [...pending];
    const wrong = [];
    await Promise.all(Array.from({ length: parallel }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) if (!(await check(item))) wrong.push(item);
    }));
    if (!wrong.length) return files.length;
    if (Date.now() >= deadline) {
      const names = [...new Set(wrong.map(item => item.name))];
      throw new Error(`${names.length} arquivo(s) do site público não são os desta publicação: ${names.slice(0, 5).join(', ')}. `
        + 'No Cloudflare, abra o domínio, Caching, Configuration, e toque em Purge Everything. O site já está publicado: não é preciso publicar de novo.');
    }
    pending = wrong;
    await sleep(pauseMs);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [action] = process.argv.slice(2);
    const { VITE_SITE_URL: site, GITHUB_SHA: commit } = process.env;
    if (action === 'project') {
      await verifyPagesProject(process.env);
      console.log('Projeto, branch e domínio de produção conferidos.');
    } else if (action === 'write') {
      if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error('GITHUB_SHA inválido.');
      mkdirSync('dist/.well-known', { recursive: true });
      writeFileSync(`dist${MARKER}`, JSON.stringify({ commit }) + '\n');
    } else if (action === 'live') {
      await verifyPublicRevision(site, commit);
      console.log(`Domínio canônico serve a revisão ${commit}.`);
    } else if (action === 'assets') {
      console.log(`${await verifyPublicAssets(site)} arquivos do site público conferidos com os desta publicação.`);
    } else {
      throw new Error('Use project, write, live ou assets.');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
