// Journey "pedir a corrida" (plan CP-05): with an account and the position already allowed, from the destination to
// the request in three taps on the new screen (--ui nova). First ride of the account, so the notice shows. In --mock
// the first answer says that the price went up, to picture that step, and the second one that the ride exists.
export const journey = {
  title: 'Pedir a corrida em um toque',
  session: 'cliente',
  geolocation: { latitude: -23.5505, longitude: -46.6333 },
  limit: 'Rede e preços inventados. A rede própria está desligada em produção.',
  async run(j) {
    const { page } = j;
    if (j.ui !== 'nova') return j.stop('o pedido em um toque existe só na tela nova (--ui nova)');
    if (!j.mock) return j.stop('em endereço real, criaria uma corrida');
    await j.goto('/corridas');
    await page.getByText('Minha posição').first().waitFor();
    await j.step('embarque-ja-preenchido');
    await page.getByRole('combobox', { name: 'Destino' }).fill('Avenida Paulista');
    await page.getByRole('option', { name: /Bela Vista/ }).first().click();
    await page.getByRole('button', { name: 'Seguir sem número' }).first().click();
    const ask = page.getByRole('button', { name: 'Pedir Comum' });
    await ask.waitFor();
    await j.step('preco');
    await ask.click();
    const confirm = page.getByRole('button', { name: 'Concordar e pedir' });
    await confirm.waitFor();
    await j.step('confirme-o-embarque');
    await page.route('**/functions/v1/ride-request', route => route.fulfill({
      status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json',
      body: JSON.stringify({ ok: true, data: { status: 'price_changed', quote_id: '00000000-0000-4000-8000-0000000c0001', total_cents: 1990 } }),
    }), { times: 1 });
    await confirm.click();
    const again = page.getByRole('button', { name: /^Pedir por/ });
    await again.waitFor();
    await j.step('preco-mudou');
    await again.click();
    await page.getByRole('heading', { name: 'Corrida pedida' }).waitFor();
    await j.step('corrida-pedida');
  },
};
