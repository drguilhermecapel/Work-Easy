#!/usr/bin/env node
// Drives the 5 journeys of the plan (FD-02, docs/operacao/26-plano-leigo-corrida-mundo.md, sections 6.1 and 9)
// in a headless Chromium the size of a phone, saves one picture per step and measures each screen in the
// real DOM.
//
//   node scripts/journeys/run.mjs --mock                      (no network: builds and serves the app locally)
//   node scripts/journeys/run.mjs --base https://<preview>    (a preview address; the network is used)
//
// Options:
//   --ui nova|atual        which screen of each journey to ask for (?ui=nova / ?ui=antiga on the device).
//                          Default atual. With nova, body text under 16 px also fails (new screens only).
//   --size large           "Letras e botões maiores" on (lib/uiSize.ts); a build without that switch gets the
//                          root font at 130%, like the system font of the phone. Pictures in a folder of their own.
//   --viewport 390x844     only this size (default: 390x844 and 360x640).
//   --journey <name>       only this journey (repeatable).
//   --dist <dir>           with --mock, serve this build instead of building one.
//   --out <dir>            where the pictures go (default artifacts/journeys).
//   --storage-state <file> with --base, a Playwright storage state of a signed-in TEST account of the rehearsal
//                          project (never production); without it the journeys that need an account stop at
//                          the sign-in screen.
//   --full                 full-page pictures instead of one phone screen.
//   --self-test            proves the checks catch a screen with horizontal scroll and small targets; no app.
//
// --mock builds the app with a fixed, fake Supabase address (journeys-mock.supabase.co, never resolved) and
// answers every Supabase call (rest, auth, functions, storage) from scripts/journeys/fixtures/: comum.json
// plus <journey>.json. Every other host is refused, so a run never touches the network.
//
// Pictures: <out>/<viewport>[-nova][-grande]/<journey>/<nn>-<step>.png, an index.html per folder and one at
// <out>/index.html, and <out>/report.json.
//
// Checks on every step (plan, section 9), measured in the DOM (lib.mjs, measureInPage):
//   - horizontal scroll;
//   - a primary button under 48 px tall, any other tap target under 44 x 44 px (a link inside a sentence
//     is exempt);
//   - with --ui nova, body text under 16 px.
// Exit status: 0 with no failure, 1 with at least one failed check, 2 when it could not run (no build,
// no Playwright) or a journey broke before its end (a step that did not open).
//
// Playwright is NOT a dependency of this project and is not installed by `npm ci`: it is loaded from
// NODE_PATH or a global install (like scripts/audit-contrast.mjs). The workflow .github/workflows/journeys.yml
// installs a fixed version of it inside the job.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeHtml, loadFixtures, measureInPage, mockNetwork, serveDist } from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const FIXTURES = join(HERE, 'fixtures');
const JOURNEYS = ['pedir-servico', 'chamar-corrida', 'pedir-corrida', 'entrar', 'cadastro-profissional', 'responder-pedido', 'dirigir', 'captacao', 'vitrine'];
const VIEWPORTS = ['390x844', '360x640'];
const MOCK_URL = 'https://journeys-mock.supabase.co';
const MOCK_KEY = 'sb_publishable_journeys_mock';
const STORAGE_KEY = 'sb-journeys-mock-auth-token';
const LIMITS = { primaryMin: 48, targetMin: 44, bodyMin: 16 };

// ---- arguments ---------------------------------------------------------------------------------------------
const argv = process.argv.slice(2);
const flag = name => argv.includes(`--${name}`);
const values = name => argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] && !argv[i + 1].startsWith('--') ? [argv[i + 1]] : []));
const value = (name, fallback) => values(name)[0] ?? fallback;

const fail = message => {
  console.error(`[journeys] ${message}`);
  process.exit(2);
};

