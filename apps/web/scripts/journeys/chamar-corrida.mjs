// Journey "chamar uma corrida" (plan, section 9: "pedir corrida e ver o preço"): from the ride screen, without an
// account, to the confirmed pickup and drop-off points and the sign-in asked to see the options. It
// ends with the network closed, as in production today: the answer to who wants a ride and to who wants to drive.
//
// Known limit: the request itself needs the whole ride network answered, which --mock does not do, so the request
// stops where the app asks to sign in. The price shows before that (plan CP-04), with
// the invented figures of fixtures/chamar-corrida.json. The address comes from the local street index of São Paulo in
// the bundle and the pickup from "Usar minha posição" (the browser grants a fixed point in Sé); nothing goes to the
// network.
export const journey = {
  title: 'Chamar uma corrida',
  session: null,
  geolocation: { latitude: -23.5505, longitude: -46.6333 },
  limit: 'O --mock ainda não responde ao pedido da corrida, então o pedido para no convite para entrar. O preço é inventado.',
  async run(j) {
    const { page } = j;
    await j.goto('/');
    await j.step('inicio');
    // The ride tab of the bottom bar, as a person on a phone would open it ("Corridas", or "Corrida" in the new menu)
    await page.getByRole('navigation').getByRole('link', { name: /^Corridas?$/ }).last().click();
    // Only the destination first (DD235)
    const typed = page.getByRole('combobox', { name: 'Destino' });
    await typed.waitFor();
    await j.step('para-onde');
    await typed.fill('Avenida Paulista');
    await j.step('destino-digitado');
    await page.getByRole('option', { name: /Bela Vista/ }).first().click();
    await j.step('destino-escolhido');
    // A street without number: the number is asked first
    await page.getByRole('button', { name: 'Seguir sem número' }).first().click();
    await page.getByRole('combobox', { name: 'Embarque' }).click();
    await j.step('embarque');
    await page.getByRole('button', { name: 'Usar minha posição' }).first().click();
    // The price by itself, then "Entrar para pedir"
    const enter = page.getByRole('button', { name: 'Entrar para pedir' }).first();
    await enter.waitFor();
    await j.step('confira-os-pontos');
    await enter.click();
    await page.waitForURL(/\/entrar/);
    await j.step('entrar-para-ver-opcoes');
    if (!j.mock) return;
    // Without an answer the address form never opens (DD235); a first visit has no answer kept on the phone
    const reads = '**/rest/v1/rpc/ride_network_open';
    await page.route(reads, route => route.abort());
    await page.evaluate(() => localStorage.clear());
    await j.goto('/corridas');
    const again = page.getByRole('button', { name: 'Tentar de novo' });
    await again.waitFor();
    await j.step('corridas-sem-resposta');
    await page.route(reads, route => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: 'false' }));
    await again.click();
    await page.getByRole('heading', { name: 'Ainda não temos corridas' }).waitFor();
    await j.step('corridas-fechadas');
    await j.goto('/motorista');
    await page.getByText('Ainda não abrimos para motoristas.').waitFor();
    await j.step('dirigir-fechado');
    await page.getByRole('link', { name: 'Já sou motorista' }).click();
    await page.waitForURL(url => url.pathname + url.search === '/entrar?next=%2Fmotorista');
  },
};
