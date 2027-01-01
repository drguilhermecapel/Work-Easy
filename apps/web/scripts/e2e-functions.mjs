#!/usr/bin/env node
// End-to-end run of the Edge Functions in the real Deno runtime (the edge-runtime container of
// `supabase functions serve`), against the local database, with fake Asaas, Resend, WhatsApp and
// Anthropic. Nothing leaves the machine: every outside API is a local HTTPS server.
//
// Needs: the local stack up (`supabase start`, with the edge-runtime image pulled), Docker, psql,
// openssl, and port 443 free on the host (Resend, WhatsApp and the Anthropic SDK use fixed https
// hosts on 443; inside the container those names are pointed at the host).
// Refuses to start when another `functions serve` already runs for this project (same container).
//
// What it does, in order: makes a temporary folder (CA, certificate, env file, log) outside the
// repository; starts the fake server; writes the CA bundle into the edge-runtime cache volume (the
// runtime reads it at boot through SSL_CERT_FILE); starts `supabase functions serve` with that env
// file; creates users and data with the service role; runs the flows below and checks the database;
// removes what it created; stops the runtime. Exit code 0 only when every check passed and the
// cleanup was complete.
//
// Flows: asaas-onboard -> subscriptions-manage (sale rejected) -> CRM client with document -> own booking ->
// charges-create (body of the app; `customer` refused) -> asaas-webhook (wrong token refused;
// PAYMENT_RECEIVED with the subaccount token) -> payments.status 'received' and received_at;
// asaas-webhooks-sync (403 for a provider, dry_run for the admin, nothing written in Asaas);
// email OTP with local Auth and Mailpit -> marketplace request, proposal and Pix checkout with fake Asaas;
// SMS OTP with Auth's local test number; quote-assist (fake Anthropic); notify-dispatch (fake WhatsApp and Resend, only when the queue holds
// no row of anyone else); mobility scheduler authentication and dossier retention; account-delete;
// the receiving account of a professional who closed the login (asked for again by another login, it goes to support).
//
// Usage: node scripts/e2e-functions.mjs   (npm run test:e2e-functions)
// Env: E2E_KEEP=1 keeps the temporary folder (log of the runtime) for inspection.

import { execFileSync, spawn } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const configToml = readFileSync(join(APP_DIR, 'supabase/config.toml'), 'utf8');
const PROJECT_ID = /^project_id\s*=\s*"([^"]+)"/m.exec(configToml)?.[1] ?? 'workeasy';
const LOCAL_SMTP_PORT = /^\[local_smtp\][^[]*?^port\s*=\s*(\d+)\s*$/m.exec(configToml)?.[1];
const CONTAINER = `supabase_edge_runtime_${PROJECT_ID}`;
const CACHE_VOLUME = `supabase_edge_runtime_${PROJECT_ID}`;
const CA_IN_CONTAINER = '/root/.cache/deno/e2e-functions-ca.pem';
const FIXED_HOSTS = ['api.resend.com', 'graph.facebook.com', 'api.anthropic.com'];
const ASAAS_HOST = 'host.docker.internal';
const RUN = randomBytes(4).toString('hex');
const PASSWORD = `E2e-${randomBytes(9).toString('base64url')}!`;
const ROOT_KEY = `e2e-root-${RUN}`;
const WEBHOOK_TOKEN = randomBytes(24).toString('hex');
const CRON_SECRET = randomBytes(16).toString('hex');
const RIDE_CRON_SECRET = randomBytes(32).toString('hex');
const WHATSAPP_PHONE_ID = '100200300';

// ---- output and checks ------------------------------------------------------------------------------

const results = [];
const log = message => console.log(`[e2e] ${message}`);
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'ok  ' : 'FALHA'} ${name}${detail ? ` (${detail})` : ''}`);
  return ok;
}
function must(condition, message) {
  if (!condition) throw new Error(message);
}

// ---- helpers ----------------------------------------------------------------------------------------

const sh = (cmd, args, options = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...options });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A valid CPF with random digits (check digits computed), different on every run. */
function randomCpf() {
  const digits = Array.from({ length: 9 }, () => randomInt(10));
  for (const length of [9, 10]) {
    const sum = digits.slice(0, length).reduce((acc, digit, index) => acc + digit * (length + 1 - index), 0);
    const rest = (sum * 10) % 11;
    digits.push(rest === 10 ? 0 : rest);
  }
  return digits.join('');
}

/** São Paulo calendar date `days` from today, "YYYY-MM-DD". */
function spDate(days) {
  const date = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(date);
}

/** The token Asaas sends for a provider subaccount (same derivation as _shared/secrets.ts, written independently). */
const subaccountToken = providerId => createHmac('sha256', WEBHOOK_TOKEN).update(`asaas-subaccount:${providerId.toLowerCase()}`).digest('hex');

// ---- local stack ------------------------------------------------------------------------------------

function stackStatus() {
  const status = JSON.parse(sh(join(APP_DIR, 'node_modules/.bin/supabase'), ['status', '-o', 'json'], { cwd: APP_DIR }));
  must(status.API_URL && status.SERVICE_ROLE_KEY && status.DB_URL, 'supabase status sem API_URL, SERVICE_ROLE_KEY ou DB_URL: a stack local está de pé?');
  const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
  must([status.API_URL, status.DB_URL].every(url => loopback.has(new URL(url).hostname)), 'O ensaio exige uma stack local.');
  must(LOCAL_SMTP_PORT, 'local_smtp.port ausente de config.toml');
  return {
    url: status.API_URL, anonKey: status.PUBLISHABLE_KEY || status.ANON_KEY, serviceKey: status.SERVICE_ROLE_KEY,
    dbUrl: status.DB_URL, mailpitUrl: 'http://127.0.0.1:' + LOCAL_SMTP_PORT,
  };
}

const psql = (dbUrl, sql) => sh('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql]).trim();

// ---- certificates -----------------------------------------------------------------------------------

function makeCertificates(dir) {
  const ca = join(dir, 'ca.pem');
  const caKey = join(dir, 'ca.key');
  const key = join(dir, 'server.key');
  const csr = join(dir, 'server.csr');
  const cert = join(dir, 'server.pem');
  const ext = join(dir, 'server.ext');
  sh('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', caKey, '-out', ca, '-days', '1', '-subj', `/CN=WorkEasy e2e CA ${RUN}`]);
  sh('openssl', ['req', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', csr, '-subj', `/CN=${ASAAS_HOST}`]);
  const names = [ASAAS_HOST, ...FIXED_HOSTS, 'localhost'].map(name => `DNS:${name}`).join(',');
  writeFileSync(ext, `subjectAltName=${names},IP:127.0.0.1\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n`);
  sh('openssl', ['x509', '-req', '-in', csr, '-CA', ca, '-CAkey', caKey, '-CAcreateserial', '-out', cert, '-days', '1', '-extfile', ext]);
  // The runtime reads only this bundle: the system CAs (npm registry, any proxy CA trusted here) plus ours
  const system = [process.env.SSL_CERT_FILE, '/etc/ssl/certs/ca-certificates.crt'].find(file => file && existsSync(file));
  const bundle = join(dir, 'bundle.pem');
  writeFileSync(bundle, `${system ? readFileSync(system, 'utf8') : ''}\n${readFileSync(ca, 'utf8')}`);
  return { key: readFileSync(key), cert: readFileSync(cert), bundle };
}

// ---- fake outside APIs ------------------------------------------------------------------------------

function fakeApis() {
  const calls = [];
  const state = {
    n: 0, approval: 'PENDING', accounts: new Map(), subKeys: new Set(), payments: new Map(), subscriptions: new Map(), webhooks: new Map(),
    resendDeliveries: new Map(), unknown: [], anthropicUnavailable: false,
  };
  const next = prefix => `${prefix}_e2e_${RUN}_${++state.n}`;

  const asaas = (call, key) => {
    const known = key === ROOT_KEY || state.subKeys.has(key);
    if (!known) return [401, { errors: [{ code: 'invalid_access_token', description: 'chave desconhecida' }] }];
    const { method, path, query, body } = call;
    let m;
    if (method === 'GET' && path === '/v3/myAccount/status' && state.subKeys.has(key)) return [200, { general: state.approval }];
    const newKey = () => {
      const apiKey = `$aact_e2e_${RUN}_${randomBytes(8).toString('hex')}`;
      state.subKeys.add(apiKey);
      return apiKey;
    };
    if (method === 'POST' && path === '/v3/accounts') {
      // Asaas does not document what it answers to a repeated CPF/CNPJ: this is the answer asaas-onboard is ready for
      if (state.accounts.has(body?.cpfCnpj)) return [400, { errors: [{ code: 'invalid_cpfCnpj', description: 'CPF/CNPJ já está em uso' }] }];
      const account = { id: next('acc'), walletId: next('wal'), cpfCnpj: body?.cpfCnpj };
      state.accounts.set(account.cpfCnpj, account);
      return [200, { ...account, apiKey: newKey() }];
    }
    if (method === 'GET' && path === '/v3/accounts') {
      const data = [...state.accounts.values()].filter(account => account.cpfCnpj === query.get('cpfCnpj'));
      return [200, { data, totalCount: data.length, hasMore: false, offset: 0, limit: Number(query.get('limit') ?? 10) }];
    }
    if (method === 'POST' && /^\/v3\/accounts\/[^/]+\/accessTokens$/.test(path)) return [200, { id: next('key'), apiKey: newKey() }];
    if (method === 'POST' && path === '/v3/customers') return [200, { id: next('cus'), name: body?.name ?? '' }];
    if (method === 'POST' && path === '/v3/payments') {
      const payment = {
        id: next('pay'), status: 'PENDING', value: body?.value, netValue: body?.value, dueDate: body?.dueDate, billingType: body?.billingType,
        customer: body?.customer, externalReference: body?.externalReference ?? null, invoiceUrl: `https://sandbox.asaas.com/i/${state.n}`, deleted: false,
        owner: key,
      };
      state.payments.set(payment.id, payment);
      return [200, payment];
    }
    if (method === 'GET' && path === '/v3/payments') {
      const data = [...state.payments.values()].filter(payment =>
        payment.owner === key && !payment.deleted && payment.externalReference === query.get('externalReference'));
      return [200, { data, totalCount: data.length, hasMore: false, offset: 0, limit: 100 }];
    }
    if ((m = /^\/v3\/payments\/([^/]+)\/pixQrCode$/.exec(path)) && method === 'GET') {
      return [200, { encodedImage: 'iVBORw0KGgo=', payload: `00020126e2e${m[1]}`, expirationDate: `${spDate(2)} 23:59:59` }];
    }
    if ((m = /^\/v3\/payments\/([^/]+)$/.exec(path))) {
      const payment = state.payments.get(m[1]);
      // Each account sees only its own charges, as in Asaas
      if (!payment || payment.owner !== key) return [404, { errors: [{ code: 'not_found', description: 'cobrança não encontrada' }] }];
      if (method === 'GET') return [200, payment];
      if (method === 'DELETE') {
        payment.deleted = true;
        return [200, { deleted: true, id: payment.id }];
      }
    }
    if (method === 'POST' && path === '/v3/subscriptions') {
      const subscription = { id: next('sub'), status: 'ACTIVE', nextDueDate: body?.nextDueDate ?? spDate(0), value: body?.value, cycle: body?.cycle };
      state.subscriptions.set(subscription.id, subscription);
      const payment = {
        id: next('pay'), status: 'PENDING', value: body?.value, dueDate: subscription.nextDueDate, billingType: body?.billingType, subscription: subscription.id,
        invoiceUrl: `https://sandbox.asaas.com/i/s${state.n}`, deleted: false, owner: key,
      };
      state.payments.set(payment.id, payment);
      subscription.paymentId = payment.id;
      return [200, subscription];
    }
    if ((m = /^\/v3\/subscriptions\/([^/]+)\/payments$/.exec(path)) && method === 'GET') {
      return [200, { data: [...state.payments.values()].filter(payment => payment.subscription === m[1]), totalCount: 1, hasMore: false }];
    }
    if ((m = /^\/v3\/subscriptions\/([^/]+)$/.exec(path))) {
      const subscription = state.subscriptions.get(m[1]);
      if (!subscription) return [404, { errors: [{ code: 'not_found', description: 'assinatura não encontrada' }] }];
      if (method === 'GET') return [200, subscription];
      if (method === 'DELETE') {
        subscription.status = 'INACTIVE';
        return [200, { deleted: true, id: subscription.id }];
      }
    }
    if (method === 'GET' && path === '/v3/webhooks') {
      const list = state.webhooks.get(key) ?? [];
      return [200, { data: list, totalCount: list.length, hasMore: false, offset: 0, limit: Number(query.get('limit') ?? 10) }];
    }
    if (method === 'POST' && path === '/v3/webhooks') return [200, { id: next('wh'), ...body }];
    if ((m = /^\/v3\/webhooks\/([^/]+)$/.exec(path)) && method === 'PUT') return [200, { id: m[1], ...body }];
    state.unknown.push(`${method} ${path}`);
    return [404, { errors: [{ code: 'not_found', description: `rota falsa ausente: ${method} ${path}` }] }];
  };

  const anthropicAnswer = body => ({
    id: next('msg'), type: 'message', role: 'assistant', model: body?.model ?? 'claude-haiku-5-5', stop_reason: 'end_turn', stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
    content: [{
      type: 'text',
      text: JSON.stringify({
        ...(body?.output_config?.format?.schema?.properties?.occupation_slug
          ? {
              occupation_slug: body.output_config.format.schema.properties.occupation_slug.enum.find(slug => slug !== 'nenhuma') ?? 'nenhuma',
              urgent: false,
              clarification: 'material',
              summary: body?.messages?.[0]?.content?.match(/<pedido_do_cliente>\n([\s\S]*?)\n<\/pedido_do_cliente>/)?.[1] ?? '',
            }
          : {
              intro: 'Olá! Segue a proposta para a pintura da sala.',
              sections: { scope: 'Pintura da sala', materials: '', exclusions: '', conditions: '', questions: ['A tinta já está disponível?'] },
                      items: [{ description: 'Pintura de parede, duas demãos', quantity: 40, unit: body?.output_config?.format?.schema?.properties?.items?.items?.properties?.unit?.enum?.includes('m2') ? 'm2' : 'unidade', price_ref: 'nenhum' }],
            }),
      }),
    }],
  });

  const server = createServer({}, (req, res) => {
    let raw = '';
    req.on('data', chunk => (raw += chunk));
    req.on('end', () => {
      const host = (req.headers.host ?? '').replace(/:\d+$/, '');
      const url = new URL(req.url ?? '/', `https://${host}`);
      let body = null;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {
        body = raw;
      }
      const call = { host, method: req.method ?? 'GET', path: url.pathname, query: url.searchParams, body, headers: req.headers };
      calls.push(call);
      let status;
      let answer;
      if (host === ASAAS_HOST) [status, answer] = asaas(call, String(req.headers.access_token ?? ''));
      else if (host === 'api.resend.com' && call.method === 'POST' && call.path === '/emails') {
        const key = call.headers['idempotency-key'];
        const delivery = state.resendDeliveries.get(key);
        if (delivery) {
          [status, answer] = delivery.body === raw
            ? [200, { id: delivery.id }]
            : [409, { message: 'Chave já usada para outro conteúdo' }];
        } else {
          const id = next('email');
          if (key) state.resendDeliveries.set(key, { id, body: raw });
          [status, answer] = [200, { id }];
        }
      }
      else if (host === 'graph.facebook.com' && call.method === 'POST' && call.path.endsWith(`/${WHATSAPP_PHONE_ID}/messages`)) {
        [status, answer] = [200, { messaging_product: 'whatsapp', messages: [{ id: next('wamid') }] }];
      } else if (host === 'api.anthropic.com' && call.method === 'POST' && call.path === '/v1/messages') {
        [status, answer] = state.anthropicUnavailable
          ? [503, { type: 'error', error: { type: 'api_error', message: 'indisponibilidade simulada' } }]
          : [200, anthropicAnswer(body)];
      } else {
        state.unknown.push(`${host} ${call.method} ${call.path}`);
        [status, answer] = [404, { error: 'rota falsa ausente' }];
      }
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(answer));
    });
  });
  return { server, calls, state };
}

