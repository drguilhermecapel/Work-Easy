// Journey "responder a um pedido" (plan, section 9: "responder a um pedido"): an approved professional opens
// the open requests of the area, writes a price and sends it.
//
// In --mock the account is a fake approved professional and the requests are fixed (fixtures/responder-pedido.json).
// Only in --mock: in a real address it would answer a real request.
//
// The account also has (plan QT-09) one booking to accept in one tap; after it, a request arrives with
// the screen open, and the agenda shows what still waits for the payment.
// Plan QT-10 goes on: the price with two answers, the working hours in one tap and the short quote.
// Then what is behind "Mais": the first price of the page, a client put in the list and charged.
// Plan QT-11 ends it: the earnings, and where to receive asked in three steps because a job waits for the payment.

const BOOKING = {
  id: '00000000-0000-4000-8000-0000000d0001', client_id: null, provider_client_id: null, occupation_slug: 'diarista',
  period: '[2099-12-26T11:00:00Z,2099-12-26T15:00:00Z)', price_cents: 18000, origin: 'platform', platform_fee_cents: 0, notes: null,
  canceled_reason: null, created_at: '2026-12-01T12:00:00Z',
};
// A job for a client of the person's own, already done and still not charged
const OWN = { ...BOOKING, id: '00000000-0000-4000-8000-0000000d0002', status: 'completed', origin: 'own' };

