// Proves the charge code against the Asaas Sandbox, with the same handler that production runs and a database in
// memory. Fictitious data only. The address is fixed: this script cannot reach the production account.
//
//   ASAAS_SANDBOX_API_KEY=... node --experimental-transform-types scripts/check-asaas-sandbox.ts
//
// ASAAS_SANDBOX_WALLET_ID (optional): the wallet of a second Sandbox account, when creating one is refused.
// Steps for the owner: docs/operacao/33-asaas-sandbox.md.
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { ASAAS_SANDBOX_URL, AsaasClient, type FetchLike } from '../supabase/functions/_shared/asaas-client.ts';
import { asaasProvider } from '../supabase/functions/_shared/payment-provider/asaas.ts';
import { orThrow } from '../supabase/functions/_shared/payment-provider/contract.ts';
import {
  handler as paymentsCreate, type NewPayment, type PaymentRecord, type PaymentsCreateDeps,
} from '../supabase/functions/payments-create/handler.ts';

// Documentation number, with valid digits and no owner known to this project
const TEST_CPF = '52998224725';
const AMOUNT_CENTS = 15_000;

function must(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

/** The wallet that receives the split: Asaas refuses a split to the account that charges. */
async function secondWallet(client: AsaasClient, given: string | undefined): Promise<string> {
  if (given) return given;
  const { data } = await client.listAccounts({ cpfCnpj: TEST_CPF });
  const known = data.find(account => account.cpfCnpj === TEST_CPF && account.walletId);
  if (known?.walletId) return known.walletId;
  const created = await client.createAccount({
    name: 'Prestador de Teste', email: `prestador-${randomUUID().slice(0, 8)}@example.com`, cpfCnpj: TEST_CPF,
    birthDate: '1990-01-01', mobilePhone: '11900000000', incomeValue: 1000, address: 'Rua de Teste', addressNumber: '1',
    province: 'Centro', postalCode: '01001000',
  });
  return created.walletId;
}

/** One booking with its own rows and claim, charged through the real handler. */
function booking(client: AsaasClient, wallet: string, customer: { id: string | null }) {
  const id = randomUUID();
  const user = { id: randomUUID(), email: 'cliente-teste@example.com', phone: null, created_at: '2026-01-01T00:00:00Z' };
  const rows: Array<NewPayment & { id: string }> = [];
  const logged: string[] = [];
  let holder: string | null = null;
  const deps: PaymentsCreateDeps = {
    siteUrl: 'http://localhost:3000',
    now: () => new Date(),
    logError: error => void logged.push(error instanceof Error ? error.message : String(error)),
    payments: asaasProvider(client),
    claims: {
      claim: async () => (holder ? null : (holder = randomUUID())),
      release: async (_reference, token) => void (holder === token && (holder = null)),
    },
    session: async () => ({
      user,
      getBooking: async () => ({
        id, client_id: user.id, provider_id: 'prestador-teste', occupation_slug: 'diarista', status: 'accepted',
        origin: 'platform', price_cents: AMOUNT_CENTS, platform_fee_cents: AMOUNT_CENTS / 10,
      }),
    }),
    admin: {
      hasPaidPayment: async () => false,
      findOpenPayment: async () => (rows.find(row => row.status === 'pending') ?? null) as PaymentRecord | null,
      chargeTerms: async () => ({ hold: false, key: false }),
      getProviderWallet: async () => wallet,
      getCustomerId: async () => customer.id,
      saveCustomerId: async (_user, ref) => void (customer.id = ref),
      getProfile: async () => ({ full_name: 'Cliente de Teste', phone: null }),
      insertPayment: async row => {
        rows.push({ ...row, id: `row-${rows.length + 1}` });
        return { id: `row-${rows.length}` };
      },
      markPaymentCanceled: async row => void (rows.find(({ id: known }) => known === row)!.status = 'canceled'),
      audit: async () => undefined,
    },
  };
  return {
    reference: `booking:${id}`,
    rows,
    /** The 3 minutes of the claim going by (the database counts them for real; pgTAP 261). */
    expire: () => void (holder = null),
    async pay(method = 'pix') {
      const response = await paymentsCreate(new Request('http://localhost/payments-create', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ booking_id: id, method, cpf_cnpj: TEST_CPF }),
      }), deps);
      const body = await response.json() as {
        data?: { asaas_payment_id: string; pix: { payload: string } | null }; error?: { code: string; message: string };
      };
      const code = body.error?.code ?? 'ok';
      const detail = [body.error?.message, ...logged.splice(0)].filter(Boolean).join(' | ');
      return { code, data: body.data, say: `${response.status} ${code}${detail ? ` (${detail})` : ''}` };
    },
  };
}