const mock = flag('mock');
const base = value('base', '')?.replace(/\/$/, '');
const selfTest = flag('self-test');
if (!selfTest && mock === Boolean(base)) fail('use --mock ou --base <url> (um dos dois)');
if (base && !/^https?:\/\//.test(base)) fail('--base precisa de um endereço http(s)');
const ui = value('ui', 'atual');
if (!['nova', 'atual'].includes(ui)) fail('--ui aceita nova ou atual');
const size = value('size', 'normal');
if (!['normal', 'large'].includes(size)) fail('--size aceita large');
const viewports = values('viewport').length ? values('viewport') : VIEWPORTS;
for (const v of viewports) if (!/^\d{3,4}x\d{3,4}$/.test(v)) fail(`--viewport inválido: ${v}`);
const journeys = values('journey').length ? values('journey') : JOURNEYS;
for (const j of journeys) if (!JOURNEYS.includes(j)) fail(`jornada desconhecida: ${j} (há ${JOURNEYS.join(', ')})`);
const out = resolve(APP, value('out', 'artifacts/journeys'));
const storageState = value('storage-state', '');
const fullPage = flag('full');

// ---- Playwright --------------------------------------------------------------------------------------------
let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  fail('Playwright não encontrado. Ele não é dependência do projeto: instale fora do pacote e aponte NODE_PATH.');
}

// ---- self-test: the checks must catch a broken screen ---------------------------------------------------------
const SELF_TEST_HTML = `<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width">
<body style="margin:0;font:14px sans-serif">
<main><p>Texto de corpo pequeno demais para tela nova.</p>
<div style="width:600px;height:20px;background:#ccc">largo demais</div>
<button style="height:30px">Pequeno</button>
<button class="bg-primary" style="height:44px;width:200px">Continuar</button>
<a href="#" style="display:inline-block;padding:16px">Alvo grande o bastante</a></main></body></html>`;

const runSelfTest = async browser => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.setContent(SELF_TEST_HTML);
  const found = await page.evaluate(measureInPage, { ...LIMITS, checkBodyText: true });
  await page.close();
  const problems = [];
  if (!found.horizontalScroll) problems.push('não acusou a rolagem horizontal');
  if (!found.smallTargets.some(t => t.what.includes('Pequeno'))) problems.push('não acusou o botão de 30 px');
  if (!found.smallPrimary.some(t => t.what.includes('Continuar'))) problems.push('não acusou o botão principal de 44 px');
  if (found.smallTargets.some(t => t.what.includes('Alvo grande'))) problems.push('acusou um alvo grande o bastante');
  if (!found.smallText.length) problems.push('não acusou a letra de 14 px');
  if (problems.length) {
    console.error(`[journeys] auto-teste FALHOU: ${problems.join('; ')}`);
    return 1;
  }
  console.log('[journeys] auto-teste ok: rolagem horizontal, alvo pequeno, botão principal baixo e letra pequena acusados.');
  return 0;
};