// ---- edge runtime -----------------------------------------------------------------------------------

function edgeImage() {
  const images = sh('docker', ['images', '--format', '{{.Repository}}:{{.Tag}}']).split('\n').filter(line => /\/edge-runtime:/.test(line));
  must(images.length > 0, 'imagem do edge-runtime não encontrada: rode `supabase start` sem excluir o edge-runtime');
  return images.sort().at(-1);
}

const containerRunning = () => sh('docker', ['ps', '-q', '--filter', `name=^/${CONTAINER}$`]).trim() !== '';

async function startServe(dir, envFile, bundle) {
  must(!containerRunning(), `o contêiner ${CONTAINER} já está de pé (outra sessão de \`supabase functions serve\`?): não vou derrubá-lo`);
  // The runtime loads SSL_CERT_FILE at boot: the bundle goes into its cache volume first
  sh('docker', ['run', '--rm', '-i', '-v', `${CACHE_VOLUME}:/cache`, '--entrypoint', 'sh', edgeImage(), '-c', 'cat > /cache/e2e-functions-ca.pem'], {
    input: readFileSync(bundle),
  });
  const logFile = join(dir, 'serve.log');
  writeFileSync(logFile, '');
  const child = spawn(join(APP_DIR, 'node_modules/.bin/supabase'), ['functions', 'serve', '--env-file', envFile], {
    cwd: APP_DIR, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const append = chunk => {
    output += chunk;
    writeFileSync(logFile, output);
  };
  child.stdout.on('data', append);
  child.stderr.on('data', append);
  const deadline = Date.now() + 240_000;
  while (!/Serving functions on/.test(output)) {
    if (child.exitCode !== null) throw new Error(`supabase functions serve saiu (${child.exitCode}):\n${output.slice(-2000)}`);
    if (Date.now() > deadline) throw new Error(`supabase functions serve não ficou pronto em 240 s:\n${output.slice(-2000)}`);
    await sleep(1000);
  }
  // Resend, WhatsApp and the Anthropic SDK call fixed https hosts: inside the container they point at this machine
  sh('docker', ['exec', CONTAINER, 'sh', '-c', `gw=$(getent hosts ${ASAAS_HOST} | cut -d' ' -f1) && [ -n "$gw" ] && echo "$gw ${FIXED_HOSTS.join(' ')}" >> /etc/hosts`]);
  return { child, logFile, output: () => output };
}

async function stopServe(serve) {
  if (!serve) return;
  if (serve.child.exitCode === null) {
    try {
      process.kill(-serve.child.pid, 'SIGINT');
    } catch {
      /* already gone */
    }
    const deadline = Date.now() + 30_000;
    while (serve.child.exitCode === null && Date.now() < deadline) await sleep(500);
  }
  // Started by this run: never left behind
  if (containerRunning()) sh('docker', ['rm', '-f', CONTAINER]);
}

// ---- database fixtures ------------------------------------------------------------------------------

const newClient = (url, key) => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });

function fixtures(stack) {
  const service = newClient(stack.url, stack.serviceKey);
  const users = [];
  const aiCallIds = [];
  /** data_requests of deleted accounts keep no user_id (anonymized): tracked by id. */
  const dataRequests = [];
  const ok = (response, what) => {
    if (response.error) throw new Error(`${what}: ${response.error.message}`);
    return response.data;
  };

  async function createUser(label, phone) {
    const email = `e2e-${RUN}-${label}@example.com`;
    const created = ok(await service.auth.admin.createUser({
      email, password: PASSWORD, email_confirm: true, ...(phone ? { phone } : {}), user_metadata: { full_name: `E2E ${label}` },
    }), `usuário ${label}`);
    const client = newClient(stack.url, stack.anonKey);
    const session = ok(await client.auth.signInWithPassword({ email, password: PASSWORD }), `login ${label}`).session;
    const user = { id: created.user.id, label, email, client, jwt: session.access_token };
    users.push(user);
    return user;
  }

  /** Same path as the app and test/integration: become_provider, documents, review and approval by an admin. */
  async function approvedProvider(admin, label) {
    const user = await createUser(label);
    const policies = ok(await service.from('occupation_policies').select('occupation_slug, labor_lock, verification, price_units').order('occupation_slug'), 'políticas');
    const policy = policies.find(p => p.labor_lock && !p.verification.includes('registro_profissional') && !p.price_units.includes('plantao'));
    must(policy, 'o catálogo não tem ocupação doméstica sem registro profissional');
    const neighborhood = ok(await service.from('neighborhoods').select('id').order('slug').limit(1), 'bairros')[0];
    must(neighborhood, 'o seed não tem bairros');
    ok(await user.client.from('consents').insert(['terms', 'privacy', 'age_declaration'].map(purpose => ({ purpose, version: 'e2e', granted: true }))), 'aceites');
    ok(await user.client.rpc('become_provider', { p_display_name: `E2E ${label}`, p_slug: `e2e-${RUN}-${label}`, p_occupation: policy.occupation_slug }), 'become_provider');
    ok(await user.client.from('provider_neighborhoods').insert({ provider_id: user.id, neighborhood_id: neighborhood.id }).select('provider_id'), 'área atendida');
    for (const step of policy.verification) {
      const path = `${user.id}/${step}-e2e.pdf`;
      ok(await service.storage.from('provider-documents').upload(path, Buffer.from('%PDF-1.4\n% e2e\n'), { contentType: 'application/pdf' }), `upload ${step}`);
      const document = ok(await service.from('provider_documents').insert({ provider_id: user.id, step, storage_path: path }).select('id').single(), `documento ${step}`);
      user.documents = [...(user.documents ?? []), document.id];
    }
    ok(await user.client.rpc('submit_provider_for_review'), 'submit_provider_for_review');
    for (const id of user.documents ?? []) ok(await admin.client.rpc('admin_review_document', { p_document: id, p_accept: true }), 'aceite do documento');
    ok(await admin.client.rpc('admin_set_occupation_approval', { p_provider: user.id, p_occupation: policy.occupation_slug, p_approved: true }), 'aprovação da ocupação');
    ok(await admin.client.rpc('admin_set_provider_status', { p_provider: user.id, p_status: 'approved' }), 'aprovação do prestador');
    user.occupation = policy.occupation_slug;
    user.neighborhood = neighborhood.id;
    return user;
  }

  /** Removes what the run created. Returns the problems (empty: complete). */
  async function cleanup(dbUrl) {
    const problems = [];
    const ids = users.map(user => user.id);
    if (ids.length === 0) return problems;
    const list = ids.map(id => `'${id}'`).join(',');
    const steps = [
      `delete from private.ai_pilot_calls where account_id in (${list})${aiCallIds.length ? ` or id in (${aiCallIds.map(id => `'${id}'`).join(',')})` : ''}`,
      `delete from public.consent_proofs where proof_owner in (select proof_owner from public.consent_proof_links where user_id in (${list}))`,
      `delete from public.consent_proof_links where user_id in (${list})`,
      `delete from public.payment_events where asaas_event_id like 'evt_e2e_${RUN}%'`,
      `delete from public.payments where provider_id in (${list}) or payer_id in (${list})`,
      `delete from public.bookings where provider_id in (${list}) or client_id in (${list})`,
      `delete from public.subscriptions where provider_id in (${list})`,
      `delete from public.notifications where user_id in (${list})`,
      `delete from vault.secrets where name in (${ids.map(id => `'asaas_api_key:${id}'`).join(',')})`,
      `delete from public.data_requests where user_id in (${list})${dataRequests.length ? ` or id in (${dataRequests.map(id => `'${id}'`).join(',')})` : ''}`,
      // The trial is once per CPF and the claim has no foreign key: the run's claims go by hand
      `delete from public.trial_claims where provider_id in (${list})`,
      // flows() opens it; it starts closed (DD258)
      `update public.platform_settings set value = 'false' where key = 'receiving_accounts_enabled'`,
    ];
    for (const sql of steps) {
      try {
        psql(dbUrl, sql);
      } catch (error) {
        problems.push(`${sql.slice(0, 60)}...: ${String(error.stderr ?? error.message).trim().split('\n')[0]}`);
      }
    }
    for (const user of users) {
      const { data: files } = await service.storage.from('provider-documents').list(user.id, { limit: 1000 });
      if (files?.length) await service.storage.from('provider-documents').remove(files.map(file => `${user.id}/${file.name}`));
      const { error } = await service.auth.admin.deleteUser(user.id);
      if (error && error.status !== 404 && !/not found/i.test(error.message)) problems.push(`usuário ${user.label}: ${error.message}`);
    }
    // What is left: every public table with a uuid column that names a user. audit_log only takes inserts (by design)
    try {
      const union = psql(dbUrl, `select string_agg(format('select %L, count(*) from public.%I where %I in (${list.replace(/'/g, "''")})', c.table_name || '.' || c.column_name, c.table_name, c.column_name), ' union all ')
        from information_schema.columns c join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
        where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.data_type = 'uuid'
          and c.column_name in ('id', 'user_id', 'provider_id', 'client_id', 'payer_id', 'actor_id', 'owner_id')`);
      const left = psql(dbUrl, union).split('\n').filter(line => line && !line.endsWith('|0'));
      for (const line of left) {
        if (line.startsWith('audit_log.')) log(`ficou no audit_log (só aceita inserção): ${line.split('|')[1]} linha(s)`);
        else problems.push(`sobrou ${line}`);
      }
    } catch (error) {
      problems.push(`varredura de sobras: ${String(error.stderr ?? error.message).trim().split('\n')[0]}`);
    }
    return problems;
  }

  return { service, users, aiCallIds, dataRequests, createUser, approvedProvider, cleanup, ok };
}