const screens = async j => {
  const { page } = j;
  if (!j.mock) throw Error('Somente ambiente sintético');
  await page.route(u => u.href === 'https://baas.asaas.com/selos/Servicos_financeiros_Asaas-Reduzida-Positivo.svg?id=587f3d3f-f24e-4e76-a239-ad9a13b2c576', async route => {
    const response = await route.fetch({ maxRedirects: 0 });
    if (!response.ok() || !response.headers()['content-type']?.includes('image/svg+xml')) throw Error('Selo indisponível');
    await route.fulfill({ response });
  });
  const verify = async label => {
    await page.waitForTimeout(1200);
    const img = page.getByAltText('Serviços financeiros Asaas');
    await img.waitFor();
    await img.evaluate(el => el.decode());
    if (!await img.isVisible() || !await page.getByText('contato@asaas.com.br', {exact:true}).first().isVisible()) throw Error(label);
    await img.scrollIntoViewIfNeeded();
    await j.step(label);
  };
  for (const path of ['termos','privacidade','sac']) {
    await j.goto('/'+path);
    await verify('asaas-'+path);
  }
  if (!j.mock) return j.stop('A resposta só é percorrida em --mock.');
  let status = 'requested';
  let arrived = false;
  let charging = false;
  const sent = [];
  let clients = [];
  // The agenda waits for a payment only when the professional can be paid in the app (DD231)
  let account = { status: 'active' };
  const answer = body => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
  const on = (path, build) => page.route(url => url.pathname.endsWith(path), async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill(answer({}));
    return route.fulfill(answer(await build(route)));
  });
  await on('/rest/v1/bookings', route => {
    const wanted = new URL(route.request().url()).searchParams.get('status');
    const list = !wanted || wanted === `eq.${status}` ? [{ ...BOOKING, status }] : [];
    return charging ? [...list, { ...OWN, provider_client_id: clients[0].id }] : list;
  });
  // The price stays with its request, as in the real list
  await on('/rest/v1/proposals', route => {
    if (route.request().method() !== 'POST') return sent;
    sent.push({ id: `preco-${sent.length + 1}`, valid_until: null, available_from: null, message: null, status: 'sent', created_at: new Date().toISOString(), ...[route.request().postDataJSON()].flat()[0] });
    return sent.at(-1);
  });
  await on('/rest/v1/provider_clients', route => {
    const method = route.request().method();
    if (method === 'GET') return clients;
    const row = { id: 'cliente-1', client_id: null, name: '', phone: null, email: null, notes: null, origin: 'own', cpf_cnpj: null, created_at: '2026-12-01T12:00:00Z', ...clients[0], ...[route.request().postDataJSON()].flat()[0] };
    clients = [row];
    return row;
  });
  await on('/functions/v1/charges-create', () => ({
    ok: true,
    data: { payment_id: 'pay-2', asaas_payment_id: null, method: 'pix', status: 'pending', amount_cents: OWN.price_cents, due_date: '2099-12-27', invoice_url: 'https://pagamento.exemplo.invalid/i/teste', pix: { payload: '00020126-codigo-de-teste', qr_code_base64: null }, reused: false },
  }));
  await on('/rest/v1/payments', () => [
    { id: 'pay-1', booking_id: null, quote_id: null, amount_cents: 20000, platform_fee_cents: 2000, status: 'received', received_at: new Date().toISOString(), created_at: '2026-12-01T12:00:00Z' },
  ]);
  await on('/rest/v1/provider_payment_accounts', () => account);
  let hours = [];
  await on('/rest/v1/availability', () => hours);
  await on('/rest/v1/rpc/set_weekly_hours', route => {
    const { p_weekdays: days, p_start: start, p_end: end } = route.request().postDataJSON();
    hours = days.map(weekday => ({ id: `horario-${weekday}`, weekday, start_time: start, end_time: end }));
    return null;
  });
  await on('/rest/v1/rpc/provider_verification_plan', () => ({ progressive: true, steps: [] }));
  await on('/rest/v1/rpc/compute_platform_fee', () => 1800);
  await on('/rest/v1/rpc/transition_booking', () => (status = 'accepted'));
  await on('/rest/v1/rpc/open_requests_for_me', () => [
    { id: '00000000-0000-4000-8000-0000000a0001', occupation_slug: 'diarista', neighborhood_name: 'Butantã', description: 'Limpeza de apartamento de 2 quartos, com janelas e banheiro.', preferred_dates: 'Sábado de manhã', urgent: false },
    ...(arrived ? [{ id: '00000000-0000-4000-8000-0000000a0002', occupation_slug: 'diarista', neighborhood_name: 'Pinheiros', description: 'Faxina pesada depois de uma pequena reforma na cozinha.', preferred_dates: null, urgent: true }] : []),
  ].map(item => {
    const mine = sent.find(price => price.request_id === item.id);
    return { neighborhood_id: '00000000-0000-4000-8000-0000000b0001', expires_at: '2099-12-30T12:00:00Z', created_at: '2026-12-01T12:00:00Z', proposal_count: mine ? 2 : 1, my_proposal_id: mine?.id ?? null, my_proposal_status: mine?.status ?? null, ...item };
  }));

  await j.goto('/pro');
  await j.step('inicio');
  await j.goto('/pro/pedidos');
  await page.getByRole('button', { name: 'Aceitar', exact: true }).waitFor();
  await j.step('pedidos');
  await page.getByRole('button', { name: 'Aceitar', exact: true }).click();
  await page.getByText('O cliente precisa pagar antes de você começar').waitFor();
  await j.step('aceito');
  arrived = true;
  await page.getByText('Chegou um pedido novo.').waitFor({ timeout: 20_000 });
  await j.step('chegou-novo');
  await page.getByRole('button', { name: 'Mandar o meu preço' }).first().click();
  await page.getByLabel('Seu preço (R$)').fill('180');
  await page.getByText('Amanhã', { exact: true }).click();
  await j.step('proposta');
  await page.getByRole('button', { name: 'Enviar o meu preço' }).click();
  await page.getByText('Preço enviado. A resposta do cliente aparece aqui.').waitFor();
  await j.step('preco-enviado');
  await j.goto('/pro/agenda');
  await page.getByText('O cliente ainda não pagou').first().waitFor();
  await j.step('agenda-espera-pagamento');
  await page.getByRole('button', { name: 'Dias úteis, 8h às 18h' }).click();
  await page.getByText('Segunda a sexta, 8h às 18h').waitFor();
  await j.step('agenda-horarios');
  await page.getByText('Mais opções').click();
  await j.step('agenda-mais-opcoes');
  await j.goto('/pro/orcamentos');
  await page.getByRole('button', { name: 'Novo orçamento' }).click();
  await page.getByLabel('Nome do cliente').fill('Cliente de Teste');
  await page.getByLabel('O que é o serviço').fill('Limpeza depois da obra');
  await page.getByLabel('Quanto custa (R$)').fill('250');
  await j.step('orcamento');
  await j.goto('/pro/mais');
  await page.getByRole('link', { name: 'Quanto você cobra' }).waitFor();
  await j.step('mais');
  await page.getByRole('link', { name: 'Quanto você cobra' }).click();
  await page.getByLabel('Seu preço (R$)').fill('180');
  await j.step('meu-preco');
  await page.getByRole('button', { name: 'Salvar o preço' }).click();
  await page.getByText('Pronto. O seu preço foi salvo.').waitFor();
  await j.step('meu-preco-salvo');
  await j.goto('/pro/clientes');
  await page.getByRole('button', { name: 'Colocar um cliente' }).click();
  await page.getByLabel('Nome do cliente').fill('Cliente de Teste');
  await j.step('cliente');
  await page.getByRole('button', { name: 'Salvar o cliente' }).click();
  await page.getByText('Pronto. Os dados de Cliente de Teste estão salvos.').waitFor();
  await j.step('cliente-salvo');
  charging = true;
  await j.goto('/pro/cobrancas');
  await verify('asaas-cobranca');
  await page.getByLabel('CPF do cliente').fill('529.982.247-25');
  await j.step('cobranca');
  await page.getByRole('button', { name: 'Fazer a cobrança' }).click();
  await page.getByText('Agora mande para o cliente.').waitFor();
  await j.step('cobranca-pronta');
  charging = false;
  account = null; // from here on, the same person without a receiving account
  await j.goto('/pro/ganhos');
  await page.getByRole('button', { name: 'Começar' }).waitFor();
  await verify('asaas-ganhos');
  await page.getByRole('button', { name: 'Começar' }).click();
  await verify('asaas-abertura');
  await page.getByLabel('CPF ou CNPJ').fill('529.982.247-25');
  await page.getByLabel('Data de nascimento').fill('1980-05-10');
  await j.step('receber-quem');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('CEP').fill('00000-000');
  await page.getByLabel('Rua ou avenida').fill('Rua de Teste');
  await page.getByLabel('Número').fill('10');
  await page.getByLabel('Bairro').fill('Bairro de Teste');
  await j.step('receber-endereco');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByText(/De R\$\s1\.500,00/).click();
  await j.step('receber-renda');
  account = { status: 'pending_kyc' };
  await j.goto('/pro/ganhos');
  await verify('asaas-kyc');
  await j.goto('/pro/cobrancas');
  await verify('asaas-pendente');
};

export const journey = {
  title: 'Responder a um pedido',
  session: 'profissional',
  run: screens,
};
