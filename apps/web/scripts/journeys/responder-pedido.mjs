// Journey "responder a um pedido" (plan, section 9: "responder a um pedido"): an approved professional opens
// the open requests of the area, writes a proposal and sends it.
//
// In --mock the account is a fake approved professional and the requests are fixed (fixtures/responder-pedido.json).
// In --base it needs --storage-state of the approved test professional of the rehearsal project, and an open request
// in the area; without the state it stops at the sign-in screen.
//
// With --ui nova (plan QT-09) the account also has one booking to accept in one tap; after it, a request arrives with
// the screen open, and the agenda shows what still waits for the payment.
// Plan QT-10 goes on: the proposal with two answers, the working hours in one tap and the short quote.
// Plan QT-11 ends it: the earnings, and where to receive asked in three steps because a job waits for the payment.

const BOOKING = {
  id: '00000000-0000-4000-8000-0000000d0001', client_id: null, provider_client_id: null, occupation_slug: 'diarista',
  period: '[2099-12-26T11:00:00Z,2099-12-26T15:00:00Z)', price_cents: 18000, origin: 'platform', platform_fee_cents: 0, notes: null,
  canceled_reason: null, created_at: '2026-12-01T12:00:00Z',
};

const newScreens = async j => {
  const { page } = j;
  if (!j.mock) return j.stop('Com a tela nova, a resposta só é percorrida em --mock.');
  let status = 'requested';
  let arrived = false;
  // The agenda waits for a payment only when the professional can be paid in the app (DD231)
  let account = { status: 'active' };
  const answer = body => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
  const on = (path, build) => page.route(url => url.pathname.endsWith(path), async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill(answer({}));
    return route.fulfill(answer(await build(route)));
  });
  await on('/rest/v1/bookings', route => {
    const wanted = new URL(route.request().url()).searchParams.get('status');
    return !wanted || wanted === `eq.${status}` ? [{ ...BOOKING, status }] : [];
  });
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
  ].map(item => ({ neighborhood_id: '00000000-0000-4000-8000-0000000b0001', expires_at: '2099-12-30T12:00:00Z', created_at: '2026-12-01T12:00:00Z', proposal_count: 1, my_proposal_id: null, my_proposal_status: null, ...item })));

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
  await page.getByRole('button', { name: 'Enviar proposta' }).click();
  await page.locator('form[aria-label="Enviar proposta"]').waitFor({ state: 'detached' });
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
  account = null; // from here on, the same person without a receiving account
  await j.goto('/pro/ganhos');
  await page.getByRole('button', { name: 'Começar' }).waitFor();
  await j.step('ganhos');
  await page.getByRole('button', { name: 'Começar' }).click();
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
};

export const journey = {
  title: 'Responder a um pedido',
  session: 'profissional',
  async run(j) {
    if (j.ui === 'nova') return newScreens(j);
    const { page } = j;
    await j.goto('/pro');
    await j.step('painel');
    await j.goto('/pro/pedidos');
    if (/\/entrar/.test(page.url())) {
      await j.step('entrar');
      j.stop('precisa de uma conta de profissional aprovado (--storage-state)');
      return;
    }
    await j.step('pedidos-abertos');
    await page.getByRole('button', { name: 'Enviar proposta' }).first().click();
    await j.step('proposta');
    await page.getByLabel('Seu preço (R$)').first().fill('180');
    await page.getByLabel(/Mensagem para o cliente/).first().fill('Levo os produtos de limpeza. Posso ir no sábado às 8h.');
    await j.step('proposta-preenchida');
    await page.locator('form[aria-label="Enviar proposta"]').getByRole('button', { name: /Enviar/ }).click();
    await page.locator('form[aria-label="Enviar proposta"]').waitFor({ state: 'detached' });
    await j.step('proposta-enviada');
  },
};