async function verifyLocalEmailOtp(stack, fx) {
  const account = await fx.createUser('otp');
  const otpClient = newClient(stack.url, stack.anonKey);
  const { auth } = otpClient;
  fx.ok(await auth.signInWithOtp({
    email: account.email, options: { shouldCreateUser: false, emailRedirectTo: 'http://localhost:3000/conta' },
  }), 'solicitar código por e-mail');
  let received;
  let visibleCount = 0;
  for (let attempt = 0; attempt < 30 && !received; attempt++) {
    const response = await fetch(stack.mailpitUrl + '/api/v1/messages?limit=50', { signal: AbortSignal.timeout(5_000) });
    must(response.ok, 'Mailpit não retornou a caixa local.');
    const { messages = [] } = await response.json();
    visibleCount = messages.length;
    received = messages.find(message => message.To?.some(to => to.Address === account.email));
    if (!received) await sleep(500);
  }
  must(received?.ID, `Mailpit não recebeu e-mail para a conta de teste (mensagens na caixa local: ${visibleCount}).`);
  const response = await fetch(stack.mailpitUrl + '/api/v1/message/' + encodeURIComponent(received.ID), { signal: AbortSignal.timeout(5_000) });
  must(response.ok, 'Mailpit não retornou a mensagem da conta de teste.');
  const message = await response.json();
  check('Mailpit recebe o e-mail da conta local', message.ID === received.ID);
  const html = message.HTML ?? '';
  const hasWorkEasyBody = html.includes('Digite este código no app para entrar:');
  const code = /<p\b[^>]*>\s*(\d{6})\s*<\/p>/i.exec(html)?.[1];
  must(hasWorkEasyBody && code,
    `E-mail local sem código do modelo WorkEasy (HTML recebido: ${Boolean(html)}, corpo WorkEasy: ${hasWorkEasyBody}, assunto WorkEasy: ${message.Subject === 'Seu código de acesso ao WorkEasy'}).`);

  const emailConfig = configToml.split(/^\[auth\.email\]\s*$/m)[1]?.split(/^\[/m, 1)[0] ?? '';
  const expirySeconds = Number(/^otp_expiry\s*=\s*(\d+)\s*$/m.exec(emailConfig)?.[1]);
  must(Number.isSafeInteger(expirySeconds) && expirySeconds > 0, 'Prazo do OTP por e-mail ausente do config.toml local.');
  const sentEpoch = psql(stack.dbUrl, `with issued as (
      select id, recovery_sent_at from auth.users
      where id = '${account.id}' and recovery_sent_at is not null and recovery_token <> ''
    ), aged as (
      update auth.users u set recovery_sent_at = now() - make_interval(secs => ${expirySeconds + 120})
        from issued where u.id = issued.id returning issued.recovery_sent_at
    ) select extract(epoch from recovery_sent_at)::text from aged`);
  must(/^\d+(\.\d+)?$/.test(sentEpoch), 'O Auth local não registrou o envio do código para a conta fictícia.');
  try {
    const expired = await auth.verifyOtp({ email: account.email, token: code, type: 'email' });
    const sessionAfterExpiry = fx.ok(await auth.getSession(), 'ler sessão após expiração do OTP');
    check('Auth local recusa OTP de e-mail vencido e não abre sessão', expired.error?.code === 'otp_expired' &&
      !expired.data?.session && sessionAfterExpiry.session === null);
  } finally {
    psql(stack.dbUrl, `update auth.users set recovery_sent_at = to_timestamp(${sentEpoch}) where id = '${account.id}'`);
  }

  // The same delivered code must work with its original timestamp, isolating expiration from invalid input.
  const wrong = code === '000000' ? '111111' : '000000';
  check('Auth local recusa OTP incorreto', Boolean((await auth.verifyOtp({ email: account.email, token: wrong, type: 'email' })).error));
  const verified = fx.ok(await auth.verifyOtp({ email: account.email, token: code, type: 'email' }), 'validar OTP correto');
  const user = fx.ok(await auth.getUser(), 'ler sessão do OTP');
  check('OTP entregue no Mailpit autentica a conta certa no Auth local', verified.session?.user.id === account.id && user.user?.id === account.id);
  const secondClient = newClient(stack.url, stack.anonKey);
  check('Auth local recusa reutilizar OTP', Boolean((await secondClient.auth.verifyOtp({ email: account.email, token: code, type: 'email' })).error));
  must(verified.session?.user.id === account.id, 'O OTP precisa abrir a sessão do cliente para o ensaio de pagamento.');
  return { id: account.id, client: otpClient, jwt: verified.session.access_token };
}

async function verifyLocalSmsOtp(stack, fx) {
  const section = /^\[auth\.sms\.test_otp\]\s*\n([^[]*)/m.exec(configToml)?.[1] ?? '';
  const fixture = /^(\d{10,15})\s*=\s*"(\d{6})"\s*$/m.exec(section);
  must(fixture, 'Número de teste SMS ausente do config.toml local.');
  const [, digits, code] = fixture;

  // Confirm that the running Auth matches the local fixture before requesting any SMS.
  const [provider, token, testOtps, expiresAt] = sh('docker', [
    'exec', `supabase_auth_${PROJECT_ID}`, 'sh', '-c',
    'printf "%s\\n" "$GOTRUE_SMS_PROVIDER" "$GOTRUE_SMS_TWILIO_AUTH_TOKEN" "$GOTRUE_SMS_TEST_OTP" "$GOTRUE_SMS_TEST_OTP_VALID_UNTIL"',
  ]).split('\n');
  must(provider === 'twilio' && token === 'local-placeholder' &&
    testOtps?.split(',').some(entry => entry.replace(/^\+/, '') === `${digits}:${code}`) && !expiresAt,
  'Auth local sem a configuração de SMS exclusivamente de teste.');

  const occupied = psql(stack.dbUrl, `select exists(select from auth.users where ltrim(phone, '+') = '${digits}')`);
  must(occupied === 'f', 'O número de teste SMS já está associado a uma conta na stack local.');
  const phone = `+${digits}`;
  const account = await fx.createUser('sms-otp', phone);
  const auth = newClient(stack.url, stack.anonKey).auth;
  fx.ok(await auth.signInWithOtp({ phone, options: { shouldCreateUser: false, channel: 'sms' } }), 'solicitar código SMS local');

  const wrong = code === '000000' ? '111111' : '000000';
  check('Auth local recusa código SMS incorreto', Boolean((await auth.verifyOtp({ phone, token: wrong, type: 'sms' })).error));
  const verified = fx.ok(await auth.verifyOtp({ phone, token: code, type: 'sms' }), 'validar código SMS de teste');
  const current = fx.ok(await auth.getUser(), 'ler sessão SMS local').user;
  check('Código SMS de teste autentica e confirma a conta certa', verified.session?.user.id === account.id &&
    current?.id === account.id && current.phone?.replace(/^\+/, '') === digits && Boolean(current.phone_confirmed_at));
  fx.ok(await auth.signOut(), 'sair da sessão SMS local');
  check('Sessão SMS local termina no logout', fx.ok(await auth.getSession(), 'verificar logout SMS').session === null);
}

// ---- flows ------------------------------------------------------------------------------------------

async function callFunction(stack, name, { jwt, body, headers = {}, query = '', method = 'POST' } = {}) {
  const response = await fetch(`${stack.url}/functions/v1/${name}${query}`, {
    method,
    headers: { apikey: stack.anonKey, 'Content-Type': 'application/json', ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  return { status: response.status, body: json };
}

const brief = result => `${result.status} ${JSON.stringify(result.body).slice(0, 220)}`;

/** What the professional sends from the receiving screen, with the CPF typed there. */
const activateReceiving = (stack, user, cpf) => callFunction(stack, 'asaas-onboard', {
  jwt: user.jwt,
  body: {
    name: 'Prestador E2E', email: user.email, cpf_cnpj: cpf, mobile_phone: '+5511987654321', income_value_cents: 500000,
    address: 'Rua Teste', address_number: '100', province: 'Pinheiros', postal_code: '05422000', birth_date: '1990-05-20',
  },
});

async function verifyPrivateStorageRestore(stack, fx, scratch) {
  const { storage } = fx.service;
  const buckets = [];
  const path = 'ensaio/antes.bin';
  const after = 'ensaio/depois.bin';
  const payload = Buffer.from([0, 1, 127, 128, 255]);
  const contentType = 'application/octet-stream';
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  const sourceName = `e2e-restore-source-${RUN}`;
  const targetName = `e2e-restore-target-${RUN}`;
  try {
    for (const name of [sourceName, targetName]) {
      fx.ok(await storage.createBucket(name, { public: false }), 'criar bucket privado do ensaio');
      buckets.push(name);
    }
    const source = storage.from(sourceName);
    const target = storage.from(targetName);
    fx.ok(await source.upload(path, payload, { contentType }), 'gravar arquivo anterior ao ponto da cópia');
    const downloaded = fx.ok(await source.download(path), 'baixar arquivo para a cópia');
    const bytes = Buffer.from(await downloaded.arrayBuffer());
    const snapshotPath = join(scratch, 'restore-object.bin');
    const manifestPath = join(scratch, 'restore-object.json');
    writeFileSync(snapshotPath, bytes, { mode: 0o600 });
    writeFileSync(manifestPath, JSON.stringify({ path, contentType: downloaded.type, sha256: digest(bytes) }), { mode: 0o600 });

    fx.ok(await source.upload(after, Buffer.from('objeto posterior à cópia'), { contentType }), 'gravar arquivo posterior ao ponto da cópia');
    fx.ok(await source.remove([path]), 'simular perda do arquivo original');
    const remaining = fx.ok(await source.list('ensaio'), 'conferir estado da origem após perder arquivo');
    check('a origem perdeu o arquivo após a cópia e contém o arquivo posterior', remaining.length === 1 && remaining[0].name === 'depois.bin');

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const saved = readFileSync(snapshotPath);
    must(digest(saved) === manifest.sha256 && manifest.sha256 === digest(payload), 'SHA-256 da cópia do ensaio não confere');
    fx.ok(await target.upload(manifest.path, saved, { contentType: manifest.contentType }), 'restaurar a cópia no bucket de destino');
    const restored = fx.ok(await target.download(path), 'baixar arquivo restaurado');
    const files = fx.ok(await target.list('ensaio'), 'listar arquivos restaurados');
    check('Storage recupera somente o arquivo do ponto da cópia, com SHA-256 e tipo originais',
      files.length === 1 && files[0].name === 'antes.bin' && restored.type === contentType &&
      digest(Buffer.from(await restored.arrayBuffer())) === manifest.sha256);

    const targetInfo = fx.ok(await storage.getBucket(targetName), 'conferir configuração do destino');
    const anonymous = newClient(stack.url, stack.anonKey).storage.from(targetName);
    const denied = await anonymous.download(path);
    check('o arquivo recuperado permanece privado no destino', targetInfo.public === false && Boolean(denied.error) && !denied.data);
  } finally {
    for (const bucket of buckets) {
      const emptied = await storage.emptyBucket(bucket);
      const deleted = await storage.deleteBucket(bucket);
      check('limpeza do bucket privado do ensaio', !emptied.error && !deleted.error, emptied.error?.message ?? deleted.error?.message);
    }
  }
}

async function verifyMobilitySchedulers(stack, fx) {
  const safeFixture = psql(stack.dbUrl, `select private.ride_env() = 'simulation'
    and not exists (select from private.ride_signal_settings where push_enabled)
    and not exists (select from private.ride_dossiers)
    and not exists (select from storage.objects where bucket_id = 'ride-driver-files')
    and not exists (select from vault.secrets where name = 'ride_dossier_purge_url')`);
  if (safeFixture !== 't') {
    const reason = 'os agendadores exigem simulação sem push, sem dossiês, com bucket vazio e sem endpoint de expurgo no Vault';
    if (process.env.GITHUB_ACTIONS === 'true') throw new Error(reason);
    log(`agendadores de mobilidade não exercitados: ${reason}`);
    return;
  }

  const wrongToken = randomBytes(16).toString('hex');
  const schedulers = [
    { name: 'ride-alerts', empty: body => body?.claimed === 0 && body?.delivered === 0 },
    { name: 'ride-dossier-purge', empty: body => body?.purged === 0 },
    { name: 'ride-live-route', empty: body => body?.routed === false },
  ];
  for (const { name, empty } of schedulers) {
    const missing = await callFunction(stack, name, { body: {} });
    check(`${name} recusa chamada sem credencial`, missing.status === 401, brief(missing));
    const wrong = await callFunction(stack, name, { jwt: wrongToken, body: {} });
    check(`${name} recusa credencial incorreta`, wrong.status === 401, brief(wrong));
    const shared = await callFunction(stack, name, { jwt: CRON_SECRET, body: {} });
    check(`${name} recusa o segredo das demais rotinas`, shared.status === 401, brief(shared));
    const authorized = await callFunction(stack, name, { jwt: RIDE_CRON_SECRET, body: {} });
    check(`${name} autentica o agendador e retorna fila vazia`, authorized.status === 200 && empty(authorized.body), brief(authorized));
    const anonymousCheck = await callFunction(stack, name, { method: 'HEAD' });
    check(`${name} exige autenticação na checagem HEAD`, anonymousCheck.status === 401, brief(anonymousCheck));
    const authenticatedCheck = await callFunction(stack, name, { method: 'HEAD', jwt: RIDE_CRON_SECRET });
    check(`${name} confirma a autenticação com HEAD`, authenticatedCheck.status === 204, brief(authenticatedCheck));
  }
  await verifyDossierRetention(stack, fx);
}

async function verifyDossierRetention(stack, fx) {
  const driver = await fx.createUser('driver-retention');
  const removeId = randomUUID();
  const holdId = randomUUID();
  const filename = 'driver_photo-ensaio.png';
  const removeFolder = `${driver.id}/${removeId}`;
  const holdFolder = `${driver.id}/${holdId}`;
  const paths = [`${removeFolder}/${filename}`, `${holdFolder}/${filename}`];
  const bucket = fx.service.storage.from('ride-driver-files');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX9sAAAAASUVORK5CYII=', 'base64');
  const listFiles = async folder => fx.ok(await bucket.list(folder), 'listar arquivos fictícios do dossiê');
  const countDossier = id => psql(stack.dbUrl, `select count(*) from private.ride_dossiers where id = '${id}'`);
  const countFileRows = id => psql(stack.dbUrl, `select count(*) from private.ride_dossier_files where dossier_id = '${id}'`);
  const callPurge = method => callFunction(stack, 'ride-dossier-purge', { method, jwt: RIDE_CRON_SECRET });

  try {
    for (const path of paths) {
      fx.ok(await bucket.upload(path, png, { contentType: 'image/png' }), 'enviar imagem fictícia do dossiê');
    }
    psql(stack.dbUrl, `begin;
      insert into public.ride_drivers(id,environment,vehicle,status) values ('${driver.id}','simulation','compact','pending');
      insert into private.ride_dossiers(id,driver_id,status,display_name,vehicle_model,vehicle_plate,public_driver_number,vehicle_category,privacy_version,expires_at)
      select id,'${driver.id}','rejected','Dossiê de ensaio','Veículo de ensaio','ABC1D23','E2E','compact','e2e',now()-interval '1 hour'
        from unnest(array['${removeId}'::uuid,'${holdId}'::uuid]) as fixture(id);
      insert into private.ride_dossier_files(dossier_id,kind,path)
      values ('${removeId}','driver_photo','${paths[0]}'), ('${holdId}','driver_photo','${paths[1]}');
      insert into private.ride_dossier_holds(dossier_id,evidence_ref,until_at)
      values ('${holdId}','E2E: retenção restrita',now()+interval '1 hour');
      commit;`);

    const head = await callPurge('HEAD');
    check('HEAD mantém os dois dossiês fictícios e seus arquivos', head.status === 204 &&
      countDossier(removeId) === '1' && countDossier(holdId) === '1' &&
      (await listFiles(removeFolder)).some(file => file.name === filename) &&
      (await listFiles(holdFolder)).some(file => file.name === filename), brief(head));

    const first = await callPurge('POST');
    check('Expurgo remove um arquivo vencido no Storage e encerra os registros correspondentes',
      first.status === 200 && first.body?.purged === 1 && (await listFiles(removeFolder)).length === 0 &&
      countDossier(removeId) === '0' && countFileRows(removeId) === '0', brief(first));
    const held = fx.ok(await bucket.download(paths[1]), 'baixar imagem fictícia sob retenção');
    check('Retenção vigente preserva o dossiê e os bytes da imagem', countDossier(holdId) === '1' &&
      countFileRows(holdId) === '1' && Buffer.from(await held.arrayBuffer()).equals(png));

    psql(stack.dbUrl, `update private.ride_dossier_holds set until_at = now()-interval '1 second' where dossier_id = '${holdId}'`);
    const released = await callPurge('POST');
    check('Retenção vencida devolve o arquivo e o dossiê à rotina de expurgo',
      released.status === 200 && released.body?.purged === 1 && (await listFiles(holdFolder)).length === 0 &&
      countDossier(holdId) === '0' && countFileRows(holdId) === '0', brief(released));
    const retry = await callPurge('POST');
    check('Repetir o expurgo não encontra arquivos após a limpeza', retry.status === 200 && retry.body?.purged === 0, brief(retry));
  } finally {
    try {
      fx.ok(await bucket.remove(paths), 'limpar imagens de ensaio que tenham sobrado');
    } finally {
      psql(stack.dbUrl, `begin;
        delete from private.ride_dossiers where id in ('${removeId}','${holdId}');
        delete from public.ride_drivers where id = '${driver.id}';
        commit;`);
    }
  }
}

async function verifyMarketplaceCheckout(stack, fx, fake, buyer, provider, walletId) {
  const { ok, service } = fx;
  must(provider.occupation && provider.neighborhood, 'O prestador do ensaio precisa de ocupação e bairro aprovados.');
  const request = ok(await buyer.client.from('requests').insert({
    id: randomUUID(), client_id: buyer.id,
    occupation_slug: provider.occupation, neighborhood_id: provider.neighborhood,
    description: `Pedido fictício de manutenção para o ensaio concierge ${RUN}`,
  }).select('id, client_id, status').single(), 'publicar pedido pela sessão do OTP');
  check('A sessão aberta pelo OTP publica o pedido para o cliente certo', request.client_id === buyer.id && request.status === 'open');

  const matches = ok(await provider.client.rpc('open_requests_for_me'), 'listar pedidos do prestador aprovado');
  check('Prestador aprovado encontra o pedido no bairro e na ocupação do ensaio', matches.some(row => row.id === request.id &&
    row.neighborhood_id === provider.neighborhood && row.occupation_slug === provider.occupation));
  const amountCents = 18000;
  const proposal = ok(await provider.client.from('proposals').insert({
    request_id: request.id, provider_id: provider.id, price_cents: amountCents,
  }).select('id').single(), 'enviar proposta pelo prestador');
  const day = spDate(38);
  const bookingId = ok(await buyer.client.rpc('accept_proposal', {
    p_proposal: proposal.id, p_period: `[${day}T09:00:00-03:00,${day}T11:00:00-03:00)`,
  }), 'aceitar proposta pela sessão do OTP');
  const booking = ok(await buyer.client.from('bookings').select('status, origin, price_cents, request_id, proposal_id').eq('id', bookingId).single(), 'ler atendimento aceito');
  check('Aceite vincula pedido e proposta a um atendimento da plataforma', booking.status === 'accepted' && booking.origin === 'platform' &&
    booking.price_cents === amountCents && booking.request_id === request.id && booking.proposal_id === proposal.id);

  const createPix = body => callFunction(stack, 'payments-create', { jwt: buyer.jwt, body: { booking_id: bookingId, method: 'pix', ...body } });
  // An earlier attempt whose answer never came: the charge exists at the provider and in no row
  const lost = { id: `pay_e2e_${RUN}_lost`, status: 'PENDING', externalReference: `booking:${bookingId}`, deleted: false, owner: ROOT_KEY };
  fake.state.payments.set(lost.id, lost);
  const charge = await createPix({ cpf_cnpj: randomCpf() });
  check('A cobrança que ficou sem resposta é removida antes de criar outra', lost.deleted === true);
  check('Cliente recebe Pix do atendimento no valor da proposta', charge.status === 201 && charge.body.data?.status === 'pending' &&
    charge.body.data?.amount_cents === amountCents && Boolean(charge.body.data?.pix?.payload), brief(charge));
  const payment = ok(await service.from('payments').select('*').eq('booking_id', bookingId).single(), 'ler vínculo do Pix');
  const chargesForBooking = () => fake.calls.filter(call => call.host === ASAAS_HOST && call.method === 'POST' &&
    call.path === '/v3/payments' && call.body?.externalReference === `booking:${bookingId}`);
  const [written] = chargesForBooking();
  check('A cobrança usa a carteira fictícia do prestador e os vínculos corretos', Boolean(walletId) &&
    written?.headers.access_token === ROOT_KEY && written?.body?.split?.length === 1 && written.body.split[0].walletId === walletId &&
    payment.payer_id === buyer.id && payment.provider_id === provider.id && payment.escrow === false);
  const repeated = await createPix({});
  check('Pedir o mesmo Pix reaproveita a cobrança aberta', repeated.status === 200 && repeated.body.data?.reused === true &&
    repeated.body.data?.payment_id === payment.id && chargesForBooking().length === 1, brief(repeated));

  const remote = fake.state.payments.get(payment.asaas_payment_id);
  must(remote, 'O Asaas falso não recebeu a cobrança do concierge.');
  remote.status = 'RECEIVED';
  const event = { id: `evt_e2e_${RUN}_concierge`, event: 'PAYMENT_RECEIVED', payment: { id: remote.id } };
  const deliver = () => callFunction(stack, 'asaas-webhook', {
    headers: { 'asaas-access-token': WEBHOOK_TOKEN },
    body: event,
  });
  const readEvent = async () => ok(await service.from('payment_events').select('id, payment_id, processed_at')
    .eq('asaas_event_id', event.id).single(), 'ler evento de conciliação');
  const readBooking = async () => ok(await buyer.client.from('bookings').select('status').eq('id', bookingId).single(), 'ler estado do atendimento');

  // Simulate restoring to before the charge was written locally. The provider has already received it.
  ok(await service.from('payments').delete().eq('id', payment.id).select('id').single(), 'simular cobrança ausente após restauro');
  const unmatched = await deliver();
  const pendingEvent = await readEvent();
  const pendingAudit = ok(await service.from('audit_log').select('data')
    .eq('action', 'payment_event.unknown_payment').eq('entity_id', event.id).single(), 'ler sinal de cobrança ausente');
  check('Após o ponto simulado de restauro, o evento sem cobrança fica pendente e o atendimento não avança',
    unmatched.status === 200 && unmatched.body.data?.ignored === 'unknown_payment' && unmatched.body.data?.pending === true &&
    pendingEvent.payment_id === null && pendingEvent.processed_at === null &&
    pendingAudit.data?.asaas_payment_id === remote.id && (await readBooking()).status === 'accepted', brief(unmatched));

  // Reintroduce the exact fixture to stand in for the charge link verified by Operations.
  // `provider_ref` is generated by the database from asaas_payment_id (FD-13): it is not written, it comes back by itself.
  const { provider_ref: providerRef, ...link } = payment;
  const restored = ok(await service.from('payments').insert(link).select('provider, provider_ref').single(), 'repor vínculo da cobrança fictícia conferida');
  check('O vínculo reposto volta com o provedor e a referência dele', restored.provider === 'asaas' &&
    restored.provider_ref === remote.id && providerRef === remote.id);
  const received = await deliver();
  const finalPayment = ok(await buyer.client.from('payments').select('status, booking_id').eq('id', payment.id).single(), 'ler confirmação do Pix');
  const settled = ok(await service.from('payments').select('received_at, amount_cents').eq('id', payment.id).single(), 'conferir registro de conciliação');
  const reconciledEvent = await readEvent();
  const finalBooking = await readBooking();
  check('Reenvio concilia o mesmo evento e o cliente vê o atendimento como pago', received.status === 200 &&
    received.body.data?.booking_status === 'paid' && finalPayment.booking_id === bookingId &&
    finalPayment.status === 'received' && settled.amount_cents === amountCents && Boolean(settled.received_at) &&
    reconciledEvent.id === pendingEvent.id && reconciledEvent.payment_id === payment.id &&
    Boolean(reconciledEvent.processed_at) && finalBooking.status === 'paid', brief(received));

  const duplicate = await deliver();
  const duplicateEvent = await readEvent();
  const effects = ok(await service.from('audit_log').select('id').eq('action', 'payment.status')
    .eq('entity_id', payment.id).eq('data->>asaas_event_id', event.id), 'contar efeitos da conciliação');
  check('Nova entrega do evento conciliado é duplicada e preserva o efeito único', duplicate.status === 200 &&
    duplicate.body.data?.duplicate === true && duplicateEvent.id === reconciledEvent.id &&
    duplicateEvent.processed_at === reconciledEvent.processed_at && effects.length === 1 &&
    chargesForBooking().length === 1, brief(duplicate));

  fx.ok(await buyer.client.auth.signOut(), 'sair da sessão do concierge');
  check('sessão local termina no logout', fx.ok(await buyer.client.auth.getSession(), 'verificar logout').session === null);
}

/** The receiving account of a professional who closed the login is not linked to another login: support looks at the case first. */
async function verifyReceivingAccountOwner(stack, fx, fake, admin) {
  const { service, ok } = fx;
  const cpf = randomCpf();
  const owner = await fx.approvedProvider(admin, 'titular');
  const opened = await activateReceiving(stack, owner, cpf);
  const accountId = opened.body.data?.account_id;
  must(opened.status === 201 && accountId, `ativar o recebimento de quem vai sair: ${brief(opened)}`);
  const closed = await callFunction(stack, 'account-delete', { jwt: owner.jwt, body: { confirm: 'EXCLUIR' } });
  if (closed.body.data?.data_request_id) fx.dataRequests.push(closed.body.data.data_request_id);
  must(closed.status === 200, `excluir a conta de quem ativou o recebimento: ${brief(closed)}`);
  const left = ok(await service.from('provider_payment_accounts').select('provider_id').eq('asaas_account_id', accountId), 'vínculo da conta excluída');
  const trail = ok(await service.from('audit_log').select('data').eq('entity', 'provider_payment_accounts').eq('entity_id', owner.id)
    .eq('action', 'payment_account.unlinked'), 'trilha da conta excluída');
  check('excluir a conta desfaz o vínculo e registra de quem era a conta de recebimento', left.length === 0 && trail.length === 1 &&
    trail[0].data.asaas_account_id === accountId, JSON.stringify(trail));

  const other = await fx.approvedProvider(admin, 'outro');
  const refused = await activateReceiving(stack, other, cpf);
  check('a conta de recebimento de quem saiu não passa para outra pessoa com o mesmo CPF', refused.status === 409 &&
    refused.body.error?.code === 'onboarding_ambiguous' && !JSON.stringify(refused.body).includes(accountId), brief(refused));
  const linked = ok(await service.from('provider_payment_accounts').select('asaas_account_id, api_key_secret_id').eq('provider_id', other.id)
    .maybeSingle(), 'conta de recebimento da outra pessoa');
  check('nada foi vinculado e nenhuma chave nova foi pedida', !linked?.asaas_account_id && !linked?.api_key_secret_id &&
    !fake.calls.some(call => call.path.endsWith('/accessTokens')), JSON.stringify(linked));
}

async function flows(stack, fx, fake, conciergeBuyer) {
  const { service, ok } = fx;
  const asaasCalls = filter => fake.calls.filter(call => call.host === ASAAS_HOST && filter(call));

  log('criando administrador, prestador aprovado e cliente');
  const admin = await fx.createUser('admin');
  ok(await service.from('admins').insert({ user_id: admin.id }), 'admins');
  const provider = await fx.approvedProvider(admin, 'prest');
  const client = await fx.createUser('cliente');
  const providerCpf = randomCpf();

  // DD258: while the switch is off nobody opens an account at Asaas
  const opening = value => service.from('platform_settings').update({ value }).eq('key', 'receiving_accounts_enabled');
  ok(await opening(false), 'fechar a abertura de contas');
  const shut = await activateReceiving(stack, provider, providerCpf);
  check('com a chave desligada nenhuma subconta é aberta', shut.status === 503 && shut.body.error?.code === 'receiving_accounts_not_configured' &&
    asaasCalls(call => call.method === 'POST' && call.path === '/v3/accounts').length === 0, brief(shut));
  ok(await opening(true), 'abrir contas de recebimento');

  // asaas-onboard: opens the subaccount; the key Asaas returns goes to the Vault
  const onboard = await activateReceiving(stack, provider, providerCpf);
  check('asaas-onboard abre a subconta', onboard.status === 201 && onboard.body.data?.status === 'pending_kyc' && onboard.body.data.own_charges_enabled === false, brief(onboard));
  const refresh = () => callFunction(stack, 'asaas-onboard', { jwt: provider.jwt, body: { action: 'refresh_approval' } });
  for (const decision of ['PENDING', 'REJECTED', 'APPROVED']) {
    fake.state.approval = decision;
    const result = await refresh();
    const expected = decision === 'APPROVED' ? 'active' : 'pending_kyc';
    const persisted = await service.from('provider_payment_accounts').select('status').eq('provider_id', provider.id).single();
    check('KYC ' + decision, result.status === 200 && result.body.data?.status === expected &&
      persisted.data?.status === expected && fake.state.subKeys.size === 1, brief(result));
  }
  const account = (await service.from('provider_payment_accounts').select('asaas_account_id, api_key_secret_id, asaas_wallet_id').eq('provider_id', provider.id).maybeSingle()).data;
  check('asaas-onboard grava a conta e a chave no Vault', Boolean(account?.asaas_account_id && account?.api_key_secret_id));
  const subKey = [...fake.state.subKeys][0];

  // Legacy clients cannot create a trial or recurrence. Own charges still work.
  const subscribe = await callFunction(stack, 'subscriptions-manage', { jwt: provider.jwt, body: { action: 'subscribe', method: 'pix', cpf_cnpj: providerCpf } });
  check('assinaturas encerradas inclusive em clientes antigos', subscribe.status === 409 &&
    subscribe.body.error?.code === 'service_commission_only' && fake.state.subscriptions.size === 0, brief(subscribe));
  const stored = ok(await service.from('subscriptions').select('status').eq('provider_id', provider.id), 'histórico de assinaturas');
  check('o prestador não tem plano nem teste grátis', stored.length === 0);

  // CRM client with document and an own booking (the RPCs of the app, as the provider)
  const crm = ok(
    await provider.client.from('provider_clients').insert({ provider_id: provider.id, name: 'Dona Maria E2E', phone: '11987654321', email: `e2e-${RUN}-crm@example.com`, cpf_cnpj: randomCpf() }).select('id').single(),
    'cliente do CRM',
  );
  const day = spDate(10 + randomInt(20));
  const bookingId = ok(
    await provider.client.rpc('create_own_booking', {
      p_provider_client: crm.id, p_occupation: provider.occupation, p_period: `[${day}T09:00:00-03:00,${day}T11:00:00-03:00)`, p_price_cents: 15000,
    }),
    'create_own_booking',
  );

  // charges-create: the body the app sends (services/charges.ts), and the old shape refused
  const refused = await callFunction(stack, 'charges-create', {
    jwt: provider.jwt, body: { booking_id: bookingId, method: 'pix', customer: { cpf_cnpj: providerCpf, name: 'Carlos' } },
  });
  check('charges-create recusa `customer`', refused.status === 400 && refused.body.error?.code === 'invalid_input', brief(refused));
  const before = fake.calls.length;
  const charge = await callFunction(stack, 'charges-create', { jwt: provider.jwt, body: { booking_id: bookingId, method: 'pix', due_date: spDate(3) } });
  check('charges-create cobra o atendimento próprio', charge.status === 201 && charge.body.data?.status === 'pending', brief(charge));
  const chargeCalls = fake.calls.slice(before).filter(call => call.host === ASAAS_HOST);
  check(
    'a cobrança foi feita na subconta, com o pagador do CRM',
    chargeCalls.length > 0 && chargeCalls.every(call => call.headers.access_token === subKey) &&
      chargeCalls.some(call => call.path === '/v3/customers' && call.body?.name === 'Dona Maria E2E'),
  );
  const paymentRow = (await service.from('payments').select('id, status, asaas_payment_id, received_at').eq('booking_id', bookingId).maybeSingle()).data;
  check('payments: linha pendente com a cobrança do Asaas', paymentRow?.status === 'pending' && Boolean(paymentRow?.asaas_payment_id));

  // asaas-webhook: a wrong token changes nothing; the subaccount token applies PAYMENT_RECEIVED
  const event = { id: `evt_e2e_${RUN}_pay`, event: 'PAYMENT_RECEIVED', payment: { id: paymentRow?.asaas_payment_id } };
  const wrong = await callFunction(stack, 'asaas-webhook', { query: `?acct=${provider.id}`, headers: { 'asaas-access-token': WEBHOOK_TOKEN }, body: event });
  check('asaas-webhook recusa o token da plataforma numa subconta', wrong.status === 401, brief(wrong));
  fake.state.payments.get(paymentRow?.asaas_payment_id).status = 'RECEIVED';
  const received = await callFunction(stack, 'asaas-webhook', {
    query: `?acct=${provider.id}`, headers: { 'asaas-access-token': subaccountToken(provider.id) }, body: event,
  });
  check('asaas-webhook aplica PAYMENT_RECEIVED da subconta', received.status === 200 && received.body.data?.payment_status === 'received', brief(received));
  const after = (await service.from('payments').select('status, received_at').eq('id', paymentRow?.id).single()).data;
  check('payments.status = received e received_at preenchido', after?.status === 'received' && Boolean(after?.received_at), JSON.stringify(after));
  const verified = asaasCalls(call => call.method === 'GET' && call.path === `/v3/payments/${paymentRow?.asaas_payment_id}`);
  check('o webhook conferiu a cobrança no Asaas com a chave da subconta', verified.length > 0 && verified.every(call => call.headers.access_token === subKey));
  await verifyMarketplaceCheckout(stack, fx, fake, conciergeBuyer, provider, account?.asaas_wallet_id);

  // asaas-webhooks-sync: admin only; dry_run reads and writes nothing in Asaas
  const denied = await callFunction(stack, 'asaas-webhooks-sync', { jwt: provider.jwt, body: { provider_id: provider.id, dry_run: true } });
  check('asaas-webhooks-sync recusa quem não é admin', denied.status === 403, brief(denied));
  const writesBefore = asaasCalls(call => call.path.startsWith('/v3/webhooks') && call.method !== 'GET').length;
  const dry = await callFunction(stack, 'asaas-webhooks-sync', { jwt: admin.jwt, body: { provider_id: provider.id, dry_run: true } });
  const writesAfter = asaasCalls(call => call.path.startsWith('/v3/webhooks') && call.method !== 'GET').length;
  check('asaas-webhooks-sync dry_run responde ao admin', dry.status === 200 && dry.body.ok === true, brief(dry));
  check('dry_run não escreveu webhook no Asaas', writesAfter === writesBefore && asaasCalls(call => call.path === '/v3/webhooks').length > 0);
  check('a resposta do sync não traz chave nem token', !JSON.stringify(dry.body).includes(subKey) && !JSON.stringify(dry.body).includes(subaccountToken(provider.id)));

  // Restricted Phase A with JWT sessions, real local database/Edge, and a fake Anthropic vendor.
  const pilotKeys = ['request_assist_enabled', 'quote_assist_enabled', 'ai_pilot_daily_usd_micros'];
  const oldPilotSettings = ok(await service.from('platform_settings').select('key,value,internal').in('key', pilotKeys), 'controles do piloto');
  const setPilot = async (key, value) => ok(await service.from('platform_settings').upsert({ key, value, internal: true }), 'controle do piloto');
  const vendorCalls = () => fake.calls.filter(call => call.host === 'api.anthropic.com').length;
  const pilotCheckStart = results.length;
  try {
    await setPilot('ai_pilot_daily_usd_micros', 44_000);
    await setPilot('request_assist_enabled', true);
    await setPilot('quote_assist_enabled', true);
    psql(stack.dbUrl, `insert into private.ai_pilot_accounts values
      ('${client.id}', 'request_assist', now() + interval '1 hour'),
      ('${provider.id}', 'quote_assist', now() + interval '1 hour')`);
    const label = ok(await service.from('occupations').select('name').eq('slug', provider.occupation).single(), 'ocupação').name;
    const description = `Preciso de ${label} para organizar um apartamento de dois quartos.`;
    const draftArgs = { jwt: client.jwt, body: { text: description } };
    const callsBefore = vendorCalls();
    const withoutConsent = await callFunction(stack, 'request-assist', draftArgs);
    check('pedido sem consentimento não chama o fornecedor', withoutConsent.status === 403 && vendorCalls() === callsBefore, brief(withoutConsent));
    await Promise.all([client, provider].map(async actor => ok(
      await actor.client.from('consents').insert({ purpose: 'ai_assist', version: 'e2e', granted: true }), 'consentimento',
    )));
    const assistedRequest = await callFunction(stack, 'request-assist', draftArgs);
    check('pedido assistido usa catálogo e preserva a fonte', assistedRequest.status === 200 &&
      assistedRequest.body.data?.occupation_slug === provider.occupation &&
      assistedRequest.body.data?.summary === description &&
      assistedRequest.body.data?.clarification === 'material', brief(assistedRequest));
    const attemptId = assistedRequest.body.data?.suggestion_id;
    must(/^[0-9a-f-]{36}$/.test(attemptId ?? ''), 'assistência sem identificador de uso: ' + brief(assistedRequest));
    ok(await provider.client.rpc('record_ai_pilot_event', { p_id: attemptId, p_event: 'edited' }), 'isolamento do evento');
    check('outra conta não altera a tentativa', psql(stack.dbUrl, `select edited from private.ai_pilot_calls where id='${attemptId}'`) === 'f');
    ok(await client.client.rpc('record_ai_pilot_event', { p_id: attemptId, p_event: 'edited' }), 'edição do pedido');
    check('metadados de uso registram tokens e edição sem texto', psql(stack.dbUrl, `select input_tokens=10 and output_tokens=10 and cost_usd_micros=6 and edited
        from private.ai_pilot_calls where id='${attemptId}'`) === 't');

    const published = ok(await client.client.from('requests').insert({
      occupation_slug: assistedRequest.body.data.occupation_slug,
      neighborhood_id: provider.neighborhood,
      description: assistedRequest.body.data.summary,
    }).select('id').single(), 'publicar pedido revisto');
    const open = ok(await provider.client.rpc('open_requests_for_me'), 'pedidos autorizados ao prestador').find(row => row.id === published.id);
    must(open?.description === description, 'prestador não recebeu a descrição autorizada');
    const offerDraft = await callFunction(stack, 'quote-assist', {
      jwt: provider.jwt, body: { description: open.description, occupation_slug: open.occupation_slug },
    });
    must(offerDraft.status === 200, 'não gerou rascunho do pedido: ' + brief(offerDraft));
    const proposal = ok(await provider.client.from('proposals').insert({
      request_id: published.id, price_cents: 18000, message: offerDraft.body.data.intro + ' Escopo revisado pelo prestador.',
    }).select('id').single(), 'enviar proposta revista');
    const receivedOffer = ok(await client.client.from('proposals').select('id,message,price_cents').eq('id', proposal.id).single(), 'abrir proposta autenticada');
    check('pedido assistido chega à proposta compartilhada no pedido original', receivedOffer.price_cents === 18000 && receivedOffer.message.includes('Escopo revisado'));

    const quoteArgs = {
      jwt: provider.jwt, body: { description: 'Pintar a sala, uns 40 m² de parede, com duas demãos e material incluso' },
    };
    const assist = await callFunction(stack, 'quote-assist', quoteArgs);
    check('orçamento assistido entrega itens e dúvidas com o fornecedor simulado', assist.status === 200 &&
      assist.body.data?.items?.[0]?.unit_price_cents === null && assist.body.data?.sections?.questions?.length === 1, brief(assist));

    const suggestedItem = assist.body.data.items[0];
    const ownDraft = ok(await provider.client.from('quotes').insert({
      title: 'Pintura de carteira própria',
      provider_client_id: crm.id,
      client_name: 'Cliente do ensaio',
      items: [{ description: suggestedItem.description, quantity: suggestedItem.quantity, unit_price_cents: 3500 }],
      notes: assist.body.data.intro,
      status: 'draft',
    }).select('id,public_token').single(), 'salvar orçamento próprio revisado');
    const asVisitor = newClient(stack.url, stack.anonKey);
    check('link próprio fica fechado enquanto o orçamento é rascunho',
      ok(await asVisitor.rpc('get_quote_by_token', { p_token: ownDraft.public_token }), 'link em rascunho') === null);
    ok(await provider.client.from('quotes').update({ status: 'sent' }).eq('id', ownDraft.id), 'confirmar envio');
    const sharedQuote = ok(await asVisitor.rpc('get_quote_by_token', { p_token: ownDraft.public_token }), 'abrir link próprio');
    check('cliente próprio recebe o orçamento por link com total calculado no banco', sharedQuote?.total_cents === 140000);

    const outsideQuote = ok(await client.client.from('quotes').select('id').eq('id', ownDraft.id), 'visibilidade da carteira');
    const outsideClient = ok(await client.client.from('provider_clients').select('id').eq('id', crm.id), 'visibilidade do cliente próprio');
    check('outra conta não lê o orçamento privado nem a carteira', outsideQuote.length === 0 && outsideClient.length === 0);

    const callsBeforeAcceptance = fake.calls.length;
    const acceptance = ok(await asVisitor.rpc('respond_quote', {
      p_token: ownDraft.public_token, p_accept: true, p_expected_total_cents: sharedQuote.total_cents,
    }), 'aceite do destinatário pelo link');
    const acceptedQuote = ok(await provider.client.from('quotes').select('status,provider_client_id').eq('id', ownDraft.id).single(), 'aceite na carteira');
    const priorBookings = ok(await provider.client.from('bookings').select('id').eq('provider_client_id', crm.id), 'agenda após aceite');
    check('aceite por link mantém o cliente próprio sem agendar nem disparar envio', acceptance === 'accepted' &&
      acceptedQuote.status === 'accepted' && acceptedQuote.provider_client_id === crm.id &&
      priorBookings.length === 1 && priorBookings[0].id === bookingId && fake.calls.length === callsBeforeAcceptance);

    const bookingArgs = {
      p_provider_client: acceptedQuote.provider_client_id, p_occupation: provider.occupation,
      p_period: `[${day}T11:00:00-03:00,${day}T12:00:00-03:00)`, p_price_cents: sharedQuote.total_cents,
    };
    const conflict = await provider.client.rpc('create_own_booking', {
      ...bookingArgs, p_period: `[${day}T10:00:00-03:00,${day}T11:30:00-03:00)`,
    });
    check('agenda do cliente próprio recusa conflito com atendimento existente', conflict.error?.message === 'slot_unavailable');
    const scheduledId = ok(await provider.client.rpc('create_own_booking', bookingArgs), 'agendar manualmente no horário livre');
    const scheduled = ok(await provider.client.from('bookings').select('provider_client_id,status,origin').eq('id', scheduledId).single(), 'agenda do cliente próprio');
    check('horário livre cria atendimento por confirmação do prestador', scheduled.provider_client_id === crm.id &&
      scheduled.status === 'accepted' && scheduled.origin === 'own');

    const burst = await Promise.all([callFunction(stack, 'request-assist', draftArgs), callFunction(stack, 'request-assist', draftArgs)]);
    check('concorrência consome apenas a última reserva do teto', burst.map(result => result.status).sort().join(',') === '200,429' &&
      vendorCalls() === callsBefore + 4);

    await setPilot('ai_pilot_daily_usd_micros', 110_000);
    await setPilot('request_assist_enabled', false);
    const afterPause = await callFunction(stack, 'request-assist', draftArgs);
    check('desligamento do pedido impede nova chamada', afterPause.status === 503 &&
      afterPause.body.error?.code === 'feature_disabled' && vendorCalls() === callsBefore + 4, brief(afterPause));
    const quoteWhileRequestPaused = await callFunction(stack, 'quote-assist', quoteArgs);
    check('pausa do pedido mantém orçamento disponível para a coorte', quoteWhileRequestPaused.status === 200 &&
      vendorCalls() === callsBefore + 5, brief(quoteWhileRequestPaused));

    await setPilot('quote_assist_enabled', false);
    await setPilot('request_assist_enabled', true);
    const pausedQuote = await callFunction(stack, 'quote-assist', quoteArgs);
    check('desligamento do orçamento impede nova chamada', pausedQuote.status === 429 &&
      pausedQuote.body.error?.code === 'assist_rate_limited' && vendorCalls() === callsBefore + 5, brief(pausedQuote));
    const requestWhileQuotePaused = await callFunction(stack, 'request-assist', draftArgs);
    check('pausa do orçamento mantém pedido disponível para a coorte', requestWhileQuotePaused.status === 200 &&
      vendorCalls() === callsBefore + 6, brief(requestWhileQuotePaused));

    await setPilot('quote_assist_enabled', true);
    fake.state.anthropicUnavailable = true;
    const failures = await Promise.all([
      callFunction(stack, 'request-assist', draftArgs),
      callFunction(stack, 'quote-assist', quoteArgs),
    ]);
    check('falha do fornecedor não devolve sugestão nem dispara reenvio', failures.every(result =>
      result.status === 502 && result.body.error?.code === 'assist_unavailable' && !result.body.data) &&
      vendorCalls() === callsBefore + 8, failures.map(brief).join(' · '));
    check('falha registra uma tentativa por assistente sem inventar consumo', psql(stack.dbUrl, `select
      count(*) = 2 and count(distinct feature) = 2 and
      bool_and(latency_ms is not null and input_tokens is null and output_tokens is null and cost_usd_micros is null)
      from private.ai_pilot_calls where account_id in ('${client.id}','${provider.id}') and outcome = 'error'`) === 't');

    const manualRequest = ok(await client.client.from('requests').insert({
      occupation_slug: provider.occupation, neighborhood_id: provider.neighborhood,
      description: 'Pedido preenchido manualmente depois da falha da assistência.',
    }).select('description').single(), 'continuar pedido manual');
    const manualQuote = ok(await provider.client.from('quotes').insert({
      title: 'Orçamento preenchido manualmente', client_name: 'Outro cliente do ensaio',
      items: [{ description: 'Item escolhido no formulário manual', quantity: 2, unit_price_cents: 9_000 }],
      status: 'draft',
    }).select('title,total_cents').single(), 'continuar orçamento manual');
    check('os formulários manuais gravam após indisponibilidade da IA', manualRequest.description.includes('manualmente') &&
      manualQuote.title.includes('manualmente') && manualQuote.total_cents === 18_000 && vendorCalls() === callsBefore + 8);
    const preservedProposal = ok(await client.client.from('proposals').select('id,message,price_cents')
      .eq('id', proposal.id).single(), 'proposta já compartilhada');
    const preservedLink = ok(await asVisitor.rpc('get_quote_by_token', { p_token: ownDraft.public_token }), 'link já compartilhado');
    check('pausas e falhas preservam proposta e orçamento já compartilhados', preservedProposal.message === receivedOffer.message &&
      preservedProposal.price_cents === receivedOffer.price_cents && preservedLink?.total_cents === sharedQuote.total_cents &&
      preservedLink?.status === 'accepted');
    check('conta sem coorte não vê orçamento com IA', ok(await client.client.rpc('ai_pilot_available', { p_feature: 'quote_assist' }), 'coorte') === false);
    const failedPilotChecks = results.slice(pilotCheckStart).filter(result => !result.ok);
    must(failedPilotChecks.length === 0, failedPilotChecks.map(result => result.name).join('; '));
  } catch (error) {
    if (process.env.GITHUB_ACTIONS === 'true' && error instanceof Error) {
      const message = error.message.split('\n')[0].replace(/(?:https?|postgres(?:ql)?):\/\/\S+/gi, '[URL]').replace(/%/g, '%25').slice(0, 450);
      console.error('::error title=Ensaio O20::' + message);
    }
    throw error;
  } finally {
    fake.state.anthropicUnavailable = false;
    ok(await service.from('platform_settings').delete().in('key', pilotKeys), 'restaurar controles do piloto');
    if (oldPilotSettings.length) ok(await service.from('platform_settings').upsert(oldPilotSettings), 'restaurar controles anteriores');
    // Capture IDs before account deletion clears the owner on these short-lived reservations.
    fx.aiCallIds.push(...psql(stack.dbUrl, `select id from private.ai_pilot_calls where account_id in ('${client.id}','${provider.id}')`)
      .split('\n').filter(id => /^[0-9a-f-]{36}$/.test(id)));
  }

  const anonymousDispatchCheck = await callFunction(stack, 'notify-dispatch', { method: 'HEAD' });
  check('notify-dispatch exige credencial no HEAD', anonymousDispatchCheck.status === 401, brief(anonymousDispatchCheck));
  const authenticatedDispatchCheck = await callFunction(stack, 'notify-dispatch', { method: 'HEAD', jwt: CRON_SECRET });
  check('notify-dispatch confirma a credencial com HEAD', authenticatedDispatchCheck.status === 204, brief(authenticatedDispatchCheck));

  // notify-dispatch: only when every due row in the queue is from this run
  const mine = fx.users.map(user => user.id);
  // The same predicate as public.claim_notifications: due queued rows AND `sending` rows that can be reclaimed
  // (never claimed, or claimed more than 10 minutes ago). notify-dispatch has no user filter.
  const nowIso = new Date().toISOString();
  const staleIso = new Date(Date.now() - 10 * 60_000).toISOString();
  const due = ok(await service
    .from('notifications')
    .select('id, user_id')
    .or(`and(status.eq.queued,scheduled_for.lte.${nowIso}),and(status.eq.sending,or(claimed_at.is.null,claimed_at.lt.${staleIso}))`), 'conferir destinatários elegíveis');
  const foreign = due.filter(row => !mine.includes(row.user_id));
  if (foreign.length > 0) {
    log(`notify-dispatch não exercitado: a fila tem ${foreign.length} notificação(ões) de outros usuários (na fila ou reivindicáveis)`);
  } else {
    ok(await service.from('profiles').update({ phone: '+5511987654321' }).eq('id', provider.id), 'telefone');
    const params = { amount_cents: 15000, client_name: 'Dona Maria' };
    const fixtures = ok(
      await service.from('notifications').insert([
        { user_id: provider.id, channel: 'whatsapp', phone: '+5511987654321', template: 'pagamento_recebido', params },
        { user_id: provider.id, channel: 'email', email: provider.email, template: 'pagamento_recebido', params },
      ]).select('id, channel'),
      'notificações',
    );
    const email = fixtures.find(row => row.channel === 'email');
    must(email, 'Notificação fictícia de e-mail não encontrada.');
    const queued = ok(await service.from('notifications').select('id').eq('status', 'queued').in('user_id', mine), 'ler fila do ensaio').length;
    const dispatchDue = limit => callFunction(stack, 'notify-dispatch', { headers: { 'x-cron-secret': CRON_SECRET }, body: { limit } });
    const dispatch = await dispatchDue(queued);
    check('notify-dispatch processa a fila', dispatch.status === 200, brief(dispatch));
    const sent = ok(await service.from('notifications').select('channel, status').in('id', fixtures.map(row => row.id)), 'ler entrega das duas notificações');
    check('WhatsApp e e-mail enviados aos falsos', sent.length === 2 && sent.every(row => row.status === 'sent'), JSON.stringify(sent));
    check('o WhatsApp e o Resend falsos receberam', fake.calls.some(call => call.host === 'graph.facebook.com') && fake.calls.some(call => call.host === 'api.resend.com'));

    const key = `notification-${email.id}`;
    const delivery = fake.state.resendDeliveries.get(key);
    must(delivery, 'O Resend falso não recebeu a chave do e-mail.');
    const requests = () => fake.calls.filter(call => call.host === 'api.resend.com' && call.headers['idempotency-key'] === key);
    const readEmail = async () => ok(await service.from('notifications').select('status, attempts, sent_at')
      .eq('id', email.id).single(), 'conferir estado do e-mail');
    const original = await readEmail();
    const markSending = async minutesAgo => ok(await service.from('notifications')
      .update({ status: 'sending', claimed_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(), sent_at: null })
      .eq('id', email.id), 'simular interrupção antes de gravar a entrega');
    await markSending(2);
    const early = await dispatchDue(1);
    const recent = await readEmail();
    check('O agendador preserva a reivindicação recente sem repetir o e-mail', early.status === 200 &&
      recent.status === 'sending' && recent.sent_at === null && recent.attempts === original.attempts && requests().length === 1, brief(early));

    await markSending(11);
    const recovered = await dispatchDue(1);
    const final = await readEmail();
    const deliveries = requests();
    check('A reivindicação vencida reaplica a mesma chave do Resend e preserva uma entrega', recovered.status === 200 &&
      recovered.body.data?.claimed === 1 && recovered.body.data?.sent === 1 &&
      final.status === 'sent' && Boolean(final.sent_at) && final.attempts === original.attempts &&
      deliveries.length === 2 && JSON.stringify(deliveries[0].body) === JSON.stringify(deliveries[1].body) &&
      fake.state.resendDeliveries.get(key)?.id === delivery.id, brief(recovered));
  }

  // account-delete: the client erases the account
  const deleted = await callFunction(stack, 'account-delete', { jwt: client.jwt, body: { confirm: 'EXCLUIR' } });
  check('account-delete exclui a conta', deleted.status === 200 && deleted.body.ok === true, brief(deleted));
  const gone = await service.auth.admin.getUserById(client.id);
  check('o usuário saiu do Auth', Boolean(gone.error) || !gone.data?.user);
  const requestId = deleted.body.data?.data_request_id;
  if (requestId) fx.dataRequests.push(requestId);
  const request = requestId ? (await service.from('data_requests').select('kind, status, user_id').eq('id', requestId).maybeSingle()).data : null;
  check('o pedido de exclusão ficou concluído e sem o usuário', request?.kind === 'delete' && request.status === 'completed' && request.user_id === null, JSON.stringify(request));
  const profile = (await service.from('profiles').select('id').eq('id', client.id).maybeSingle()).data;
  check('o perfil do usuário excluído não existe mais', profile === null);

  await verifyReceivingAccountOwner(stack, fx, fake, admin);

  check('nenhuma rota falsa ausente foi chamada', fake.state.unknown.length === 0, fake.state.unknown.join('; '));
}

/** The host as the containers see it (`host-gateway` on Linux). Null when Docker does not say. */
function bridgeAddress() {
  try {
    return sh('docker', ['network', 'inspect', 'bridge', '--format', '{{(index .IPAM.Config 0).Gateway}}']).trim() || null;
  } catch {
    return null;
  }
}

const listenAt = (server, address) => new Promise(resolve => {
  const done = error => {
    server.off('error', done);
    server.off('listening', opened);
    resolve(error);
  };
  const opened = () => done(null);
  server.once('error', done);
  server.once('listening', opened);
  server.listen(443, address);
});

/**
 * Opens port 443. A program holding it on one address is enough to refuse 0.0.0.0 (GitHub's runner keeps an outbound
 * proxy at 127.0.0.2:443), so the second choice is the only address the containers use. Waits up to 30 s for either.
 */
async function listenOnHttps(server) {
  const deadline = Date.now() + 30_000;
  const bridge = bridgeAddress();
  for (;;) {
    let error = await listenAt(server, '0.0.0.0');
    if (error?.code === 'EADDRINUSE' && bridge) {
      error = await listenAt(server, bridge);
      if (!error) log('porta 443 em uso em outro endereço; servidor falso só no endereço dos contêineres');
    }
    if (!error) return;
    if (error.code !== 'EADDRINUSE' || Date.now() > deadline) throw new Error(`servidor falso na porta 443: ${error.message}`);
    log('porta 443 ocupada por outro programa; nova tentativa em 2 s');
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
}

// ---- main -------------------------------------------------------------------------------------------

async function main() {
  const stack = stackStatus();
  const dir = mkdtempSync(join(tmpdir(), 'workeasy-e2e-functions-'));
  log(`pasta temporária ${dir}`);
  const certificates = makeCertificates(dir);
  const fake = fakeApis();
  fake.server.setSecureContext({ key: certificates.key, cert: certificates.cert });
  await listenOnHttps(fake.server);

  const envFile = join(dir, 'functions.env');
  writeFileSync(envFile, [
    'APP_ENV=development',
    'SITE_URL=http://localhost:3000',
    `ASAAS_BASE_URL=https://${ASAAS_HOST}/v3`,
    `ASAAS_API_KEY=${ROOT_KEY}`,
    `ASAAS_WEBHOOK_TOKEN=${WEBHOOK_TOKEN}`,
    'WHATSAPP_TOKEN=e2e-whatsapp-token',
    `WHATSAPP_PHONE_NUMBER_ID=${WHATSAPP_PHONE_ID}`,
    'RESEND_API_KEY=re_e2e_fake',
    'EMAIL_FROM=WorkEasy E2E <e2e@example.com>',
    'ANTHROPIC_API_KEY=sk-ant-e2e-fake',
    `CRON_SECRET=${CRON_SECRET}`,
    `RIDE_CRON_SECRET=${RIDE_CRON_SECRET}`,
    'DENO_TLS_CA_STORE=system',
    `SSL_CERT_FILE=${CA_IN_CONTAINER}`,
    '',
  ].join('\n'));

  const fx = fixtures(stack);
  let serve = null;
  let failure = null;
  let conciergeBuyer;
  try {
    // Test Auth before functions serve reloads Kong, which can disable its email template
    // endpoint and cause Auth to send the built-in link-only email (supabase/cli#5905).
    try {
      conciergeBuyer = await verifyLocalEmailOtp(stack, fx);
      await verifyLocalSmsOtp(stack, fx);
    } catch (error) {
      if (process.env.GITHUB_ACTIONS === 'true' && error instanceof Error) {
        console.error('::error title=OTP local::' + error.message.split('\n')[0].replace(/%/g, '%25'));
      }
      throw error;
    }
    log('subindo supabase functions serve');
    serve = await startServe(dir, envFile, certificates.bundle);
    await verifyPrivateStorageRestore(stack, fx, dir);
    await verifyMobilitySchedulers(stack, fx);
    await flows(stack, fx, fake, conciergeBuyer);
  } catch (error) {
    failure = error;
    console.error(`[e2e] erro: ${error.stack ?? error}`);
    if (serve) console.error(`[e2e] fim do log do runtime:\n${serve.output().slice(-3000)}`);
  } finally {
    log('limpando');
    const problems = await fx.cleanup(stack.dbUrl).catch(error => [String(error)]);
    check('limpeza completa', problems.length === 0, problems.join('; '));
    await stopServe(serve);
    fake.server.close();
    if (process.env.E2E_KEEP === '1') log(`pasta mantida: ${dir}`);
    else rmSync(dir, { recursive: true, force: true });
  }
  const failed = results.filter(result => !result.ok);
  log(`${results.length - failed.length} de ${results.length} verificações passaram${failure ? '; a execução parou num erro' : ''}`);
  process.exit(failed.length === 0 && !failure ? 0 : 1);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
