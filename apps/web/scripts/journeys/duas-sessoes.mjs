#!/usr/bin/env node
// Two people at once (plan FD-07, section 9 of the plan): a professional sends a proposal on one phone and it has to
// show up on the client's phone without a touch.
//
//   node scripts/journeys/duas-sessoes.mjs [--dist <build made for --mock>] [--runs 20]
//
// The app is the real one, built with the fake Supabase address of run.mjs. The two sessions share one in-memory
// database, and this script plays the realtime server: it speaks the protocol of the Supabase client and, when a
// proposal is stored, sends the client's row of user_inbox. So it proves the app from the first tap to the screen,
// message included; what it does NOT prove is the delay of the real server, which is measured on the rehearsal.
//
// Checks: with the channel, 95% of the proposals show in up to 3 s; without it, in up to 20 s; one connection per tab;
// the message has nothing but the person, the topic, the revision and the date. Exit 0 or 1; 2 when it cannot run.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadFixtures, mockNetwork, serveDist } from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const argv = process.argv.slice(2);
const value = (name, fallback) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : fallback);
const RUNS = Number(value('runs', '20'));
const LIVE_LIMIT_MS = 3_000;
const FALLBACK_LIMIT_MS = 20_000;

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.error('[duas-sessoes] Playwright não encontrado: instale fora do pacote e aponte NODE_PATH.');
  process.exit(2);
}

let dist = value('dist', '');
let built = '';
if (!dist) {
  built = mkdtempSync(join(tmpdir(), 'duas-sessoes-'));
  dist = built;
  const env = { ...process.env, VITE_SUPABASE_URL: 'https://journeys-mock.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_journeys_mock', VITE_ROUTER: 'browser' };
  for (const name of ['WORKEASY_RELEASE_TARGET', 'VITE_PREVIEW', 'VITE_STORE_BUILD', 'VITE_SENTRY_DSN']) delete env[name];
  const run = spawnSync(join(APP, 'node_modules', '.bin', 'vite'), ['build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { cwd: APP, env, stdio: 'inherit' });
  if (run.status !== 0) process.exit(2);
}

const fixtures = loadFixtures(join(HERE, 'fixtures'), 'responder-pedido');
const { cliente, profissional } = fixtures.users;
const REQUEST = {
  id: '00000000-0000-4000-8000-0000000a0009', client_id: cliente.id, occupation_slug: 'diarista', neighborhood_id: '00000000-0000-4000-8000-0000000b0001',
  description: 'Limpeza de apartamento de 2 quartos.', preferred_dates: null, urgent: false, wanted_day: null, wanted_period: null, status: 'open',
  expires_at: new Date(Date.now() + 6 * 86400000).toISOString(), created_at: new Date().toISOString(),
};
// The consent versions of the current texts, as in run.mjs
const legal = readFileSync(join(APP, 'config', 'legal.ts'), 'utf8');
const edition = id => `${new RegExp(`legalDoc\\(\\s*'${id}'[^)]*?'(\\d{4}-\\d{2}(?:-\\d{2})?(?:\\.\\d+)?)'`).exec(legal)?.[1]}-rascunho`;
const versions = { terms: edition('termos'), privacy: edition('privacidade'), age_declaration: /age_declaration:\s*'([^']+)'/.exec(legal)?.[1] };

// One database for both: mockNetwork copies the list of tables, so the arrays that both sides write are shared by hand
const seed = {
  ...fixtures.seed,
  requests: [REQUEST],
  consents: [cliente, profissional].flatMap(user => Object.entries(versions).map(([purpose, version], i) => ({ id: `${user.id}-${i}`, user_id: user.id, purpose, version, granted: true, at: '2026-12-01T12:00:00Z' }))),
  platform_settings: [
    { key: 'ui_journeys', value: { cliente: 'opt_in', trabalho: 'opt_in' } },
    { key: 'live_updates_enabled', value: true },
  ],
};
const proposals = [];
const messages = [];
let sockets = [];
let opened = 0;

const json = body => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });

/** The database rings the client's inbox when a proposal is stored (private.inbox_proposal_changed). */
const ringClient = () => {
  const row = { user_id: cliente.id, topic: 'proposals', revision: proposals.length, updated_at: new Date().toISOString() };
  for (const { ws, topic, joinRef } of sockets) {
    const text = JSON.stringify([joinRef, null, topic, 'postgres_changes', {
      ids: [1],
      data: { schema: 'public', table: 'user_inbox', type: 'UPDATE', commit_timestamp: row.updated_at, errors: null, columns: Object.keys(row).map(name => ({ name, type: 'text' })), record: row, old_record: {} },
    }]);
    messages.push(row);
    ws.send(text);
  }
};

