// Journey "chamar uma corrida" (plan, section 9: "pedir corrida e ver o preço"): from the ride screen, without an
// account, to the confirmed pickup and drop-off points and the sign-in asked to see the options.
//
// Known limit: the price is shown only to a signed-in passenger, and the signed-in ride screen needs the whole
// ride network answered (ride_dashboard, ride_search_places or ride-geocode, ride_quote). --mock does not answer
// those yet (fixtures/chamar-corrida.json has only the dashboard), so the journey stops where the app asks to sign
// in. The address comes from the local street index of São Paulo in the bundle and the pickup from
// "Usar minha posição" (the browser grants a fixed point in Sé); nothing goes to the network.
export const journey = {
  title: 'Chamar uma corrida',
  session: null,
  geolocation: { latitude: -23.5505, longitude: -46.6333 },
  limit: 'O preço só aparece para quem entrou; o --mock ainda não responde à cotação da corrida, então a jornada termina no pedido para entrar.',
  async run(j) {
    const { page } = j;
    await j.goto('/');
    await j.step('inicio');
    // The ride tab of the bottom bar, as a person on a phone would open it ("Corridas", or "Corrida" in the new menu)
    await page.getByRole('navigation').getByRole('link', { name: /^Corridas?$/ }).last().click();
    await j.step('para-onde');
    await page.locator('main input[type="text"]').nth(1).fill('Avenida Paulista');
    await j.step('destino-digitado');
    // A suggestion is a button on the old screen and an option of the single address field (plan CP-02).
    await page.getByRole('button', { name: /Bela Vista/ }).or(page.getByRole('option', { name: /Bela Vista/ })).first().click();
    await j.step('destino-escolhido');
    // A street without number: the old screen offers the approximate point; the new one asks the number first.
    await page.getByRole('button', { name: 'Usar ponto aproximado' }).or(page.getByRole('button', { name: 'Seguir sem número' })).first().click();
    await page.locator('main input[type="text"]').first().click();
    await j.step('embarque');
    await page.getByRole('button', { name: 'Usar minha posição' }).first().click();
    await j.step('confira-os-pontos');
    await page.getByRole('button', { name: /Entrar para ver opções/ }).or(page.getByRole('link', { name: /Entrar para ver opções/ })).first().click();
    await page.waitForURL(/\/entrar/);
    await j.step('entrar-para-ver-opcoes');
  },
};