export async function runAsaasSandboxCheck(
  env: Record<string, string | undefined>,
  options: { fetch?: FetchLike; log?: (line: string) => void } = {},
): Promise<boolean> {
  const log = options.log ?? console.log;
  const apiKey = env.ASAAS_SANDBOX_API_KEY?.trim();
  must(apiKey, 'Falta ASAAS_SANDBOX_API_KEY.');
  must(!apiKey.startsWith('$aact_prod_'), 'Esta chave é da conta real. Use a chave criada em sandbox.asaas.com.');

  const send: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  let losing = false;
  let lost = 0;
  const client = new AsaasClient({
    apiKey, baseUrl: ASAAS_SANDBOX_URL,
    // The charge is created there and this side never hears about it, as in a timeout
    fetch: async (input, init) => {
      const response = await send(input, init);
      if (losing && init?.method === 'POST' && new URL(input).pathname.endsWith('/v3/payments') && response.ok) {
        losing = false;
        lost++;
        throw Object.assign(new Error('resposta descartada pelo teste'), { name: 'TimeoutError' });
      }
      return response;
    },
  });
  const provider = asaasProvider(client);
  const customer: { id: string | null } = { id: null };
  const used: string[] = [];
  let wallet = '';
  const open = () => {
    const made = booking(client, wallet, customer);
    used.push(made.reference);
    return made;
  };
  const listed = async (reference: string) => orThrow(await provider.findCharges(reference)).charges;
  const pending = async (reference: string) => (await listed(reference)).filter(({ state }) => state === 'pending').map(({ ref }) => ref);
  /** Asks to pay and loses the answer; the next click has to wait. */
  const loseOne = async (made: ReturnType<typeof open>) => {
    const before = lost;
    losing = true;
    const first = await made.pay();
    losing = false;
    must(lost === before + 1, `a cobrança não chegou a ser criada: ${first.say}`);
    must(first.code === 'payment_in_progress', `esperava "aguarde", veio ${first.say}`);
    const second = await made.pay();
    must(second.code === 'payment_in_progress', `o segundo toque devia esperar, veio ${second.say}`);
    const left = await pending(made.reference);
    must(left.length === 1, `a procura devia achar 1 cobrança perdida, achou ${left.length}`);
    made.expire();
    return left[0];
  };

  const cases: Array<[string, () => Promise<void>]> = [
    ['A chave abre a conta de teste e há uma segunda carteira para o repasse', async () => {
      wallet = await secondWallet(client, env.ASAAS_SANDBOX_WALLET_ID?.trim());
      must(wallet, 'a segunda conta veio sem carteira; informe ASAAS_SANDBOX_WALLET_ID');
    }],
    ['Cobrança por Pix com repasse, QR Code e uma linha só', async () => {
      const made = open();
      const paid = await made.pay();
      must(paid.data, paid.say);
      must(paid.data.pix?.payload, `sem QR Code; cadastre uma chave Pix na conta de teste: ${paid.say}`);
      must((await made.pay()).data?.asaas_payment_id === paid.data.asaas_payment_id, 'pedir de novo devia mostrar a mesma cobrança');
      must((await pending(made.reference)).join() === paid.data.asaas_payment_id, 'o Asaas mostra outra cobrança aberta');
    }],
    ['A procura por referência responde no formato esperado', async () => {
      must((await listed(`booking:${randomUUID()}`)).length === 0, 'uma referência nova devia vir vazia');
    }],
    ['Resposta perdida: espera, remove a sobra e deixa uma cobrança só', async () => {
      const made = open();
      const orphan = await loseOne(made);
      const again = await made.pay();
      must(again.data, again.say);
      must(again.data.asaas_payment_id !== orphan, 'a cobrança perdida devia ter sido trocada');
      must((await pending(made.reference)).join() === again.data.asaas_payment_id, 'sobrou mais de uma cobrança aberta no Asaas');
      must(made.rows.length === 1, 'devia haver um registro só');
    }],
    ['Resposta perdida e cobrança paga: nunca cobra de novo', async () => {
      const made = open();
      await client.request('POST', `/sandbox/payment/${encodeURIComponent(await loseOne(made))}/confirm`, {});
      const again = await made.pay();
      must(again.code === 'already_paid', `devia recusar por já estar pago, veio ${again.say}`);
      must((await listed(made.reference)).length === 1, 'uma segunda cobrança foi criada');
    }],
    ['Trocar Pix por boleto deixa só o boleto aberto', async () => {
      const made = open();
      const pix = await made.pay();
      must(pix.data, pix.say);
      const boleto = await made.pay('boleto');
      must(boleto.data, boleto.say);
      must((await pending(made.reference)).join() === boleto.data.asaas_payment_id, 'o Pix antigo continua aberto');
    }],
  ];

  let failures = 0;
  for (const [name, run] of cases) {
    try {
      if (!wallet && name !== cases[0][0]) throw new Error('não rodou: depende do primeiro item');
      await run();
      log(`OK     ${name}`);
    } catch (error) {
      failures++;
      log(`FALHOU ${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  // Paid test charges stay: the Sandbox holds no real money
  for (const reference of used) {
    try {
      for (const ref of await pending(reference)) orThrow(await provider.cancelCharge(ref));
    } catch {
      log(`AVISO  ficou cobrança de teste aberta em ${reference}`);
    }
  }
  log(failures ? `${failures} de ${cases.length} falharam.` : `Os ${cases.length} itens passaram.`);
  return failures === 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!(await runAsaasSandboxCheck(process.env))) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Falha no teste do Asaas Sandbox.');
    process.exitCode = 1;
  }
}