// ---- the build served by --mock ------------------------------------------------------------------------------
const buildForMock = () => {
  const dir = join(out, '.build');
  rmSync(dir, { recursive: true, force: true });
  // VITE_SHOWCASE keeps the kit showcase (/vitrine, plan FD-06) in this build; the published site never has it
  const env = { ...process.env, VITE_SUPABASE_URL: MOCK_URL, VITE_SUPABASE_PUBLISHABLE_KEY: MOCK_KEY, VITE_ROUTER: 'browser', VITE_SHOWCASE: '1' };
  // Nothing from a release or a preview leaks into the mock build
  for (const name of ['WORKEASY_RELEASE_TARGET', 'VITE_PREVIEW', 'VITE_STORE_BUILD', 'VITE_SENTRY_DSN']) delete env[name];
  console.log('[journeys] gerando o build local (vite build, Supabase falso)…');
  const vite = join(APP, 'node_modules', '.bin', 'vite');
  const result = spawnSync(vite, ['build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'error'], { cwd: APP, env, stdio: 'inherit' });
  if (result.status !== 0) fail('o build falhou');
  return dir;
};

// ---- a fake signed-in session for --mock ---------------------------------------------------------------------
const b64url = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const fakeSession = user => {
  const exp = Math.floor(Date.now() / 1000) + 24 * 3600;
  const token = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: user.id, role: 'authenticated', aud: 'authenticated', exp, email: user.email })}.assinatura-falsa`;
  return { access_token: token, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'renovacao-falsa', user };
};

// ---- consents of an account already signed in -------------------------------------------------------------------
// The versions come from config/legal.ts (a draft build, without VITE_LEGAL_STATUS, adds "-rascunho"), so a
// new edition of the terms does not make every journey stop at the terms screen.
const consentRows = userId => {
  const source = readFileSync(join(APP, 'config', 'legal.ts'), 'utf8');
  const edition = id => new RegExp(`legalDoc\\(\\s*'${id}'[^)]*?'(\\d{4}-\\d{2}(?:-\\d{2})?)'`).exec(source)?.[1];
  const age = /age_declaration:\s*'([^']+)'/.exec(source)?.[1];
  const versions = { terms: edition('termos') && `${edition('termos')}-rascunho`, privacy: edition('privacidade') && `${edition('privacidade')}-rascunho`, age_declaration: age };
  return Object.entries(versions)
    .filter(([, version]) => version)
    .map(([purpose, version], i) => ({ id: `00000000-0000-4000-8000-00000000c00${i}`, user_id: userId, purpose, version, granted: true, at: '2026-12-01T12:00:00Z' }));
};

// ---- one journey at one size ----------------------------------------------------------------------------------
const slug = text =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const runJourney = async ({ browser, origin, name, viewport, folder }) => {
  const { journey } = await import(join(HERE, `${name}.mjs`));
  const [width, height] = viewport.split('x').map(Number);
  const fixtures = mock ? loadFixtures(FIXTURES, name) : { users: {}, seed: {}, routes: [] };
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    ...(base && storageState ? { storageState } : {}),
    // A journey that uses "Usar minha posição" names the point; the permission is granted up front
    ...(journey.geolocation ? { geolocation: journey.geolocation, permissions: ['geolocation'] } : {}),
  });
  const user = journey.session ? fixtures.users?.[journey.session] : null;
  if (mock && journey.session && !user) throw new Error(`fixtures sem a conta "${journey.session}"`);
  const session = mock && user ? fakeSession(user) : null;
  if (mock) {
    // Auth answers: the signed-in account, and a session for a code typed on the sign-in screen
    const signedIn = fixtures.users?.cliente;
    fixtures.routes.unshift(
      ...(user ? [{ method: 'GET', path: '/auth/v1/user', body: user }] : []),
      ...(signedIn ? [{ method: 'POST', path: '/auth/v1/verify', body: fakeSession(signedIn) }, { method: 'POST', path: '/auth/v1/token', body: fakeSession(signedIn) }] : []),
      { method: 'POST', path: '/auth/v1/otp', body: {} },
      { method: 'POST', path: '/auth/v1/logout', status: 204 },
    );
    if (user) fixtures.seed.consents = [...(fixtures.seed.consents ?? []), ...consentRows(user.id)];
    // With --ui nova the server's switches say opt_in, as on the rehearsal: without this row the app reads the
    // defaults (every journey off) and draws the old screens whatever the device asked for.
    if (ui === 'nova' && !fixtures.seed.platform_settings) {
      fixtures.seed.platform_settings = [
        { key: 'ui_journeys', value: { cliente: 'opt_in', trabalho: 'opt_in', corrida: 'opt_in', motorista: 'opt_in' } },
      ];
    }
  }
  await context.addInitScript(
    ({ choice, large, sessionKey, sessionValue }) => {
      try {
        localStorage.setItem('we-ui', choice);
        if (choice === 'nova') localStorage.setItem('we-ui-journeys', JSON.stringify({ cliente: 'on', trabalho: 'on', corrida: 'on', motorista: 'on' }));
        if (sessionValue && !localStorage.getItem(sessionKey)) localStorage.setItem(sessionKey, sessionValue);
      } catch {
        // storage refused: the run goes on with the defaults
      }
      if (large) {
        // The app's own switch, "Letras e botões maiores" (lib/uiSize.ts); a build without it keeps a 16 px
        // root, and then the root goes to 130%, like the system font of the phone at 130%
        try {
          localStorage.setItem('workeasy:size', 'large');
        } catch {
          // storage refused: the fallback below still applies
        }
        document.addEventListener('DOMContentLoaded', () => {
          if (getComputedStyle(document.documentElement).fontSize !== '16px') return;
          const el = document.createElement('style');
          el.textContent = 'html{font-size:130% !important}';
          document.head.appendChild(el);
        });
      }
    },
    { choice: ui === 'nova' ? 'nova' : 'antiga', large: size === 'large', sessionKey: STORAGE_KEY, sessionValue: session ? JSON.stringify(session) : null },
  );
  const refused = mock ? await mockNetwork(context, origin, fixtures, fixtures.seed) : [];
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const consoleErrors = [];
  page.on('pageerror', err => consoleErrors.push(String(err.message).slice(0, 200)));

  const dir = join(out, folder, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const steps = [];
  const result = { journey: name, title: journey.title, viewport: folder, steps, limit: journey.limit ?? null, error: null, stoppedAt: null };

  const j = {
    page,
    origin,
    mock,
    ui,
    goto: async path => {
      await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
      await j.settle();
    },
    settle: async () => {
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined);
      // Lazy screens show a skeleton first; wait for it to give way
      await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 4000 }).catch(() => undefined);
      await page.waitForTimeout(250);
    },
    /** Captures and measures the screen as it is now. */
    step: async (label, { ignore } = {}) => {
      await j.settle();
      const n = String(steps.length + 1).padStart(2, '0');
      const file = `${n}-${slug(label)}.png`;
      await page.screenshot({ path: join(dir, file), fullPage, animations: 'disabled', caret: 'hide' });
      const found = await page.evaluate(measureInPage, { ...LIMITS, checkBodyText: ui === 'nova' });
      const failures = [];
      if (found.horizontalScroll) failures.push(`rolagem horizontal: página com ${found.horizontalScroll.scrollWidth} px numa tela de ${found.horizontalScroll.viewport} px (${found.horizontalScroll.culprit || 'origem não identificada'})`);
      for (const t of found.smallPrimary) failures.push(`botão principal com ${t.height} px de altura (mínimo 48): ${t.what}`);
      for (const t of found.smallTargets) failures.push(`alvo de toque ${t.width} x ${t.height} px (mínimo 44): ${t.what}`);
      for (const t of found.smallText) failures.push(`letra de corpo ${t.size} px (mínimo 16): ${t.what}`);
      const ignored = ignore ? failures.filter(f => ignore.test(f)) : [];
      steps.push({ n, label, file, url: page.url().replace(origin, ''), failures: failures.filter(f => !ignored.includes(f)), ignored });
    },
    /** Stops the journey on purpose and says why (for example: needs a real account in --base). */
    stop: reason => {
      result.stoppedAt = reason;
    },
  };

  try {
    await journey.run(j);
  } catch (err) {
    result.error = String(err?.message ?? err).split('\n')[0].slice(0, 300);
    // The screen where it broke is still worth a picture
    await j.step('onde-parou').catch(() => undefined);
  }
  result.refused = [...new Set(refused)];
  result.pageErrors = consoleErrors;
  await context.close();
  return result;
};

// ---- the report ----------------------------------------------------------------------------------------------
const pageHtml = (title, body) => `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${escapeHtml(title)}</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;margin:16px;color:#111}
h1{font-size:1.4rem}h2{font-size:1.15rem;margin-top:2rem}
.row{display:flex;gap:16px;overflow-x:auto;padding-bottom:8px}
figure{margin:0;flex:0 0 auto;max-width:300px}
figure img{width:100%;border:1px solid #ccc;border-radius:8px}
figcaption{font-size:.9rem}
.ok{color:#166534}.bad{color:#b91c1c}
li{margin:.2rem 0}
</style></head><body>${body}</body></html>`;

const writeIndexes = results => {
  const byFolder = new Map();
  for (const r of results) byFolder.set(r.viewport, [...(byFolder.get(r.viewport) ?? []), r]);
  const links = [];
  for (const [folder, list] of byFolder) {
    const sections = list
      .map(r => {
        const figures = r.steps
          .map(
            s => `<figure><a href="${r.journey}/${s.file}"><img loading="lazy" src="${r.journey}/${s.file}" alt="${escapeHtml(s.label)}"></a>
<figcaption><strong>${s.n}. ${escapeHtml(s.label)}</strong><br><code>${escapeHtml(s.url)}</code><br>${
              s.failures.length ? `<span class="bad">${s.failures.length} problema(s)</span><ul>${s.failures.map(f => `<li>${escapeHtml(f)}</li>`).join('')}</ul>` : '<span class="ok">sem problemas</span>'
            }</figcaption></figure>`,
          )
          .join('\n');
        const notes = [
          r.limit ? `<p><em>Limite conhecido:</em> ${escapeHtml(r.limit)}</p>` : '',
          r.stoppedAt ? `<p><em>Parou de propósito:</em> ${escapeHtml(r.stoppedAt)}</p>` : '',
          r.error ? `<p class="bad"><strong>Quebrou:</strong> ${escapeHtml(r.error)}</p>` : '',
        ].join('');
        return `<h2>${escapeHtml(r.title)} <small>(${r.journey})</small></h2>${notes}<div class="row">${figures}</div>`;
      })
      .join('\n');
    writeFileSync(join(out, folder, 'index.html'), pageHtml(`Jornadas ${folder}`, `<h1>Jornadas a ${escapeHtml(folder)}</h1><p><a href="../index.html">Todas as medidas</a></p>${sections}`));
    const total = list.reduce((sum, r) => sum + r.steps.length, 0);
    const bad = list.reduce((sum, r) => sum + r.steps.filter(s => s.failures.length).length, 0);
    links.push(`<li><a href="${folder}/index.html">${escapeHtml(folder)}</a>: ${total} capturas, ${bad} com problema</li>`);
  }
  writeFileSync(
    join(out, 'index.html'),
    pageHtml('Jornadas no celular', `<h1>Jornadas no celular</h1><p>Modo: ${mock ? 'mock (sem rede)' : `prévia ${escapeHtml(base)}`}. Tela: ${escapeHtml(ui)}. Letra: ${escapeHtml(size)}. Gerado em ${escapeHtml(new Date().toISOString())}.</p><ul>${links.join('')}</ul>`),
  );
};

// ---- main ------------------------------------------------------------------------------------------------------
const main = async () => {
  const browser = await chromium.launch();
  if (selfTest) {
    const code = await runSelfTest(browser);
    await browser.close();
    return code;
  }
  const started = Date.now();
  let server = null;
  let origin = base;
  try {
    if (mock) {
      const dist = values('dist')[0] ? resolve(APP, values('dist')[0]) : buildForMock();
      server = await serveDist(dist);
      origin = server.url;
    }
    mkdirSync(out, { recursive: true });
    const results = [];
    for (const viewport of viewports) {
      const folder = viewport + (ui === 'nova' ? '-nova' : '') + (size === 'large' ? '-grande' : '');
      for (const name of journeys) {
        const r = await runJourney({ browser, origin, name, viewport, folder });
        results.push(r);
        const bad = r.steps.filter(s => s.failures.length).length;
        console.log(`[journeys] ${folder} ${name}: ${r.steps.length} capturas, ${bad} com problema${r.error ? `, QUEBROU: ${r.error}` : ''}${r.stoppedAt ? ` (parou: ${r.stoppedAt})` : ''}`);
        // The same problem on several steps (a footer link, the header) is printed once, with its steps
        const grouped = new Map();
        for (const s of r.steps) for (const f of s.failures) grouped.set(f, [...new Set([...(grouped.get(f) ?? []), s.n])]);
        for (const [f, ns] of grouped) console.log(`    [${ns.join(',')}] ${f}`);
      }
    }
    writeIndexes(results);
    const summary = {
      mode: mock ? 'mock' : 'base',
      base: base || null,
      ui,
      size,
      seconds: Math.round((Date.now() - started) / 1000),
      screenshots: results.reduce((sum, r) => sum + r.steps.length, 0),
      failedSteps: results.reduce((sum, r) => sum + r.steps.filter(s => s.failures.length).length, 0),
      broken: results.filter(r => r.error).map(r => `${r.viewport}/${r.journey}`),
      results,
    };
    writeFileSync(join(out, 'report.json'), `${JSON.stringify(summary, null, 2)}\n`);
    const perFolder = [...new Set(results.map(r => r.viewport))]
      .map(f => `${f}: ${results.filter(r => r.viewport === f).reduce((s, r) => s + r.steps.length, 0)}`)
      .join(', ');
    console.log(`[journeys] ${summary.screenshots} capturas (${perFolder}) em ${summary.seconds} s; ${summary.failedSteps} passo(s) com problema; índice: ${relative(process.cwd(), join(out, 'index.html'))}`);
    if (summary.broken.length) {
      console.error(`[journeys] jornadas que quebraram: ${summary.broken.join(', ')}`);
      return 2;
    }
    return summary.failedSteps ? 1 : 0;
  } finally {
    await browser.close();
    if (server) await server.close();
    if (mock && !values('dist')[0] && existsSync(join(out, '.build')) && readdirSync(join(out, '.build')).length) {
      rmSync(join(out, '.build'), { recursive: true, force: true });
    }
  }
};

main().then(
  code => process.exit(code),
  err => fail(err?.stack ?? String(err)),
);
