// Journey "pedir um serviço" (plan, section 9: "pedir diarista para sábado"): from the home page to the
// request sent, signed in as a test client.
//
// In --mock the account is a fake signed-in client (fixtures/comum.json) and the request is answered by
// fixtures/pedir-servico.json. In --base it needs --storage-state of a test client of the rehearsal project;
// without it the journey stops at the sign-in screen asked by the last step.
//
// With --ui nova the request is the guided one (plan SC-05): what, where, when, then confirm.

const newScreens = async j => {
  const { page } = j;
  const next = () => page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await j.goto('/pedido');
  await j.step('o-que-voce-precisa');
  await page.getByRole('textbox', { name: 'O que você precisa?' }).fill('diarista');
  await page.getByRole('group', { name: 'Escolha o serviço' }).getByText(/^Diarista/).first().click();
  await page.getByText(/^Entendi: você precisa de Diarista/).waitFor();
  await j.step('servico-escolhido');
  await next();
  await page.getByRole('group', { name: 'Bairros' }).locator('label').first().click();
  await j.step('bairro');
  await next();
  await page.getByRole('group', { name: 'Dia' }).getByText('Amanhã', { exact: true }).click();
  await page.getByRole('group', { name: 'Período' }).getByText('Manhã', { exact: true }).click();
  await j.step('quando');
  await next();
  await page.getByLabel('Quer contar mais? (opcional)').fill('Limpeza de apartamento de 2 quartos, com janelas e banheiro.');
  await j.step('conferir');
  await page.getByRole('button', { name: /^(Enviar pedido|Entrar e enviar)$/ }).click();
  if (!j.mock) await page.waitForURL(/\/(pedidos\/|entrar)/);
  else await page.waitForURL(/\/pedidos\//);
  const signIn = /\/entrar/.test(page.url());
  // The panel of the wait loads apart from the page: the picture must show it
  if (!signIn) await page.getByText('Pedido enviado', { exact: true }).waitFor();
  await j.step(signIn ? 'entrar' : 'pedido-enviado');
};
export const journey = {
  title: 'Pedir um serviço',
  session: 'cliente',
  async run(j) {
    const { page } = j;
    await j.goto('/');
    await j.step('inicio');
    if (j.ui === 'nova') return newScreens(j);
    await j.goto('/pedido');
    await j.step('o-que-voce-precisa');
    await page.getByRole('searchbox', { name: /O que você precisa/ }).fill('diarista');
    await j.step('busca-diarista');
    await page.getByRole('button', { name: /^Diarista/ }).first().click();
    await j.step('servico-escolhido');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await j.step('bairro');
    await page.getByLabel(/Bairro/).first().selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Continuar' }).click();
    await j.step('descricao-e-quando');
    await page.getByLabel(/Descreva o que você precisa/).fill('Limpeza de apartamento de 2 quartos, com janelas e banheiro.');
    await page.getByLabel(/Quando/).fill('Sábado de manhã');
    await j.step('descricao-preenchida');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await j.step('contato');
    await page.getByRole('button', { name: /Enviar pedido/ }).click();
    await page.waitForURL(/\/pedidos\//);
    await j.step('pedido-enviado');
  },
};