const session = async (browser, origin, user, { channel }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block' });
  const exp = Math.floor(Date.now() / 1000) + 86400;
  const part = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  const token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, role: 'authenticated', aud: 'authenticated', exp })}.assinatura-falsa`;
  const own = { ...fixtures, routes: [{ method: 'GET', path: '/auth/v1/user', body: user }, ...fixtures.routes] };
  await context.addInitScript(
    ([auth]) => {
      localStorage.setItem('we-ui-2', 'nova');
      localStorage.setItem('sb-journeys-mock-auth-token', auth);
    },
    [JSON.stringify({ access_token: token, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'renovacao-falsa', user })],
  );
  await mockNetwork(context, origin, own, seed);
  await context.route(/\/rest\/v1\/proposals/, async route => {
    const request = route.request();
    if (request.method() === 'POST') {
      proposals.push({ id: `prop-${proposals.length + 1}`, provider_id: profissional.id, valid_until: null, available_from: null, message: null, status: 'sent', created_at: new Date().toISOString(), ...[request.postDataJSON()].flat()[0] });
      ringClient();
    }
    return route.fulfill(json(user.id === cliente.id ? proposals : []));
  });
  await context.route(/\/rpc\/open_requests_for_me/, route =>
    route.fulfill(json([{ ...REQUEST, neighborhood_name: 'Butantã', proposal_count: 0, my_proposal_id: null, my_proposal_status: null }])));
  await context.route(/\/rpc\/request_live_status/, route =>
    route.fulfill(json({ status: 'open', expires_at: REQUEST.expires_at, notified: 1, proposals: proposals.length, eligible: 'few', renotify_after: new Date(Date.now() + 86400000).toISOString() })));
  await context.routeWebSocket(/\/realtime\/v1\/websocket/, ws => {
    if (!channel) return void ws.close();
    if (user.id === cliente.id) opened += 1;
    ws.onMessage(text => {
      const [joinRef, ref, topic, event, payload] = JSON.parse(String(text));
      const reply = response => ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }]));
      if (event === 'phx_join') {
        const asked = payload.config.postgres_changes;
        reply({ postgres_changes: asked.map((item, i) => ({ id: i + 1, ...item })) });
        ws.send(JSON.stringify([joinRef, null, topic, 'system', { extension: 'postgres_changes', status: 'ok', message: 'Subscribed to PostgreSQL', channel: topic }]));
        // Row level security: only the person's own channel hears the person's row
        if (asked[0]?.filter === `user_id=eq.${cliente.id}`) sockets.push({ ws, topic, joinRef });
      } else reply({});
    });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  return { context, page };
};

/** The professional's phone sends one proposal; the time is taken from the tap to the change on the client's phone. */
const measure = async (client, professional, limit) => {
  const before = proposals.length;
  await professional.page.goto(`${professional.origin}/pro/pedidos`);
  await professional.page.getByRole('button', { name: 'Mandar o meu preço' }).first().click();
  await professional.page.getByLabel('Seu preço (R$)').fill('180');
  await professional.page.getByText('Amanhã', { exact: true }).click();
  const shown = client.page.getByRole('heading', { name: new RegExp(`\\(${before + 1}\\)`) });
  const from = Date.now();
  await professional.page.getByRole('button', { name: 'Enviar o meu preço' }).click();
  await shown.waitFor({ timeout: limit + 5_000 });
  return Date.now() - from;
};

const failures = [];
const server = await serveDist(dist);
const browser = await chromium.launch();
try {
  for (const channel of [true, false]) {
    sockets = [];
    const client = await session(browser, server.url, cliente, { channel });
    const professional = { ...(await session(browser, server.url, profissional, { channel })), origin: server.url };
    await client.page.goto(`${server.url}/pedidos/${REQUEST.id}`);
    await client.page.getByText('Como está o seu pedido').waitFor();
    if (channel) while (sockets.length === 0) await client.page.waitForTimeout(100);
    await client.page.waitForTimeout(500);
    const times = [];
    const limit = channel ? LIVE_LIMIT_MS : FALLBACK_LIMIT_MS;
    for (let i = 0; i < (channel ? RUNS : 2); i += 1) times.push(await measure(client, professional, limit));
    times.sort((a, b) => a - b);
    const p95 = times[Math.ceil(times.length * 0.95) - 1];
    console.log(`[duas-sessoes] ${channel ? 'com o canal' : 'sem o canal'}: ${times.length} propostas, mediana ${times[Math.floor((times.length - 1) / 2)]} ms, p95 ${p95} ms (limite ${limit} ms)`);
    if (p95 > limit) failures.push(`p95 de ${p95} ms, acima de ${limit} ms`);
    if (channel) {
      if (value('picture', '')) await client.page.screenshot({ path: value('picture'), fullPage: true });
      console.log(`[duas-sessoes] conexões ao vivo na aba do cliente: ${opened}`);
      if (opened !== 1) failures.push(`${opened} conexões na mesma aba`);
      const extra = messages.flatMap(row => Object.keys(row)).filter(key => !['user_id', 'topic', 'revision', 'updated_at'].includes(key));
      if (extra.length) failures.push(`a mensagem leva ${extra.join(', ')}`);
    }
    await client.context.close();
    await professional.context.close();
  }
} catch (err) {
  failures.push(String(err?.message ?? err).split('\n')[0]);
} finally {
  await browser.close();
  await server.close();
  if (built) rmSync(built, { recursive: true, force: true });
}
for (const failure of failures) console.error(`[duas-sessoes] FALHOU: ${failure}`);
if (!failures.length) console.log('[duas-sessoes] ok');
process.exit(failures.length ? 1 : 0);
