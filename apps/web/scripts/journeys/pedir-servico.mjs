// Journey "pedir um serviço" (plan, section 9: "pedir diarista para sábado"): from the home page to the
// request sent, signed in as a test client.
//
// In --mock the account is a fake signed-in client (fixtures/comum.json) and the request is answered by
// fixtures/pedir-servico.json. In --base it needs --storage-state of a test client of the rehearsal project;
// without it the journey stops at the sign-in screen asked by the last step.
//
// On the simple screens the request is the guided one (plan SC-05): a shortcut of the home page answers what, so
// only where and when are asked before the confirmation. "Mudar" then opens the first question, answered in words.

const newScreens = async j => {
  const { page } = j;
  const field = name => page.getByRole('textbox', { name, exact: true });
  const tap = name => page.getByRole('button', { name, exact: typeof name === 'string' }).first().click();
  const question = name => page.getByRole('heading', { name, exact: true }).waitFor();

  await page.getByRole('link', { name: /^Diarista/ }).first().click();
  await question('Onde vai ser o serviço?');
  await j.step('bairro');
  await tap('É de outra cidade?');
  await j.step('outra-cidade');
  if (j.mock) {
    await tap(/^Estado/);
    await tap('São Paulo (SP)');
    await field('Cidade').fill('Campinas');
    await tap('Anotar minha cidade');
    await page.getByText('Sua cidade ficou anotada.').waitFor();
    await j.step('outra-cidade-anotada');
  }
  await tap('Fechar');
  // A popular name, which is not one of the places of the list
  await field('Onde vai ser o serviço?').fill('vila madalena');
  await j.step('bairro-digitado');
  await tap('Vila Madalena (Pinheiros)');

  await question('Quando você precisa?');
  await j.step('quando');
  await tap(/^Amanhã/);
  await j.step('horario');
  await tap('Manhã');

  await question('Confira o seu pedido');
  await j.step('conferir');
  await tap('Mudar o serviço: Diarista');
  await question('O que você precisa?');
  await field('O que você precisa?').fill('minha pia está vazando');
  await j.step('o-que-voce-precisa');
  await tap('Encanador');
  await question('Confira o seu pedido');
  await j.step('conferir-de-novo');
  await tap(/^(Enviar pedido|Entrar e enviar)$/);
  if (!j.mock) await page.waitForURL(/\/(pedidos\/|entrar)/);
  else await page.waitForURL(/\/pedidos\//);
  const signIn = /\/entrar/.test(page.url());
  // The picture is of the request, not of its loading
  if (!signIn) await page.getByText(/^(Pedido enviado|Ainda não temos ninguém)/).first().waitFor();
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
    await page.getByLabel(/Onde o serviço/).first().selectOption({ index: 1 });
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
